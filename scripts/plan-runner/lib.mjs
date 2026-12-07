#!/usr/bin/env node
/**
 * Persistent plan-runner queue — survives client disconnect within this Cloud Agent store.
 * Primary state: /cursor/stores/self/plan-runner/ (durable agent store)
 * Mirror status: docs/PLAN-RUNNER-STATUS.md (repo-visible snapshot for reconnect)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "../..");

export const STORE_ROOT =
  process.env.PFC_PLAN_RUNNER_DIR ||
  "/cursor/stores/self/plan-runner";

export const QUEUE_PATH = path.join(STORE_ROOT, "queue.json");
export const HEARTBEAT_PATH = path.join(STORE_ROOT, "worker.heartbeat");
export const WORKER_PID_PATH = path.join(STORE_ROOT, "worker.pid");
export const LOG_PATH = path.join(STORE_ROOT, "worker.log");
export const STATUS_MIRROR = path.join(REPO_ROOT, "docs/PLAN-RUNNER-STATUS.md");

const STALE_MS = 90_000;

export function ensureStore() {
  fs.mkdirSync(STORE_ROOT, { recursive: true });
  if (!fs.existsSync(QUEUE_PATH)) {
    const empty = { version: 1, jobs: [] };
    const tmp = `${QUEUE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(empty, null, 2));
    fs.renameSync(tmp, QUEUE_PATH);
  }
}

export function readQueue() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(QUEUE_PATH, "utf8"));
  } catch {
    return { version: 1, jobs: [] };
  }
}

export function writeQueue(q) {
  fs.mkdirSync(STORE_ROOT, { recursive: true });
  const tmp = `${QUEUE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(q, null, 2));
  fs.renameSync(tmp, QUEUE_PATH);
}

export function nowIso() {
  return new Date().toISOString();
}

export function newJobId() {
  return `job_${crypto.randomBytes(6).toString("hex")}`;
}

export function enqueueJob({ type, payload = {}, priority = 100, note = "" }) {
  const q = readQueue();
  const job = {
    id: newJobId(),
    type,
    payload,
    priority,
    note,
    status: "pending",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    startedAt: null,
    finishedAt: null,
    attempts: 0,
    lastError: null,
    result: null,
  };
  q.jobs.push(job);
  writeQueue(q);
  mirrorStatus();
  return job;
}

export function updateJob(id, patch) {
  const q = readQueue();
  const job = q.jobs.find((j) => j.id === id);
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: nowIso() });
  writeQueue(q);
  mirrorStatus();
  return job;
}

export function claimNextJob() {
  const q = readQueue();
  const pending = q.jobs
    .filter((j) => j.status === "pending")
    .sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt));
  const job = pending[0];
  if (!job) return null;
  job.status = "running";
  job.startedAt = nowIso();
  job.updatedAt = nowIso();
  job.attempts = (job.attempts || 0) + 1;
  writeQueue(q);
  mirrorStatus();
  return job;
}

export function requeueStaleRunning() {
  const q = readQueue();
  let n = 0;
  const cutoff = Date.now() - STALE_MS;
  for (const job of q.jobs) {
    if (job.status !== "running") continue;
    const t = Date.parse(job.updatedAt || job.startedAt || 0);
    if (!Number.isFinite(t) || t < cutoff) {
      job.status = "pending";
      job.lastError = "Requeued after stale running heartbeat / session drop";
      job.updatedAt = nowIso();
      n += 1;
    }
  }
  if (n) writeQueue(q);
  mirrorStatus();
  return n;
}

export function touchHeartbeat() {
  ensureStore();
  fs.writeFileSync(
    HEARTBEAT_PATH,
    JSON.stringify({ pid: process.pid, at: nowIso() }, null, 2),
  );
  fs.writeFileSync(WORKER_PID_PATH, String(process.pid));
}

export function workerAlive() {
  ensureStore();
  if (!fs.existsSync(HEARTBEAT_PATH)) return false;
  try {
    const hb = JSON.parse(fs.readFileSync(HEARTBEAT_PATH, "utf8"));
    const age = Date.now() - Date.parse(hb.at);
    if (!Number.isFinite(age) || age > STALE_MS) return false;
    if (hb.pid && fs.existsSync(`/proc/${hb.pid}`)) return true;
    // heartbeat fresh but pid gone — treat as dead
    return age < 15_000;
  } catch {
    return false;
  }
}

export function appendLog(line) {
  ensureStore();
  fs.appendFileSync(LOG_PATH, `[${nowIso()}] ${line}\n`);
}

export function summarize() {
  const q = readQueue();
  const by = { pending: 0, running: 0, done: 0, failed: 0 };
  for (const j of q.jobs) by[j.status] = (by[j.status] || 0) + 1;
  return {
    storeRoot: STORE_ROOT,
    workerAlive: workerAlive(),
    counts: by,
    jobs: q.jobs.slice(-30),
  };
}

export function mirrorStatus() {
  const s = summarize();
  const lines = [
    `# Plan runner status`,
    ``,
    `Updated: ${nowIso()} (UTC)`,
    ``,
    `- Store: \`${s.storeRoot}\``,
    `- Worker alive: **${s.workerAlive ? "yes" : "no"}**`,
    `- Pending: ${s.counts.pending || 0} · Running: ${s.counts.running || 0} · Done: ${s.counts.done || 0} · Failed: ${s.counts.failed || 0}`,
    ``,
    `## Recent jobs`,
    ``,
  ];
  const recent = [...s.jobs].reverse().slice(0, 15);
  if (recent.length === 0) lines.push("_No jobs yet._", "");
  for (const j of recent) {
    lines.push(
      `- \`${j.id}\` **${j.status}** \`${j.type}\` — ${j.note || JSON.stringify(j.payload).slice(0, 80)}`,
    );
    if (j.lastError) lines.push(`  - error: ${j.lastError}`);
    if (j.result?.summary) lines.push(`  - result: ${j.result.summary}`);
  }
  lines.push(
    ``,
    `## How to resume`,
    ``,
    "```bash",
    "npm run plan:resume",
    "npm run plan:status",
    "```",
    ``,
  );
  fs.mkdirSync(path.dirname(STATUS_MIRROR), { recursive: true });
  fs.writeFileSync(STATUS_MIRROR, lines.join("\n"));
}
