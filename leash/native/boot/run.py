#!/usr/bin/env python3
"""Boot the Leash executable as /init under an unprivileged QEMU process."""

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "native/boot/init.lsh"
QEMU = "qemu-system-x86_64"
LIMIT = 10_000
TIMEOUT = 120


def output(*args):
    return subprocess.check_output(args, text=True, env={**os.environ, "LC_ALL": "C"}).strip()


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ubuntu_kernel(work):
    """Resolve the current Ubuntu x86 kernel via APT. Never install the package."""
    for meta in ("linux-image-virtual", "linux-image-generic"):
        try:
            data = output("apt-cache", "--no-all-versions", "show", meta)
        except subprocess.CalledProcessError:
            continue
        match = re.search(r"^Depends:.*?\b(linux-image-[0-9][0-9.]+-[0-9]+-generic)\b",
                          data, re.MULTILINE)
        if match:
            break
    else:
        raise RuntimeError("update APT indexes on Ubuntu 24.04 amd64 or pass --kernel")
    package = match.group(1)
    subprocess.run(["apt-get", "download", package], cwd=work, check=True)
    deb, = work.glob("*.deb")
    subprocess.run(["dpkg-deb", "--extract", deb, work / "root"], check=True)
    image, = (work / "root/boot").glob("vmlinuz-*")
    return image, package + "=" + output("dpkg-deb", "--field", deb, "Version")


def make_initramfs(binary, target, input_path=None):
    # Write Linux's uncompressed newc format. The console is an archive entry
    # only, so no mount, mknod, privileges or device access on the runner.
    archive = bytearray()

    def add(ino, name, mode, data=b"", major=0, minor=0):
        label = name.encode("ascii") + b"\0"
        fields = (ino, mode, 0, 0, 2 if stat.S_ISDIR(mode) else 1, 0, len(data),
                  0, 0, major, minor, len(label), 0)
        archive.extend(("070701" + "".join(f"{x:08x}" for x in fields)).encode("ascii"))
        archive.extend(label)
        archive.extend(b"\0" * (-len(archive) % 4))
        archive.extend(data)
        archive.extend(b"\0" * (-len(archive) % 4))

    add(1, "dev", stat.S_IFDIR | 0o755)
    add(2, "dev/console", stat.S_IFCHR | 0o600, major=5, minor=1)
    add(3, "init", stat.S_IFREG | 0o755, binary.read_bytes())
    if input_path is not None:
        add(4, "input.u8", stat.S_IFREG | 0o400, input_path.read_bytes())
    add(5 if input_path is not None else 4, "TRAILER!!!", 0)
    target.write_bytes(archive)


def application_output(serial):
    # A timestamped printk may interrupt even a single /init line on ttyS0.
    # Remove its own line terminator only. Keep the raw console on disk.
    return re.sub(r"\[[ \t]*\d+\.\d{6}\] [^\n]*\n", "", serial)


def verify(serial):
    kernel = re.search(r"\bLinux version (\S+)", serial)
    if not kernel or "rdinit=/init" not in serial:
        raise RuntimeError("missing kernel banner or /init command line")
    if "Kernel panic" in serial or "Oops:" in serial:
        raise RuntimeError("guest kernel error")
    # Independent oracle: try divisors individually instead of using a sieve.
    primes = [n for n in range(2, LIMIT + 1)
              if all(n % k for k in range(2, math.isqrt(n) + 1))]
    expected = {"PID": 1, "LIMIT": LIMIT, "COUNT": len(primes), "SUM": sum(primes)}
    clean = application_output(serial)
    events = re.findall(r"^LEASH_([A-Z]+)\n([0-9]+)$", clean, re.MULTILINE)
    actual = [(key, int(value)) for key, value in events]
    frame = "".join(f"LEASH_{key}\n{value}\n" for key, value in expected.items()) + "LEASH_DONE\n"
    if actual != list(expected.items()) or frame not in clean:
        raise RuntimeError(f"incorrect serial results: {actual!r}, expected {expected!r}")
    return kernel.group(1), dict(actual)


def boot(kernel, archive, log, verifier=verify, timeout=TIMEOUT):
    args = [QEMU, "-no-user-config", "-nodefaults", "-machine", "pc", "-accel",
            "tcg,thread=single", "-cpu", "max", "-smp", "1", "-m", "512M",
            "-display", "none", "-monitor", "none", "-nic", "none",
            "-serial", "stdio", "-no-reboot", "-kernel", kernel, "-initrd", archive,
            "-append", "console=ttyS0,115200 rdinit=/init loglevel=7 printk.time=1"]
    start = time.monotonic()
    with log.open("wb") as stream:
        proc = subprocess.Popen(args, stdout=stream, stdin=subprocess.DEVNULL)
        try:
            while time.monotonic() - start < timeout:
                serial = log.read_bytes().replace(b"\r", b"").decode("utf-8", "replace")
                if proc.poll() is not None:
                    raise RuntimeError(f"QEMU exited before verification ({proc.returncode})")
                if "Kernel panic" in serial or "Oops:" in serial:
                    raise RuntimeError("guest kernel error")
                if "\nLEASH_DONE\n" in application_output(serial):
                    elapsed = time.monotonic() - start
                    version, results = verifier(serial)
                    return version, results, elapsed
                time.sleep(0.1)
            raise RuntimeError("guest did not finish in time")
        finally:
            # Stop only the emulator subprocess this script launched.
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--kernel", type=Path, help="existing x86_64 Linux bzImage, skips APT")
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    log = out / "serial.log"
    log.write_bytes(b"")
    report = out / "boot.json"
    report.write_text('{"verified":false}\n')
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        work = Path(tmp)
        init = work / "init"
        archive = work / "init.cpio"
        subprocess.run([sys.executable, "native/leashc.py", "build", "--static",
                        SOURCE, "-o", init], cwd=ROOT, check=True)
        if "INTERP" in output("readelf", "-lW", init) or "NEEDED" in output("readelf", "-dW", init):
            raise RuntimeError("/init requires dynamic libraries")
        if args.kernel:
            kernel, package = args.kernel.resolve(), "supplied"
        else:
            kernel, package = ubuntu_kernel(work)
        make_initramfs(init, archive)
        try:
            version, values, elapsed = boot(kernel, archive, log)
        except Exception:
            print(log.read_bytes()[-4096:].decode("utf-8", "replace"), file=sys.stderr)
            raise
        record = {
            "verified": True,
            "kernel_release": version,
            "kernel_package": package,
            "emulator": output(QEMU, "--version").splitlines()[0],
            "machine": "x86_64 pc, TCG, 1 vCPU, 512 MiB, no disks or NIC",
            "init": "static Leash executable /init",
            "observed": values,
            "oracle": "Python trial division",
            "seconds_to_marker": round(elapsed, 3),
            "sha256": {key: sha256(path) for key, path in (
                ("source", SOURCE), ("init", init), ("initramfs", archive),
                ("kernel", kernel), ("serial_log", log))},
        }
        report.write_text(json.dumps(record, indent=2) + "\n")
        print(report.read_text(), end="")


if __name__ == "__main__":
    main()
