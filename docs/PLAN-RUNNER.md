# Always-on plan runner

Session-independent job runner for the continuous real-estate plan. Survives **client logout / chat idle** while this Cloud Agent store/VM remains.

## Pieces

1. **Worker** — `scripts/plan-runner/worker.mjs` in tmux session `pfc-plan-runner`
2. **Disk queue** — `/cursor/stores/self/plan-runner/queue.json` (+ heartbeat, logs, `wake.json`)
3. **Resume hook** — `npm run plan:resume` requeues stale jobs, restarts worker, prints continue prompt

Status mirror (repo): `docs/PLAN-RUNNER-STATUS.md`

## Commands

```bash
npm run plan:worker:start          # detach tmux worker
npm run plan:enqueue -- ping --note "self-test" --priority 1
npm run plan:enqueue -- smoke-address --address "111 Soledad St, San Antonio, TX"
npm run plan:enqueue -- continue-plan --json '{"skip":["counsel","secrets","vercel","cook"]}'
npm run plan:enqueue -- county-matrix --json '{"script":"/tmp/county-matrix26.mts"}'
npm run plan:status
npm run plan:resume                # on every agent wake / reconnect
```

## Verify

1. `tmux -f /exec-daemon/tmux.portal.conf ls | grep pfc-plan-runner`
2. `npm run plan:enqueue -- ping --priority 1 && sleep 4 && npm run plan:status` → ping `done`
3. Kill the pane / simulate drop → `npm run plan:resume` → worker alive again; stale `running` → `pending`
4. Read `docs/PLAN-RUNNER-STATUS.md` and `/cursor/stores/self/plan-runner/wake.json`

## Limits

- Does **not** outlive destruction of the Cloud Agent VM/store.
- Pair with Cursor timer `real-estate-plan-auto-advance` so a new agent turn wakes if the chat fully idles.
- Job types are allowlisted (`continue-plan`, `smoke-address`, `county-matrix`, `ping`) — not arbitrary shell.
