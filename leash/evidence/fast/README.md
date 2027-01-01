# First compiler update

This archive covers the first optimization study. See [the second study](../simd/) for compact arrays, SIMD and the matched-width comparison.

**[Download the offline viewer](https://github.com/tuanngocfun/VCPs/raw/8e23e3c5e5e8e244afd5846fa4b225065b59606a/leash/benchmarks.html)** · [Speedups by case](speedups.csv) · [Language comparison](metrics.csv) · [Builds](build-metrics.csv) · [Workload sensitivity](sensitivity.csv) · [Technical report, pp. 18–19](../../report/leash.pdf#page=18)

The updated compiler ran the twenty workloads **1.48× faster locally and 1.49× faster on the hosted CPU**, weighting each of ten programs equally. Every program used its original source, inputs, output protocol and work budget. Both builds returned identical output bytes and charged the same work on every timing input.

Open the HTML and select **Original Leash** for matched compiler rounds. Select C, Rust or Lua for a separate, newly measured four-language experiment. Measurements from different experiments can differ even on the same CPU. Use the paired columns to assess compiler changes.

## Inspect a run

| Measurement | Local | Hosted |
|---|---|---|
| Execution | [Slurm 5371](local/slurm.txt) · [inputs](local/inputs.sha256) | [Actions 53063473327](https://github.com/tuanngocfun/VCPs/actions/runs/53063473327) |
| Matched compiler summary | [Local log](local/paired/log.txt) | [Hosted log](hosted/paired/log.txt) |
| Before and after, 360 launches each host | [Local rounds](local/paired/trials.csv) | [Hosted rounds](hosted/paired/trials.csv) |
| I/O control, 54 launches each host | [Local rounds](local/paired/io.csv) | [Hosted rounds](hosted/paired/io.csv) |
| Compiler fingerprints, ticks and edge tests | [Local manifest](local/paired/paired.json) | [Hosted manifest](hosted/paired/paired.json) |
| Four-language runs, 720 launches each host | [Local rounds](local/trials.csv) · [log](local/log.txt) | [Hosted rounds](hosted/trials.csv) · [log](hosted/log.txt) |
| Build or syntax check, 200 launches each host | [Local builds](local/builds.csv) | [Hosted builds](hosted/builds.csv) |
| Four-language fixtures and checks | [Local manifest](local/bench.json) | [Hosted manifest](hosted/bench.json) |

## Matched wall time in milliseconds

Each pair alternates order across eight rounds on one logical CPU. We exclude one warmup per executable and check stdout after every launch. A clear win requires a median at least 5% lower and a win in at least seven rounds. Each host had 12 clear improvements, eight inconclusive results and no clear regressions. The two sets of 12 differ.

| Input | Local original | Local optimized | Speedup | Hosted original | Hosted optimized | Speedup |
|---|---:|---:|---:|---:|---:|---:|
| 8 MiB word count | 55.33 | 39.58 | 1.40× | 38.57 | 28.02 | 1.38× |
| Matrix multiply | 35.91 | 14.39 | 2.50× | 20.82 | 7.97 | 2.61× |
| Image stencil | 17.57 | 12.45 | 1.41× | 11.30 | 7.82 | 1.45× |
| Random merge sort | 51.75 | 41.88 | 1.24× | 32.80 | 29.74 | 1.10× |
| MNIST training and testing | 427.60 | 208.12 | 2.05× | 236.84 | 85.54 | 2.77× |
| MNIST prediction | 154.21 | 59.84 | 2.58× | 94.94 | 33.33 | 2.85× |

The zero-filled histogram lost all eight hosted rounds by a median of 2.9%. The tiny word count rose 3.7% locally. Neither met the 5% threshold. Recursive Fibonacci and the wide memory traversal showed little change. The [complete table](speedups.csv) includes all these outcomes.

## Which changes matter?

- **Budget charges.** [Loop analysis](../../native/counted.py) identifies invariant limits, a single unit increment and fixed full-iteration costs. When the remaining budget covers all iterations and the exit test, one debit replaces per-statement charges. Recognized early returns account for completed iterations and the executed prefix. If funds are short the ordinary loop preserves partial output and the exact faulting line.
- **Range proofs.** [Interval analysis](../../native/ranges.py) tracks immutable locals, counted indices and joint array invariants. It removes only the checks supported by those facts. For example, each product update is bounded by the work allowance times the maximum absolute term. The remaining loops keep checked integer arithmetic and indexing wherever the analysis returns unknown.
- **Squared distances.** [Guarded reduction](../../native/distance.py) validates both slices, work and accumulator headroom. A speculative read-only pass accumulates unsigned squares and checks all input bits. If any operand is outside the byte domain, the original checked loop starts with its original state. Arithmetic in the tentative pass uses unsigned values so rejected lanes cannot cause signed overflow.
- **Stream I/O.** [The Linux runtime](../../native/runtime.h) avoids per-byte stream locks because a standalone Leash program owns its streams and has one thread. A separate run changed only `LEASH_LOCKED_IO`. Unlocked I/O sped up the large word counter by 1.39× locally and 1.37× hosted, alternating run-length encoding by 1.34× and 1.22×, and training by 1.30× and 1.43×. These effects overlap with the overall speedups. We did not separately isolate the other passes.

## Remaining gap

Leash took 1.48× Rust time and 1.72× C time locally, and 1.44× Rust time and 1.86× C time on the hosted CPU. The fresh timings include startup and file I/O. Leash clearly beat Rust on two local cases and one hosted case. It beat Lua on all twenty on both machines. C had sixteen clear wins on each. These comparisons describe these implementations and workloads. Hosts were shared and no hardware performance counters were collected.

## Reproduce

From `leash/` on the current branch, check the archives and regenerate the four CSV files without downloading the dataset.

```sh
python3 -B bench/performance.py build/first-update
python3 -B tests/compiler_ranges.py
python3 -B native/tests/test_fast.py
python3 -B native/tests/test_distance.py
```

To time this historical version, first check out [the snapshot used in the study](https://github.com/tuanngocfun/VCPs/tree/8e23e3c5e5e8e244afd5846fa4b225065b59606a/leash). For fresh timings use the [Linux toolchain and fixture setup](../../bench/). The [workflow](../../../.github/workflows/leash-bench.yml) checks out the actual [earlier compiler](https://github.com/tuanngocfun/VCPs/commit/67387c70377297315be22d36bddcb1fe8f809fcd) next to [the updated one](https://github.com/tuanngocfun/VCPs/commit/6caa3052e968637fb15b2649134281380bc5349b). With the Git history available, create a fresh baseline directory and run the comparison.

```sh
mkdir -p build/original-compiler
git archive 67387c70377297315be22d36bddcb1fe8f809fcd native tools | tar -x -C build/original-compiler
build/bench-env/bin/python -B -u bench/paired.py --baseline build/original-compiler --out build/paired
python3 -B bench/paired.py --replay build/paired
```

Both compiler runs use GCC at `-O2`. To compare two small programs without checking out an old revision, use `python3 -B native/leashc.py build SOURCE --reference -o OLD` and omit `--reference` for the default optimized build. The reference flag is a debugging convenience. The measurements used separate versions of the compiler.
