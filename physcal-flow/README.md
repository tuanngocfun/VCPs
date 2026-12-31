# PhysCal-Flow

**[Open the live 3D dice and pen lab](https://illustrious-respect-production-8d004de3.up.railway.app/)** · [Setup guide](lab/README.md) · [128-trial benchmark](lab/BENCHMARK.md) · [Independent review and repairs](docs/DEC31_AUDIT.md)

**Equipment checks only.** Gate 1 failed in simulation. Gate 2 remains open. Start with the [phone check and software repairs](docs/STEP2_READINESS.md). Both recording days are on hold. [Scientific plan](docs/STUDY_PLAN.md) · [Linux kit](realdata/LINUX.md) · [Software checks](results/STEP2_TOOLS.md)

**Can someone read what you write from video and sound, even when the pen tip is hidden?** A small study suggests yes. In [MotionLeak](https://arxiv.org/abs/2612.35017), an AI model read 15 of 20 handwritten messages exactly from silent video in which the page and the pen tip were hidden. Its authors recommend shielding your hand and pen when you write something sensitive.

This project asks a narrower question: how much does it help to calculate the pen's position from measurements? **So far, all results for a hidden pen are simulated. There is no real recording with a hidden tip yet.**

## What the study shows so far

1. **Geometry helped, but less than required.** With the calculated pen position, character error fell from 17.1% to 12.9% for 20 unseen simulated writers. The gain of 4.2 points missed the limit of 5 points that was set before the test. [Report](results/REHEARSAL.md)
2. **The result depends on the training procedure.** On eight development writers, the gain fell from 3.65 to 1.91 points when the position networks trained five times longer with a longer learning-rate schedule. This comparison cannot establish convergence or predict the effect on new writers. [Numbers](results/rehearsal/training_length.json)
3. **Millimetres do not tell you whether text is readable.** Two methods had position errors of 4.4 mm and 1.1 mm, and both misread 17.1% of the characters. [Table](results/REHEARSAL.md)
4. **Simulated sound makes the task too easy.** In the simulator, the scratching sound starts exactly when the pen touches the paper. A simple loudness threshold then finds pen lifts almost perfectly (F1 0.96 to 0.97). [Audit](docs/SIMULATOR_NOTE.md)
5. **Try a simple method first.** On simulated dice, a lookup table gave better forecasts than the neural model. [Audit](docs/SIMULATOR_NOTE.md)

## What is missing

Real recordings. [The recording standard](realdata/DATA_SPEC.md) describes how to film a hidden pen while a tablet measures the true path, and [the kit](realdata/README.md) checks each session. Full sessions have only been tested in simulation. Keep bench work local and self-only. Defer recruitment until Gate 2, approval or written exemption, and pilot preparation are complete.

## License

- **Code:** [MIT](LICENSE). This includes scripts, configuration files and JSON schemas.
- **Documents, figures, result tables and printable sheets:** [CC BY 4.0](LICENSE-docs). Please credit "PhysCal-Flow by tuanngocfun" and link to this folder.

Both licenses cover this folder only. The datasets named in the documents are not included and keep their own licenses. One figure, `realdata/figures/example_session.png`, shows letter shapes from [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) (CC BY 4.0).

## Detailed results

**[Real-size rehearsal · Gate 1 failed](results/REHEARSAL.md)**. Calibrated geometry reduced character error from 17.11% to 12.94% on simulated strings. The 4.17-point gain missed the five-point requirement. On development writers, about half of the gain disappeared when the position networks trained five times longer. [Protocol](docs/STEP1_PROTOCOL.md) · [Reproduction](docs/REHEARSAL.md)

**[Simulator audit and corrections](docs/SIMULATOR_NOTE.md)** covers the four historical rounds and the simple controls. The pilot failed both written gates. Character error on real recordings with a hidden pen tip remains unknown.

PhysCal-Flow studies synthetic pen-tip reconstruction and dice release inference. A separate OnHW benchmark evaluates recorded camera and pen signals against tablet coordinates.

**[Synchronization and writer generalization](results/SYNC.md)** compares shared and separate predictors, checks whether correcting audio delays helps, and evaluates missing tablet coordinates across writers. [Reproduce the study](docs/sync_reproduce.md).

**[Tracking, sound and real handwriting results](results/ROBUSTNESS.md)** cover 75 new neural fits, classical controls, two independent synthetic holdouts, handwriting from 11 writers replayed in simulation, a one-writer real benchmark and sensitivity to dice release errors. See the [study protocol](docs/robustness_protocol.md) and [reproduction guide](docs/robustness_reproduce.md).

**Start with the [independent review and follow-up experiments](results/REVIEW.md).** The archived pilot's decision to retain reinforcement learning conflicts with the written gate. Its pen probe used true pose, and the original MuJoCo run interpreted release spin in the wrong frame. The follow-up preserves v0 and evaluates a separate corrected holdout.

| Review material | Contents |
| --- | --- |
| [Pen reconstruction](docs/review_track_a.md) | Geometry, sensor controls, contact timing and model capacity |
| [Dice inference](docs/review_track_b.md) | Release strata, angular velocity, finite sampling and direct face baselines |
| [Statistics](docs/review_statistics.md) | Gate implementation, paired uncertainty, calibration and compute budgets |
| [Protocol](docs/review_protocol.md) · [Exploratory extension](docs/review_extension.md) · [Reproduction](docs/review_reproduction.md) | Comparisons, splits, scoring and the single-MIG Slurm workflow |

## Original design documents

These plans describe the intended project. The reviews above identify deviations in the implementation.

| Document | Contents |
| --- | --- |
| [00_council_synthesis_and_ranking.md](docs/00_council_synthesis_and_ranking.md) | Complete 2-round, 5-agent adversarial debate, 12 forensic defects caught in seed ideas, Round 2 score adjudication, and Tier 1–4 ranked portfolio (with explicit demotions & rejections). |
| [01_domain_logics_and_math.md](docs/01_domain_logics_and_math.md) | Locked OT Flow Matching convention, singularity-free bounded SDE ($\sigma_t = \sigma_0\sqrt{t(1-t)}$), exact $O(\Delta t)$ closed-form KL, noise-floor-clipped GRPO advantage, Anti-Bayesian Gibbs Double-Counting theorem, Track A 3D dynamic-slant + Fischer–Burmeister complementarity, Track B 6D $SO(3)$ + 3-solver chaos stack. |
| [02_use_cases_and_flows.md](docs/02_use_cases_and_flows.md) | Concrete actors, Use Cases `UC1–UC7`, and Mermaid operational/sequence flows (master kill-gate flow, 3-way firewall flow, causal ladder parity flow, Slurm storage-guard flow). |
| [03_c4_architecture.md](docs/03_c4_architecture.md) | Complete 4-Level C4 Model (Level 1 System Context, Level 2 Container, Level 3 Component, Level 4 Code/Data-Contract Class Diagrams) + static AST firewall spec. |
| [04_plan_general.md](docs/04_plan_general.md) | **General Plan:** Vision, core falsifiable thesis, honest Zero-Hardware-First claim boundaries, dual-use ethics, and venue trajectory. |
| [05_plan_overview.md](docs/05_plan_overview.md) | **Overview Plan:** Phase 0 → Phase 3 incremental roadmap, `gpu-a240` Slurm resource profiles, Kill-Gate Matrix `G0–G4`, and engineering risk register. |
| [06_plan_detailed.md](docs/06_plan_detailed.md) | **Detailed Plan:** Exact dataset schemas, model specs (`B0–B5`), negative controls (`NC1–NC6`), calibration/statistical protocol, Slurm commands, and Opus 5.6 / Astra 6.3 pre-audit checklist. |
| [PHASE0_REPORT.md](results/PHASE0_REPORT.md) | Historical pilot output at `3af0127`. Read with the [review](results/REVIEW.md) before using its conclusions. |

## Evidence and reproducibility

The original [v0 manifest](manifests/dataset_sha256.json) records 10,500 pen clips and 16,998 dice rolls. The main [review tables](results/review/) include per-seed scores and paired comparisons. Heavy artifacts live outside Git. The review reads the v0 data and checkpoint without modifying them and writes to a new campaign under `experiments/meta-harness`.

Run the following from this folder on the configured Slurm host. See the [reproduction guide](docs/review_reproduction.md) for prerequisites.

```bash
bash slurm/reproduce_review.sh
```

The original [pilot script](slurm/phase0_pilot_10g.sh) and [Track B continuation](slurm/phase0_exp2_10g.sh) belong to the historical workflow. They target v0 paths and can overwrite the original files.
