# Never-idle watchdog (mechanical enforcement)

**Status:** LIVE  
**Rule:** Justin’s never-idle rule is a **HARD GUARANTEE**, not a verbal suggestion.

## What this is

A durable project watchdog for Parcel-Flood-Check / Justin flood-risk work. It does **not** rely on someone remembering to check the board.

## Persistence (survives app shutdowns)

1. **Config** — `/cursor/stores/self/justin-task-queue/watchdog.json` (this project’s agent store).
2. **Log** — `/cursor/stores/self/justin-task-queue/watchdog-log.jsonl` (append-only auto-restarts).
3. **Board** — `wake.json` + `TASK-QUEUE.md` sidecar rows.
4. **Recurring timer** — Cursor subscription name `never-idle-watchdog` (`delaySeconds: 60`, recurring). Every fire must re-check the board and **leave the timer armed**.

If the parent Cloud Agent VM sleeps, the **subscription still wakes the agent**. On each wake, execute the watchdog prompt below.

## What it watches

- `wake.json` → `running_workers` / `launched` counts
- `TASK-QUEUE.md` sidecar table (running / errored / killed / done)
- Known forever-killed ids in `watchdog.json.killedForever` (never relaunch those bcIds)
- Whether at least one productive sidecar is mid-mission (nationwide hunt, Florida sweep, or PR feeder)

**Idle** = no running sidecars and no feeder work in flight.

## What it does when it acts

| Condition | Action |
|-----------|--------|
| Board idle | Launch nationwide assessor hunt + Florida prior-sale sweep (and PR#2 feeder if PR #2 still open) |
| Worker errored / abandoned mid-hunt | Mark bcId `killed_for_good` on board; launch **fresh** replacement on same mission; never resume the dead bcId |
| Auto-restart performed | Append `watchdog-log.jsonl` + plain-language status line in chat / voice |

## Success bar (north star)

Every parcel — commercial and residential — accounted for with ownership history, legal description, and IMAPS/public PA fields from non-MLS public sources.

## Operator note

Cloud Agents cannot always hard-kill remote bcIds via API. Enforcement = **board kill + fresh Task launch + never retry killedForever ids**. That is the mechanical substitute for process kill.
