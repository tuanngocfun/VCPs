"""Derive per-case comparisons from raw samples, after full offline replay."""
import csv
from pathlib import Path
from statistics import geometric_mean, median, quantiles
import sys

from replay import ARCHIVE, LANGUAGES, comparable, replay, require


def groups(folder, filename):
    result = {}
    with (folder / filename).open(newline="") as fp:
        for row in csv.DictReader(fp):
            group = result.setdefault(row["case"], {}).setdefault(row["language"], [])
            group.append({k: int(v) for k, v in row.items() if k not in ("case", "language", "sha256")})
    return result


def distribution(rows):
    # First row is a recorded warmup. Linux may report zero RSS for a small process.
    samples = rows[1:]
    wall = [r["wall_ns"] for r in samples]
    cpu = [r["user_us"] + r["system_us"] for r in samples]
    rss = [r["maxrss_kib"] for r in samples]
    q1, _, q3 = quantiles(wall, n=4, method="inclusive")
    return dict(warmup_ns=rows[0]["wall_ns"], wall_ns=wall, median_ns=median(wall),
                q1_ns=q1, q3_ns=q3, cpu_us=cpu, median_cpu_us=median(cpu),
                rss_kib=rss, median_rss_kib=median(rss) if min(rss) > 0 else None,
                bytes=rows[-1]["bytes"])


def compare(left, right):
    la, rb = left["wall_ns"], right["wall_ns"]
    a, b = left["median_ns"], right["median_ns"]
    wins = sum(x < y for x, y in zip(la, rb))
    losses = sum(y < x for x, y in zip(la, rb))
    faster = a <= 0.95 * b and wins >= 7
    slower = b <= 0.95 * a and losses >= 7
    return dict(wins=wins, losses=losses, ratio=a/b,
                decision="faster" if faster else "slower" if slower else "unclear")


def summarize(folder):
    report = replay(folder)
    timings, builds = groups(folder, "trials.csv"), groups(folder, "builds.csv")
    programs, cases = {}, {}
    for key, item in report["programs"].items():
        programs[key] = dict(bound=item["leash_bound"], reason=item["reason"], budget=item["budget"],
                             sources={lang: src["lines"] for lang, src in item["sources"].items()},
                             builds={lang: distribution(builds[key][lang]) for lang in LANGUAGES})
    for key, item in report["cases"].items():
        run = {lang: distribution(timings[key][lang]) for lang in LANGUAGES}
        comparisons = {lang: compare(run["leash"], run[lang]) for lang in LANGUAGES[1:]}
        cases[key] = dict(**item, runs=run, comparisons=comparisons)
    pairs = {}
    for other in LANGUAGES[1:]:
        results = [c["comparisons"][other]["decision"] for c in cases.values()]
        ratios = {p: geometric_mean(c["comparisons"][other]["ratio"] for c in cases.values()
                                   if c["program"] == p) for p in programs}
        pairs[other] = dict(counts={s: results.count(s) for s in ("faster", "slower", "unclear")},
                            by_program=ratios, ratio=geometric_mean(ratios.values()))
    return dict(environment=report["environment"], programs=programs,
                cases=cases, pairs=pairs), comparable(report)


def export(archive, out):
    out.mkdir(exist_ok=True, parents=True)
    summaries = {}
    previous = None
    for name in ("local", "hosted"):
        summary, signature = summarize(archive / name)
        require(previous is None or previous == signature, "inputs or reference files differ")
        previous = signature
        summaries[name] = summary
        print(name, "Leash compared to each peer, lower time ratio is better")
        for peer, result in summary["pairs"].items():
            print(peer, result["counts"], f"program-balanced time ratio {result['ratio']:.4f}")
    with (out / "sensitivity.csv").open("w", newline="") as fp:
        writer = csv.writer(fp, lineterminator="\n")
        writer.writerow(["host", "peer", "program_omitted", "leash_time_over_peer"])
        for host, summary in summaries.items():
            for peer, result in summary["pairs"].items():
                programs = result["by_program"]
                writer.writerow([host, peer, "none", result["ratio"]])
                for omitted in programs:
                    ratio = geometric_mean(v for k, v in programs.items() if k != omitted)
                    writer.writerow([host, peer, omitted, ratio])
    with (out / "metrics.csv").open("w", newline="") as fp:
        writer = csv.writer(fp, lineterminator="\n")
        writer.writerow(["host", "case", "language", "median_ms", "q1_ms", "q3_ms", "median_cpu_ms",
                         "median_peak_kib", "units_per_second", "unit", "leash_time_over_peer",
                         "leash_faster_rounds", "leash_slower_rounds", "leash_decision"])
        for host, summary in summaries.items():
            for key, item in summary["cases"].items():
                for lang, t in item["runs"].items():
                    cmp = item["comparisons"].get(lang)
                    writer.writerow([host, key, lang, t["median_ns"]/1e6, t["q1_ns"]/1e6, t["q3_ns"]/1e6,
                                     t["median_cpu_us"]/1e3, t["median_rss_kib"], item["units"]*1e9/t["median_ns"],
                                     item["unit"], *([cmp["ratio"], cmp["wins"], cmp["losses"], cmp["decision"]]
                                                     if cmp else [None]*4)])
    with (out / "build-metrics.csv").open("w", newline="") as fp:
        writer = csv.writer(fp, lineterminator="\n")
        writer.writerow(["host", "program", "language", "operation", "median_ms", "median_peak_kib",
                         "file_kind", "file_bytes", "source_lines"])
        for host, summary in summaries.items():
            for p, data in summary["programs"].items():
                for lang, build in data["builds"].items():
                    writer.writerow([host, p, lang, "syntax check" if lang == "lua" else "build",
                                     build["median_ns"]/1e6, build["median_rss_kib"],
                                     "script" if lang == "lua" else "executable", build["bytes"],
                                     data["sources"][lang]])
    return summaries


if __name__ == "__main__":
    export(ARCHIVE, Path(sys.argv[1]))
