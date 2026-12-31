# Train the digit classifier as the first Linux process

The guest runs the same [Leash classifier](../mnist/centroid.lsh) as the native [MNIST experiment](../mnist/README.md). Linux loads the static executable as `/init`, PID 1. The kernel and device drivers come from Ubuntu. Leash supplies the userspace application.

## Reproduce

Use an Ubuntu 24.04 amd64 runner with the native build dependencies, NumPy, static C libraries, GNU binutils, `qemu-system-x86_64` and current APT package indexes. From the `leash` directory run the following.

```sh
python3 -B native/mnist/run.py --out build/mnist
python3 -B native/boot/digits.py --mnist build/mnist --out build/guest
```

The first command creates the checked host outputs and input stream. If those files still exist from a previous run of the same source, only the second command is needed. Supply `--kernel /path/to/bzImage` to use a local x86-64 Linux image instead of downloading and extracting the default Ubuntu kernel package. The harness does not install a kernel.

## What crosses the VM boundary

The harness checks the native run’s source and input digests. It compiles the unchanged classifier with `--static --linux-init-stream` and checks the ELF for an interpreter or shared library dependencies. A temporary initramfs contains the executable, a console device entry and `/input.u8`. This read-only file holds 60,000 labeled training examples followed by 10,000 unlabeled test images. Test labels and the host’s predictions stay outside the guest.

QEMU emulates one x86-64 CPU with TCG and 512 MiB of RAM. There is no guest disk or network adapter. The stream runtime reads the input file and encodes its output as lowercase hexadecimal for serial transport. The host requires a PID of 1, exit status zero and one complete output frame. It decodes the 35,680 hexadecimal characters and compares all 7,840 centroid bytes and 10,000 predictions with the NumPy-checked native run. It also checks the SHA-256 digest of the concatenated output and scores the guest predictions against the test labels on the host.

## Read the evidence

- `build/guest/serial.log` preserves the kernel banner, command line and complete program output. The parser removes timestamped kernel messages from a working copy of the program frame.
- `build/guest/guest.json` records the kernel release, emulator version, digests, measured seconds to completion marker, prediction agreement and held-out accuracy. Look under `observed` for the score. The file reports `verified: false` until all checks pass.

Elapsed time includes Linux boot, emulated CPU work and serial transport. Comparing it directly to native inference time would mix different measurements. The harness terminates its own QEMU process after verifying the completion marker and removes the temporary initramfs. The input cache under `build/mnist/work/` remains local and is excluded from the published evidence.
