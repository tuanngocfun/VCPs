// GPU execution model, core-idea stage, worked trace and interactive GPU view (H100 SXM5).
const gpuModel = (() => {
  const SPEC = Object.freeze({
    name: 'H100 SXM5',
    sms: 132,
    subPartitionsPerSM: 4,
    warpSize: 32,
    maxWarpsPerSM: 64,
    maxThreadsPerSM: 2048,
    maxBlocksPerSM: 32,
    maxThreadsPerBlock: 1024,
    regsPerSM: 65536,
    regFileKB: 256,
    maxRegsPerThread: 255,
    l1SharedKB: 256,
    maxSmemPerSMKB: 228,
    l2MB: 50,
    hbmGB: 80,
    hbmTBps: 3.35,
    bf16Tflops: 989,
    nvlinkGBpsBidir: 900,
    pcieGBpsDir: 64,
    ridge: 989 / 3.35
  });

  const KV_BYTES = 2 * 32 * 8 * 128 * 2; // 131,072 B per cached token
  const ctxLabel = s => s < 1024 ? s + '-token' : s / 1024 + 'K';

  const MEMORY_TIERS = Object.freeze([
    { id: 'regs', name: 'Registers', capacity: '256 KB / SM', detail: '65,536 × 32-bit · ≤255/thr', bandwidth: 'On-chip (per-cycle)', latency: '~1 cyc*', color: '#6944eb', bg: '#f3efff' },
    { id: 'smem', name: 'Shared / L1', capacity: '256 KB / SM', detail: 'Up to 228 KB shared', bandwidth: 'On-chip SM SRAM', latency: '~20–30 cyc*', color: '#159481', bg: '#eafaf6' },
    { id: 'l2', name: 'L2 cache', capacity: '50 MB shared', detail: 'Across all 132 SMs', bandwidth: 'On-chip fabric', latency: '~200 cyc*', color: '#3d81e7', bg: '#eef5ff' },
    { id: 'hbm', name: 'HBM3', capacity: '80 GB', detail: '3.35 TB/s global memory', bandwidth: '3.35 TB/s', latency: '~400–600+ cyc*', color: '#e59419', bg: '#fff8ea' },
    { id: 'nvlink', name: 'NVLink 4', capacity: 'GPU ↔ GPU', detail: '900 GB/s bidirectional', bandwidth: '900 GB/s bidir', latency: 'Off-chip (~µs*)', color: '#e45387', bg: '#fff0f5' },
    { id: 'pcie', name: 'PCIe Gen5 ×16', capacity: 'CPU ↔ GPU', detail: '~64 GB/s per direction', bandwidth: '~64 GB/s / dir', latency: 'Off-chip (~µs*)', color: '#606580', bg: '#f3f4fa' }
  ]);

  function roofline(flops, bytes) {
    const intensity = flops / bytes;
    const memTflops = SPEC.hbmTBps * intensity;
    const attainableTflops = Math.min(SPEC.bf16Tflops, memTflops);
    const bound = intensity < SPEC.ridge ? 'memory' : 'compute';
    const timeMemMs = (bytes / (SPEC.hbmTBps * 1e12)) * 1e3;
    const timeComputeMs = (flops / (SPEC.bf16Tflops * 1e12)) * 1e3;
    const timeFloorMs = Math.max(timeMemMs, timeComputeMs);
    const utilizationPct = (attainableTflops / SPEC.bf16Tflops) * 100;
    return {
      flops, bytes, intensity, memTflops, attainableTflops, bound,
      timeMemMs, timeComputeMs, timeFloorMs, utilizationPct
    };
  }

  function kernel(id, opts = {}) {
    const batch = Math.max(1, Math.min(512, Math.round(opts.batch ?? 1)));
    if (id === 'decode') {
      const weightsBytes = 8e9 * 2; // 8B params in BF16 = 16 GB
      // Each chat reads its own cache: 32 layers, 8 KV heads of 128, BF16. Attention costs 4 FLOP per
      // head-dimension per cached token over 32 query heads. `check` tokens share both reads.
      const context = Math.max(0, opts.context || 0), check = Math.max(1, opts.check || 1);
      const kvPerChat = KV_BYTES * context, flopsPerChat = (weightsBytes + 4 * KV_BYTES * context) * check;
      const flops = flopsPerChat * batch;
      const r = roofline(flops, weightsBytes + kvPerChat * batch);
      const tokPerSec = batch * check / (r.timeFloorMs / 1e3);
      const ceiling = context ? flopsPerChat / kvPerChat : Infinity;
      const ridgeBatch = ceiling > SPEC.ridge ? SPEC.ridge * weightsBytes / (flopsPerChat - SPEC.ridge * kvPerChat) : Infinity;
      const maxChats = context ? Math.floor((SPEC.hbmGB * 1e9 - weightsBytes) / kvPerChat) : Infinity;
      const extra = { batch, context, check, tokPerSec, ceiling, ridgeBatch, maxChats, fits: batch <= maxChats };
      if (context || check > 1) {
        const gb = (r.bytes / 1e9).toFixed(1);
        return {
          id, name: `Decode B=${batch}${context ? `, ${ctxLabel(context)} cache` : ''}`, shortName: `Decode B=${batch}`,
          subtitle: 'Weights are shared by the batch; each cache is not',
          ...extra, ...r,
          activeTiers: ['hbm', 'l2', 'smem', 'regs'], sramLoop: batch * check >= 64,
          tileLabel: `W → ×${batch * check}`,
          flowNotes: { regs: `${batch * check}× reuse per weight`, smem: `Cache reused ×${check}`, hbm: `${gb} GB / step` },
          explain: `This step reads 16 GB of shared weights and ${(kvPerChat * batch / 1e9).toFixed(1)} GB of private caches. Intensity is ${r.intensity.toFixed(1)} FLOP/byte.`
        };
      }
      return {
        id, name: `Decode GEMV (B=${batch})`, shortName: `Decode B=${batch}`,
        subtitle: '8B BF16 weights (16 GB) streamed per token step',
        ...extra, ...r,
        activeTiers: batch >= 295 ? ['hbm', 'l2', 'smem', 'regs'] : ['hbm', 'l2', 'regs'],
        sramLoop: batch >= 64,
        tileLabel: batch >= 295 ? 'W tile ×512' : `W → ×${batch}`,
        flowNotes: batch >= 295
          ? { regs: 'Batch shares W tile', smem: 'SRAM reuse ≥295×', hbm: '16 GB read amortized' }
          : { regs: `${batch}× reuse per weight`, l2: 'Streams past cache', hbm: '16 GB / step (4.78 ms)' },
        explain: batch === 295
          ? `At batch B = 295, weight reuse sits right at the ~295.2 FLOP/byte ridge (99.9% of peak BF16) while sharing the ${r.timeFloorMs.toFixed(2)} ms weight-read floor across 295 tokens (≤ ~${Math.round(tokPerSec).toLocaleString('en-US')} total tok/s).`
          : batch < SPEC.ridge
            ? `Each decode step streams 16 GB of BF16 weights for ${batch} token${batch > 1 ? 's' : ''} (intensity ≈ ${batch} FLOP/byte < 295.2). HBM bandwidth sets a ${r.timeFloorMs.toFixed(2)} ms floor (≤ ~${Math.round(tokPerSec).toLocaleString('en-US')} total tok/s).`
            : `At batch B = ${batch}, weight reuse crosses the ~295.2 FLOP/byte ridge and reaches the 989 TFLOP/s BF16 compute roof (${r.timeFloorMs.toFixed(2)} ms step floor).`
      };
    }
    if (id === 'prefill') {
      const tokens = 2048;
      const weightsBytes = 16e9;
      const flops = 2 * 8e9 * tokens; // 32.768 TFLOP
      const r = roofline(flops, weightsBytes);
      return {
        id, name: 'Prefill (2,048 tok)', shortName: 'Prefill 2k',
        subtitle: '8B BF16 prompt pass · 32.8 TFLOP across 2,048 tokens',
        tokens, ...r,
        activeTiers: ['hbm', 'l2', 'smem', 'regs'],
        sramLoop: true,
        tileLabel: 'W × X tile',
        flowNotes: { regs: 'Tensor Core MMA full', smem: '2,048-token tile reuse', hbm: '16 GB weights read once' },
        explain: `Processing 2,048 prompt tokens performs 32.8 TFLOP over one 16 GB weight pass (I ≈ 2,048 FLOP/byte ≫ 295), pinning Tensor Cores at 989 TFLOP/s for a ≥ ~${r.timeFloorMs.toFixed(1)} ms floor.`
      };
    }
    if (id === 'gemm') {
      const n = 4096;
      const flops = 2 * n * n * n; // 1.374e11 FLOP
      const bytes = 3 * n * n * 2; // 100.66 MB (A, B read + C write in BF16)
      const r = roofline(flops, bytes);
      return {
        id, name: 'GEMM 4096³', shortName: 'GEMM 4096³',
        subtitle: 'BF16 A×B→C · 1.374×10¹¹ FLOP over 100.7 MB',
        n, ...r,
        activeTiers: ['hbm', 'l2', 'smem', 'regs'],
        sramLoop: true,
        tileLabel: 'A, B tiles',
        flowNotes: { regs: 'MMA accumulators', smem: 'Tiled A & B reuse', hbm: '100.7 MB total traffic' },
        explain: `4096³ BF16 GEMM executes 1.374×10¹¹ FLOP on 100.7 MB (I ≈ 1,365 FLOP/byte ≫ 295). Shared-memory tiling keeps Tensor Cores busy for a ≥ ~${r.timeFloorMs.toFixed(3)} ms compute floor.`
      };
    }
    if (id === 'rmsnorm') {
      const elems = 2048 * 4096;
      const flops = 3 * elems; // square, sum, scale
      const bytes = 4 * elems; // read x (2B) + write y (2B)
      const r = roofline(flops, bytes);
      return {
        id, name: 'RMSNorm', shortName: 'RMSNorm',
        subtitle: '2,048 × 4,096 BF16 · elementwise reduction + scale',
        elems, ...r,
        activeTiers: ['hbm', 'l2', 'regs'],
        sramLoop: false,
        tileLabel: 'x → y row',
        flowNotes: { regs: '3 FLOP/elem (< 1/B)', l2: 'Minimal reuse', hbm: '33.6 MB read + write' },
        explain: `RMSNorm reads x and writes y (4 B/elem) for ~3 FLOP/elem, giving intensity ${r.intensity.toFixed(2)} < 1 FLOP/byte. Only ${(r.utilizationPct).toFixed(2)}% of peak FLOP/s is attainable unless fused.`
      };
    }
    if (id === 'attn-naive') {
      const n = 8192, d = 128;
      const flops = 4 * n * n * d; // QK^T + PV per head
      const bytes = 2 * (4 * n * d + 4 * n * n); // 520 MiB per head
      const mib = bytes / (1024 * 1024);
      const r = roofline(flops, bytes);
      return {
        id, name: 'Attn 8k · Naive', shortName: 'Naive Attn',
        subtitle: 'N=8,192, d=128 per head · materializes S and P in HBM',
        n, d, mib, ...r,
        activeTiers: ['hbm', 'l2', 'smem', 'regs'],
        sramLoop: false,
        bounceHbm: true,
        tileLabel: 'S, P ↔ HBM',
        flowNotes: { smem: 'Cannot hold N×N', l2: 'Spills S & P to HBM', hbm: '520 MiB / head traffic' },
        explain: `Materializing 8,192×8,192 score and probability matrices moves ${mib} MiB/head through HBM (I ≈ ${r.intensity.toFixed(0)} FLOP/byte < 295), throttling throughput to ${r.attainableTflops.toFixed(0)} TFLOP/s.`
      };
    }
    // attn-flash
    const n = 8192, d = 128, br = 128;
    const flops = 4 * n * n * d;
    const bytes = 2 * (2 * n * d * (1 + Math.ceil(n / br))); // 260 MiB per head
    const mib = bytes / (1024 * 1024);
    const r = roofline(flops, bytes);
    return {
      id: 'attn-flash', name: 'Attn 8k · Tiled', shortName: 'FlashAttn',
      subtitle: 'N=8,192, d=128, Br=128 · online softmax in on-chip SRAM',
      n, d, br, mib, ...r,
      activeTiers: ['hbm', 'l2', 'smem', 'regs'],
      sramLoop: true,
      tileLabel: 'Q,K,V tile',
      flowNotes: { regs: 'Online m, ℓ, O in regs', smem: 'S & P never hit HBM', hbm: '260 MiB / head (2× cut)' },
      explain: `FlashAttention-style tiling (Br=128) keeps S and P tiles in shared memory and registers, halving HBM traffic from 520 MiB to ${mib} MiB/head and doubling intensity to ${r.intensity.toFixed(0)} FLOP/byte.`
    };
  }

  function occupancy(threadsPerBlock, regsPerThread, smemKB) {
    const threads = Math.max(32, Math.min(SPEC.maxThreadsPerBlock, Math.round(threadsPerBlock)));
    const regs = Math.max(1, Math.min(SPEC.maxRegsPerThread, Math.round(regsPerThread)));
    const smem = Math.max(0, Math.min(SPEC.maxSmemPerSMKB, smemKB));
    const warpsPerBlock = Math.ceil(threads / SPEC.warpSize);
    const byBlocks = SPEC.maxBlocksPerSM;
    const byWarps = Math.floor(SPEC.maxWarpsPerSM / warpsPerBlock);
    const regsPerBlock = warpsPerBlock * SPEC.warpSize * regs;
    const byRegs = Math.floor(SPEC.regsPerSM / regsPerBlock);
    const bySmem = smem > 0 ? Math.floor(SPEC.maxSmemPerSMKB / smem) : SPEC.maxBlocksPerSM;
    const activeBlocks = Math.min(byBlocks, byWarps, byRegs, bySmem);
    const activeWarps = activeBlocks * warpsPerBlock;
    const activeThreads = activeWarps * SPEC.warpSize;
    const occupancyPct = (activeWarps / SPEC.maxWarpsPerSM) * 100;
    const limits = [
      { key: 'blocks', label: 'Max blocks/SM (32)', cap: byBlocks },
      { key: 'warps', label: 'Warps / SM (64)', cap: byWarps },
      { key: 'regs', label: 'Registers (65,536)', cap: byRegs },
      { key: 'smem', label: 'Shared mem (228 KB)', cap: bySmem }
    ];
    const limiters = limits.filter(item => item.cap === activeBlocks).map(item => item.label.split(' (')[0]);
    return {
      threads, regs, smem, warpsPerBlock, regsPerBlock,
      byBlocks, byWarps, byRegs, bySmem,
      activeBlocks, activeWarps, activeThreads, occupancyPct,
      limits, limiters, limiterText: limiters.join(' + ')
    };
  }

  const PRESET_IDS = Object.freeze(['decode', 'prefill', 'gemm', 'rmsnorm', 'attn-naive', 'attn-flash']);
  return Object.freeze({ SPEC, MEMORY_TIERS, PRESET_IDS, roofline, kernel, occupancy });
})();

// Core-idea stage scene for round id 'gpu-exec'.
{
  const { ink: K, clamp, seg, lerp, t, r, c, l, g, arrow, box, range } = V;
  scenes['gpu-exec'] = {
    title: 'Why tensor cores sit idle until reuse climbs',
    idea: 'On an H100 SXM5, BF16 dense peak is \\(989\\text{ TFLOP/s}\\) and HBM3 runs at \\(3.35\\text{ TB/s}\\), putting the ridge at \\(989/3.35 \\approx 295\\text{ FLOP/byte}\\). Below the ridge, warps stall on HBM; above it, warp schedulers keep tensor cores busy. This scene counts weight reads only.',
    sides: ['Decode B = 1 · 1 FLOP/byte', 'Batched B = 512 · 512 FLOP/byte'],
    h: 320, pace: 2000,
    beats: [
      ['Stream from HBM', 'An 8B BF16 model holds 16 GB of weights in HBM3. Every decode step must stream those weights over the 3.35 TB/s bus — a 4.78 ms floor regardless of tensor-core peak.'],
      ['Warp schedulers', 'Each of the 132 SMs splits into 4 sub-partitions with warp schedulers. At B = 1, warps fetch a weight, execute 2 FLOPs, and stall on the ~400–600 cycle HBM trip. At B = 512, ready warps swap in.'],
      ['Reuse in SRAM', 'With B = 512 (or tiled GEMM / FlashAttention), each loaded weight tile stays in shared memory and registers and is multiplied against 512 activations before eviction.'],
      ['Roofline result', 'B = 1 lands at 3.35 TFLOP/s (0.3% of peak, ≤ ~209 tok/s). B = 512 crosses the ~295 FLOP/byte ridge to reach the 989 TFLOP/s BF16 compute roof. This counts weights only. The lab below adds the cache each chat must read, and the crossing disappears at 4K context.']
    ],
    draw(T, side) {
      const k1 = seg(T, 0, .85), k2 = seg(T, 1, 1.85), k3 = seg(T, 2, 2.85), k4 = seg(T, 3, 3.85);
      const col = side ? K.mint : K.rose;
      let s = '';
      // Header
      s += t(16, 22, 'HBM3 · 80 GB · 3.35 TB/s', { z: 12.5, w: 700, c: K.amber });
      s += t(424, 22, side ? '512× weight reuse' : '1× weight reuse', { z: 12.5, w: 700, a: 'end', c: col });
      // HBM3 bar
      s += r(16, 30, 408, 30, '#252c48', { s: K.amber, sw: 1.5, r: 6 });
      s += r(18, 32, 404 * k1, 26, K.amber, { r: 4, o: .22 });
      s += t(220, 50, '16 GB BF16 weights · 4.78 ms read floor', { z: 12.5, a: 'middle', w: 650 });
      // Bus arrows + moving packets
      for (const bx of [110, 220, 330]) {
        s += arrow(bx, 61, bx, 82, K.amber, { k: k1, w: 2, h: 6 });
        if (k1 > .2) {
          const py = lerp(63, 79, (T * 1.4 + bx / 330) % 1);
          s += c(bx, py, 3.2, K.amber, { o: k1 });
        }
      }
      // On-chip SRAM/Reg bar
      s += r(16, 84, 408, 28, side ? '#16383b' : '#2a2238', { s: side ? K.mint : K.dim, sw: 1.5, r: 6 });
      if (side && k3 > .05) {
        s += r(18, 86, 404 * k3, 24, K.mint, { r: 4, o: .24 });
      }
      s += t(220, 102, side ? 'SM SRAM & Regs · keep tile on chip for 512× reuse' : 'SM SRAM & Regs · 2 FLOPs per weight, then evict', { z: 12, a: 'middle', c: side ? K.mint : K.mute, w: 650 });
      // Zoomed SM #0 with 4 sub-partitions
      s += r(16, 120, 408, 110, '#12182b', { s: K.line, sw: 1.5, r: 8 });
      s += t(26, 136, 'SM #0 · 4 warp schedulers', { z: 12, w: 700, c: K.purple });
      const utilLabel = T < 1.2 ? 'Issuing warps…' : (side ? 'Tensor Cores: 100%' : 'Tensor Cores: 0.3%');
      s += t(414, 136, utilLabel, { z: 12, w: 700, a: 'end', c: T < 1.2 ? K.mute : col });
      const slots = 8, slotW = 42, gap = 2.5, startX = 60;
      const shownSlots = Math.max(1, Math.round(clamp((T - 0.8) / 2.2) * slots));
      for (const sp of range(4)) {
        const ly = 146 + sp * 20;
        s += t(26, ly + 11, 'SP' + sp, { z: 11, w: 700, c: K.mute });
        for (const sl of range(slots)) {
          const sx = startX + sl * (slotW + gap);
          if (sl >= shownSlots) {
            s += r(sx, ly, slotW, 14, '#1d243d', { r: 3 });
            continue;
          }
          // Left: mostly HBM stalls, 1 tiny compute pulse; Right: staggered MMA hiding HBM fetch
          const isFetch = side ? ((sl + sp) % 4 === 0 && k3 < 0.85) : (sl % 6 !== 5);
          const fill = isFetch ? (side ? K.amber : K.rose) : K.mint;
          const op = isFetch ? (side ? .55 : .72) : .92;
          s += r(sx, ly, slotW, 14, fill, { r: 3, o: op });
        }
      }
      // Legend row (non-overlapping left/right)
      s += r(16, 239, 10, 10, K.rose, { r: 2 }) + t(31, 248, 'HBM stall (~400–600 cyc)', { z: 11.5, c: K.mute });
      s += r(292, 239, 10, 10, K.mint, { r: 2 }) + t(307, 248, 'Tensor Core MMA', { z: 11.5, c: K.mint });
      // Bottom readout box
      const summary = T <= 1
        ? (side ? '16 GB weight read shared across 512 tokens' : '16 GB weight read serves just 1 token')
        : T <= 2
          ? (side ? 'Ready warps hide HBM latency across 4 SPs' : 'All 4 schedulers stall waiting on HBM3')
          : T <= 3
            ? (side ? 'Intensity 512 FLOP/B > 295 ridge' : 'Intensity 1 FLOP/B << 295 ridge')
            : (side ? '989 TFLOP/s · Compute-bound BF16 peak' : '3.35 TFLOP/s · Memory-bound (≤ 209 tok/s)');
      s += box(16, 262, 408, 42, summary, {
        f: T > 3 ? (side ? '#143c39' : '#401d2d') : K.cell,
        s: T > 3 ? col : K.line,
        c: T > 3 ? col : K.amber,
        z: 14.5, w: 700, sw: 1.5
      });
      return s;
    },
    read(T, side) {
      if (T <= 1) return ['16 GB weights · 4.78 ms HBM floor', 'plain'];
      if (T <= 2) return [side ? 'Warp schedulers overlap MMA + fetch' : 'Warps stall ~400–600 cycles on HBM', side ? 'good' : 'bad'];
      if (T <= 3) return [side ? 'Intensity 512 > 295 FLOP/byte ridge' : 'Intensity 1 < 295 FLOP/byte ridge', side ? 'good' : 'bad'];
      return [side ? '989 TFLOP/s · compute-bound' : '3.35 TFLOP/s · ≤ ~209 tok/s', side ? 'good' : 'bad'];
    }
  };
}

// Worked trace for round id 'gpu-exec'.
traces['gpu-exec'] = alt => ({
  title: 'Roofline floor across four H100 kernels',
  intro: 'Compare four workloads on H100 SXM5 (\\(989\\text{ TFLOP/s}\\) BF16 dense, \\(3.35\\text{ TB/s}\\) HBM3, ridge \\(\\approx 295\\text{ FLOP/byte}\\)). Switch modes to see how batching and SRAM tiling shift kernels toward compute.',
  choices: ['Low reuse / baseline', 'Batched / tiled reuse'],
  columns: ['Kernel', 'Intensity', 'Roof', 'Time floor'],
  rows: alt ? [
    {
      cells: ['Decode B=295', '295 FLOP/B', 'Ridge', '4.78 ms'],
      code: 'B_ridge = 989 / 3.35  # 295.2 tokens per weight read',
      why: 'Batching \\(B \\approx 295\\) amortizes the same \\(16\\text{ GB}\\) weight read up to the ridge point, keeping step latency near \\(4.78\\text{ ms}\\) while lifting throughput \\(\\approx 295\\times\\). This ignores cache reads. With 4K of cached context, intensity stops near \\(34\\text{ FLOP/byte}\\) at any batch size.'
    },
    {
      cells: ['Prefill 2048', '2,048 FLOP/B', 'Compute', '33.1 ms'],
      code: 't = (2 * 8e9 * 2048) / 989e12  # 32.8 TFLOP -> 33.1 ms',
      why: 'Processing \\(2{,}048\\) prompt tokens performs \\(32.8\\text{ TFLOP}\\) per \\(16\\text{ GB}\\) weight pass, placing prefill deep on the \\(989\\text{ TFLOP/s}\\) compute ceiling (\\(\\ge 33\\text{ ms}\\)).'
    },
    {
      cells: ['Attn 8k tiled', '126 FLOP/B', 'Memory', '0.081 ms'],
      code: 'mib = 2*(2*8192*128*(1 + 8192/128)) / 2**20  # 260 MiB',
      why: 'FlashAttention-style tiling (\\(B_r=128\\)) keeps \\(S\\) and \\(P\\) tiles in SRAM, halving HBM traffic from \\(520\\text{ MiB}\\) to \\(260\\text{ MiB}\\) per head and doubling intensity.'
    },
    {
      cells: ['GEMM 4096³', '1,365 FLOP/B', 'Compute', '0.139 ms'],
      code: 't = (2 * 4096**3) / 989e12  # 1.374e11 FLOP -> 0.139 ms',
      why: 'Already compute-bound at \\(1{,}365\\text{ FLOP/byte}\\) over \\(100.7\\text{ MB}\\); further speedups need FP8 Tensor Cores, sparsity, or lower tile/epilogue overhead.'
    }
  ] : [
    {
      cells: ['Decode B=1', '1.0 FLOP/B', 'Memory', '4.78 ms'],
      code: 't = 16e9 / 3.35e12  # 4.78 ms floor (<= 209 tok/s)',
      why: 'Streaming \\(16\\text{ GB}\\) of BF16 weights for one token gives intensity \\(I \\approx 1\\text{ FLOP/byte} \\ll 295\\). HBM bandwidth sets a \\(4.78\\text{ ms}\\) floor (\\(\\le 209\\text{ tok/s}\\)).'
    },
    {
      cells: ['RMSNorm', '0.75 FLOP/B', 'Memory', '0.010 ms'],
      code: 'I = (3 * 8388608) / (4 * 8388608)  # 0.75 < 1 FLOP/B',
      why: 'Reading \\(x\\) and writing \\(y\\) (\\(4\\text{ B/el}\\)) for \\(\\approx 3\\text{ FLOP/el}\\) leaves intensity below \\(1\\text{ FLOP/byte}\\). Fuse norms with neighboring kernels to avoid the HBM round-trip.'
    },
    {
      cells: ['Attn 8k naive', '63 FLOP/B', 'Memory', '0.163 ms'],
      code: 'mib = 2*(4*8192*128 + 4*8192**2) / 2**20  # 520 MiB',
      why: 'Materializing \\(S\\) and \\(P\\) moves \\(520\\text{ MiB}\\) per head (\\(N=8192, d=128\\)), pinning intensity at \\(63\\text{ FLOP/byte}\\) — well below the \\(295\\) ridge.'
    },
    {
      cells: ['GEMM 4096³', '1,365 FLOP/B', 'Compute', '0.139 ms'],
      code: 'I = (2 * 4096**3) / (3 * 4096**2 * 2)  # 1,365 FLOP/B',
      why: '\\(1.374\\times 10^{11}\\) FLOPs on \\(100.7\\text{ MB}\\) yields \\(I \\approx 1{,}365\\text{ FLOP/byte} \\gg 295\\), saturating the \\(989\\text{ TFLOP/s}\\) BF16 Tensor Core roof.'
    }
  ]
});

// Interactive GPU Execution View lab for round id 'gpu-exec'.
function gpuLab(host) {
  const M = gpuModel;
  const { SPEC, MEMORY_TIERS, PRESET_IDS } = M;
  const sel = s => host.querySelector(s);
  const all = s => [...host.querySelectorAll(s)];

  let activeKernel = 'decode';
  let decodeBatch = 1;
  let context = 0;
  let check = 1;
  const opts = () => ({ batch: decodeBatch, context, check });
  let threadsPerBlock = 256;
  let regsPerThread = 64;
  let smemKB = 48;
  let tick = 0;
  let timer = 0;

  const fmtTime = ms => ms < 0.1 ? `${(ms * 1000).toFixed(1)} µs` : ms < 1 ? `${ms.toFixed(3)} ms` : `${ms.toFixed(2)} ms`;
  const fmtIntensity = v => v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  const fmtTflops = v => v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  const fmtBytes = b => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${(b / 1e3).toFixed(0)} KB`;
  const fmtFlops = f => f >= 1e12 ? `${(f / 1e12).toFixed(1)} TFLOP` : f >= 1e9 ? `${(f / 1e9).toFixed(1)} GFLOP` : `${(f / 1e6).toFixed(1)} MFLOP`;

  host.hidden = false;
  host.innerHTML = `<section class="panel gx-lab" aria-label="Interactive GPU execution view">
    <div class="gx-head">
      <div class="gx-head-copy">
        <div class="eyebrow">Interactive hardware lab · ${esc(SPEC.name)}</div>
        <h2>GPU execution view: warps, memory tiers, roofline &amp; occupancy</h2>
        <p class="gx-sub">Trace how grids schedule onto ${SPEC.sms} SMs, how tiles move across the memory ladder, where kernels land on the BF16 roofline, and which per-SM resource caps occupancy.</p>
      </div>
      <div class="gx-transport" role="group" aria-label="Execution clock controls">
        <button type="button" class="btn small primary" data-gx-play></button>
        <button type="button" class="btn small" data-gx-step>Step ${icon('arrow', 15)}</button>
        <button type="button" class="btn small" data-gx-reset>${icon('refresh', 15)} Reset</button>
        <div class="gx-cycle-pill" data-gx-cycle aria-live="off">Cycle 0</div>
      </div>
    </div>

    <div class="gx-spec-strip" aria-label="H100 SXM5 key specifications">
      <div class="gx-spec-chip"><b class="gx-spec-val">${SPEC.sms} SMs</b><em class="gx-spec-lbl">4 warp schedulers/SM</em></div>
      <div class="gx-spec-chip"><b class="gx-spec-val">${SPEC.bf16Tflops} TFLOP/s</b><em class="gx-spec-lbl">BF16 dense TC</em></div>
      <div class="gx-spec-chip"><b class="gx-spec-val">${SPEC.hbmTBps} TB/s</b><em class="gx-spec-lbl">${SPEC.hbmGB} GB HBM3</em></div>
      <div class="gx-spec-chip"><b class="gx-spec-val">≈ ${Math.round(SPEC.ridge)} FLOP/B</b><em class="gx-spec-lbl">Roofline ridge</em></div>
    </div>

    <div class="gx-kernel-bar">
      <div class="gx-presets" role="group" aria-label="Select GPU kernel preset">
        ${PRESET_IDS.map(id => {
          const k = M.kernel(id, { batch: id === 'decode' ? decodeBatch : 1 });
          return `<button type="button" class="gx-preset" data-gx-kernel="${id}" aria-pressed="${id === activeKernel}">${esc(id === 'decode' ? 'Decode GEMV (8B)' : k.name)}</button>`;
        }).join('')}
      </div>
      <div class="gx-batch-row" data-gx-batch-wrap>
        <label class="gx-slider-label" for="gx-batch">
          <strong class="gx-lbl-title">Decode batch size ${tex('B')}</strong>
          <output class="gx-slider-out" data-gx-batch-out></output>
        </label>
        <input id="gx-batch" class="gx-range" type="range" min="1" max="512" step="1" value="${decodeBatch}" aria-label="Decode batch size B">
        <div class="gx-batch-ticks">
          <button type="button" class="gx-chip-btn" data-gx-set-batch="1">B=1</button>
          <button type="button" class="gx-chip-btn" data-gx-set-batch="64">B=64</button>
          <button type="button" class="gx-chip-btn" data-gx-set-batch="295">B=295</button>
          <button type="button" class="gx-chip-btn" data-gx-set-batch="512">B=512</button>
        </div>
        <div class="gx-cache-row">
          <div role="group" aria-label="Cached tokens per chat"><strong class="gx-lbl-title">Cached tokens per chat</strong>
            <div class="gx-batch-ticks">${[[0, 'Ignore cache'], [128, '128'], [4096, '4K'], [32768, '32K'], [131072, '128K']].map(([v, l]) => `<button type="button" class="gx-chip-btn" data-gx-context="${v}">${l}</button>`).join('')}</div></div>
          <div role="group" aria-label="Tokens checked per pass"><strong class="gx-lbl-title">Tokens checked per pass</strong>
            <div class="gx-batch-ticks">${[[1, '1 (normal)'], [5, '5 (4 drafted)'], [10, '10 (9 drafted)']].map(([v, l]) => `<button type="button" class="gx-chip-btn" data-gx-check="${v}">${l}</button>`).join('')}</div></div>
        </div>
        <p class="gx-ceiling" data-gx-ceiling aria-live="polite"></p>
      </div>
    </div>

    <div class="gx-kpis" data-gx-kpis aria-live="polite"></div>

    <div class="gx-grid">
      <section class="gx-card gx-exec" aria-label="Execution hierarchy and SM warp schedulers">
        <div class="gx-card-head">
          <div>
            <h3 class="gx-card-title">1. Execution hierarchy &amp; SM latency hiding</h3>
            <p class="gx-card-sub">Grid → thread blocks → warps (32 thr) → ${SPEC.sms} SMs</p>
          </div>
          <div class="gx-badge gx-badge-purple" data-gx-exec-badge></div>
        </div>
        <svg class="gx-svg gx-svg-exec" viewBox="0 0 540 276" role="img" aria-label="132 SMs grid and zoomed SM with 4 warp schedulers"></svg>
        <p class="gx-note" data-gx-exec-note></p>
      </section>

      <section class="gx-card gx-mem" aria-label="GPU memory ladder and tile movement">
        <div class="gx-card-head">
          <div>
            <h3 class="gx-card-title">2. Memory ladder &amp; tile movement</h3>
            <p class="gx-card-sub">Capacity, bandwidth &amp; approximate latency (*approx.)</p>
          </div>
          <div class="gx-badge gx-badge-amber" data-gx-mem-badge></div>
        </div>
        <svg class="gx-svg gx-svg-mem" viewBox="0 0 540 276" role="img" aria-label="GPU memory hierarchy ladder with animated tile traffic"></svg>
        <p class="gx-note" data-gx-mem-note></p>
      </section>

      <section class="gx-card gx-roof" aria-label="H100 SXM5 log-log roofline chart">
        <div class="gx-card-head">
          <div>
            <h3 class="gx-card-title">3. Roofline model (log-log BF16)</h3>
            <p class="gx-card-sub">Ridge ${tex(String.raw`I_{\text{ridge}}=\frac{989}{3.35}\approx 295\text{ FLOP/B}`)} · click any point</p>
          </div>
          <div class="gx-badge" data-gx-roof-badge></div>
        </div>
        <svg class="gx-svg gx-svg-roof" viewBox="0 0 540 288" role="img" aria-label="Log-log H100 SXM5 BF16 roofline chart with kernel presets"></svg>
        <div class="gx-roof-foot" data-gx-roof-foot></div>
        <div class="gx-roof-table" data-gx-roof-table role="group" aria-label="Kernel roofline comparison"></div>
      </section>

      <section class="gx-card gx-occ" aria-label="SM occupancy calculator">
        <div class="gx-card-head">
          <div>
            <h3 class="gx-card-title">4. SM occupancy calculator</h3>
            <p class="gx-card-sub">Max ${SPEC.maxWarpsPerSM} warps / ${SPEC.maxBlocksPerSM} blocks / 65,536 regs / 228 KB smem</p>
          </div>
          <div class="gx-badge gx-badge-mint" data-gx-occ-badge></div>
        </div>
        <div class="gx-occ-presets" role="group" aria-label="Occupancy presets">
          <button type="button" class="gx-chip-btn" data-gx-occ="256,64,48">256 thr · 64 reg · 48 KB</button>
          <button type="button" class="gx-chip-btn" data-gx-occ="256,32,48">Halve regs (32 reg)</button>
          <button type="button" class="gx-chip-btn" data-gx-occ="256,128,112">FlashAttn tile (25%)</button>
          <button type="button" class="gx-chip-btn" data-gx-occ="256,32,16">Full 100% occ</button>
        </div>
        <div class="gx-occ-sliders">
          <div class="gx-slider-group">
            <label class="gx-slider-label" for="gx-threads"><strong class="gx-lbl-title">Threads / block</strong><output class="gx-slider-out" data-gx-thr-out></output></label>
            <input id="gx-threads" class="gx-range" type="range" min="32" max="1024" step="32" value="${threadsPerBlock}">
          </div>
          <div class="gx-slider-group">
            <label class="gx-slider-label" for="gx-regs"><strong class="gx-lbl-title">Registers / thread</strong><output class="gx-slider-out" data-gx-reg-out></output></label>
            <input id="gx-regs" class="gx-range" type="range" min="16" max="255" step="1" value="${regsPerThread}">
          </div>
          <div class="gx-slider-group">
            <label class="gx-slider-label" for="gx-smem"><strong class="gx-lbl-title">Shared memory / block</strong><output class="gx-slider-out" data-gx-smem-out></output></label>
            <input id="gx-smem" class="gx-range" type="range" min="0" max="228" step="4" value="${smemKB}">
          </div>
        </div>
        <div class="gx-occ-bars" data-gx-occ-bars></div>
        <div class="gx-warp-strip" data-gx-warp-strip></div>
        <div class="gx-occ-callout" data-gx-occ-callout></div>
        <div class="gx-flash-note">
          <strong>Why FlashAttention trades occupancy:</strong> High occupancy is not always fastest. FlashAttention intentionally uses large shared-memory tiles and heavy register accumulation (often 25–50% occupancy) to maximize on-chip reuse and instruction-level parallelism (ILP), cutting slow HBM traffic far more than extra resident warps would help.
        </div>
      </section>
    </div>

    <div class="gx-footer">
      <div class="gx-deeplinks">
        <button type="button" class="btn small" data-gx-go="round/flash-attn">See it in FlashAttention ${icon('arrow', 15)}</button>
        <button type="button" class="btn small" data-gx-go="round/llm-serving">See it in LLM serving ${icon('arrow', 15)}</button>
      </div>
      <details class="gx-details">
        <summary class="gx-summary">How these H100 SXM5 equations &amp; limits work</summary>
        <div class="gx-details-body">
          <p><strong>Roofline:</strong> ${tex(String.raw`\text{Perf}(I)=\min\!\left(P_{\text{peak}},\; B_{\text{HBM}}\cdot I\right),\quad I_{\text{ridge}}=\frac{989\text{ TFLOP/s}}{3.35\text{ TB/s}}\approx 295\text{ FLOP/byte}`)}</p>
          <p><strong>8B BF16 decode:</strong> Weight size is ${tex(String.raw`8\times 10^9\times 2\text{ B}=16\text{ GB}`)}. At batch ${tex('B')}, ${tex(String.raw`I\approx B`)}; at ${tex('B=1')}, ${tex(String.raw`t_{\text{floor}}=16\text{ GB}/3.35\text{ TB/s}\approx 4.78\text{ ms}\;(\le 209\text{ tok/s})`)}.</p>
          <p><strong>GEMM ${tex('4096^3')} &amp; Prefill:</strong> ${tex(String.raw`2\cdot 4096^3\approx 1.374\times 10^{11}\text{ FLOP}`)} on ${tex('100.7\\text{ MB}')} gives ${tex(String.raw`I\approx 1{,}365`)} (${tex('\\ge 0.139\\text{ ms}')}). Prefill of 2,048 tokens on 8B BF16 does ${tex('32.8\\text{ TFLOP}')} (${tex('\\ge 33.1\\text{ ms}')}).</p>
          <p><strong>Attention (${tex('N=8192, d=128')}):</strong> Naive materializes ${tex('4Nd+4N^2')} BF16 elements = <strong>520 MiB/head</strong>; FlashAttention-2 tiling (${tex('B_r=128')}) streams ${tex('2Nd(1+N/B_r)')} elements = <strong>260 MiB/head</strong>.</p>
          <p><strong>Occupancy:</strong> ${tex(String.raw`\text{Blocks/SM}=\min\!\left(32,\;\lfloor 64/W_b\rfloor,\;\lfloor 65536/(32 W_b R)\rfloor,\;\lfloor 228/S_{\text{KB}}\rfloor\right)`)} where ${tex('W_b=\\lceil T_b/32\\rceil')}. Latencies (registers ~1, shared 20–30, L2 ~200, HBM 400–600+ cycles) are approximate.</p>
          <p>${link('https://resources.nvidia.com/en-us-tensor-core/nvidia-tensor-core-gpu-datasheet', 'NVIDIA H100 SXM5 Datasheet')} · ${link('https://docs.nvidia.com/cuda/hopper-tuning-guide/', 'Hopper Tuning Guide')}</p>
        </div>
      </details>
    </div>
  </section>`;

  function ceilingNote(d) {
    const drafts = d.check > 1 ? ` Rates assume every drafted token is accepted.` : '';
    if (!d.context) return `<b>Weights only.</b> The ridge sits at B ≈ ${Math.ceil(d.ridgeBatch)}. Real chats also read a cache. Pick a context length to see what that changes.${drafts}`;
    const room = `Beside the weights, one H100 has room for ${d.maxChats.toLocaleString('en-US')} such chat${d.maxChats === 1 ? '' : 's'}${d.fits ? '' : `, so B = ${d.batch} does not fit`}.`;
    if (d.ceiling < SPEC.ridge) return `<b>No batch size reaches the ridge.</b> Every new chat brings its own cache, so intensity levels off at ${fmtIntensity(d.ceiling)} FLOP/byte. ${room}${drafts}`;
    const b = Math.ceil(d.ridgeBatch);
    return `<b>The ridge moves to B ≈ ${b}.</b> ${room}${b > d.maxChats ? ' Memory runs out before compute does.' : ''}${drafts}`;
  }

  function renderKpis(k) {
    const isMem = k.bound === 'memory';
    const extra = k.id === 'decode'
      ? ` (≤ ~${Math.round(k.tokPerSec).toLocaleString('en-US')} tok/s)`
      : k.mib ? ` · ${k.mib} MiB/head` : '';
    sel('[data-gx-kpis]').innerHTML = `
      <div class="gx-kpi">
        <div class="gx-kpi-lbl">Arithmetic intensity</div>
        <strong class="gx-kpi-val">${fmtIntensity(k.intensity)} FLOP/B</strong>
        <div class="gx-kpi-sub">vs ≈ 295 ridge · ${fmtFlops(k.flops)} / ${fmtBytes(k.bytes)}</div>
      </div>
      <div class="gx-kpi ${isMem ? 'is-mem' : 'is-comp'}">
        <div class="gx-kpi-lbl">Limiting roof</div>
        <strong class="gx-kpi-val">${isMem ? 'Memory-bound' : 'Compute-bound'}</strong>
        <div class="gx-kpi-sub">${isMem ? 'HBM3 3.35 TB/s slope' : 'BF16 989 TFLOP/s ceiling'}</div>
      </div>
      <div class="gx-kpi">
        <div class="gx-kpi-lbl">Attainable BF16</div>
        <strong class="gx-kpi-val">${fmtTflops(k.attainableTflops)} TFLOP/s</strong>
        <div class="gx-kpi-sub">${k.utilizationPct.toFixed(1)}% of 989 TFLOP/s peak</div>
      </div>
      <div class="gx-kpi">
        <div class="gx-kpi-lbl">Ideal time floor</div>
        <strong class="gx-kpi-val">${fmtTime(k.timeFloorMs)}</strong>
        <div class="gx-kpi-sub">${esc(k.bound === 'memory' ? 'HBM transfer floor' : 'Tensor Core floor')}${esc(extra)}</div>
      </div>`;
  }

  function renderExecSvg(k, occ) {
    const isMem = k.bound === 'memory';
    const residentChip = occ.activeBlocks * SPEC.sms;
    sel('[data-gx-exec-badge]').textContent = `${occ.activeBlocks} blk/SM · ${occ.activeWarps}/64 warps`;

    const slots = 8;
    const phase = tick % slots;
    const warpsPerSP = Math.max(0, Math.floor(occ.activeWarps / 4));
    const remWarps = occ.activeWarps % 4;
    let svg = '';

    // Left: 132 SMs strip (12 cols x 11 rows = 132)
    svg += `<text x="12" y="19" fill="#181936" font-size="12" font-weight="750">132 SMs (H100 chip)</text>`;
    svg += `<text x="12" y="34" fill="#606580" font-size="10.5" font-weight="600">${residentChip.toLocaleString('en-US')} resident blocks</text>`;
    for (let i = 0; i < SPEC.sms; i++) {
      const col = i % 12, row = Math.floor(i / 12);
      const sx = 12 + col * 16.5, sy = 44 + row * 15;
      const waveHit = (i + tick * 5) % 11;
      let fill = '#d8d4fb';
      if (occ.activeBlocks === 0) fill = '#eaecf5';
      else if (isMem) fill = waveHit < 3 ? '#159481' : '#f5c26b';
      else fill = waveHit < 8 ? '#159481' : '#8565f2';
      const isZoom = i === 0;
      svg += `<rect x="${sx.toFixed(1)}" y="${sy}" width="13.5" height="12" rx="2.5" fill="${fill}"${isZoom ? ' stroke="#4623b6" stroke-width="2"' : ''}/>`;
    }
    // Connector from SM #0 to zoom panel
    svg += `<path d="M25.5 50 L226 50" fill="none" stroke="#6944eb" stroke-width="1.4" stroke-dasharray="3 3" opacity="0.65"/>`;
    // Legend at bottom-left (2 crisp non-overlapping rows)
    svg += `<rect x="12" y="220" width="10" height="10" rx="2" fill="#159481"/><text x="27" y="229" fill="#323854" font-size="10.5" font-weight="650">MMA issue</text>`;
    svg += `<rect x="108" y="220" width="10" height="10" rx="2" fill="#f5c26b"/><text x="123" y="229" fill="#323854" font-size="10.5" font-weight="650">HBM stall</text>`;
    svg += `<rect x="12" y="242" width="10" height="10" rx="2" fill="#8565f2"/><text x="27" y="251" fill="#323854" font-size="10.5" font-weight="650">SRAM / ALU</text>`;
    svg += `<rect x="108" y="242" width="10" height="10" rx="2" fill="#d8d4fb" stroke="#4623b6" stroke-width="1.5"/><text x="123" y="251" fill="#4623b6" font-size="10.5" font-weight="700">SM #0 zoom</text>`;

    // Right: Zoomed SM #0 with 4 sub-partitions / warp schedulers
    svg += `<rect x="226" y="8" width="304" height="260" rx="12" fill="#f8f9ff" stroke="#d5d9ee" stroke-width="1.3"/>`;
    svg += `<text x="238" y="27" fill="#181936" font-size="12" font-weight="750">Zoom: SM #0 (4 sub-partitions)</text>`;
    svg += `<text x="518" y="27" fill="#5938d0" font-size="11" font-weight="750" text-anchor="end">${occ.occupancyPct.toFixed(0)}% occ</text>`;
    svg += `<text x="238" y="44" fill="#5c627e" font-size="10.5" font-weight="600">Block ${occ.threads} thr (${occ.warpsPerBlock} warps × 32) · ${occ.activeBlocks} blk active</text>`;

    // Cycle cursor highlight column
    const cursorX = 304 + phase * 26.5;
    svg += `<rect x="${(cursorX - 2).toFixed(1)}" y="54" width="27" height="184" rx="5" fill="#6944eb" opacity="0.1"/>`;

    let issuingNow = 0;
    for (let sp = 0; sp < 4; sp++) {
      const spY = 58 + sp * 45;
      const spWarps = warpsPerSP + (sp < remWarps ? 1 : 0);
      svg += `<text x="238" y="${spY + 15}" fill="#4a31b4" font-size="11" font-weight="750">SP ${sp}</text>`;
      svg += `<text x="238" y="${spY + 30}" fill="#606580" font-size="9.5" font-weight="600">${spWarps} warps</text>`;
      for (let sl = 0; sl < slots; sl++) {
        const sx = 304 + sl * 26.5;
        let state = 'idle', label = '';
        if (spWarps > 0) {
          const hash = (sl + sp * 3 + (k.id.length)) % 8;
          if (isMem) {
            // Memory-bound kernels issue sparsely, stall heavily on HBM
            const computeRatio = k.intensity < 2 ? 1 : k.intensity < 80 ? 3 : 5;
            if (hash < computeRatio && spWarps >= 2) { state = 'mma'; label = 'W' + (hash % Math.min(spWarps, 8)); }
            else if (hash === computeRatio) { state = 'alu'; label = 'W' + (sl % Math.min(spWarps, 8)); }
            else { state = 'stall'; label = 'S'; }
          } else {
            // Compute-bound: hide latency unless warp count per SP is tiny (<2)
            if (spWarps === 1 && hash % 3 === 0) { state = 'stall'; label = 'S'; }
            else if (hash === 7) { state = 'alu'; label = 'W' + ((sl + sp) % Math.min(spWarps, 8)); }
            else { state = 'mma'; label = 'W' + ((sl + sp) % Math.min(spWarps, 8)); }
          }
        }
        if (sl === phase && (state === 'mma' || state === 'alu')) issuingNow++;
        const fillMap = { mma: '#159481', alu: '#6944eb', stall: '#f7d288', idle: '#e6e8f3' };
        const txtMap = { mma: '#ffffff', alu: '#ffffff', stall: '#734505', idle: '#8c92ab' };
        const activeBorder = sl === phase ? ' stroke="#181936" stroke-width="1.5"' : '';
        svg += `<rect x="${sx.toFixed(1)}" y="${spY + 5}" width="23" height="26" rx="4.5" fill="${fillMap[state]}"${activeBorder}/>`;
        if (label) {
          svg += `<text x="${(sx + 11.5).toFixed(1)}" y="${spY + 21.5}" fill="${txtMap[state]}" font-size="9.5" font-weight="750" text-anchor="middle">${label}</text>`;
        }
      }
    }
    svg += `<text x="238" y="256" fill="#505672" font-size="10.5" font-weight="650">Cycle ${tick} · ${issuingNow}/4 schedulers issuing</text>`;
    const hideText = occ.activeWarps === 0 ? '0 warps fit!'
      : isMem ? 'HBM-stalled'
      : occ.activeWarps < 8 ? 'Low-warp bubble' : 'Latency hidden';
    const hideCol = isMem || occ.activeWarps < 8 ? '#b86207' : '#0f7a68';
    svg += `<text x="518" y="256" fill="${hideCol}" font-size="10.5" font-weight="750" text-anchor="end">${hideText}</text>`;
    sel('.gx-svg-exec').innerHTML = svg;

    sel('[data-gx-exec-note]').textContent = k.utilizationPct >= 95
      ? `Near or above the ~295 FLOP/byte ridge (${k.utilizationPct.toFixed(1)}% peak) — ${occ.activeWarps} resident warps across 4 sub-partitions hide memory latency by switching in 1 cycle.`
      : `Warps execute a brief burst then stall on ~400–600 cycle HBM3 fetches because ${k.shortName} sits below the ridge at ${fmtIntensity(k.intensity)} FLOP/byte.`;
  }

  function renderMemSvg(k) {
    sel('[data-gx-mem-badge]').textContent = k.sramLoop ? 'High SRAM reuse' : k.bounceHbm ? 'HBM round-trip' : 'HBM streaming';
    let svg = '';
    const tierY = i => 10 + i * 43;
    const midY = i => tierY(i) + 18;
    const activeSet = new Set(k.activeTiers);

    MEMORY_TIERS.forEach((tier, i) => {
      const y = tierY(i);
      const on = activeSet.has(tier.id);
      const op = on ? 1 : 0.48;
      svg += `<g opacity="${op}">`;
      svg += `<rect x="10" y="${y}" width="320" height="36" rx="8" fill="${tier.bg}" stroke="${on ? tier.color : '#d9dcee'}" stroke-width="${on ? 1.5 : 1}"/>`;
      svg += `<rect x="10" y="${y}" width="5" height="36" rx="2.5" fill="${tier.color}"/>`;
      svg += `<text x="23" y="${y + 15}" fill="#181936" font-size="11.5" font-weight="750">${esc(tier.name)} · ${esc(tier.capacity)}</text>`;
      svg += `<text x="23" y="${y + 29}" fill="#535a77" font-size="10" font-weight="600">${esc(tier.detail)}</text>`;
      svg += `<text x="322" y="${y + 22}" fill="${tier.color}" font-size="10.5" font-weight="750" text-anchor="end">${esc(tier.latency)}</text>`;
      svg += `</g>`;
    });

    // Right tile shuttle channel
    const busX = 366;
    svg += `<rect x="342" y="10" width="188" height="251" rx="10" fill="#f8f9ff" stroke="#d8dcef" stroke-width="1.2"/>`;
    svg += `<line x1="${busX}" y1="${midY(0)}" x2="${busX}" y2="${midY(5)}" stroke="#d8dcee" stroke-width="3" stroke-linecap="round"/>`;

    // Active bus segment from HBM (3) up to Registers (0)
    const busColor = k.bound === 'memory' ? '#e59419' : '#159481';
    svg += `<line x1="${busX}" y1="${midY(0)}" x2="${busX}" y2="${midY(3)}" stroke="${busColor}" stroke-width="4" stroke-linecap="round" opacity="0.85"/>`;

    // Animated tiles moving along bus
    const p0 = (tick % 6) / 6;
    const p1 = ((tick + 3) % 6) / 6;
    const drawTile = (yPos, col) => {
      svg += `<rect x="${busX - 9}" y="${(yPos - 6).toFixed(1)}" width="18" height="12" rx="3" fill="${col}" stroke="#ffffff" stroke-width="1.4"/>`;
    };
    // Upward load tile (HBM -> Regs)
    drawTile(midY(3) - (midY(3) - midY(0)) * p0, '#e59419');
    if (k.sramLoop) {
      // Hot SRAM <-> Register reuse loop arc
      svg += `<path d="M376 ${midY(1)} C396 ${midY(1)} 396 ${midY(0)} 376 ${midY(0)}" fill="none" stroke="#6944eb" stroke-width="2.6" stroke-dasharray="4 2"/>`;
      drawTile(midY(1) - (midY(1) - midY(0)) * p1, '#6944eb');
    } else if (k.bounceHbm) {
      // Naive attention round-trips S and P back down to HBM
      svg += `<path d="M376 ${midY(1)} C394 ${midY(1) + 28} 394 ${midY(3) - 28} 376 ${midY(3)}" fill="none" stroke="#e45387" stroke-width="2.4" stroke-dasharray="4 3"/>`;
      drawTile(midY(1) + (midY(3) - midY(1)) * p1, '#e45387');
    } else {
      // Streaming output writeback
      drawTile(midY(0) + (midY(3) - midY(0)) * p1, '#e45387');
    }

    // Tier nodes on spine
    for (let i = 0; i < 6; i++) {
      const on = activeSet.has(MEMORY_TIERS[i].id);
      svg += `<circle cx="${busX}" cy="${midY(i)}" r="${on ? 5 : 3.5}" fill="${on ? MEMORY_TIERS[i].color : '#c7cce0'}" stroke="#ffffff" stroke-width="1.5"/>`;
    }

    // Clean non-overlapping flow notes aligned to individual tier rows
    const noteMap = k.flowNotes || {};
    const tierOrder = ['regs', 'smem', 'l2', 'hbm'];
    tierOrder.forEach((tid, idx) => {
      const msg = noteMap[tid];
      if (!msg) return;
      const tier = MEMORY_TIERS[idx];
      svg += `<text x="394" y="${midY(idx) + 4}" fill="${tier.color}" font-size="10.5" font-weight="750">${esc(msg)}</text>`;
    });

    // Multi-GPU / Host interconnect note at bottom-right (rows 4-5)
    svg += `<text x="394" y="${midY(4) + 4}" fill="#7c5070" font-size="10" font-weight="650">TP / AllReduce link</text>`;
    svg += `<text x="394" y="${midY(5) + 4}" fill="#606580" font-size="10" font-weight="650">Host ↔ HBM offload</text>`;

    sel('.gx-svg-mem').innerHTML = svg;
    sel('[data-gx-mem-note]').textContent = k.explain;
  }

  function renderRoofSvg(k) {
    const isMem = k.bound === 'memory';
    const badge = sel('[data-gx-roof-badge]');
    badge.textContent = isMem ? 'Memory-bound' : 'Compute-bound';
    badge.className = 'gx-badge ' + (isMem ? 'gx-badge-rose' : 'gx-badge-mint');

    const x0 = 60, x1 = 516, y0 = 28, y1 = 236;
    const minX = Math.log10(0.25), maxX = Math.log10(4096);
    const minY = Math.log10(1), maxY = Math.log10(2000);
    const px = v => x0 + ((Math.log10(Math.max(0.25, v)) - minX) / (maxX - minX)) * (x1 - x0);
    const py = v => y1 - ((Math.log10(Math.max(1, v)) - minY) / (maxY - minY)) * (y1 - y0);

    const xRidge = px(SPEC.ridge), yPeak = py(SPEC.bf16Tflops);
    const xStart = px(0.25), yStart = py(0.25 * SPEC.hbmTBps);
    const xLeftRoof = px(1 / SPEC.hbmTBps); // where perf hits y=1 TFLOP/s

    let svg = '';
    // Subtle shaded regimes under the roofline
    svg += `<path d="M${xLeftRoof.toFixed(1)} ${y1} L${xRidge.toFixed(1)} ${yPeak.toFixed(1)} L${xRidge.toFixed(1)} ${y1} Z" fill="#e59419" opacity="0.09"/>`;
    svg += `<rect x="${xRidge.toFixed(1)}" y="${yPeak.toFixed(1)}" width="${(x1 - xRidge).toFixed(1)}" height="${(y1 - yPeak).toFixed(1)}" fill="#159481" opacity="0.08"/>`;

    // Grid lines & ticks
    for (const yv of [1, 10, 100, 989]) {
      const yy = py(yv);
      svg += `<line x1="${x0}" y1="${yy.toFixed(1)}" x2="${x1}" y2="${yy.toFixed(1)}" stroke="${yv === 989 ? '#bce5dc' : '#e4e7f4'}" stroke-dasharray="${yv === 989 ? '4 3' : ''}"/>`;
      svg += `<text x="${x0 - 8}" y="${(yy + 4).toFixed(1)}" fill="#575e7a" font-size="10.5" font-weight="650" text-anchor="end">${yv}</text>`;
    }
    const xTicks = [[0.5, '0.5'], [1, '1'], [10, '10'], [100, '100'], [1000, '1k'], [4096, '4k']];
    for (const [xv, lbl] of xTicks) {
      const xx = px(xv);
      svg += `<line x1="${xx.toFixed(1)}" y1="${y0}" x2="${xx.toFixed(1)}" y2="${y1}" stroke="#eceef8"/>`;
      svg += `<text x="${xx.toFixed(1)}" y="${y1 + 17}" fill="#575e7a" font-size="10.5" font-weight="650" text-anchor="middle">${lbl}</text>`;
    }
    // Axes border
    svg += `<path d="M${x0} ${y0} V${y1} H${x1}" fill="none" stroke="#b9c0dc" stroke-width="1.4"/>`;
    svg += `<text x="10" y="18" fill="#464d6a" font-size="11" font-weight="750">TFLOP/s</text>`;
    svg += `<text x="${((x0 + x1) / 2).toFixed(1)}" y="276" fill="#464d6a" font-size="11" font-weight="700" text-anchor="middle">Arithmetic intensity (FLOP / byte, log scale)</text>`;

    // Ridge vertical marker (label placed cleanly left of ridge line)
    svg += `<line x1="${xRidge.toFixed(1)}" y1="${y0}" x2="${xRidge.toFixed(1)}" y2="${y1}" stroke="#6944eb" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    svg += `<text x="${(xRidge - 6).toFixed(1)}" y="19" fill="#5b38d4" font-size="11" font-weight="750" text-anchor="end">Ridge ≈ 295 FLOP/B</text>`;
    svg += `<text x="${x1}" y="19" fill="#0f7c6a" font-size="11" font-weight="750" text-anchor="end">989 TFLOP/s</text>`;
    svg += `<text x="72" y="47" fill="#a86407" font-size="11" font-weight="750">HBM3 · 3.35 TB/s</text>`;

    // Bold roofline curve
    svg += `<path d="M${xLeftRoof.toFixed(1)} ${y1} L${xRidge.toFixed(1)} ${yPeak.toFixed(1)} L${x1} ${yPeak.toFixed(1)}" fill="none" stroke="#181936" stroke-width="2.8" stroke-linejoin="round"/>`;
    svg += `<circle cx="${xRidge.toFixed(1)}" cy="${yPeak.toFixed(1)}" r="4" fill="#6944eb" stroke="#ffffff" stroke-width="1.5"/>`;

    // Decode B=1..512 highlight trail when decode is selected
    if (activeKernel === 'decode') {
      // Everything batching can reach at this context, from one chat to 512.
      const lo = M.kernel('decode', { ...opts(), batch: 1 }), hi = M.kernel('decode', { ...opts(), batch: 512 });
      const mid = lo.bound !== hi.bound ? `L${xRidge.toFixed(1)} ${yPeak.toFixed(1)} ` : '';
      svg += `<path d="M${px(lo.intensity).toFixed(1)} ${py(lo.attainableTflops).toFixed(1)} ${mid}L${px(hi.intensity).toFixed(1)} ${py(hi.attainableTflops).toFixed(1)}" fill="none" stroke="#6944eb" stroke-width="4.5" opacity="0.32" stroke-linecap="round"/>`;
      if (k.ceiling < SPEC.ridge) {
        const xc = px(k.ceiling);
        svg += `<line x1="${xc.toFixed(1)}" y1="${py(k.ceiling * SPEC.hbmTBps).toFixed(1)}" x2="${xc.toFixed(1)}" y2="${y1}" stroke="#c22f62" stroke-width="2"/>`;
        svg += `<text x="${(xc - 6).toFixed(1)}" y="${y1 - 6}" fill="#b32556" font-size="11" font-weight="750" text-anchor="end">Batching stops at ${fmtIntensity(k.ceiling)}</text>`;
      }
    }

    // Naive -> FlashAttention arrow when either attention preset is active
    if (activeKernel === 'attn-naive' || activeKernel === 'attn-flash') {
      const kn = M.kernel('attn-naive'), kf = M.kernel('attn-flash');
      svg += `<line x1="${px(kn.intensity).toFixed(1)}" y1="${py(kn.attainableTflops).toFixed(1)}" x2="${px(kf.intensity).toFixed(1)}" y2="${py(kf.attainableTflops).toFixed(1)}" stroke="#159481" stroke-width="3" stroke-dasharray="3 2"/>`;
    }

    // Static preset leader labels (guaranteed non-overlapping coordinates)
    const staticAnchors = {
      'rmsnorm':    { lx: 68,  ly: 174, a: 'start', lbl: 'RMSNorm' },
      'attn-naive': { lx: 326, ly: 118, a: 'start', lbl: 'Naive Attn' },
      'attn-flash': { lx: 294, ly: 64,  a: 'end',   lbl: 'FlashAttn' },
      'gemm':       { lx: 438, ly: 76,  a: 'end',   lbl: 'GEMM' },
      'prefill':    { lx: 484, ly: 98,  a: 'middle', lbl: 'Prefill' }
    };

    PRESET_IDS.forEach(id => {
      const kp = M.kernel(id, opts());
      const cx = px(kp.intensity), cy = py(kp.attainableTflops);
      const selected = id === activeKernel;
      const dotCol = selected ? '#6944eb' : (kp.bound === 'memory' ? '#e59419' : '#159481');

      if (staticAnchors[id]) {
        const { lx, ly, a, lbl } = staticAnchors[id];
        svg += `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${lx}" y2="${ly - 4}" stroke="#b6bdd6" stroke-width="1"/>`;
        svg += `<text x="${lx}" y="${ly}" fill="${selected ? '#4f2ebf' : '#4a516c'}" font-size="10.5" font-weight="${selected ? 800 : 650}" text-anchor="${a}">${lbl}</text>`;
      }
      if (selected) {
        // Drop lines to axes
        svg += `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${y1}" stroke="#6944eb" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>`;
        svg += `<line x1="${x0}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#6944eb" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>`;
        svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10.5" fill="#6944eb" opacity="0.18"/>`;
      }
      svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${selected ? 6.2 : 4.6}" fill="${dotCol}" stroke="#ffffff" stroke-width="1.8" data-gx-dot="${id}" style="cursor:pointer"/>`;
    });

    // Dedicated active-kernel callout box in guaranteed open lower-right area
    const boxCol = isMem ? '#e59419' : '#159481';
    svg += `<rect x="292" y="144" width="216" height="78" rx="9" fill="#ffffff" stroke="${boxCol}" stroke-width="1.5"/>`;
    svg += `<text x="304" y="164" fill="#181936" font-size="11.5" font-weight="800">${esc(k.name)}</text>`;
    svg += `<text x="304" y="184" fill="#4f2ebf" font-size="11" font-weight="700">I = ${fmtIntensity(k.intensity)} FLOP/B · ${fmtTflops(k.attainableTflops)} TFLOP/s</text>`;
    svg += `<text x="304" y="204" fill="${isMem ? '#a85f06' : '#0f7a68'}" font-size="10.5" font-weight="700">${isMem ? 'Memory-bound' : 'Compute-bound'} · ${fmtTime(k.timeFloorMs)} floor</text>`;

    sel('.gx-svg-roof').innerHTML = svg;
    sel('[data-gx-roof-foot]').innerHTML = `${tex(String.raw`\text{Perf}=\min(989,\;3.35\times ${fmtIntensity(k.intensity)})=${fmtTflops(k.attainableTflops)}\text{ TFLOP/s}`)}`;

    sel('[data-gx-roof-table]').innerHTML = `<div class="gx-rt-head"><b class="gx-rt-c0">Kernel</b><b class="gx-rt-c1">Intensity</b><b class="gx-rt-c2">Roof</b><b class="gx-rt-c3">Floor</b></div>` +
      PRESET_IDS.map(id => {
        const kp = M.kernel(id, opts());
        const on = id === activeKernel;
        const roofTag = id === 'decode' && decodeBatch === 295 && !context && check === 1 ? 'Ridge' : kp.bound === 'memory' ? 'Memory' : 'Compute';
        const roofCls = roofTag === 'Compute' ? 'is-comp' : roofTag === 'Ridge' ? 'is-ridge' : 'is-mem';
        return `<button type="button" class="gx-rt-row${on ? ' is-active' : ''}" data-gx-row="${id}" aria-pressed="${on}">` +
          `<strong class="gx-rt-c0">${esc(kp.shortName)}</strong>` +
          `<em class="gx-rt-c1">${fmtIntensity(kp.intensity)} F/B</em>` +
          `<em class="gx-rt-c2 ${roofCls}">${roofTag}</em>` +
          `<em class="gx-rt-c3">${fmtTime(kp.timeFloorMs)}</em></button>`;
      }).join('');
  }

  function renderOccupancy(occ) {
    sel('[data-gx-occ-badge]').textContent = `${occ.occupancyPct.toFixed(1).replace(/\.0$/, '')}% · ${occ.activeWarps}/64 warps`;
    sel('[data-gx-thr-out]').textContent = `${occ.threads} thr (${occ.warpsPerBlock} warp${occ.warpsPerBlock > 1 ? 's' : ''})`;
    sel('[data-gx-reg-out]').textContent = `${occ.regs} regs/thr (${occ.regsPerBlock.toLocaleString('en-US')}/blk)`;
    sel('[data-gx-smem-out]').textContent = `${occ.smem} KB / 228 KB`;

    const maxScale = 32;
    sel('[data-gx-occ-bars]').innerHTML = occ.limits.map(item => {
      const isLim = item.cap === occ.activeBlocks;
      const pct = Math.min(100, (item.cap / maxScale) * 100);
      return `<div class="gx-obar ${isLim ? 'is-lim' : ''}">
        <div class="gx-obar-head"><strong class="gx-obar-lbl">${esc(item.label)}</strong><em class="gx-obar-val">${item.cap} blk/SM${isLim ? ' · LIMITER' : ''}</em></div>
        <div class="gx-obar-track"><i class="gx-obar-fill" style="width:${pct}%"></i></div>
      </div>`;
    }).join('');

    // 64-warp occupancy strip (4 rows × 16 warps = 64 warps/SM)
    let cells = '';
    for (let w = 0; w < SPEC.maxWarpsPerSM; w++) {
      cells += `<i class="gx-wcell ${w < occ.activeWarps ? 'is-on' : ''}"></i>`;
    }
    sel('[data-gx-warp-strip]').innerHTML = `<div class="gx-warp-head"><strong>Active warps / SM</strong><em>${occ.activeWarps} of 64 (${occ.activeThreads.toLocaleString('en-US')} / 2,048 threads)</em></div><div class="gx-warp-grid" aria-hidden="true">${cells}</div>`;

    sel('[data-gx-occ-callout]').innerHTML = `<strong>${occ.activeBlocks} block${occ.activeBlocks === 1 ? '' : 's'}/SM → ${occ.activeWarps}/64 warps (${occ.occupancyPct.toFixed(1).replace(/\.0$/, '')}% occupancy)</strong> · Limited by <strong class="gx-lim-name">${esc(occ.limiterText)}</strong>.${occ.threads === 256 && occ.regs === 32 && occ.smem === 48 ? ' Halving registers from 64 to 32 did not raise occupancy because 48 KB shared memory still caps the SM at ⌊228/48⌋ = 4 blocks!' : ''}`;
  }

  function paint() {
    const k = M.kernel(activeKernel, opts());
    const occ = M.occupancy(threadsPerBlock, regsPerThread, smemKB);

    all('[data-gx-kernel]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.gxKernel === activeKernel)));
    sel('[data-gx-batch-wrap]').hidden = activeKernel !== 'decode';
    sel('#gx-batch').value = String(decodeBatch);
    sel('[data-gx-batch-out]').textContent = `B = ${decodeBatch} (${decodeBatch === 295 && !context && check === 1 ? 'at ~295.2 ridge' : M.kernel('decode', opts()).bound === 'memory' ? 'below ridge' : 'above ridge'})`;
    all('[data-gx-context]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.gxContext === context)));
    all('[data-gx-check]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.gxCheck === check)));
    sel('[data-gx-ceiling]').innerHTML = ceilingNote(M.kernel('decode', opts()));
    sel('#gx-threads').value = String(threadsPerBlock);
    sel('#gx-regs').value = String(regsPerThread);
    sel('#gx-smem').value = String(smemKB);
    sel('[data-gx-cycle]').textContent = `Cycle ${tick}`;

    renderKpis(k);
    renderExecSvg(k, occ);
    renderMemSvg(k);
    renderRoofSvg(k);
    renderOccupancy(occ);
  }

  function playLabel() {
    sel('[data-gx-play]').innerHTML = timer ? `${icon('pause', 15)} Pause` : `${icon('play', 15)} Play`;
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    playLabel();
  }
  function start() {
    if (timer) return stop();
    if (quiet()) {
      tick = (tick + 1) % 64;
      paint();
      return;
    }
    timer = setInterval(() => {
      if (!host.isConnected || document.hidden || host.hidden) return stop();
      tick = (tick + 1) % 64;
      paint();
    }, 850);
    playLabel();
  }

  // Event wiring
  sel('[data-gx-play]').onclick = () => start();
  sel('[data-gx-step]').onclick = () => { stop(); tick = (tick + 1) % 64; paint(); };
  sel('[data-gx-reset]').onclick = () => {
    stop();
    activeKernel = 'decode';
    decodeBatch = 1;
    context = 0;
    check = 1;
    threadsPerBlock = 256;
    regsPerThread = 64;
    smemKB = 48;
    tick = 0;
    paint();
  };
  all('[data-gx-kernel]').forEach(btn => {
    btn.onclick = () => { activeKernel = btn.dataset.gxKernel; paint(); };
  });
  sel('#gx-batch').oninput = e => { decodeBatch = +e.target.value; paint(); };
  all('[data-gx-context]').forEach(btn => { btn.onclick = () => { context = +btn.dataset.gxContext; paint(); }; });
  all('[data-gx-check]').forEach(btn => { btn.onclick = () => { check = +btn.dataset.gxCheck; paint(); }; });
  all('[data-gx-set-batch]').forEach(btn => {
    btn.onclick = () => { activeKernel = 'decode'; decodeBatch = +btn.dataset.gxSetBatch; paint(); };
  });
  sel('#gx-threads').oninput = e => { threadsPerBlock = +e.target.value; paint(); };
  sel('#gx-regs').oninput = e => { regsPerThread = +e.target.value; paint(); };
  sel('#gx-smem').oninput = e => { smemKB = +e.target.value; paint(); };
  all('[data-gx-occ]').forEach(btn => {
    btn.onclick = () => {
      const [tr, rg, sm] = btn.dataset.gxOcc.split(',').map(Number);
      threadsPerBlock = tr; regsPerThread = rg; smemKB = sm;
      paint();
    };
  });
  sel('.gx-svg-roof').addEventListener('click', e => {
    const dot = e.target.closest('[data-gx-dot]');
    if (!dot) return;
    activeKernel = dot.dataset.gxDot;
    paint();
  });
  sel('[data-gx-roof-table]').addEventListener('click', e => {
    const row = e.target.closest('[data-gx-row]');
    if (!row) return;
    activeKernel = row.dataset.gxRow;
    paint();
  });
  all('[data-gx-go]').forEach(btn => {
    btn.onclick = () => { stop(); go(btn.dataset.gxGo); };
  });

  const onHidden = () => { if (document.hidden) stop(); };
  document.addEventListener('visibilitychange', onHidden);
  cleanups.push(() => { stop(); document.removeEventListener('visibilitychange', onHidden); });

  paint();
  playLabel();
}
