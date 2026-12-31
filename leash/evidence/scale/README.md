# How much work buys a better digit classifier?

[Run 53055652606](https://github.com/tuanngocfun/VCPs/actions/runs/53055652606) at [revision e9ac037c0681](https://github.com/tuanngocfun/VCPs/commit/e9ac037c06813085f63bf6d1edd07563f98b347c) · [Every trial](trials.log) · [10,000 paired predictions](predictions.csv) · [All counts and timings](summary.json) · [Methods and reproduction](../../native/scale/)

A 160-template classifier got **955 additional test digits right** on the same MNIST split. It fixed 1,204 errors and lost 249 correct answers. Its median training and prediction time was 17.1 times the original. The class with the largest improvement was 5, from 611 to 786 correct among 892 cases. All 10 classes had more correct answers. This is a controlled scaling exercise on one split and one initialization order.

## Every timed run

Each column is one fresh native process in milliseconds, including stream I/O, training, prediction, process startup and the work meter. Within each round the starting model rotates. All launches produced the same model and predictions for their respective configurations. Every model byte and prediction agreed with the independent NumPy reference.

| Configuration | Warmup | 1 | 2 | 3 | 4 | Median excluding warmup | Correct / 10,000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, 10 templates | 236.410 | 237.014 | 236.244 | 236.701 | 236.863 | 236.782 | 8,205 |
| Three passes, 10 | 656.369 | 656.100 | 659.697 | 654.465 | 655.124 | 655.612 | 8,205 |
| Three passes, 40 | 1,339.392 | 1,339.639 | 1,337.397 | 1,339.961 | 1,337.429 | 1,338.534 | 8,745 |
| Three passes, 160 | 4,062.364 | 4,059.769 | 4,075.988 | 4,059.326 | 4,059.185 | 4,059.548 | 9,160 |

The original computes a single average per digit. The larger program seeds K templates per digit and makes two assignment and update passes. Its K=1 control reproduces the earlier classifier's complete [17,840-byte output](../native/ubuntu-local/raw.u8). Extra passes alone cost time and gave no gain.

## Work bounds versus native measurements

| Configuration | Array payload (bytes) | Upper bound (ticks) | Observed ticks | Bound above observation |
| --- | ---: | ---: | ---: | ---: |
| Original | 69,072 | 589,552,733 | 589,418,965 | 0.023% |
| Three passes, 10 | 131,872 | 1,863,719,091 | 1,722,248,883 | 8.214% |
| Three passes, 40 | 508,432 | 3,941,546,151 | 3,799,106,051 | 3.749% |
| Three passes, 160 | 2,014,672 | 12,252,854,391 | 12,105,765,909 | 1.215% |

Each configuration's tick count repeated across all five launches. Ticks count language statements and loop conditions. The analysis sums both arms of data-dependent branches, which makes some predictions conservative. An array count excludes stack and library memory. The same model size can have different runtimes and work counts.

## What scaled in the compiler?

The [analyzer](../../native/bounds.py) follows an acyclic call graph and counts each function body once. For the largest program the two updates make up to 960,000 distance calls each and the 10,000 predictions make 160 each. That gives 3,520,000 calls to the same distance function, covering 2,759,680,000 pixel comparisons. The checker reports those counts without expanding the calls or running the training job.

A separate [graph experiment](../../native/scale/graphs.py) uses two calls to the preceding function at each level. At 17 functions it inferred 131,071 calls and the native meter observed 131,071. At 40 functions it inferred 1,099,511,627,775 calls in a median 0.325 ms on an already typed program. That exceeded the declared trillion-tick budget. The four largest cases were analyzed only. The expected count follows directly from the binary tree formula.

## Inspect without retraining

From `leash/` run `python3 -B tools/replay_scale.py` to recompute the archived comparisons. Use `make native-scale` to generate fresh results in `build/scale/`. The original hosted ZIP for the first comparison had SHA-256 `ab7901e2b719389d1945ea39a603fc0e5ffd611d528dca1ecb1870e0ea480a1d`.
