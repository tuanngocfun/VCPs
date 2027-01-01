# How much time does compact storage save?

[Download the interactive results](https://github.com/tuanngocfun/VCPs/raw/refs/heads/research/leash-checked-plans/leash/benchmarks.html) · [Technical report, pp. 20–21](../../report/leash.pdf#page=20) · [First update](../fast/) · [Original suite](../bench/)

Recompiling the same ten programs gave a **1.304× speedup locally and 1.274× on GitHub Actions**. Both versions produced identical outputs and charged the same ticks on all 20 inputs. Leash still took **15.1% longer than Rust locally and 16.4% longer on the hosted CPU**. The target was at most 10% longer.

The measurements compare [the preceding compiler](https://github.com/tuanngocfun/VCPs/commit/8e23e3c5e5e8e244afd5846fa4b225065b59606a) with [the compact array and SIMD compiler](https://github.com/tuanngocfun/VCPs/commit/f742196a57c1778255046db11e4c7569b3451fcc). Each host ran its own paired comparison. The hosted CPU differs from the one in the first update. Multiplying speedups across studies would mix different experiments.

## Where are the runs and outputs?

Each row in a runtime CSV records a fresh process, its launch position, elapsed nanoseconds, CPU time, memory, exit code, stdout length and SHA-256. Round zero is the excluded warmup. The drivers checked every output byte against a reference. The manifests retain the expected digests. To recover actual output files, use the [fixture and rerun instructions](../../bench/#reproduce-a-run). The HTML opens offline and expands each workload into individual times.

| Evidence per host | Local Ubuntu · Xeon Silver 4316 | Hosted Ubuntu · Xeon Platinum 8573C |
|---|---|---|
| Execution | [Slurm 5378](local/slurm.txt) · [source hashes](local/inputs.sha256) · [tests](local/tests.txt) | [Actions 53065956743](https://github.com/tuanngocfun/VCPs/actions/runs/53065956743) |
| Previous vs new compiler, 360 launches | [Rounds](local/paired/trials.csv) · [summary](local/paired/log.txt) · [ticks and edge checks](local/paired/paired.json) | [Rounds](hosted/paired/trials.csv) · [summary](hosted/paired/log.txt) · [ticks and edge checks](hosted/paired/paired.json) |
| Four optimization settings, 144 launches | [Rounds](local/controls/trials.csv) · [summary](local/controls/log.txt) · [build details](local/controls/ablation.json) | [Rounds](hosted/controls/trials.csv) · [summary](hosted/controls/log.txt) · [build details](hosted/controls/ablation.json) |
| Four languages, 720 launches | [Rounds](local/trials.csv) · [summary](local/log.txt) · [manifest](local/bench.json) | [Rounds](hosted/trials.csv) · [summary](hosted/log.txt) · [manifest](hosted/bench.json) |
| Clean builds or Lua syntax checks, 200 launches | [Builds](local/builds.csv) | [Builds](hosted/builds.csv) |
| Stream locking control, 54 launches | [Rounds](local/paired/io.csv) | [Rounds](hosted/paired/io.csv) |

## Which programs improved?

Median elapsed milliseconds include startup, file I/O, computation and exit. The two compilers alternate order over eight measured rounds on one logical CPU. A clear gain requires a median at least 5% lower and at least seven round wins. The [full table](speedups.csv) includes the inconclusive cases. A speedup divides previous time by new time. The suite takes the geometric mean across variants of a program and then across the ten programs.

| Input | Local previous → new | Speedup | Hosted previous → new | Speedup |
|---|---:|---:|---:|---:|
| Dense matrix multiplication | 14.185 → 4.685 | 3.03× | 10.187 → 3.490 | 2.92× |
| MNIST prediction, 160 templates | 61.429 → 23.883 | 2.57× | 42.963 → 16.290 | 2.64× |
| MNIST training and testing | 203.022 → 160.683 | 1.26× | 120.468 → 110.524 | 1.09× |
| Wide pointer chase | 140.625 → 98.853 | 1.42× | 159.953 → 104.420 | 1.53× |
| Small pointer chase | 8.450 → 8.425 | 1.00× | 7.476 → 8.836 | 0.85× |

Nine inputs clearly improved locally and eight improved on the hosted CPU. The small hosted chase took **18.2% longer** and lost all eight rounds. The other eleven inputs on each host were inconclusive. Both systems were shared. No hardware counters were recorded, so these measurements cannot establish a cache miss rate.

## What happens when C and Rust also use smaller arrays?

The separate [four-language measurements](metrics.csv) keep the original programs, including 64-bit arrays in the C and Rust matrix and chase tests. In that comparison, Leash clearly beat Rust on five local cases and four hosted cases. Rust won eleven and thirteen respectively. The remaining comparisons were unclear. Leash took 1.366× C time and 0.065× Lua time locally, and 1.475× C time and 0.067× Lua time hosted. See [build cost and size](build-metrics.csv) and [the effect of omitting each program](sensitivity.csv).

We selected two inputs after the main run and repeated them locally with matching storage widths. The [driver](../../bench/widths.py) applies the listed source edits to C and Rust, and switches Leash storage with `--no-compact`. It balances six configurations over twelve measured rounds. Matrix inputs use 16 bits and the product array uses 32 bits. Pointer links use 32 bits and the total stays 64-bit.

| Local median ms | Leash 64 | C 64 | Rust 64 | Leash compact | C compact | Rust compact |
|---|---:|---:|---:|---:|---:|---:|
| Matrix | 14.527 | 14.748 | 12.475 | 4.830 | **3.733** | 7.069 |
| Wide chase | 201.435 | 191.372 | 175.463 | 100.726 | 93.634 | **92.619** |

C won the compact matrix case. Both C and Rust finished the compact chase sooner than Leash. Leash automatically selected widths that a programmer can also choose in the other languages. This follow-up covers two selected inputs on one host. Its times stay separate from the suite ratios. [Job 5384](local/widths/slurm.txt) · [All 156 launches](local/widths/trials.csv) · [Summary](local/widths/log.txt) · [Manifest](local/widths/widths.json). A script error started a duplicate of the earlier study in job 5382. It was stopped and contributed no measurements.

## What changed in the compiler?

- [Index analysis](../../native/indices.py) bounds how often a loop nest can update one element. [Range analysis](../../native/ranges.py) combines the possible stores. The [backend](../../native/backend.py) selects signed 16- or 32-bit storage when it proves the fit and otherwise keeps 64 bits. Loads widen before arithmetic. The matrix arrays shrink from 1,572,864 to 524,288 bytes and the prediction arrays from 1,009,792 to 252,448 bytes. These are [array storage sizes](layouts.json). Process peak memory also includes the runtime and operating system overhead.
- [Vector distance code](../../native/simd.h) uses SSE2 or AVX2 for eligible loops on Linux x86-64. It checks the input domain and uses the checked scalar path when a guard fails. [Native CI](https://github.com/tuanngocfun/VCPs/actions/runs/53065956776) tested portability on Ubuntu, macOS and Windows. The performance measurements here cover Linux only.

The [four-setting control](controls.csv) holds the new analysis fixed. For local MNIST prediction the medians were 59.19 ms with both features off, 35.50 ms with explicit SIMD, 64.11 ms with compact storage and 23.05 ms with both. The features interact. On hosted training, SIMD alone beat the default in all eight rounds. For matrix multiplication the compact-only and default binaries are identical. Their local 4.90 vs 6.27 ms medians show the run variation possible even with identical code. The packed instruction column counts static instructions found by disassembly.

## Reproduce

From `leash/` with Python 3.12, regenerate the viewer, five CSV exports and array layouts from the archives. Inspect the two matched-width cases and one compiler decision.

```sh
python3 -B bench/explorer.py build/comparison
python3 -B bench/widths.py --replay evidence/simd/local/widths
python3 -B native/leashc.py layout bench/programs/matmul.lsh
python3 -B native/leashc.py build bench/programs/classify.lsh -o build/predict
```

The final command requires GCC or Clang. For a diagnostic build, `--no-compact` keeps 64-bit arrays. `--no-simd` disables explicit SIMD and still permits the C compiler to vectorize. Use both switches for the plain control. `--reference` selects the earlier checked implementation. The paired study uses an actual prior checkout.

For fresh trials, follow the [Linux toolchain, environment and MNIST setup](../../bench/#reproduce-a-run), including a one-CPU allocation on a shared host. Install GNU binutils for `size` and `objdump`. Use fresh output directories. Git history is required for the prior compiler. To use cached data, add `--mnist /path/to/input1.u8` to the paired, ablation and study commands.

```sh
mkdir -p build/prior
git archive 8e23e3c5e5e8e244afd5846fa4b225065b59606a native tools | tar -x -C build/prior
build/bench-env/bin/python -B bench/paired.py --baseline build/prior --out build/pair-v2
build/bench-env/bin/python -B bench/ablation.py --out build/control-v2
build/bench-env/bin/python -B bench/study.py --out build/study-v2
python3 -B bench/widths.py --out build/width-v2
```
