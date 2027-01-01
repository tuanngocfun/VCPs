# Four languages on the same twenty inputs

[Compact storage and SIMD](../evidence/simd/) · [First update](../evidence/fast/) · [Original measurements](../evidence/bench/) · [Download the offline viewer](https://github.com/tuanngocfun/VCPs/raw/refs/heads/research/leash-checked-plans/leash/benchmarks.html) · [Technical report, pp. 15–21](../report/leash.pdf#page=15)

How long does the same job take from launch to exit? How much memory does the process use? How much does it cost to build, what output did it produce, and how much work could Leash bound before execution? The suite treats those as separate questions.

## Reproduce a run

Start in `leash/`. To verify the published data and rebuild the viewer, use only Python 3.12 and the repository.

```sh
python3 -B bench/replay.py
python3 -B bench/test_summary.py
python3 -B bench/explorer.py build/comparison
```

Open `build/comparison/benchmarks.html` offline. Click a workload to see rounds, work counts and digests. Select a peer to switch between the matched compiler study and the four-language trial. The five CSV exports in the same folder retain more precision. Use [these instructions](../evidence/simd/#reproduce) to rerun the paired compiler experiment.

For **fresh timings** use Linux x86-64, GCC 13.3, Rust 1.75, Lua and luac 5.4.6 and Python 3.12. [The hosted job](../../.github/workflows/leash-bench.yml) gives the Ubuntu package commands. The driver pins one allowed logical CPU. There is no GPU dependency. On a shared cluster submit this in a CPU allocation. Each run needs a new output directory.

```sh
python3 -m venv build/bench-env
build/bench-env/bin/python -m pip install numpy==2.2.6
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
build/bench-env/bin/python -B -u bench/study.py --out build/bench
python3 -B bench/replay.py build/bench evidence/bench/local
```

The first command in the driver that needs the network downloads public MNIST through the [existing loader](../native/mnist/run.py). With a saved one-pass stream, replace the study command with `python3 -B -u bench/study.py --mnist /path/to/input1.u8 --out build/bench`. This path skips NumPy and downloads. Both paths require the same pinned 54,940,000-byte stream. Execution and verification write only within the requested run and normal tool temporary directories.

The driver saves `bench.json`, `trials.csv`, `builds.csv` and a working directory. Each `work/PROGRAM-VARIANT.expected` holds the reference bytes actually checked against every launch. `work/stdout` gets reused between launches. For example, this reruns the stored Leash sorting executable only after regenerating the random input. The resulting 524,288 bytes must match exactly.

```sh
python3 -B -c 'import random, struct, sys
r = random.Random(7102027)
sys.stdout.buffer.write(struct.pack("<262144H", *(r.getrandbits(16) for _ in range(262144))))' > build/keys.u16
build/bench/work/sort-leash < build/keys.u16 > build/answer.u16
cmp build/answer.u16 build/bench/work/sort-random.expected
```

## What the programs do

All forty entry points are under [programs/](programs/) except the existing Leash [word counter](../native/apps/wc.lsh), [encoder](../native/apps/rle_encode.lsh) and [centroid trainer](../native/mnist/centroid.lsh). The [stream](streams.py), [numeric](compute.py) and [remaining](fixtures.py) fixtures give exact seeds and byte layouts. Performance inputs are deterministic. The workload unit used for throughput is in the last column.

| Program | Inputs and algorithm | Output checked | Unit |
|---|---|---|---|
| `wc` | 1 KiB, 1 MiB, 8 MiB of the same multilingual byte tile, whitespace bytes 9–13 and 32 | Newlines, words, bytes | byte |
| `rle` | 2 MiB each of long runs, alternating values and random bytes, packet length capped at 255 | Every count and value byte | input byte |
| `hist` | 4 MiB of zeros or shuffled equal frequencies, 256 counters | All bin counts | byte |
| `matmul` | Two dense 256 × 256 byte matrices, 64-bit integer accumulation | 65,536 values, lossless three-byte encoding | multiply-add |
| `stencil` | 64 simultaneous smoothing passes on 256 × 256 pixels with zero border, floor mean of center and four neighbors | All final pixels | pixel update |
| `chase` | 4,194,304 dependent reads along a cycle. 2,048 links, or 1,048,576 links shuffled within blocks or globally | Position-weighted sum | step |
| `fib` | Direct binary recursion for 26 or 33. A linear recurrence generates the reference | Decimal value | node in the mathematical call tree |
| `sort` | Bottom-up merge sort of 262,144 little-endian 16-bit keys, ordered, random or eight distinct keys | Every key against Python sorting | key |
| `centroid` | MNIST training on 60,000 labeled images with rounded class means, then 10,000 nearest-centroid classifications | Ten templates and all predictions | image |
| `classify` | Load 160 learned templates, scan rows from the middle outward for 1,000 queries, abandon losing candidates, retain the first winner on ties | First 1,000 labels of the existing 16-template-per-digit run | query |

The digit tasks compare with the [saved classifier outputs](../evidence/scale/). Agreement establishes consistency with those predictions. It cannot establish ground truth. The chase checksum is order-sensitive but can collide. The recursive tree size is a normalization unit, and native optimizers may transform the actual calls. No workload calls BLAS, an external sort or a training framework.

## How a launch is measured

1. [study.py](study.py) builds C with `gcc -std=c11 -O2 -Wall -Wextra -Werror`. [Leash](../native/leashc.py) uses its Python frontend to produce C11 and invokes GCC at `-O2`. Native Leash executes checked arithmetic, subscripts and its standard work budget without an interpreter or tracing collector. Rust uses `rustc --edition=2021 -Copt-level=2 -Cdebuginfo=0 -Ccodegen-units=1`. PUC Lua 5.4 runs the source using `lua5.4`. The Lua build slot measures `luac5.4 -p` only. Build medians cover four measured fresh outputs, after a warmup. OS caches stay warm.
2. The driver checks 32 extra inputs per language for output and exit status, including empty files, boundary runs, invalid lengths, bad labels and ties. It runs a separate Leash meter for each timing input and checks the same output and the declared or tighter static work limit. Reporting meter values stays outside measured launches.
3. Each case gets one warmup per language and eight measured rounds. Starting from Leash, C, Lua, Rust, the order rotates **language indices** in the list Leash, C, Rust, Lua according to `(offset + case_index + round - 1) % 4`, with offsets `0,1,3,2` for rounds 1–8. Each language occupies each position twice and each ordered consecutive pair appears twice within rounds. Build rounds use the first four orders. No sample is discarded for being slow.
4. [measure.c](measure.c) starts a monotonic clock before fork, executes a fresh child, then stops after `wait4`. The timer includes launch, parsing, I/O, computation and exit. Input and output are regular files opened beforehand. It excludes fixture creation, opening those files, durable storage flushes and result verification. The timer collects CPU time, high-water resident memory, page faults and context switches. A small C launcher avoids carrying the Python generator's large resident set into the child.
5. The driver compares stdout byte for byte after each launch and requires exit zero. [replay.py](replay.py) subsequently checks order, coverage, source digests, output lengths and digests, medians, work limits, edge records and agreement across archives. Replay verifies the records. Fresh execution is how to independently check the measurements.

## How to interpret the numbers

[summary.py](summary.py) uses the median wall time for each case, inclusive quartiles, median user plus system CPU time and median peak RSS in KiB. A zero RSS sample makes that aggregate unavailable. Throughput divides the workload count by median wall seconds. Each workload has its own unit. Build output sizes describe unstripped artifacts with different linkage. Lua's size refers to the script alone. Source lines include comments and blanks.

For **each input**, a win requires at least a 5% smaller median and a lower wall time in seven or eight paired rounds. Anything else is unclear. For the **suite ratio**, divide Leash's median by the peer median, take the geometric mean over variants of a program, then over programs. The [omission analysis](../evidence/simd/sensitivity.csv) repeats this calculation without each program. It shows how much the selection matters. These descriptive criteria say little about tail latency or a different population of machines.

The unit of comparison is the deployed program, including runtime policies. C, Rust and Lua have their own array, arithmetic and allocation behavior. They carry no Leash work meter. The Leash programs use single-byte calls into buffered stdio, while several peers explicitly batch reads and writes. No CPU frequency or cache controls were imposed. Both machines were shared. The suite covers single-process integer programs on Linux. It leaves open sustained server throughput, multithreading, floating point, other operating systems, JIT runtimes and the isolated cost of individual checks.
