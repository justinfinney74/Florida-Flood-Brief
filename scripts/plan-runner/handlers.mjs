#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, appendLog } from "./lib.mjs";

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd || REPO_ROOT,
      env: { ...process.env, ...(opts.env || {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, opts.timeoutMs || 20 * 60 * 1000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

/** Continue CONTINUOUS-PLAN pointer — records wake instruction + optional smoke. */
async function continuePlan(payload) {
  const planPath = path.join(REPO_ROOT, "docs/CONTINUOUS-PLAN.md");
  const plan = fs.readFileSync(planPath, "utf8");
  const skip = (payload.skip || ["counsel", "secrets", "vercel", "cook"]).map((s) =>
    String(s).toLowerCase(),
  );
  // Known platform blockers by step # — do not text-match "skip counsel" inside step 85 notes.
  const skipSteps = new Set();
  if (skip.includes("counsel")) skipSteps.add("68");
  if (skip.includes("secrets")) skipSteps.add("27");
  if (skip.includes("vercel")) skipSteps.add("54");
  const rows = [...plan.matchAll(/\| (\d+) \| (pending|in_progress|blocked) \| ([^|]+)\|/g)].map(
    (m) => ({ n: m[1], status: m[2], step: m[3].trim() }),
  );
  const actionable = rows.filter((r) => {
    if (r.status === "blocked") return false;
    if (skipSteps.has(r.n)) return false;
    // Cook is a county blocker note, not a plan step id
    if (skip.includes("cook") && /\bcook county\b/i.test(r.step) && !/skip.*cook/i.test(r.step)) {
      return false;
    }
    return r.status === "pending" || r.status === "in_progress";
  });
  // Prefer in_progress, then lowest step number
  actionable.sort((a, b) => {
    if (a.status !== b.status) return a.status === "in_progress" ? -1 : 1;
    return Number(a.n) - Number(b.n);
  });
  const next = actionable[0] || null;
  const wakePath = path.join(
    process.env.PFC_PLAN_RUNNER_DIR || "/cursor/stores/self/plan-runner",
    "wake.json",
  );
  const wake = {
    at: new Date().toISOString(),
    next,
    skip: payload.skip || ["counsel", "secrets", "vercel", "cook"],
    prompt:
      payload.prompt ||
      (next
        ? `Continue CONTINUOUS-PLAN step ${next.n} (${next.status}): ${next.step}. Skip counsel/secrets/Vercel/Cook. Update plan + IP-LOG. Re-arm plan runner.`
        : "CONTINUOUS-PLAN has no pending/in_progress steps."),
  };
  fs.writeFileSync(wakePath, JSON.stringify(wake, null, 2));
  appendLog(`continue-plan next=${next ? next.n : "none"}`);
  return {
    ok: true,
    summary: next
      ? `Next plan step ${next.n} (${next.status}) written to wake.json`
      : "No pending plan steps",
    wake,
  };
}

/** Live smoke one address through buildRiskReport (tsx). */
async function smokeAddress(payload) {
  const address = payload.address;
  if (!address) throw new Error("smoke-address requires payload.address");
  const script = `
import { buildRiskReport } from ${JSON.stringify(path.join(REPO_ROOT, "src/lib/report.ts"))};
const r = await buildRiskReport(${JSON.stringify(address)});
const pt = r.parcelTax;
console.log(JSON.stringify({
  address: ${JSON.stringify(address)},
  geo: r.geocode && { city: r.geocode.city, state: r.geocode.state, provider: r.geocode.provider },
  parcelStatus: pt.status,
  county: pt.data?.county ?? null,
  market: pt.data?.marketOrJustUsd ?? null,
  assessed: pt.data?.assessedUsd ?? null,
  parcelId: pt.data?.parcelId ?? null,
  listingSrc: r.listing?.data?.priceSource ?? null,
  listingUsd: r.listing?.data?.priceUsd ?? null,
  mort30: r.mortgage?.data?.products?.find(p => p.id === "fixed30")?.rateAprPct ?? null,
}));
`;
  const tmp = path.join(
    process.env.PFC_PLAN_RUNNER_DIR || "/cursor/stores/self/plan-runner",
    `smoke-${Date.now()}.mts`,
  );
  fs.writeFileSync(tmp, script);
  const res = await run("npx", ["--yes", "tsx", tmp], { timeoutMs: 10 * 60 * 1000 });
  try {
    fs.unlinkSync(tmp);
  } catch {
    /* ignore */
  }
  if (res.code !== 0) {
    throw new Error(res.stderr.slice(-500) || res.stdout.slice(-500) || `exit ${res.code}`);
  }
  const line = res.stdout.trim().split("\n").filter(Boolean).pop();
  const data = JSON.parse(line);
  const pass =
    data.parcelStatus === "ok" &&
    (data.market > 0 || data.assessed > 0 || data.parcelId) &&
    data.mort30 != null;
  return {
    ok: pass,
    summary: pass
      ? `PASS ${address} market=${data.market} county=${data.county}`
      : `SOFT/FAIL ${address} status=${data.parcelStatus}`,
    data,
  };
}

/** Run the 26-county flagship matrix script if present. */
async function countyMatrix(payload) {
  const script =
    payload.script ||
    "/tmp/county-matrix26.mts";
  if (!fs.existsSync(script)) {
    throw new Error(`Matrix script missing: ${script}`);
  }
  const out = payload.out || "/tmp/county-matrix26-out.txt";
  const res = await run("bash", ["-lc", `npx --yes tsx ${JSON.stringify(script)} | tee ${JSON.stringify(out)}`], {
    timeoutMs: 45 * 60 * 1000,
  });
  const text = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : res.stdout;
  const m = text.match(/SUMMARY\s+(\{[\s\S]*?\n\})/);
  let summary = `matrix exit=${res.code}`;
  if (m) {
    try {
      const s = JSON.parse(m[1]);
      summary = `matrix ${s.pass}/${s.total} pass (${s.fail} fail)`;
    } catch {
      /* ignore */
    }
  }
  if (res.code !== 0) throw new Error(summary + "\n" + res.stderr.slice(-400));
  return { ok: true, summary, tail: text.slice(-1500) };
}

/** No-op heartbeat job so queue stays warm. */
async function ping() {
  return { ok: true, summary: "pong" };
}

export const HANDLERS = {
  "continue-plan": continuePlan,
  "smoke-address": smokeAddress,
  "county-matrix": countyMatrix,
  ping,
};
