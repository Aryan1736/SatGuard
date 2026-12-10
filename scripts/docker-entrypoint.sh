#!/bin/sh
set -eu

RUNS_ROOT="${SATGUARD_RUNS_ROOT:-/app/artifacts/runs}"
DEMO_DIR="${RUNS_ROOT}/synthetic_demo"

if [ ! -f "${DEMO_DIR}/run_summary.json" ]; then
  if [ -w "${RUNS_ROOT}" ] || mkdir -p "${DEMO_DIR}" 2>/dev/null; then
    echo "Seeding deterministic synthetic_demo artifacts into ${DEMO_DIR}..."
    python -m satguard.training.experiment \
      --config /app/configs/phase1_baseline.yaml \
      --synthetic \
      --output-dir "${DEMO_DIR}"
  else
    echo "Warning: ${RUNS_ROOT} is not writable; skipping synthetic_demo seeding." >&2
  fi
fi

exec "$@"
