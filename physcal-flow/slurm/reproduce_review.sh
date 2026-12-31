#!/bin/bash
# Rebuild the audit in a new campaign. Run on the Slurm login host, not inside another job.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd -P)"
export META_HARNESS_WORKSPACE="${META_HARNESS_WORKSPACE:-/home/ngocnt}"
export META_HARNESS_ROOT="${META_HARNESS_ROOT:-$META_HARNESS_WORKSPACE/experiments/meta-harness}"
export PYTHONDONTWRITEBYTECODE=1
harness="$META_HARNESS_WORKSPACE/scripts/meta_harness.py"
campaign="$(python3 -B "$harness" init "${1:-physcal-review-$(date -u +%H%M%S)}")"
echo "Writing to $campaign"
python3 -B - "$campaign" <<'PY'
import json, sys
from pathlib import Path
p = Path(sys.argv[1]) / 'campaign.json'
r = json.loads(p.read_text())
r['selection_policy'] = 'paired-rmse-and-brier'
p.write_text(json.dumps(r, indent=2) + '\n')
PY

register_stage() {
    local name="$1" loop
    shift
    loop="$(python3 -B "$harness" add-loop "$campaign" "$name")"
    {
        printf '#!/bin/bash\nset -eu\ncd %q\n' "$root"
        for spec in "$@"; do
            local flags="${spec%%|*}" module="${spec#*|}"
            printf 'sbatch --wait --job-name=phys-%s --output="$LOGS_DIR/%%x-%%j.out" --export=ALL,RESULTS_DIR,LOGS_DIR %s slurm/review.sh %s\n' "$name" "$flags" "$module"
        done
    } > "$loop/commands.sh"
}
gpu='--gres=gpu:a100_2g.10gb:1'
register_stage flow "$gpu|models.review_flow"
register_stage controls '--mem=6G|models.review_controls'
register_stage supervised '--cpus-per-task=5 --mem=9G|models.review_supervised'
register_stage paired '--mem=5G|physics.review_paired_a' '--mem=6G|physics.review_paired_b'
register_stage inference "$gpu|eval.review_inference"
register_stage direct "$gpu|models.review_direct"
register_stage tests '--cpus-per-task=1 --mem=4G|pytest -q -p no:cacheprovider tests'
register_stage scores '--mem=6G|eval.review_scores'
register_stage robust '--cpus-per-task=1 --mem=4G|physics.review_extra_a' '--cpus-per-task=5 --mem=10G|models.review_robust'
register_stage extension '--cpus-per-task=1 --mem=4G|eval.review_extra_scores'
register_stage augflow "$gpu|models.review_augflow"
register_stage compare '--cpus-per-task=1 --mem=4G|eval.review_aug_scores' '--cpus-per-task=1 --mem=3G|eval.review_figures'
run_stage() {
    python3 -B ops/review_loop.py "$campaign" "$1"
}

# At most two active jobs, one CPU-only and one MIG.
run_stage loop-007
run_stage loop-001 &
flow_pid=$!
run_stage loop-004
run_stage loop-003
run_stage loop-002
run_stage loop-009 &
robust_pid=$!
wait "$flow_pid"
run_stage loop-005
run_stage loop-006
wait "$robust_pid"
run_stage loop-011 &
augflow_pid=$!
run_stage loop-008
run_stage loop-010
wait "$augflow_pid"
run_stage loop-012
python3 -B "$harness" validate "$campaign"
echo "Scores in $campaign/loops/loop-008_scores/results"
