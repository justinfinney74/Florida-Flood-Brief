#!/usr/bin/env bash
# Detach always-on plan-runner worker in tmux (survives interactive session drop).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SESSION="pfc-plan-runner"
TMUX_CFG="/exec-daemon/tmux.portal.conf"
STORE="${PFC_PLAN_RUNNER_DIR:-/cursor/stores/self/plan-runner}"
mkdir -p "$STORE"

tmux_cmd() {
  if [[ -f "$TMUX_CFG" ]]; then
    tmux -f "$TMUX_CFG" "$@"
  else
    tmux "$@"
  fi
}

# Always recreate — prior restart via Ctrl-C left a dead pane.
tmux_cmd kill-session -t "$SESSION" 2>/dev/null || true
sleep 0.5
tmux_cmd new-session -d -s "$SESSION" -c "$ROOT" \
  "node \"$ROOT/scripts/plan-runner/worker.mjs\" >>\"$STORE/worker.log\" 2>&1; echo WORKER_EXIT=\$? >>\"$STORE/worker.log\"; exec bash -l"

echo "started tmux session $SESSION"
sleep 2
node "$ROOT/scripts/plan-runner/status.mjs" | head -n 25
tmux_cmd has-session -t "=$SESSION" && echo "tmux ok: $SESSION"
