"""A short-lived parser process with Linux CPU, memory and parent wall-time limits."""

import json
import resource
import sys

from .extract import extract, tables


def main():
    resource.setrlimit(resource.RLIMIT_AS, (512 * 1024**2,) * 2)
    resource.setrlimit(resource.RLIMIT_CPU, (12, 13))
    name = sys.argv[1]
    data = sys.stdin.buffer.read()
    try:
        result = {"chunks": extract(name, data), "tables": [], "warning": ""}
        if name.lower().endswith((".xlsx", ".csv", ".tsv")):
            try:
                result["tables"] = tables(name, data)
            except ValueError as exc:
                result["warning"] = str(exc)
        print(json.dumps(result, ensure_ascii=False))
    except ValueError as exc:
        print(json.dumps({"error": str(exc)}))


if __name__ == "__main__":
    main()
