#!/bin/bash
# Run from the project. Use fresh immutable loop directories on each invocation.
set -euo pipefail
cd "$(dirname "$0")/.."
export META_HARNESS_WORKSPACE="${META_HARNESS_WORKSPACE:-/home/ngocnt}"
export META_HARNESS_ROOT="${META_HARNESS_ROOT:-$META_HARNESS_WORKSPACE/experiments/meta-harness}"
export PYTHONDONTWRITEBYTECODE=1
mh="$META_HARNESS_WORKSPACE/scripts/meta_harness.py"

if [[ ${1:-all} == init || ${1:-all} == all ]]; then
    campaign="$(python3 -B "$mh" init "physcal-rehearsal-$(date -u +%H%M%S)-$$")"
    python3 -B - "$campaign" <<'PY'
from pathlib import Path
import json,sys
path = Path(sys.argv[1]) / 'campaign.json'
spec = json.loads(path.read_text())
spec['selection_policy'] = 'paired writer CER gate in docs/STEP1_PROTOCOL.md'
path.write_text(json.dumps(spec, indent=2)+'\n')
PY
    echo "$campaign"
    if [[ ${1:-all} == init ]]; then exit 0; fi
else
    campaign="${2:?provide campaign directory}"
fi

stage() {
    local name="$1" loop
    shift
    loop="$(python3 -B "$mh" add-loop "$campaign" "$name")"
    {
        printf '#!/bin/bash\nset -euo pipefail\ncd %q\n' "$PWD"
        if [[ $name == data ]]; then
            echo 'export PHYSCAL_PYTHON=/data/ngocnt/physcal-review/venv/bin/python'
        fi
        printf 'srun --job-name=phys-%s --account=lab --partition=gpu --time=01:00:00 --mem=14G --export=ALL,RESULTS_DIR,LOGS_DIR' "$name"
        printf ' %q' "$@"
        printf '\n'
    } > "$loop/commands.sh"
    python3 -Bu ops/review_loop.py "$campaign" "$(basename "$loop")"
}

for part in data prepare true compare replay; do
    [[ ${1:-all} == all || $1 == "$part" ]] || continue
    case "$part" in
        data) stage data --cpus-per-task=5 bash slurm/review.sh realdata.generate fit dev test ;;
        prepare) stage prepare --cpus-per-task=5 bash slurm/review.sh physics.rehearsal_inputs ;;
        replay) stage replay --cpus-per-task=3 --gres=gpu:a100_2g.10gb:1 bash slurm/review.sh ops.replay_rehearsal ;;
        true|compare) stage "$part" --cpus-per-task=3 --gres=gpu:a100_2g.10gb:1 bash slurm/review.sh models.rehearsal "$part" ;;
    esac
done
python3 -B "$mh" validate "$campaign"
