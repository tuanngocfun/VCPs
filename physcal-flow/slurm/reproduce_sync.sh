#!/bin/bash
# Submit CPU stages and one GPU training stage, keeping earlier study evidence read-only.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd -P)"
export META_HARNESS_WORKSPACE="${META_HARNESS_WORKSPACE:-/home/ngocnt}"
export META_HARNESS_ROOT="${META_HARNESS_ROOT:-$META_HARNESS_WORKSPACE/experiments/meta-harness}"
export ROBUSTNESS_LOOPS="${ROBUSTNESS_LOOPS:-$META_HARNESS_ROOT/2026-12-26_physcal-robustness/loops}"
export PYTHONDONTWRITEBYTECODE=1
for file in loop-001_datasets/results/real_train.npz loop-009_sound/results/sound.npz \
            loop-010_audio/results/sound_video_811.pt loop-013_kernel/results/kernel_model.npz; do
    if [[ ! -r "$ROBUSTNESS_LOOPS/$file" ]]; then
        echo "Missing $file. See docs/sync_reproduce.md for the previous campaign." >&2
        exit 1
    fi
done
harness="$META_HARNESS_WORKSPACE/scripts/meta_harness.py"
campaign="$(python3 -B "$harness" init "physcal-sync-repeat-${1:-$(date -u +%H%M%S)-$$}")"
echo "New campaign $campaign"
python3 -B - "$campaign" <<'PY'
import json, sys
from pathlib import Path
path = Path(sys.argv[1])/"campaign.json"
config = json.loads(path.read_text())
config["selection_policy"] = "paired-lift-f1-and-position-rmse"
path.write_text(json.dumps(config, indent=2)+"\n")
PY

register_sync_stage() {
    local name="$1" stage
    shift
    stage="$(python3 -B "$harness" add-loop "$campaign" "$name")"
    {
        printf '#!/bin/bash\nset -euo pipefail\ncd %q\n' "$root"
        printf 'export REVIEW_LOOPS="$CAMPAIGN_DIR/loops" ROBUSTNESS_LOOPS=%q\n' "$ROBUSTNESS_LOOPS"
        printf 'sbatch --wait --job-name=phys-%s --output="$LOGS_DIR/%%x-%%j.out" --export=ALL,RESULTS_DIR,LOGS_DIR' "$name"
        printf ' %q' "$@"
        printf '\n'
    } > "$stage/commands.sh"
}

cpu=(--cpus-per-task=3 --mem=8G slurm/review.sh)
register_sync_stage holdout --cpus-per-task=1 --mem=4G slurm/review.sh physics.sync_holdout
register_sync_stage models --gres=gpu:a100_2g.10gb:1 --cpus-per-task=3 --mem=10G slurm/review.sh models.sync_models
register_sync_stage sweep "${cpu[@]}" eval.sync_sweep
register_sync_stage tablet "${cpu[@]}" ops.sync_tablet
register_sync_stage writers "${cpu[@]}" eval.sync_writers
register_sync_stage digits "${cpu[@]}" eval.sync_digits
register_sync_stage onhw "${cpu[@]}" eval.sync_onhw
register_sync_stage tests --cpus-per-task=1 --mem=5G slurm/review.sh pytest -q -p no:cacheprovider tests
register_sync_stage compare "${cpu[@]}" eval.sync_models
register_sync_stage figures "${cpu[@]}" eval.sync_figures
register_sync_stage calibration "${cpu[@]}" eval.sync_calibration
python3 -B "$harness" validate "$campaign"
for stage in 008 001 002 003 004 005 006 007 009 010 011; do
    python3 -B ops/review_loop.py "$campaign" "loop-$stage"
done
python3 -B "$harness" validate "$campaign"
python3 -B ops/sync_export.py "$campaign" "$campaign/report"
