/**
 * Saved-search watches: notify when ownership or tax fingerprint changes
 * (TASK-QUEUE #11). Public-record fields only — no MLS.
 */

import { createHash } from "node:crypto";
import { sql } from "../db";
import { newId } from "../id";
import type { RiskReport } from "../types";

export type WatchRecord = {
  id: string;
  email: string;
  addressKey: string;
  addressDisplay: string;
  fingerprint: string;
  lastNotifiedAt: string | null;
  createdAt: string;
};

type Mem = { watches: Map<string, WatchRecord> };

const g = globalThis as typeof globalThis & { __pfcWatches?: Mem };

function mem(): Mem {
  if (!g.__pfcWatches) g.__pfcWatches = { watches: new Map() };
  return g.__pfcWatches;
}

function hasPostgres(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function addressKey(address: string): string {
  return address.trim().toUpperCase().replace(/\s+/g, " ");
}

/** Fingerprint of ownership + tax public fields for change detection. */
export function ownershipTaxFingerprint(report: RiskReport): string {
  const tax = report.parcelTax?.data;
  const payload = {
    owner: tax?.ownerName ?? null,
    legal: tax?.legalDescription ?? null,
    parcelId: tax?.parcelId ?? null,
    assessed: tax?.assessedUsd ?? null,
    just: tax?.marketOrJustUsd ?? null,
    taxAmount: tax?.taxAmountUsd ?? null,
    year: tax?.valuationYear ?? null,
    lastSale: tax?.lastSalePriceUsd ?? null,
    lastSaleDate: tax?.lastSaleDate ?? null,
    ownership: (tax?.ownershipHistory ?? []).map((t) => ({
      d: t.dateLabel,
      a: t.amountUsd,
      g: t.grantee,
    })),
    payments: (tax?.taxPaymentHistory ?? []).map((p) => ({
      y: p.year,
      a: p.amountUsd,
    })),
  };
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export async function createWatch(input: {
  email: string;
  report: RiskReport;
}): Promise<{ watchId: string }> {
  const email = input.email.trim().toLowerCase();
  const addressDisplay = input.report.geocode.address;
  const key = addressKey(addressDisplay);
  const fingerprint = ownershipTaxFingerprint(input.report);
  const id = newId();
  const createdAt = new Date().toISOString();

  if (hasPostgres()) {
    try {
      await sql(
        `INSERT INTO saved_search_watches
           (id, email, address_key, address_display, fingerprint)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, email, key, addressDisplay, fingerprint],
      );
      return { watchId: id };
    } catch {
      // memory fallback
    }
  }

  mem().watches.set(id, {
    id,
    email,
    addressKey: key,
    addressDisplay,
    fingerprint,
    lastNotifiedAt: null,
    createdAt,
  });
  return { watchId: id };
}

export type WatchHit = {
  watchId: string;
  email: string;
  address: string;
  previousFingerprint: string;
  nextFingerprint: string;
};

/** Compare a fresh report against watches for the same address key. */
export async function checkWatchesForReport(
  report: RiskReport,
): Promise<WatchHit[]> {
  const key = addressKey(report.geocode.address);
  const next = ownershipTaxFingerprint(report);
  const hits: WatchHit[] = [];

  if (hasPostgres()) {
    try {
      const rows = await sql<{
        id: string;
        email: string;
        address_display: string;
        fingerprint: string;
      }>(
        `SELECT id, email, address_display, fingerprint
         FROM saved_search_watches WHERE address_key = $1`,
        [key],
      );
      for (const r of rows) {
        if (r.fingerprint !== next) {
          hits.push({
            watchId: r.id,
            email: r.email,
            address: r.address_display,
            previousFingerprint: r.fingerprint,
            nextFingerprint: next,
          });
          await sql(
            `UPDATE saved_search_watches
             SET fingerprint = $1, last_notified_at = NOW()
             WHERE id = $2`,
            [next, r.id],
          );
        }
      }
      return hits;
    } catch {
      // memory
    }
  }

  for (const w of mem().watches.values()) {
    if (w.addressKey !== key) continue;
    if (w.fingerprint !== next) {
      hits.push({
        watchId: w.id,
        email: w.email,
        address: w.addressDisplay,
        previousFingerprint: w.fingerprint,
        nextFingerprint: next,
      });
      w.fingerprint = next;
      w.lastNotifiedAt = new Date().toISOString();
    }
  }
  return hits;
}
