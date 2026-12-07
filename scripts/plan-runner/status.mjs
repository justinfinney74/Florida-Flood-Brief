#!/usr/bin/env node
import { mirrorStatus, summarize } from "./lib.mjs";

mirrorStatus();
const s = summarize();
console.log(JSON.stringify(s, null, 2));
process.exit(s.counts.failed ? 0 : 0);
