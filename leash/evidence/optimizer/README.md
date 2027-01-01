# Can Leash choose a faster program under a hard work limit?

**Both hosts independently chose [middle-14](local/selected.lsh)** using only training images as calibration queries. That program had the fastest test median on each host. It processes 14 adjacent pixels per iteration, visits the middle rows first and stops comparing a losing template after any row. Its conservative work bound is 7,916,214,391 ticks. If the limit is lower, a grouped full scan can still qualify.

[Offline budget explorer](../../optimizer.html) · [Technical report, pages 13–14](../../report/leash.pdf) · [Source and reproduction](../../docs/OPTIMIZER.md) · [Replay checker](../../tools/replay_optimizer.py)

## Inspect any launch

The [tested commit](https://github.com/tuanngocfun/VCPs/commit/e6d545d0f9813fb9ee52f8c78747f385ea31e250) is common to both machines. The hosted workflow also checked compiler behavior on macOS and Windows and booted the two original Linux guests. These optimizer timings come from Ubuntu CPUs.

| Evidence | Shared Ubuntu host | Hosted Ubuntu |
| --- | --- | --- |
| Execution | [Slurm job 5356](local/slurm.txt) · [input hashes](local/inputs.sha256) | [Actions 53058755637](https://github.com/tuanngocfun/VCPs/actions/runs/53058755637) |
| All decisions and 51 launches per host | [Local log](local/trials.log) | [Hosted log](hosted/trials.log) |
| Calibration rounds, bounds, hashes, build sizes and choices at smaller caps | [Local search](local/search.json) | [Hosted search](hosted/search.json) |
| Test rounds, exit codes and two stress tests | [Local evaluation](local/evaluation.json) | [Hosted evaluation](hosted/evaluation.json) |
| Generated Leash program | [Local source](local/selected.lsh) | [Hosted source](hosted/selected.lsh) |
| NumPy reference used during calibration | [Local bytes](local/calibration.u8) | [Hosted bytes](hosted/calibration.u8) |

For each host, the 51 classifier launches comprise seven warmups, 21 timed calibration runs, 21 timed evaluations and two stress runs of the winner. The two rejected schedules were never compiled in these searches. The [independent test output](../scale/models/k16.u8) contains 125,440 learned bytes followed by 10,000 predictions. All seven eligible schedules reproduced every byte in every evaluation launch. Accuracy remained 9,160 of 10,000. The first 10,000 training images provided calibration queries. Test queries entered only after selection. All variants did the same training work at the level of the ML algorithm.

## Every schedule

Times are medians in milliseconds. In each phase the programs rotate through different starting positions. The number in a name is the number of pixels per inner loop iteration. The budget was 12,500,000,000 ticks for every candidate.

| Schedule | Static bound | Test ticks | Local calibration | Local test | Hosted calibration | Hosted test |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| full-1 | 12,252,854,391 | 12,105,765,909 | 7,125.247 | 7,379.657 | 3,937.341 | 3,845.244 |
| full-4 | 8,803,254,391 | 8,656,165,909 | 5,111.258 | 5,081.608 | 2,938.625 | 2,993.606 |
| full-14 | 7,324,854,391 | 7,177,765,909 | 4,692.521 | 4,592.897 | 2,628.584 | 2,690.595 |
| rows-1 | 12,844,214,391 | Refused | — | — | — | — |
| rows-4 | 9,394,614,391 | 6,213,449,659 | 3,644.308 | 3,658.539 | 2,126.983 | 2,142.404 |
| rows-14 | 7,916,214,391 | 5,282,273,299 | 3,479.535 | 3,536.651 | 2,012.719 | 1,997.619 |
| middle-1 | 12,844,214,391 | Refused | — | — | — | — |
| middle-4 | 9,394,614,391 | 5,035,626,788 | 3,269.047 | 3,325.821 | 2,062.035 | 1,958.789 |
| **middle-14** | **7,916,214,391** | **4,317,309,983** | **3,058.325** | **3,194.288** | **1,854.107** | **1,792.286** |

A missing measurement means the bound exceeded the cap. The [previous experiment](../scale/hosted-4/budget.log) ran both rejected implementations with runtime enforcement and observed two incomplete outputs. The new winner finished the first-row and last-row stress cases in 1,537,698,391 and 7,752,925,591 ticks, respectively. Both returned the analytically expected 135,440 bytes.

## What happens when the budget changes?

- Below 7,324,854,391 ticks, none of the nine candidates qualifies. A unit test runs the actual CLI one tick below this threshold and checks that no executable is emitted.
- From 7,324,854,391 through 7,916,214,390 ticks, only `full-14` fits.
- At 7,916,214,391 ticks, both width-14 row searches become eligible. On both hosts `middle-14` has the best calibration median from there through the tested cap.

This is a replay of eligibility and timing at the recorded cap. A real deployment should apply its own cap in the source file and retune. The search covers this finite family only.

## How much reuse is worthwhile?

The local tuner took 125.521 s including compilation. Its hosted counterpart took 72.851 s. These totals exclude preparation of inputs and NumPy references, later evaluations and stress runs. Divide search time by the difference in test medians, rounding up, to estimate the number of complete program uses needed to recover the search.

| Already available implementation | Local time saved | Local uses | Hosted time saved | Hosted uses |
| --- | ---: | ---: | ---: | ---: |
| Original full scan | 56.7% | 30 | 53.4% | 36 |
| Full scan with lowest bound | 30.5% | 90 | 33.4% | 82 |
| Earlier middle-first four-pixel implementation | 4.0% | 955 | 8.5% | 438 |

The estimates assume future costs resemble these three-round medians. The last row is particularly sensitive to timing noise. A user who already has the earlier implementation and runs infrequently has little reason to pay for an exhaustive search on this workload. A static choice based only on the smallest bound would miss the observed fastest program. No GPU comparison, guarantee of fastest execution or cross-dataset generalization follows from this study.

From `leash/`, run `python3 -B tools/replay_optimizer.py` without a compiler, NumPy installation or image dataset. The verifier regenerates the source family, checks the rewrite rules and bounds, replays the recorded decisions and checks the work arithmetic and output digests. Reproducing the actual timing experiment requires the [build and study commands](../../docs/OPTIMIZER.md).
