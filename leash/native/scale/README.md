# What does a larger digit model cost?

The [experiment](experiment.py) runs four native programs on the same 60,000 MNIST training images and 10,000 held-out test images. The [original classifier](../mnist/centroid.lsh) averages each digit in a single pass. The [new classifier](prototypes.lsh.in) learns several averages per digit to represent different writing styles. All training and prediction loops are written in Leash. Python substitutes three integer constants in the template, prepares the input stream and independently checks every output byte.

## Reproduce

From `leash/` use a Linux CPU allocation with a C compiler, GNU Make, Python 3.10+ and NumPy 2.2.6. The runner uses the same hash-checked public files as the [original study](../mnist/README.md). It reuses an existing `build/mnist/work/` cache or downloads the files there.

```sh
python3 -B native/tests/call_bounds.py
make native-scale
python3 -B native/leashc.py bound build/scale/work/k16.lsh
```

The summary, predictions and per-run output can be inspected without a notebook.

| File under `build/scale/` | Contents |
| --- | --- |
| `summary.json` | Four program records including timing samples, static bounds, metered work, model and output sizes, output hashes, confusion matrices and call-graph results |
| `predictions.csv` | True digit and all four classification results, keyed by the original zero-based test index |
| `work/k16.lsh` | Complete generated Leash program for 160 templates |
| `work/k16` and `work/input3.u8` | Native binary and the three-pass stream |
| `work/k16.u8` | 125,440 learned bytes in digit and cluster order followed by 10,000 predictions |
| `work/k16_reference.json` | Cluster counts and empty clusters in each reference update |

For an individual native replay, use `build/scale/work/k16 < build/scale/work/input3.u8 > build/scale/repeat.u8` and `cmp build/scale/repeat.u8 build/scale/work/k16.u8`. The process writes its work meter to stderr. Check its exit status as well as its output.

## Experimental controls

- Each digit gets K equal to 1, 4 or 16 centers. The first K training images in file order seed that digit. Two full assignment and update passes follow. Each training example competes only against centers for its labeled digit. Distances use squared differences. Assignment ties go to the lowest slot. Empty clusters retain the previous center, and nonempty means round half up.
- Test images compete against all 10K centers, with ties resolved first by digit and then by slot. Test labels remain with the evaluator. The input stream contains one 47,100,000-byte labeled training block per pass and 7,840,000 bytes of test pixels. Passes reread the same examples. The full stream uses 149,140,000 bytes. The single-pass control uses 54,940,000.
- The [NumPy implementation](reference.py) groups samples by digit and scores blocks by matrix multiplication. It uses an algebraically equivalent dot-product score. The one-center model must also reproduce all 17,840 bytes of the earlier Linux output. That control separates the extra training passes from the effect of adding centers.
- One warmup precedes four measured process launches per program. The first program rotates so that each arm occupies each timing position once. Each launch retrains from scratch. Timings include program startup, file input, training, prediction, captured output and the meter. They exclude compilation, reference calculations, dataset setup and output comparison.
- The three-pass distance loops perform `(2 × 60,000 + 10 × 10,000) × K × 784` pixel comparisons. Model storage and distance computation grow linearly with K. Array bytes count statically declared signed 64-bit elements. Process memory also includes the stack and C library.
- Repeated timings on one split are not independent measures of generalization. A different seed order, number of updates, dataset or host could change the outcome. No model selection or seed sweep is performed.

## Stop comparing once a candidate cannot win

The [follow-up](prune.py) compares three implementations of the 160-template program on the same stream. It rebuilds full evaluation and replaces its distance function with the [row loop](partial.lsh.in) in two variants. The first visits rows top to bottom. The second alternates around the middle in order 13, 14, 12, 15, …, 0, 27. Each row is visited at most once. The middle order uses the fact that alternating outward covers the lower rows 13 to 0 and upper rows 14 to 27 exactly.

Every squared term is nonnegative. Once a partial sum reaches the incumbent, the completed sum cannot beat it. Equal distances retain the earlier candidate. Only the strict improvement test consumes this result. The partial value cannot be reused as a complete distance. Training uses the same rule as prediction, so every winning center and update should stay unchanged. Each trial checks all 135,440 output bytes against the independent reference checked by the first experiment.

The comparison warms each variant once, rotates three measured rounds and records its own full baseline in `build/scale/pruning.json`. Rerun the comparison alone with `python3 -B native/scale/prune.py` after the scale experiment. An early return can reduce executed work while extra row checks increase the static worst-case upper bound. This distinction matters when limits must be chosen before input is available.

## Cost analysis across functions

Each reachable function body contributes a local statement count, stream counts and a map of calls per invocation. For a callee g, its invocation bound is the sum of each caller's invocation bound multiplied by its local count of calls to g. Start with one invocation of main. A topological traversal accumulates all incoming contributions before processing g. The sum of invocation bounds times local statement bounds covers the execution because each invocation contributes at most its local counts and one return. Filter calls add their declared per-pixel cost. A second recurrence computes the longest call chain.

The propagation stage takes O(V + E) arithmetic operations for V reachable functions and E distinct call edges, after computing local summaries. This excludes parsing, loop-domain analysis, integer bit complexity and C compilation. Counts can be loose when control flow depends on data. Recursion with a positive call bound produces an unknown result. The checker does not prove termination of external I/O, timing, total memory or absence of runtime errors.

[The graph stress test](graphs.py) uses two calls to the previous function inside a single return. With D edges down to a leaf the exact total is 2^(D+1) − 1 calls. The test checks each inferred total against this formula, runs native programs through D = 16, and analyzes larger cases without executing them. Its timings cover analysis of an already parsed and typed tree. They exclude one warmup and retain eleven samples.
