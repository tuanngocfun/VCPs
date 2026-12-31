# Evidence map

## Native programs, OS boots and real images

[Run 53007940674](native/) includes three native platforms, two Linux boots, the complete MNIST classifier and the checked filter comparison. [Open the 10,000 paired predictions](native/mnist/mnist_paired.csv) or [read the classifier console](native/guest/serial.log).

## Original synthetic filter study

[Native study, commit 8bbe1ad84b3f](https://github.com/tuanngocfun/VCPs/commit/8bbe1ad84b3fc1caecb60bfbc56a1b53eba7d6b8) · [GitHub Actions run](https://github.com/tuanngocfun/VCPs/actions/runs/52998970898)

The study folder holds the deterministic inputs and outputs plus an observed timing series from that run. The workflow used one CPU thread, Ubuntu 24.04, GCC 13.3, C++20 at `-O3` and Python 3.12.3. Inputs were generated from code. There was no training, GPU use, real-image dataset or model evaluation.

- [claims.json](study/claims.json) includes source strings, both policies and 20 boundary claims. For each of five cases per policy the native planner was queried first at a generous limit, again at the best attainable work, and again at one step below. The last two claims are retained. Native execution was checked against the Python source semantics for each positive decision. Negative decisions returned status 3 without output.
- [pools.json](study/pools.json) includes complete frontiers, private-table optima, and greedy work histograms for every ordering. Greedy selects the least work that still fits, breaking ties by raw payload then native enum order. Direct interpretation fits locally in every workload. These are constructed examples with program-specific budgets. They cannot estimate the incidence of sharing in a production system.
- [grid.json](study/grid.json) holds 64 source truth tables and admissions. The widths were 8, 16, 32 and 64. Brightness ranged from 0 to 15. All had a 17-byte and five-step-per-pixel limit. Independent enumeration removes the offset option to give the baseline. A rejected cell shows the requested source mapping.
- [study.log](study/study.log) records the tests, 150 programs with seed 314159 and the paired comparisons. [timing.json](study/timing.json) preserves kernel and planning observations. [summary.json](study/summary.json) adds medians, quartiles and the Python checker samples.

## What the clock measures

The compiler benchmark uses the single tone example and `std::mt19937` with seed 271828. Each arm gets one warm-up and 13 measured observations. The first method rotates. For batches below 65,536 pixels, one observation processes consecutive chunks totaling 65,536 pixels and reports time per call. Copying inputs and comparing all outputs against the native reference are outside the timer. No wall-clock claim is made for the joint solver.

The interpreter and full table use relaxed caps. The hand-written loop hardcodes the transform and uses no general planner. Planning starts with parsed operations and includes JSON generation, with 100 repetitions per observation. Python checking starts with parsed objects, with 10 calls per observation. The fourth, seventh and tenth ordered observations give the inclusive quartiles and median. The costs exclude CLI startup and I/O.

[pilot/timing.json](pilot/timing.json) is a separate, earlier single-CPU Slurm run on the original prototype. It used the same input seed and batch sizes. The 1,048,576-pixel medians were 10,246.966, 597.025, 993.012 and 300.045 microseconds for direct, full lookup, offset and hand-written execution. It is preserved for provenance. The technical report uses the GitHub series exclusively.
