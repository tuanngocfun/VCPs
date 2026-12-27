#!/bin/bash
#SBATCH --account=lab
#SBATCH --partition=gpu
#SBATCH --cpus-per-task=3
#SBATCH --mem=9G
#SBATCH --time=00:35:00
#SBATCH --qos=normal
set -euo pipefail
: "${RESULTS_DIR:?use a separate results directory for each stage}"
: "${LOGS_DIR:?use a separate logs directory for each stage}"
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
export XDG_CACHE_HOME="$RESULTS_DIR/cache" TMPDIR="$RESULTS_DIR/tmp"
export CUDA_CACHE_PATH="$XDG_CACHE_HOME/cuda" MPLCONFIGDIR="$XDG_CACHE_HOME/matplotlib"
mkdir -p "$TMPDIR" "$XDG_CACHE_HOME"
echo "Running $* on $HOSTNAME, job $SLURM_JOB_ID at $(date -u)"
git rev-parse HEAD
sha256sum manifests/dataset_sha256.json configs/phase0_10g.yaml
exec "${PHYSCAL_PYTHON:-/data/ngocnt/physcal-flow/venv/bin/python}" -Bu -m "$@"
