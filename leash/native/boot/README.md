# Boot a Linux guest with a Leash init process

The test builds [init.lsh](init.lsh) as a statically linked x86-64 executable. The Linux kernel runs this file directly as PID 1. The guest archive contains only `/dev`, the console device entry and `/init`. The Leash program reports its process ID and runs the sieve of Eratosthenes through 10,000. An independent Python implementation tries divisors separately to check the count and sum.

This demonstrates the native runtime operating in a real Linux kernel's initial userspace. The kernel is the stock Ubuntu binary. Leash supplies the initial application. The test covers neither a desktop distribution nor a kernel implemented in Leash.

## Reproduce on an Ubuntu 24.04 x86-64 runner

The build requires Python 3.10+, a C compiler with static libc, GNU binutils, and QEMU. The GitHub-hosted runner already has the compiler and binutils. From the `leash/` directory run

```sh
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends qemu-system-x86
python3 native/boot/run.py --out build/boot
```

Run the Python harness as a regular user. It resolves a generic kernel through the Ubuntu image metapackage and uses `apt-get download` with local extraction. It does not install that kernel or change the runner's boot configuration. To reuse an existing Linux kernel without downloading a package, pass `--kernel /path/to/vmlinuz`. The kernel must support external initramfs archives and a built-in 8250 serial console. The standard build uses one emulated CPU with TCG, 512 MiB of guest RAM, no virtual disk and no network adapter.

## Inspect the evidence

- `build/boot/serial.log` contains the guest's Linux banner, kernel command line and program output.
- `build/boot/boot.json` records the verified result, version information, file digests, and wall time to the completion marker. This includes the emulator and kernel startup. It is unsuitable for comparing algorithm performance.

A passing run requires the kernel banner, `rdinit=/init`, the following program output, and a running emulator without a detected kernel panic. The numbers below are expected values. The observed values are in the run files.

```text
LEASH_PID
1
LEASH_LIMIT
10000
LEASH_COUNT
1229
LEASH_SUM
5736396
LEASH_DONE
```

After printing the marker, the guest init process waits. The host harness verifies the output and terminates only its own QEMU subprocess. There is a 120-second timeout. A failed run returns a nonzero status and preserves the available serial log. The temporary kernel, initramfs and executable disappear after the run.

[QEMU direct Linux boot](https://www.qemu.org/docs/master/system/linuxboot.html) describes the kernel and initrd arguments. The archive encoder follows the kernel's [initramfs buffer format](https://docs.kernel.org/driver-api/early-userspace/buffer-format.html), which allows a console entry inside the archive without creating a device on the host.
