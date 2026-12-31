#!/usr/bin/env bash
# Local fixtures only. No model training or publication.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
workspace="${META_HARNESS_WORKSPACE:-/home/ngocnt}"
run_name="physcal-recording-$(date -u +%H%M%S)-$$"
bash "$workspace/scripts/new_experiment.sh" "$run_name"
run="${EXPERIMENT_ROOT:-$workspace/experiments}/$(date +%F)_$run_name"
test -d "$run/logs"
export TMPDIR="$run" XDG_CACHE_HOME="$run/cache" MPLCONFIGDIR="$run/cache/mpl"
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
cv=/data/ngocnt/physcal-review/venv/bin/python
py=/data/ngocnt/physcal-flow/venv/bin/python
fixture=/data/ngocnt/physcal-review/root/rehearsal/full_v5
phone=/data/ngocnt/physcal-review/root/feel-good.mov
cpu=(srun --partition=gpu --account=lab --cpus-per-task="${CHECK_CPUS:-2}" --mem=8G --time=00:30:00)
exec > >(tee "$run/logs/checks.log") 2>&1
git rev-parse HEAD
"${cpu[@]}" "$py" -B -m pytest -q -p no:cacheprovider
"${cpu[@]}" "$cv" -Bu realdata/make_prompts.py --stage self --writer W001 --session S01 --seed 123 --out "$run/results/prompts"
"${cpu[@]}" "$cv" -Bu realdata/check_labels.py
"${cpu[@]}" "$cv" -Bu realdata/check_capture.py
"${cpu[@]}" "$cv" -Bu realdata/check_export.py --fixture "$fixture" --phone "$phone" --work "$run"
"${cpu[@]}" "$cv" -Bu realdata/track_marks.py "$fixture/T01/video.mov" "$run/tracks.csv" --view A --order-frame 0 --m1 735 1265
"${cpu[@]}" "$cv" -Bu realdata/check_vision.py --movie "$fixture/T01/video.mov" --tracks "$run/tracks.csv"
"${cpu[@]}" "$cv" -Bu realdata/check_inputs.py "$fixture/T01" "$run/tracks.csv" "$run" --full
echo "Software checks passed. No hardware gate was attempted."
