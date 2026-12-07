#!/usr/bin/env node
import { enqueueJob, mirrorStatus } from "./lib.mjs";

function usage() {
  console.error(`Usage:
  node scripts/plan-runner/enqueue.mjs <type> [--note text] [--priority N] [--json '{"address":"..."}']

Types: continue-plan | smoke-address | county-matrix | ping
`);
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.length === 0 || args[0] === "-h" || args[0] === "--help") usage();

const type = args[0];
let note = "";
let priority = 100;
let payload = {};

for (let i = 1; i < args.length; i++) {
  if (args[i] === "--note") note = args[++i] || "";
  else if (args[i] === "--priority") priority = Number(args[++i] || 100);
  else if (args[i] === "--json") {
    payload = JSON.parse(args[++i] || "{}");
  } else if (args[i] === "--address") {
    payload.address = args[++i];
  }
}

const job = enqueueJob({ type, payload, priority, note });
mirrorStatus();
console.log(JSON.stringify(job, null, 2));
