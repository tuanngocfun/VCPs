#!/bin/bash
# The calculation needs the original evidence and CPU only.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
srun --partition=gpu --account=lab --cpus-per-task=3 --mem=8G --time=00:30:00 \
    /data/ngocnt/physcal-flow/venv/bin/python -Bu -m ops.check_claims
