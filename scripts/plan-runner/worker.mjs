#!/usr/bin/env node
/**
 * Detached always-on worker — poll disk queue, run handlers, heartbeat.
 * Start via: npm run plan:worker:start  (tmux session pfc-plan-runner)
 */
import {
  appendLog,
  claimNextJob,
  ensureStore,
  mirrorStatus,
  requeueStaleRunning,
  touchHeartbeat,
  updateJob,
  WORKER_PID_PATH,
} from "./lib.mjs";
import { HANDLERS } from "./handlers.mjs";
import fs from "node:fs";

const POLL_MS = Number(process.env.PFC_PLAN_RUNNER_POLL_MS || 2500);

ensureStore();
fs.writeFileSync(WORKER_PID_PATH, String(process.pid));
appendLog(`worker start pid=${process.pid}`);
mirrorStatus();

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    stopping = true;
    appendLog(`worker signal ${sig}`);
  });
}

async function tick() {
  touchHeartbeat();
  requeueStaleRunning();
  const job = claimNextJob();
  if (!job) return;
  appendLog(`claim ${job.id} type=${job.type}`);
  const handler = HANDLERS[job.type];
  if (!handler) {
    updateJob(job.id, {
      status: "failed",
      finishedAt: new Date().toISOString(),
      lastError: `Unknown job type: ${job.type}`,
    });
    return;
  }
  try {
    const result = await handler(job.payload || {});
    updateJob(job.id, {
      status: result?.ok === false ? "failed" : "done",
      finishedAt: new Date().toISOString(),
      result,
      lastError: result?.ok === false ? result.summary || "handler soft-fail" : null,
    });
    appendLog(`finish ${job.id} ${result?.summary || "ok"}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    updateJob(job.id, {
      status: "failed",
      finishedAt: new Date().toISOString(),
      lastError: msg.slice(0, 2000),
    });
    appendLog(`fail ${job.id} ${msg.slice(0, 200)}`);
  }
}

async function main() {
  while (!stopping) {
    try {
      await tick();
    } catch (e) {
      appendLog(`tick error ${e instanceof Error ? e.message : e}`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  appendLog("worker exit");
  mirrorStatus();
  process.exit(0);
}

main();
