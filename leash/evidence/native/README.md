# Leash 2 run records

[Run 53007940674](https://github.com/tuanngocfun/VCPs/actions/runs/53007940674) built revision [da4cbb0f43b0](https://github.com/tuanngocfun/VCPs/commit/da4cbb0f43b08f1b692b1b59e5dd093c13e45714). All five jobs passed. [The archive manifest](origin.json) lists the six downloaded ZIP digests. The extracted output files live here so they outlast the temporary workflow artifacts. The three portability archives had identical example files. [Examples](examples/) stores one copy.

## Start with the output

**Shared host replication.** [Slurm job 5248](ubuntu-local/) ran the applications, the full digit experiment and the work-boundary checks on Ubuntu 24.04.5 using a single CPU. [Open its transcript](ubuntu-local/local.log) or [compare the classifier output](ubuntu-local/mnist.json) with [the hosted baseline](mnist/mnist.json).

**Follow-up experiment.** [Run 53009713910](https://github.com/tuanngocfun/VCPs/actions/runs/53009713910) used [revision ac3201849483](https://github.com/tuanngocfun/VCPs/commit/ac32018494838a7a49292fb54e90ec23f3184d2b). Its [whole-program bounds and six execution records](bounds/mnist_cost.json) show that output equality alone missed failures at line 28. At one tick below each bound, the default runtime wrote all 54,940,000 bytes before returning status 70. With `--require-bound` all three insufficient builds stopped before compilation. The five CSV files matched the earlier archive byte for byte. The `mnist` ZIP had SHA-256 `7b5df5402314198d7bc8061918550fcb2a81702ea7dd746d4f2a9f1872b90f2c`.

| Question | Open these files |
| --- | --- |
| What did the program predict? | [10,000 test labels and predictions](mnist/mnist_predictions.csv) · [Confusion matrix](mnist/mnist_confusion.csv) · [Learned templates](mnist/mnist_centroids.csv) |
| What came directly out of the Linux processes? | [Pipeline transcript](ubuntu-local/stream.log) · [Unfiltered stdout](ubuntu-local/raw.u8) · [Filtered stdout](ubuntu-local/offset.u8) |
| Which answers changed? | [All paired predictions](mnist/mnist_paired.csv) · [Filtered templates](mnist/mnist_filtered_centroids.csv) · [Comparison](mnist/mnist_combined.json) |
| Did Linux actually start the classifier? | [Unedited console](guest/serial.log) · [Guest result](guest/guest.json) · [Boot command](../../native/boot/digits.md) |
| Can another program boot? | [Sieve console](boot/serial.log) · [Sieve result](boot/boot.json) · [Leash source](../../native/boot/init.lsh) |
| Where are the measurements? | [Host log](mnist/mnist.log) · [Inputs, timings and digests](mnist/mnist.json) · [Filter trials](mnist/mnist_combined.log) |
| What was refused? | [One step short](mnist/mnist_tight.leash) · [Planner explanation](mnist/mnist_tight.txt) · [All six filter implementations](mnist/mnist_bridge.json) |
| Where are the small inputs? | [Maze](examples/maze-input.txt) → [Path](examples/maze-output.txt) · [Source corpus](examples/wc-input.txt) → [Counts](examples/wc-output.txt) · [Binary round trip](examples/rle-sample.txt) |

## Native application runs

The suite launches six native binaries. It counts words, encodes and decodes bytes, finds shortest paths, tests the language runtime and feeds invalid programs to the compiler. A passing check can include an expected nonzero exit. Each summary stores exit codes and output hashes for executed cases. The checker also compares with the system `wc` on POSIX.

| Hosted system | Cases | Detailed evidence |
| --- | ---: | --- |
| Ubuntu 24.04 · x86-64 | 86/86 | [Transcript](portable-ubuntu-24.04/transcript.txt) · [Cases](portable-ubuntu-24.04/summary.json) · [Diagnostics](portable-ubuntu-24.04/diagnostics.txt) |
| macOS 15 · ARM64 | 86/86 | [Transcript](portable-macos-15/transcript.txt) · [Cases](portable-macos-15/summary.json) · [Diagnostics](portable-macos-15/diagnostics.txt) |
| Windows Server 2022 · AMD64 | 86/86 | [Transcript](portable-windows-2022/transcript.txt) · [Cases](portable-windows-2022/summary.json) · [Diagnostics](portable-windows-2022/diagnostics.txt) |

Only the application suite ran on all three systems. The complete MNIST, C++ filter integration and QEMU experiments ran on Ubuntu.

## Digit classification on the host and as PID 1

The [classifier](../../native/mnist/centroid.lsh) consumes a 54,940,000-byte stream made from the four public [MNIST](https://www.tensorflow.org/datasets/catalog/mnist) files. [The input builder](../../native/mnist/run.py) pins compressed hashes and verifies the split sizes. Each training record supplies one digit and 784 grayscale values. Test records contain pixels alone. The reference process retains the test labels.

Training and prediction produced 7,840 learned bytes and 10,000 predicted digits. The host and guest produced identical outputs. The independent NumPy reference agreed on every byte. Accuracy against real test labels was **8,205 / 10,000**. The native median was 182.597 ms across three launches after a warmup. Each launch includes training, inference and I/O. It excludes setup and NumPy verification.

A stock Ubuntu 6.8.0-163-generic x86-64 kernel under QEMU started the same classifier source compiled as a static `/init`. Search the console for `Run /init as init process` and `LEASH_PID`. Between `LEASH_HEX` and `LEASH_STATUS` are 35,680 hexadecimal characters encoding all 17,840 output bytes. Time-stamped kernel messages share that console. Launch through the completion marker took 6.616 seconds including emulation, kernel startup and serial transmission. No host kernel, bootloader or disk was modified. A separate boot ran a sieve as PID 1 and counted 1,229 primes through 10,000 with sum 5,736,396.

## How the two compilers interacted

The [Leash 2 transform](../../native/mnist/transform.lsh) calls a filter produced by the C++ Leash 1 planner. [The compiler](../../native/leashc.py) checks the supplied plan against its source on all 256 inputs, then embeds that representation into the executable. The program preserves the 60,000 labels and transforms all 54,880,000 pixels. [The experiment](../../native/mnist/combined.py) checks every output byte with independent widened array arithmetic. Then it retrains the same classifier on each transformed stream.

| Filter | Lookup bytes | Filter steps | Median elapsed | Evidence |
| --- | ---: | ---: | ---: | --- |
| Direct | 0 | 384,160,000 | 264.401 ms | [Source](mnist/mnist_direct.leash) · [Plan](mnist/mnist_direct.json) |
| Offset | 17 | 274,400,000 | 264.533 ms | [Source](mnist/mnist_offset.leash) · [Plan](mnist/mnist_offset.json) |
| Full lookup | 256 | 164,640,000 | 264.420 ms | [Source](mnist/mnist_lut.leash) · [Plan](mnist/mnist_lut.json) |

These are file-to-file filter timings with a warmup and three trials in rotated order. The clock includes process launch and buffered I/O, excludes durable flush and classification. The step model charges filter calls alone. It did not predict a meaningful speed advantage in this experiment.

All three plans produced identical transformed streams and predictions. Preprocessing changed 42 answers relative to the unfiltered baseline. It fixed 17 errors, lost 15 correct answers and switched 10 errors to other wrong digits. This gives **8,207 / 10,000**. The two additional correct answers are too little evidence to claim a general gain.

| Zero-based test index | Truth | Raw | Filtered | Interpretation |
| ---: | ---: | ---: | ---: | --- |
| 295 | 4 | 4 | 9 | Lost |
| 319 | 5 | 3 | 5 | Fixed |
| 582 | 8 | 1 | 2 | Changed error |

## Reproduce from the repository's `leash/` directory

```sh
python3 -B tools/replay_native.py
python3 -B tools/show_digits.py evidence/native/mnist build/digits.html
```

Both commands use only Python 3.10+ standard libraries. Open `build/digits.html` offline. Replay checks the archived rows, plans, serial bytes and platform records. Rerunning the actual binaries requires the build tools below.

```sh
make native-test
make native-mnist
make native-guest
```

Use a Linux environment with GNU Make, C++20, GCC or Clang, and Python 3.10+ with NumPy 2.2.6 for MNIST. Guest tests also require QEMU, static libc, binutils and a kernel. [The workflow](../../../.github/workflows/leash-native.yml) shows exact runner setup. For separate Windows or macOS runs, follow the [language reference](../../native/README.md). Fresh results go to `build/portable/`, `build/mnist/`, `build/boot/` and `build/guest/`. The input stream, executable files and MNIST downloads stay under the ignored build directory. Kernel packages, compiler builds and elapsed times can vary across reruns.
