# How much work buys a better digit classifier?

[Run 53055652606](https://github.com/tuanngocfun/VCPs/actions/runs/53055652606) at [revision e9ac037c0681](https://github.com/tuanngocfun/VCPs/commit/e9ac037c06813085f63bf6d1edd07563f98b347c) · [Every trial](trials.log) · [10,000 paired predictions](predictions.csv) · [All counts and timings](summary.json) · [Methods and reproduction](../../native/scale/)

A 160-template classifier got **955 additional test digits right** on the same MNIST split. It fixed 1,204 errors and lost 249 correct answers. Its median training and prediction time was 17.1 times the original. The class with the largest improvement was 5, from 611 to 786 correct among 892 cases. All 10 classes had more correct answers. This is a controlled scaling exercise on one split and one initialization order.

## Every timed run in the first comparison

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

## What if we stop as soon as a template cannot win?

All remaining squared differences are nonnegative. Since ties go to the first template, a partial sum at least as large as the winning score eliminates a candidate. Two variants perform that test after every row. The middle variant reads rows in order 13, 14, 12, 15, …, 0, 27. Every launch in this comparison reproduced all 125,440 model bytes and 10,000 predictions from the complete search.

| Host run | Complete scan | Top to bottom | Middle first | Reduction vs complete | Raw numbers |
| --- | ---: | ---: | ---: | ---: | --- |
| [53056000771](https://github.com/tuanngocfun/VCPs/actions/runs/53056000771) | 2,820.531 ms | 2,248.224 ms | 2,031.910 ms | 28.0% | [12 trials](hosted-2/pruning.log) · [bounds](hosted-2/pruning.json) · [model runs](hosted-2/trials.log) |
| [53056412969](https://github.com/tuanngocfun/VCPs/actions/runs/53056412969) | 4,637.412 ms | 3,706.159 ms | 3,299.810 ms | 28.8% | [12 trials](hosted-3/pruning.log) · [bounds](hosted-3/pruning.json) · [model runs](hosted-3/trials.log) |
| [53056803909](https://github.com/tuanngocfun/VCPs/actions/runs/53056803909) | 4,087.968 ms | 3,911.301 ms | 3,246.158 ms | 20.6% | [12 trials](hosted-4/pruning.log) · [bounds](hosted-4/pruning.json) · [model runs](hosted-4/trials.log) |
| Shared Ubuntu, Slurm 5334 | 7,610.243 ms | 5,546.118 ms | 4,962.783 ms | 34.8% | [12 trials](local/pruning.log) · [bounds](local/pruning.json) · [model runs](local/trials.log) |

Compare medians within each row. Each comparison rebuilt its own complete scan, warmed each program once and measured three rotated rounds. All three also repeated the original four-model experiment. All four hosted prediction CSVs matched byte for byte. Run 53056000771 passed the scaling experiment and failed a separate guest serial check when Linux interrupted a PID marker. [The console fix](../../native/boot/test_serial.py) and both guest boots passed in run 53056412969.

| Distance calculation | Metered ticks | Compiler upper bound |
| --- | ---: | ---: |
| Complete | 12,105,765,909 | 12,252,854,391 |
| Top to bottom | 8,386,194,499 | 12,844,214,391 |
| Middle first | 6,711,699,333 | 12,844,214,391 |

The middle scan used 44.6% fewer ticks on MNIST. The worst-case upper bound increased by 4.8% because the compiler must allow every row check to run. The measured reduction depends on how soon the pixels distinguish a losing template.

## One coordinate changes the outcome

The [last experiment](../../native/limits/) used the same 12.5-billion-tick cap for every program. This value was chosen between the bounds above. The two artificial streams differ only in the position of one varying pixel. MNIST is the original three-pass stream. Each cell gives actual ticks on success or the exit status and output size on failure.

| Program | Strict build | MNIST | Row 13 | Row 27 |
| --- | --- | ---: | ---: | ---: |
| Complete | Accepted | 12,105,765,909 | 12,104,864,311 | 12,104,864,311 |
| Top to bottom | Refused | 8,386,194,499 | 7,082,311,191 | Exit 70 at 135,112 bytes |
| Middle first | Refused | 6,711,699,333 | 1,889,414,391 | Exit 70 at 135,112 bytes |
| Middle first, groups of four | Accepted | 5,035,626,788 | 1,643,213,191 | 9,229,446,391 |

Every complete output had 135,440 expected bytes. After a strict refusal the experiment built the same code with runtime enforcement alone. Both refusals had a concrete example of exhaustion. The output stopped 328 predictions short. Grouping four consecutive columns in the inner loop lowered the conservative bound to 9,394,614,391 ticks and completed all three inputs. The grouped version has only one trial per case here. Its timing is a diagnostic.

[All 12 outcomes](hosted-4/budget.log) · [Output sizes, digests, durations and diagnostics](hosted-4/budget.json) · [Four-column loop](../../native/limits/four.lsh.in)

## Local replication and complete native output

[Job status and memory accounting](local/slurm.txt) · [Full console transcript](local/slurm-5334.log) · [All 12 local budget cases](local/budget.json) · [Offline results viewer](../../scale.html)

Slurm job 5334 ran on a single shared-host CPU with no GPU. Its [source hashes](local/inputs.sha256) cover the compiler, runtime and experiments. The four [local medians](local/summary.json) in the order of the first table were 447.757, 1,306.381, 2,516.226 and 7,770.373 ms. All 10,000 rows matched [the hosted CSV](predictions.csv), including the label and every prediction. The complete scan ranged from 7,091.693 to 10,430.765 ms in the timing comparison. Three trials on a busy host give a limited estimate of speed.

The following files are the exact native stdout streams. Each begins with unsigned byte pixels ordered by digit, slot, row and column. The last 10,000 bytes are the test predictions. Both larger outputs were saved locally and matched the hosted digests. Each final template averages at least 37 examples.

| Model | Bytes | Reference cluster sizes |
| --- | ---: | --- |
| [10 templates, original and K=1](../native/ubuntu-local/raw.u8) | 17,840 | One mean per digit |
| [40 templates](models/k4.u8) | 41,360 | [K=4 assignments](models/k4_reference.json) |
| [160 templates](models/k16.u8) | 135,440 | [K=16 assignments](models/k16_reference.json) |

The [square program](../../native/apps/square.lsh) printed [10000](local/square.txt). Its [meter](local/square-meter.txt) matched the [4,100-tick bound](local/square.json) including 1,024 calls to `square`. The [local budget test](local/budget.log) and [application tests](local/portable.log) preserve the other outcomes.

## Inspect without retraining

From `leash/` run `python3 -B tools/replay_scale.py` to recompute the archived comparisons. Use `make native-scale` to generate fresh results in `build/scale/`. The original hosted ZIP for the first comparison had SHA-256 `ab7901e2b719389d1945ea39a603fc0e5ffd611d528dca1ecb1870e0ea480a1d`.
