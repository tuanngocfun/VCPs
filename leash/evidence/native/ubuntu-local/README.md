# Shared Ubuntu host · Slurm job 5248

[Read the actual process log](local.log) · [Scheduler record](slurm.psv) · [86 test cases](summary.json) · [Classifier](mnist.json) · [Filter trials](mnist_combined.json)

The job built [revision b8f3bdec169a](https://github.com/tuanngocfun/VCPs/commit/b8f3bdec169a37f61595daff606412e6f5562d1a) on Ubuntu 24.04.5 LTS, Linux 6.8.0-149-generic, x86-64, GCC 13.3.0, Python 3.12.3 and NumPy 2.2.6. Slurm allocated one CPU, 1.5 GiB of memory and no GPU. The job ran from 17:50:37 to 17:51:07 UTC on 31 December 2026 and finished with status 0. The elapsed 30 seconds include setup, dependency and data downloads, builds, tests, training and comparisons. [The two QEMU boots](../README.md) took place separately on hosted infrastructure.

## What to check

Follow-up job 5258 ran the saved executables through ordinary Linux pipes in four seconds on one CPU. It checked producer and consumer status using Bash `pipefail`. Each file starts with ten learned 28 × 28 grayscale templates in digit order and ends with 10,000 test predictions. Each predicted digit is one byte in the range 0–9. The three filtered files were identical, so one copy is kept.

**[Pipe commands and output hashes](stream.log)** · [Raw model and predictions](raw.u8) · [Filtered model and predictions](offset.u8)

After `make native-mnist`, run these commands from `leash/` in Bash.

```bash
set -euo pipefail
cd build/mnist/work
./centroid < input.u8 > raw.u8
cmp raw.u8 ../../../evidence/native/ubuntu-local/raw.u8
for filter in direct offset lut; do
    "./$filter" < input.u8 | ./centroid > "$filter.u8"
    cmp "$filter.u8" ../../../evidence/native/ubuntu-local/offset.u8
done
od -An -tu1 -j7840 -N20 raw.u8
```

## Measurements

- [Word counts](wc.txt) on [the classifier source](../../../native/mnist/centroid.lsh) agreed with system `wc` at 98 lines, 402 words and 2,497 bytes. Binary compression and decompression recovered the entire source. [The route](route.txt) solves [this maze](../examples/maze-input.txt) in 14 moves.
- All 86 application and diagnostic checks passed. The seven filter programs matched source evaluation on 1,792 bytes per backend. The [filter integration record](../mnist/mnist_bridge.json) and [budget-boundary results](../bounds/mnist_cost.json) matched byte for byte.
- The classifier scored 8,205/10,000 raw and 8,207/10,000 after filtering. Its native raw median was 399.053 ms. Local file-to-file medians were 516.549 ms for direct arithmetic, 467.990 ms for the offset table and 467.381 ms for full lookup. Three timed trials on a shared CPU leave substantial uncertainty.
- The [five CSV checksums](csv.sha256) were computed from the local files. Identical CSVs are stored once [next door](../mnist/). From `leash/` run `python3 -B tools/replay_native.py` to check them and reconstruct both models. Rebuild with `make native-test native-mnist` in a CPU allocation. The [source checksums](inputs.sha256) apply to the recorded revision. The [executable checksums](binaries.sha256) identify the local build, which can differ across compilers.
- The log replaces the absolute experiment path with `<out>` and strips trailing spaces. Binaries, working files and original image data stay local. The scheduler columns in `slurm.psv` are job ID, state, submission, start, end, allocated CPUs, requested memory, peak RSS and exit code. The batch step's peak RSS is a sampled job statistic. It does not isolate classifier memory.
