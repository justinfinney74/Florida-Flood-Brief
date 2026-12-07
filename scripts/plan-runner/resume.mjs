#!/usr/bin/env node
/**
 * Resume hook — call on agent wake / user reconnect:
 * 1) requeue stale running jobs
 * 2) ensure detached worker is alive (tmux)
 * 3) print status + wake.json continue prompt
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  LOG_PATH,
  STORE_ROOT,
  mirrorStatus,
  requeueStaleRunning,
  summarize,
  workerAlive,
} from "./lib.mjs";

const startScript = path.join(
  path.dirname(new URL(import.meta.url).pathname),
  "start-worker.sh",
);

const requeued = requeueStaleRunning();
let started = false;
if (!workerAlive()) {
  const r = spawnSync("bash", [startScript], { encoding: "utf8" });
  started = r.status === 0;
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
}

// Give heartbeat a moment
spawnSync("sleep", ["2"]);
mirrorStatus();
const s = summarize();

const wakePath = path.join(STORE_ROOT, "wake.json");
let wake = null;
if (fs.existsSync(wakePath)) {
  try {
    wake = JSON.parse(fs.readFileSync(wakePath, "utf8"));
  } catch {
    wake = null;
  }
}

const report = {
  requeuedStale: requeued,
  workerStarted: started,
  workerAlive: workerAlive(),
  counts: s.counts,
  wake,
  logTail: fs.existsSync(LOG_PATH)
    ? fs.readFileSync(LOG_PATH, "utf8").trim().split("\n").slice(-12)
    : [],
  howToVerify: [
    "npm run plan:status",
    "tmux -f /exec-daemon/tmux.portal.conf ls | grep pfc-plan-runner",
    "cat docs/PLAN-RUNNER-STATUS.md",
    `ls ${STORE_ROOT}`,
  ],
};

console.log(JSON.stringify(report, null, 2));
if (wake?.prompt) {
  console.error("\n--- continue prompt ---\n" + wake.prompt + "\n");
}
