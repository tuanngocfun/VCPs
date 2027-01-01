# Original Leash comparison with C, Rust and Lua

This archive covers the compiler before the January performance update. See [the first update](../fast/) for the stream locking control and [the second update](../simd/) for compact arrays, SIMD and matched-width trials.

**[Download the original interactive results](https://github.com/tuanngocfun/VCPs/raw/67387c70377297315be22d36bddcb1fe8f809fcd/leash/benchmarks.html)** · [Full methods and rerun instructions](../../bench/) · [Technical report](../../report/leash.pdf#page=15)

Open the downloaded HTML in a browser. Select a machine, a comparison language and a row for the individual rounds. For a quick text view, [local log](local/log.txt) and [hosted log](hosted/log.txt) each list every case with four medians, matched output size and the Leash work count.

| Evidence | Local Xeon Silver 4316 | Hosted Xeon 6975P-C |
|---|---|---|
| Execution | [Slurm 5367](local/slurm.txt) · [Input file checksums](local/inputs.sha256) | [Actions 53060682194](https://github.com/tuanngocfun/VCPs/actions/runs/53060682194) |
| 720 launches per machine | [Local trials](local/trials.csv) | [Hosted trials](hosted/trials.csv) |
| 150 native builds and 50 Lua syntax checks | [Local builds](local/builds.csv) | [Hosted builds](hosted/builds.csv) |
| Inputs, outputs, edge cases, work bounds, tools | [Local manifest](local/bench.json) | [Hosted manifest](hosted/bench.json) |

[Source at measurement](https://github.com/tuanngocfun/VCPs/tree/f3dd50ba99882d9e18c93a643b0b31812592c2ee/leash/bench) · [All 160 case summaries](metrics.csv) · [All 80 build summaries](build-metrics.csv) · [Omit one program at a time](sensitivity.csv)

## Is Leash faster?

Here a win requires a median at least 5% lower and a faster time in at least seven of eight matched rounds. Counts refer to 20 workloads. The last column divides Leash elapsed time by the peer's time. It gives all ten programs equal weight by taking geometric means within each program first. Smaller is better for Leash.

| Host | Peer | Leash faster | Unclear | Peer faster | Time ratio |
|---|---|---:|---:|---:|---:|
| Local | C | 0 | 3 | 17 | 2.699 |
| Local | Rust | 1 | 3 | 16 | 2.336 |
| Local | Lua | 20 | 0 | 0 | 0.115 |
| Hosted | C | 0 | 4 | 16 | 2.756 |
| Hosted | Rust | 1 | 4 | 15 | 2.117 |
| Hosted | Lua | 20 | 0 | 0 | 0.126 |

- **Startup and throughput.** The one clear win over Rust on each host was counting words in 1 KiB. At 8 MiB Rust took 31.56 ms locally against 100.99 ms for Leash. Leash calls buffered stdio byte by byte. Rust reads blocks.
- **Training and prediction.** Training a centroid classifier on 60,000 MNIST images and testing 10,000 took 411.11 ms locally in Leash, 80.70 in C, 73.10 in Rust and 2,562.76 in Lua. The separate 160-template prediction task processed about 6,600 queries/s in Leash locally and 10,517 on the hosted machine.
- **Memory.** Median process peak RSS was lower for Leash than for Rust and Lua on every input on both machines. Local Leash matched C on 14 cases and used less on six. Hosted Leash used more than C for the stencil. Allocation choices, shared libraries, I/O buffers and OS accounting affect the result.
- **Build cost.** The local median across the ten per-program build medians was 235 ms for Leash, 82 ms for C and 484 ms for Rust. The Lua syntax check took 1.29 ms. Interpreter startup and source loading are in Lua's runtime samples. Unstripped Rust binaries include linked standard-library code. Script sizes exclude the Lua interpreter.
- **Predictable work.** The compiler derived bounds for matrix multiplication, smoothing, dependent reads and both digit programs. The three EOF loops, doubling sort loop and recursive Fibonacci remain outside its analysis. A work budget cannot predict elapsed time. For the same 26,217,484 Leash ticks, traversing a large cycle in global random order took 3.87× the blocked time locally and 5.94× on the hosted machine.

## Trace an actual result

Filter [local trials](local/trials.csv) for `centroid/train-test` and `leash`. Round 0 is the warmup. Rounds 1–8 took **398.364, 398.032, 471.847, 477.007, 414.252, 407.974, 403.094 and 476.122 ms** rounded. The average of the middle two sorted times gives a 411.113 ms median. Each checked output contains the [same 17,840 bytes](../native/ubuntu-local/raw.u8). The prediction-only task uses the first 1,000 labels after the 125,440 template bytes in [the larger model file](../scale/models/k16.u8).

Both hosts checked all 1,280 measured launches and 160 warmups against the full reference output. All 256 separate edge checks matched expected stdout and exit status. Each CSV row records its output length and digest, elapsed nanoseconds, user and system microseconds, peak KiB, page faults and context switches. Round and position identify the launch. A rerun keeps one reference file for each workload. The archive avoids duplicating identical binary data for every launch.

These are two single-CPU Linux runs using GCC 13.3, Rust 1.75 and PUC Lua 5.4.6. They measure these whole programs under their normal runtime checks. Program structure, integer checks, buffering and compiler choices differ. This experiment does not identify the cost of any one of them.
