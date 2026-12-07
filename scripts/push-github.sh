#!/usr/bin/env bash
# Push PFC app to GitHub (Parcel-Flood-Check).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
REMOTE_URL="${REMOTE_URL:-https://github.com/justinfinney74/Parcel-Flood-Check.git}"
BRANCH="${BRANCH:-main}"

if ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin "$REMOTE_URL"
else
  git remote set-url origin "$REMOTE_URL"
fi

git push -u origin "$BRANCH"
echo "Pushed $BRANCH to $REMOTE_URL"
