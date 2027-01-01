# Leash

Leash 2 is a typed programming language with a native compiler. Its programs count words, compress binary data, solve mazes and train a handwritten digit classifier. The classifier also ran as **PID 1** in a diskless Linux guest. The original Leash 1 compiler supplies checked image filters to Leash 2 programs.

**[Optimizer results](evidence/optimizer/)** · [Scaling experiments](evidence/scale/) · [Original runs](evidence/native/) · [Write a program](native/) · [Technical report](report/leash.pdf)

### Leash, C, Rust and Lua

**[Download the interactive results](https://github.com/tuanngocfun/VCPs/raw/refs/heads/research/leash-checked-plans/leash/benchmarks.html)** · [Latest runs](evidence/simd/) · [First compiler update](evidence/fast/) · [Original measurements](evidence/bench/) · [Programs and protocol](bench/) · [Report, pages 20–21](report/leash.pdf#page=20)

The new compiler sped up the same programs **1.30× locally and 1.27× on the hosted CPU** relative to the previous release. Local matrix multiplication fell from 14.19 to 4.69 ms and MNIST prediction from 61.43 to 23.88 ms. Output bytes and work counts matched for all 20 workloads. The small pointer chase took 18.2% longer on the hosted CPU.

Leash still took **15.1% longer than Rust locally and 16.4% longer on the hosted CPU** across the suite. The main C and Rust matrix tests use 64-bit arrays. A [follow-up with matched widths](evidence/simd/#what-happens-when-c-and-rust-also-use-smaller-arrays) put C first at 3.73 ms, Leash second at 4.83 ms and Rust third at 7.07 ms locally. Open `benchmarks.html` for the individual rounds or run `python3 -B bench/explorer.py build/comparison` here to rebuild it.

Recompile existing programs to use compact storage and explicit SIMD where eligible. Run `python3 -B native/leashc.py layout bench/programs/matmul.lsh` to see the array widths and bounds. For diagnostic builds, `--no-compact` selects 64-bit arrays, `--no-simd` disables the compiler's explicit vector code and `--reference` selects the original checked path. See the [controls and reproduction guide](evidence/simd/#reproduce).

### Let the compiler choose

`leashc.py optimize` generates nine versions of the prototype classifier. At 12.5 billion ticks, two exceeded the limit. Both Ubuntu hosts chose [the same program](evidence/optimizer/local/selected.lsh) using training images alone. It reduced median test time by 56.7% locally relative to the scalar scan. Against the earlier four-pixel loop it saved 4.0%. With that stronger baseline, the local tuning cost would take an estimated 955 uses to recover.

[Download the budget explorer](https://github.com/tuanngocfun/VCPs/raw/refs/heads/research/leash-checked-plans/leash/optimizer.html) and open it locally. Try the lowest limit, then raise the cap by one tick. Inspect [job 5356](evidence/optimizer/local/trials.log), [the hosted trials](evidence/optimizer/hosted/trials.log) and [the optimizer guide](docs/OPTIMIZER.md). Run `python3 -B tools/replay_optimizer.py` from `leash/` to check the saved results offline.

### From 10 to 160 digit templates

**[Download the offline results viewer](https://github.com/tuanngocfun/VCPs/raw/refs/heads/research/leash-checked-plans/leash/scale.html)** · [Local Slurm transcript](evidence/scale/local/slurm-5334.log) · [Hosted experiment](https://github.com/tuanngocfun/VCPs/actions/runs/53056803909)

Open `scale.html` in your browser. Select Local to inspect Slurm job 5334. Pick a digit to see the learned templates and switch between fixes, losses and all changes.

The larger model improved MNIST accuracy from **82.05% to 91.60%**. It fixed 1,204 mistakes and introduced 249. The cost of a complete search grows linearly with the number of templates. Starting near the center of each image and abandoning losing candidates saved **44.6% of measured ticks** with byte-identical results. The compiler has to budget for a case where every candidate needs every row.

At a fixed budget, moving one varying pixel to the last row of synthetic images left **328 predictions missing** in two implementations. [Processing four columns per iteration](native/limits/) brought the worst-case bound below the cap. It completed all three inputs. See the [12 native outcomes](evidence/scale/hosted-4/budget.log).

Inspect the [timing tables](evidence/scale/), [10,000 paired predictions](evidence/scale/predictions.csv), [native training program](native/scale/prototypes.lsh.in) and [work analysis](native/bounds.py). Run `python3 -B tools/replay_scale.py` from `leash/` to check the archive offline or `make native-scale` for fresh [experiments](native/scale/).

### Earlier runs

| Experiment | Observed outcome | Inspect the output |
| --- | --- | --- |
| Shared Ubuntu 24.04.5 host · Slurm 5248 | 86/86 passed on one CPU. All five MNIST CSVs matched the hosted run byte for byte. | [Local run](evidence/native/ubuntu-local/) · [Process log](evidence/native/ubuntu-local/local.log) |
| Native OS tests | 86 checks passed on each of Ubuntu, macOS and Windows Server | [Linux](evidence/native/portable-ubuntu-24.04/transcript.txt) · [macOS](evidence/native/portable-macos-15/transcript.txt) · [Windows](evidence/native/portable-windows-2022/transcript.txt) |
| Train on 60,000 MNIST images and predict 10,000 digits | 8,205 correct. All predictions and 7,840 model bytes agreed with NumPy | [Training log](evidence/native/mnist/mnist.log) · [Predictions](evidence/native/mnist/mnist_predictions.csv) |
| Boot Linux and run the same classifier as `/init` | 17,840 output bytes matched the native process | [Console](evidence/native/guest/serial.log) · [Result](evidence/native/guest/guest.json) |
| Compile three plans and filter 54,880,000 pixels | Identical output across plans. Against raw images, 17 fixes and 15 losses | [Paired rows](evidence/native/mnist/mnist_paired.csv) · [Timing log](evidence/native/mnist/mnist_combined.log) |
| Run each plan at its computed work bound and one tick below | All six output streams matched, yet the three shorter runs failed on the final return. Strict builds refused those budgets. | [Six executions](evidence/native/bounds/mnist_cost.json) · [Static analysis](native/bounds.py) |

### Try the language

From `leash/` with Python 3.10+ and GCC or Clang, build the [shortest-path program](native/apps/route.lsh). The executable needs no Python at runtime.

```sh
python3 -B native/leashc.py build native/apps/route.lsh -o build/route
./build/route < evidence/native/examples/maze-input.txt
```

```text
14
RRDDLLDDRRRRRR
```

Replay the archived experiments with `python3 -B tools/replay_native.py`. For fresh runs on Ubuntu use `make native-test`, `make native-mnist` and `make native-guest`. See [requirements and paths](evidence/native/README.md#reproduce-from-the-repositorys-leash-directory). Download `digits.html` and open it locally to filter the errors and compare both sets of learned templates.

The compiler checks types and capabilities, emits C11 and invokes GCC or Clang. Its runtime checks arithmetic, indices, call depth and a work counter. Linux supplies the kernel. The finite filter checker covers the imported byte function and its modeled cost. General Leash 2 programs still depend on the compiler, runtime and OS. The [language reference](native/README.md) specifies those limits.

## The original compiler experiment

**Can six filters share 17 bytes?** A compiler can give you two defensible answers to that question. Leash makes the assumptions visible, builds the chosen lookup tables and checks the result with a second implementation.

[Download the offline budget explorer](frontier.html) · [Inspect the recorded study](evidence/study/) · [Read the filter specification](docs/DESIGN.md)

Open the downloaded HTML files locally. They need no installation or network. [The single-filter demo](demo.html) covers a separate 64-program experiment.

### The result in a minute

Six filters process 256 gray pixels each. Each filter adds a different amount of brightness, then maps the result to 16 tones. All share a 17-byte table budget. The goal is to minimize the total number of abstract pixel operations.

| How the lookup bytes are counted | Minimum steps | Fits 7,424 steps? |
| --- | ---: | --- |
| Charge every filter separately | 9,984 | No |
| Store identical tables once | 8,192 | No |
| Allow a shorter table to use the beginning of a longer one | 7,424 | Yes |

The first 16 entries of the shifted table already implement the unshifted filter. Change a single entry in one table and part of that advantage disappears. Make the tables distinct and all three strategies tie. The advantage of prefix views over sharing identical tables appears at only 128 of the 1,537 possible total byte limits for this suite.

The experiment measures **modeled work and lookup payload**. The fastest single-filter implementation in the separate CPU timing was the hand-written C++ loop. The results give no bound on total memory, latency or energy.

### Why the first shifted filter changes the decision

Keep the aligned filter and add `m` distinct shifted filters from the example, where `m` ranges from one to five. With 17 bytes and whole-table sharing, the two useful alternatives cost `4 + 7m` or `7 + 5m` steps per group of pixels. The first keeps the aligned table. The second keeps the offset table and shares it across the shifted inputs. At `m = 1` the aligned table wins 11 to 12. At `m = 2` the offset table wins 17 to 18. With a prefix view the cost becomes `4 + 5m`. The planner has to know which table is resident to exploit this crossover.

## Replay without a compiler

From this directory, run the following with Python 3.10 or later. It uses only the standard library.

```sh
python3 -B tools/replay.py
```

The checker reads the recorded programs and 20 claims, rederives candidates, enumerates combinations, checks the accepted outputs and compares complete tradeoff curves for both successful and rejected jobs. It also writes the six example programs into `build/` for the commands below.

## Build and challenge the result

Use GNU Make, a C++20 compiler and Python 3. On a shared cluster use an allocated CPU. No GPU, model or dataset is required.

```sh
make check
python3 -B tools/replay.py
build/leash-pool 17 7424 build/?.leash > build/exact.json
python3 -B tools/check_pool.py 17 7424 build/exact.json build/?.leash
build/leash-pool --prefix-sharing 17 7424 build/?.leash > build/views.json
python3 -B tools/check_pool.py --prefix-sharing 17 7424 build/views.json build/?.leash
```

The first claim is verified infeasible. The second chooses one prefix index and five shifted indices. Try reducing 7424 to 7423 in both commands for the second policy. **The caller must supply the same limits, policy and ordered sources to the producer and checker.** The checker never imports the C++ optimizer.

To execute the admitted plan on all possible pixel values, supply exactly the declared pixel count for each input, concatenated in argument order.

```sh
python3 -B -c 'import sys; sys.stdout.buffer.write(bytes(range(256))*6)' > build/input.u8
build/leash-pool --prefix-sharing --run build/views.json 17 7424 build/?.leash \
  < build/input.u8 > build/output.u8
wc -c build/output.u8
```

The output has 1,536 bytes. The C++ runtime rebuilds the canonical claim, requires a byte-for-byte match and executes the selected kernels against one backing buffer. A planning query exits successfully when it produces either a feasible or an infeasible answer. Attempting to execute a rejected query returns 3. A checker failure returns 1. The Python checker accepts any equally optimal certified choice. The native runner requires its own canonical serialization.

For one filter, `build/leash explain examples/tone.leash` displays the menu. The `plan` and `run` subcommands operate on a single source. See [the specification](docs/DESIGN.md) for grammar, arithmetic, formulas and limitations.

## How the planner works

1. Derive an exact byte mapping and a canonical menu of at most six alternatives per source. Drop alternatives that fail that source's local limits.
2. Keep the least accumulated work for each distinct set of resident tables. Equal byte counts can hide different opportunities for later reuse.
3. Under `--prefix-sharing`, keep maximal value arrays. A keyless table can use a shorter view starting at offset zero. Run tables with keys must match in full.
4. After the final source, derive the complete set of nondominated (bytes, steps) pairs. Report minimum feasible work and break ties by bytes. When no pair fits, return the curve and a null choice.

The pool accepts 1–6 programs, 0–1,536 bytes and 0–60,000,000,000 steps. Rejection rules out choices in the canonical menus only. Changing the allowed representations, program rewrites or cost definitions can change the answer.

## Reproduce and inspect

| Location or command | Purpose |
| --- | --- |
| `src/` | C++20 parser, compiler, joint planner and execution kernels |
| `tools/` | Independent single-plan and pooled checkers, plus replay |
| `benchmarks/`, `config/`, `examples/` | Synthetic inputs, controls, timing harness and HTML generators |
| `make check` | Native correctness, budget edges, altered claims, framing and mixed pools |
| `make study` | Rebuild, test and generate fresh outputs under `results/`, then compare deterministic records against the saved study |
| [Evidence notes](evidence/README.md) | Source runs, scope and timing methodology |
| `make report` | Compile [LuaLaTeX source](report/leash.tex) twice to `build/leash.pdf` |

The report uses TeX Live with LuaLaTeX, Latin Modern and recommended LaTeX packages. [GitHub Actions](../.github/workflows/leash.yml) records the Ubuntu build steps. Repeating the study does not replace the archived measurements.

Leash is independent research motivated by [Rattle's resource-contract question](https://github.com/anthropics/rattle#open-questions). OpenAI Codex assisted with implementation, tests and writing. The digit outputs include templates learned from public MNIST data. Original scans and personal contact details stay outside this repository.
