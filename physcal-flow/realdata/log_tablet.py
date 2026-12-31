"""Linux evdev capture for a selected pen tablet. Run locally and stop with Ctrl-C.

Only stylus axes and pen proximity are used. The device is never grabbed.
Only a clean stop after the final lift publishes the CSV. Keep .partial files
for diagnosis and never use them as complete records.
"""
import argparse
import csv
import os
from pathlib import Path
import re
import struct
import sys
import time

EVENT = struct.Struct("@llHHi")
EV_SYN, EV_KEY, EV_ABS = 0, 1, 3
SYN_REPORT, SYN_DROPPED = 0, 3
PEN, X, Y, PRESSURE, DISTANCE = 0x140, 0, 1, 24, 25
PENCIL = 0x143
INK_TOOLS = (PEN, PENCIL)
STYLUS_TOOLS = range(0x140, 0x145)  # includes eraser, brush and airbrush
FIELDS = ("event_ns", "arrival_ns", "x_count", "y_count", "pressure", "distance")


class Dropped(RuntimeError):
    pass


class Reports:
    def __init__(self, axes):
        self.axes = axes.copy()
        self.tool = None
        self.used_tool = None
        self.pending = False
        self.previous = None
        self.gaps = 0
        self.total = 0

    def feed(self, event_ns, arrival_ns, kind, code, value):
        if kind == EV_SYN and code == SYN_DROPPED:
            raise Dropped("Kernel reported SYN_DROPPED. Repeat this take.")
        if kind == EV_KEY and code in STYLUS_TOOLS:
            self.pending = True
            if value:
                if code not in INK_TOOLS or self.used_tool not in (None, code):
                    raise Dropped(f"Unsupported or changed stylus tool 0x{code:x}")
                self.tool = self.used_tool = code
            elif self.tool == code:
                self.tool = None
        if kind == EV_ABS and code in self.axes:
            self.pending = True
            self.axes[code] = value
        if kind != EV_SYN or code != SYN_REPORT:
            return None
        self.pending = False
        pressure = self.axes[PRESSURE]
        if self.tool is None:
            if pressure:
                raise Dropped("Ambiguous pressure without stylus proximity")
            # Drivers can clear pressure and proximity in the same SYN_REPORT.
            if self.previous is None or self.previous[1] == 0:
                return None
        if event_ns > arrival_ns:
            raise Dropped("Clock mismatch between device and arrival times")
        if self.previous is not None:
            prev_ns, prev_pressure = self.previous
            if event_ns <= prev_ns:
                raise Dropped("Device event time repeated or moved backwards")
            # V14 measures the whole contact, including the interval to release.
            if prev_pressure > 0 and event_ns - prev_ns > 20_000_000:
                self.gaps += 1
                print(f"WARNING: contact gap {(event_ns-prev_ns)/1e6:.2f} ms", file=sys.stderr)
        self.previous = event_ns, pressure
        self.total += 1
        return (event_ns, arrival_ns, self.axes[X], self.axes[Y], pressure, self.axes.get(DISTANCE, ""))


def open_pen(device):
    # Linux input.h ioctl layout on x86-64 and aarch64. Validate before reading.
    import fcntl
    node = str(device.resolve(strict=True))
    if not re.fullmatch(r"/dev/input/event[0-9]+", node):
        raise ValueError("Choose the event node of the tablet pen")
    fd = os.open(node, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW)
    try:
        def read_request(number, size):
            data = bytearray(size)
            fcntl.ioctl(fd, 0x80004500 | (size << 16) | number, data)
            return data

        def supports(kind, code):
            bits = read_request(0x20 + kind, 96)
            return bool(bits[code // 8] & (1 << (code % 8)))

        if not any(supports(EV_KEY, c) for c in INK_TOOLS) or not all(supports(EV_ABS, c) for c in (X,Y,PRESSURE)):
            raise ValueError("Expected a stylus with absolute X, Y and pressure")
        fcntl.ioctl(fd, 0x400445A0, struct.pack("@i", time.CLOCK_MONOTONIC))
        pressed = read_request(0x18, 96)  # EVIOCGKEY
        if any(pressed[c // 8] & (1 << (c % 8)) for c in STYLUS_TOOLS):
            raise ValueError("Move the stylus away before starting capture")
        axes = {c: struct.unpack_from("@i", read_request(0x40+c,24))[0]
                for c in (X,Y,PRESSURE,DISTANCE) if supports(EV_ABS,c)}
        return fd, Reports(axes)
    except BaseException:
        os.close(fd)
        raise


def capture(device, out):
    if sys.platform != "linux" or EVENT.size != 24:
        raise RuntimeError("This adapter requires 64-bit Linux")
    partial = out.with_name(out.name + ".partial")
    if out.exists():
        raise FileExistsError(out)
    fd, reports = open_pen(device)
    try:
        with partial.open("x", newline="", buffering=1) as fp:
            writer = csv.writer(fp)
            writer.writerow(FIELDS)
            print("Recording. Start with the pen away from the tablet. Ctrl-C ends the log.", flush=True)
            try:
                while True:
                    try:
                        block = os.read(fd, 64 * EVENT.size)
                    except KeyboardInterrupt:
                        break  # stop only between blocks, after a complete lift
                    arrival = time.monotonic_ns()
                    if not block or len(block) % EVENT.size:
                        raise Dropped("Incomplete input event or device disconnected")
                    for sec,usec,kind,code,value in EVENT.iter_unpack(block):
                        row = reports.feed(sec*1_000_000_000 + usec*1000, arrival, kind,code,value)
                        if row is not None:
                            writer.writerow(row)
            finally:
                fp.flush()
                os.fsync(fp.fileno())
        if not reports.total or reports.gaps:
            raise Dropped("Missing samples or long contact gaps. Repeat this take.")
        if reports.pending or reports.previous[1]:
            raise Dropped("Incomplete report or missing final release")
    finally:
        os.close(fd)
    # Publish without ever overwriting another capture, even in a race.
    os.link(partial, out)
    partial.unlink()
    print(f"Saved {reports.total} reports from tool 0x{reports.used_tool:x}.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("device",type=Path,help="Explicit tablet pen /dev/input/eventN path")
    p.add_argument("output",type=Path,help="Fresh tablet.csv outside the repository")
    args = p.parse_args()
    os.umask(0o077)
    try:
        capture(args.device,args.output)
    except KeyboardInterrupt:
        p.exit(1, "Interrupted during capture. Keep partial file for diagnosis only.\n")
    except (Dropped,ValueError,OSError) as e:
        p.exit(1,f"Capture failed: {e}\n")
