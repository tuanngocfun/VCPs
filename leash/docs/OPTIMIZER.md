# Selecting a native classifier under a work limit

`leashc optimize` searches a family of nine implementations of the three-pass [Leash prototype classifier](../native/scale/prototypes.lsh.in). It produces ordinary Leash source and a metered native executable. This pass recognizes that classifier with 1 through 16 templates per class. It deliberately rejects programs outside the recognized family. It has no rule for arbitrary function bodies or foreign code.

## Run and inspect

From `leash/` on Linux, use Python 3.10+, NumPy 2.2.6, Make and a C11 compiler supported by Leash. Each study requires an unused output directory so that a failed run cannot leave a prior winner in place.

```sh
python3 -B native/tests/optimizer.py -v
make native-scale   # produces build/scale/work/input3.u8, skip if already present
make native-opt
cat build/optimizer/result/search.json
cat build/optimizer/result/evaluation.json
```

The [study driver](../native/optimizer/study.py) writes a source program, a calibration stream and a NumPy reference derived from training data. It then invokes the CLI in a separate process. The same inputs can be used to run a separate search in a new directory.

```sh
python3 -B native/leashc.py optimize build/optimizer/source.lsh \
  --calibration build/optimizer/train.u8 --expected build/optimizer/calibration.u8 \
  --rounds 3 -o build/another-search
python3 -B native/leashc.py bound build/another-search/selected.lsh
build/another-search/selected < build/scale/work/input3.u8 > build/repeat.u8 &&
  cmp build/repeat.u8 evidence/scale/models/k16.u8
```

The last comparison assumes 16 templates per digit. Check both the exit status and the output. The executable prints `LEASH_WORK` to stderr after a normal return. Recompiling `selected.lsh` with `build --meter --require-bound` produces a new native build from the selected source.

For another size, instantiate the trusted template with the corresponding K, array lengths and positive budget. Supply three blocks of 60,000 records (one digit byte followed by 784 pixels), 10,000 unlabeled images and a trusted reference with 7,840K model bytes followed by 10,000 predictions. The program always reads 149,140,000 bytes including all three training passes and tests for EOF once more. The input must supply at least K seeds for each class.

## What gets checked

1. [Generation](../native/optimizer/generate.py) combines three distance algorithms with one, four or fourteen pixels per loop iteration. The complete scan uses one flat loop. The row scans compare the partial distance with the current best after every row. One reads top to bottom and one reads the middle rows first.
2. [Validation](../native/optimizer/validate.py) parses and type-checks the source and candidate. It matches the original against a pinned family, checks both callers and consumes every token of the replacement function. It verifies matching image and center addresses and checks that the complete traversal is a permutation of all 784 positions. It independently counts statements, reads, writes and call depth and compares with [the compiler](../native/bounds.py). Changing the approved template requires a new review of these assumptions.
3. [Admission](../native/optimizer/search.py) skips any candidate whose work bound exceeds the source budget. It sends admitted programs to `build --require-bound --meter`. For a candidate to remain eligible, every calibration launch must exit zero, match every expected byte and have a stable meter within the bound. A bad output disqualifies the implementation. An invalid rewrite, build failure or timeout aborts the search.
4. Selection uses the lowest median elapsed nanoseconds from an odd number of measured launches (3 to 31). Ties prefer a smaller bound, then lexical schedule name. Each executable gets one untimed-for-selection warmup, recorded as round zero. The starting position rotates between rounds. Timings include launch, reading, training, classification, writing and the meter. File validation, output comparison and compilation are outside the launch timer. `elapsed_ns` measures the entire tuner including setup through copying its choice, excluding reference creation, Python startup, final JSON writing and subsequent evaluation.
5. The winner is copied to `selected` and `selected.lsh`. `search.json` records all decisions, source digests, executable sizes and hashes, individual results and the winner at each tighter bound. Exit 3 means the budget admits no schedule. Exit 5 means all admitted implementations failed their runtime checks. Exit 1 signals a setup, validation or execution error.

## Why early stopping preserves the winner

Every image value is a byte. A rounded mean lies between the smallest and largest pixels of its assigned examples. An empty cluster keeps its previous center. By induction all templates stay in byte range. A squared difference is at most 65,025 and a complete distance at most 50,979,600, well inside checked signed 64-bit arithmetic.

All terms are nonnegative. If a partial sum reaches the incumbent, the final value cannot be a strict improvement. The two callers use the score only to replace the current best after a strict improvement. A winning candidate must reach the end of its traversal. The distance of a losing candidate can be incomplete. The validator rejects a change to either caller that would expose this partial value. Induction over candidates preserves the winning slot, over updates preserves the next templates, and over test inputs preserves all predictions. Grouping changes neither term order within a row nor the comparison points.

This is a restricted source-level argument under the stated byte and stream conditions. The recognizer, parser, cost model, emitter, C compiler, runtime and host are trusted. No equivalence claim extends to the work counter itself, diagnostics, timing, process memory or interruptions. Only the modeled work has a hard pre-execution limit here.

## What the experiment estimates

The calibration stream repeats the training block three times and uses the first 10,000 training images as prediction queries. The CLI receives no test images or test labels. After the selection process exits, the driver runs all seven admitted programs on the actual 10,000 test queries, including the copied winning executable. It uses three fresh launches in reversed, rotating order. All 135,440 output bytes must agree with [the prior native and NumPy result](../evidence/scale/models/k16.u8). The winner must also pass both [controlled inputs](../native/limits/). The comparison uses the same training portion on both streams. The test measures transfer to different queries on this one classifier and host. The test data was used in earlier studies of these algorithms.

Three timings can be noisy. The observed fastest schedule on the evaluation stream serves as a retrospective comparison. It cannot change the saved choice. The frontier for smaller caps reuses the same measurements. A boundary on the graph is a change in eligibility, and its ranking assumes timing remains representative. A deployment should rerun selection with its actual budget and host.

## Research context

[Halide's 2019 autoscheduler](https://halide-lang.org/papers/autoscheduler2019.html) describes automatic scheduling with tree search and a learned cost model. [Exo](https://exo-lang.dev/tutorial.html) exposes scheduling transformations and checks their legality with static analysis. [Resource Aware ML](https://www.raml.co/) infers resource bounds for OCaml programs. These are precedents for separate parts of this experiment.

The narrower research question here is whether the implementation with the smallest conservative work bound is also the quickest one to deploy, after charging for the search itself. This study couples an explicitly enumerable search with source-level checks, admission refusals, measurements, a prior counterexample and a reuse threshold. The two Linux runs establish a reproducible example. Priority, performance across applications and superiority over other compilers remain open questions.

Inspect [every measured implementation and refusal](../evidence/optimizer/) or run `python3 -B tools/replay_optimizer.py` from the Leash directory.
