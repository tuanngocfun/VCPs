#!/bin/bash
# Run once on the Slurm login host. All outputs stay in a new campaign.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd -P)"
export META_HARNESS_WORKSPACE="${META_HARNESS_WORKSPACE:-/home/ngocnt}"
export META_HARNESS_ROOT="${META_HARNESS_ROOT:-$META_HARNESS_WORKSPACE/experiments/meta-harness}"
export PYTHONDONTWRITEBYTECODE=1
harness="$META_HARNESS_WORKSPACE/scripts/meta_harness.py"
name="physcal-robustness-repeat-${1:-$(date -u +%H%M%S)-$$}"
campaign="$(python3 -B "$harness" init "$name")"
echo "Writing to $campaign"
python3 -B - "$campaign" <<'PY'
import json
import sys
from pathlib import Path

path = Path(sys.argv[1]) / "campaign.json"
config = json.loads(path.read_text())
config["selection_policy"] = "paired-tracking-rmse"
path.write_text(json.dumps(config, indent=2) + "\n")
PY

register_stage() {
    local stage="$1" loop
    shift
    loop="$(python3 -B "$harness" add-loop "$campaign" "$stage")"
    {
        printf '#!/bin/bash\nset -euo pipefail\ncd %q\n' "$root"
        # Avoid inheriting pointers to a previous review campaign.
        printf 'export REVIEW_LOOPS="$CAMPAIGN_DIR/loops"\n'
        printf 'export REAL_STAGE=loop-005_real PHYSCAL_PAIRED="$REVIEW_LOOPS/loop-008_paired/results"\n'
        printf 'sbatch --wait --job-name=phys-%s --output="$LOGS_DIR/%%x-%%j.out" --export=ALL,RESULTS_DIR,LOGS_DIR' "$stage"
        printf ' %q' "$@"
        printf '\n'
    } > "$loop/commands.sh"
}

gpu=(--gres=gpu:a100_2g.10gb:1 --cpus-per-task=3 --mem=10G)
register_stage datasets --cpus-per-task=1 --mem=5G slurm/review.sh ops.robustness_data
register_stage fit "${gpu[@]}" slurm/review.sh models.robustness_train
register_stage stress --cpus-per-task=1 --mem=4G slurm/review.sh physics.robustness_holdout
register_stage replay --cpus-per-task=2 --mem=4G slurm/review.sh physics.robustness_uji
register_stage real "${gpu[@]}" slurm/review.sh models.robustness_real
register_stage evaluate --cpus-per-task=3 --mem=10G slurm/review.sh eval.robustness_eval
register_stage tests --cpus-per-task=1 --mem=5G slurm/review.sh pytest -q -p no:cacheprovider tests
register_stage paired --cpus-per-task=3 --mem=8G slurm/review.sh physics.review_paired_b
register_stage sound --cpus-per-task=3 --mem=7G slurm/review.sh physics.robustness_sound
register_stage audio "${gpu[@]}" slurm/review.sh eval.robustness_audio
register_stage dice --cpus-per-task=3 --mem=4G slurm/review.sh eval.robustness_dice
register_stage figures --cpus-per-task=1 --mem=4G slurm/review.sh eval.robustness_figures
register_stage kernel --cpus-per-task=3 --mem=8G slurm/review.sh eval.robustness_kernel
register_stage confirmation --cpus-per-task=3 --mem=8G slurm/review.sh eval.robustness_confirmation
register_stage modalities --cpus-per-task=3 --mem=8G slurm/review.sh eval.robustness_modalities

# Wait for each job and propagate failures before starting dependent stages.
python3 -B "$harness" validate "$campaign"
for stage in loop-007 loop-001 loop-003 loop-004 loop-002 loop-005 loop-006 loop-008 \
             loop-009 loop-010 loop-011 loop-013 loop-014 loop-015 loop-012; do
    echo "Running $stage"
    python3 -B ops/review_loop.py "$campaign" "$stage"
done
python3 -B "$harness" validate "$campaign"
python3 -B ops/robustness_export.py "$campaign" "$campaign/report"
echo "OnHW results in $campaign/loops/loop-005_real/results"
echo "PhysInk and UJI scores in $campaign/loops/loop-006_evaluate/results"
