#!/usr/bin/env bash
# Push local flood app to justinfinney74/florida-flood-brief once the empty repo + Cursor App grant exist.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
REMOTE_URL="${REMOTE_URL:-https://github.com/justinfinney74/Florida-Flood-Brief.git}"
BRANCH="${BRANCH:-cursor/florida-flood-phase1-232d}"

if ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin "$REMOTE_URL"
else
  git remote set-url origin "$REMOTE_URL"
fi

git push -u origin "$BRANCH"
# Also publish a main tip for production hosts that expect main
git push origin "${BRANCH}:main" || git push -u origin "HEAD:main"
echo "Pushed $BRANCH (and main) to $REMOTE_URL"
