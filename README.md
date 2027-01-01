# Vibe Coding Projects

A collection of independent software experiments and portfolio projects. Each project keeps its source code, dependencies, tests, and documentation in its own directory.

| Project | Description | Documentation |
| --- | --- | --- |
| [Leash](leash/) | A typed native language with a budget-aware optimizer. A Leash program trained a digit classifier as Linux PID 1. A larger native model reached 91.60% on MNIST. | [Compiler speedups and comparisons](leash/evidence/simd/) · [Optimizer](leash/evidence/optimizer/) · [Scaling](leash/evidence/scale/) · [OS runs](leash/evidence/native/) · [Report](leash/report/leash.pdf) |
| [Harness Atlas](harness-atlas/) | Interactive 3D engineering catalog for wire-harness protection systems | [Setup and usage](harness-atlas/README.md) |
| [Comma Lab](comma-lab/) | Semantic dashcam compression and experiments for the comma.ai video compression challenge | [Lab overview](comma-lab/README.md) · [Technical write-up](comma-lab/writeup/README.md) |
| [Lab Relay](lab-relay/) | Play a scripted research race and inspect a frozen Qwen model’s editor handoffs | [Run the demo](lab-relay/README.md) · [Qwen pilot](lab-relay/editors/README.md) |
| [After Hours Arcade](arcade-trio/) | A walkable neon arcade with seven live cabinets, a timed floor challenge and a 21-stage story | [Play online](https://arcade-trio.tuanngoccs50.workers.dev/) · [Documentation](arcade-trio/README.md) |
| [PhysCal-Flow](physcal-flow/) | 3D dice and pen simulations, with a handwriting measurement study awaiting hardware checks | [Open live lab](https://illustrious-respect-production-8d004de3.up.railway.app/) · [Setup guide](physcal-flow/lab/) · [Benchmark](physcal-flow/lab/BENCHMARK.md) · [Evidence review](physcal-flow/docs/DEC31_AUDIT.md) |

## Play After Hours Arcade

**[Play online for free](https://arcade-trio.tuanngoccs50.workers.dev/)** — no installation or account required.

To run locally, from this repository's root with Node.js 22.19+ and npm installed:

```bash
cd arcade-trio
npm ci
npm run dev
```

Open http://127.0.0.1:8787 and walk to a machine with WASD, the arrow keys or a tap. Press E or select Play to start a game. Choose **Story** to begin [The Last Ferry](arcade-trio/README.md#the-last-ferry). See the [arcade guide](arcade-trio/README.md) for Spark Rush, Glide Hockey Overdrive, controls, tests and deployment.

## Play Lab Relay

Open [lab-relay/index.html](lab-relay/index.html) from a local checkout. Compare two editors across 16 paired challenges, then try to beat them with four validation probes. The demo generates all data locally and needs no install.

## Run Harness Atlas

From this repository's root, with a compatible Node.js version and pnpm installed:

```bash
cd harness-atlas
pnpm install --frozen-lockfile
pnpm run dev
```

Open http://localhost:3000. The website's configuration and quality checks are in its project folder.

## Explore Comma Lab

Open [the experiment report](comma-lab/writeup/README.md) or download the project and open [the interactive write-up](comma-lab/writeup/index.html) in a browser. See [reproduction instructions](comma-lab/docs/runs.md) for the GPU experiments.
