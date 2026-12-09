/**
 * Normalize parcel tax records into the nationwide itemized taxes-tab shape
 * (TASK-QUEUE #3 / Justin mandate): legal description, owner, ownership
 * transfers, tax payments, prior sales — for every searched address.
 *
 * Exhaust public assessor/recorder/GIS avenues before disclosing gaps.
 * Thoroughness > speed. No MLS. Re-run on every report lookup (auto-update).
 *
 * Nationwide binding rule: many state/county adapters leave `priorSaleHistory`
 * empty (`[]`) even when last-sale / ownership rows exist. Always backfill and
 * merge so the taxes-tab Prior Sale History block cannot go blank when the
 * assessor already returned a usable sale signal.
 */

import type {
  ParcelOwnershipTransfer,
  ParcelTaxPayment,
  ParcelTaxRecord,
} from "../types";

function transferKey(t: ParcelOwnershipTransfer): string {
  return `${t.dateLabel ?? ""}|${t.amountUsd ?? ""}|${t.deedRef ?? ""}|${t.grantee ?? ""}`;
}

function mergeTransfers(
  ...lists: Array<ParcelOwnershipTransfer[] | null | undefined>
): ParcelOwnershipTransfer[] {
  const out: ParcelOwnershipTransfer[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    if (!list?.length) continue;
    for (const row of list) {
      if (!row) continue;
      // Keep sale signals OR party-only ownership rows (some counties publish
      // current owner without consideration/date on the assessor extract).
      if (
        row.amountUsd == null &&
        !row.dateLabel &&
        !row.deedRef &&
        !row.grantee &&
        !row.grantor
      ) {
        continue;
      }
      const key = transferKey(row);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(row);
    }
  }
  return out;
}

function lastSaleAsTransfer(tax: ParcelTaxRecord): ParcelOwnershipTransfer[] {
  if (!(tax.lastSalePriceUsd || tax.lastSaleDate || tax.deedBook || tax.deedPage)) {
    return [];
  }
  return [
    {
      id: "transfer-last-sale",
      dateLabel: tax.lastSaleDate,
      amountUsd: tax.lastSalePriceUsd,
      grantor: null,
      grantee: tax.ownerName ?? null,
      deedRef:
        tax.deedBook || tax.deedPage
          ? `OR ${tax.deedBook ?? "—"}/${tax.deedPage ?? "—"}`
          : null,
      source: "County PA GIS last-sale fields",
    },
  ];
}

export function itemizeParcelTaxRecord(tax: ParcelTaxRecord): ParcelTaxRecord {
  const fromLastSale = lastSaleAsTransfer(tax);
  const fromOwnerOnly: ParcelOwnershipTransfer[] =
    tax.ownerName &&
    !(tax.ownershipHistory && tax.ownershipHistory.length) &&
    !fromLastSale.length
      ? [
          {
            id: "owner-current",
            dateLabel: null,
            amountUsd: null,
            grantor: null,
            grantee: tax.ownerName,
            deedRef:
              tax.deedBook || tax.deedPage
                ? `OR ${tax.deedBook ?? "—"}/${tax.deedPage ?? "—"}`
                : null,
            source: "County assessor current owner (no sale slots on this extract)",
          },
        ]
      : [];

  const ownershipHistory = mergeTransfers(
    tax.ownershipHistory,
    fromLastSale,
    fromOwnerOnly,
  );

  const taxPaymentHistory: ParcelTaxPayment[] =
    tax.taxPaymentHistory && tax.taxPaymentHistory.length
      ? tax.taxPaymentHistory
      : [
          ...tax.history
            .filter((h) => h.taxAmountUsd != null || h.year != null)
            .map((h, i) => ({
              id: `roll-${h.year ?? i}`,
              year: h.year,
              amountUsd: h.taxAmountUsd,
              status: h.note ?? (h.taxAmountUsd != null ? "roll" : null),
              paidDateLabel: null,
              source: "Assessor / collector roll history",
            })),
          ...(tax.taxAmountUsd != null &&
          !tax.history.some((h) => h.taxAmountUsd === tax.taxAmountUsd)
            ? [
                {
                  id: `bill-${tax.valuationYear ?? "latest"}`,
                  year: tax.valuationYear,
                  amountUsd: tax.taxAmountUsd,
                  status: tax.taxAmountEstimated ? "estimated" : "published",
                  paidDateLabel: null,
                  source: "Tax bill auto-discovery / assessor",
                } satisfies ParcelTaxPayment,
              ]
            : []),
        ];

  // Prior sales: keep adapter rows, then union ownership + last-sale so state
  // adapters that hardcode priorSaleHistory: [] still render sales — but only
  // rows with a price and/or date (party-only owner stubs stay under ownership).
  const priorSaleHistory = mergeTransfers(
    tax.priorSaleHistory,
    ownershipHistory,
    fromLastSale,
  ).filter((t) => t.amountUsd != null || t.dateLabel != null);

  return {
    ...tax,
    legalDescription: tax.legalDescription ?? null,
    ownerName: tax.ownerName ?? null,
    ownershipHistory,
    taxPaymentHistory,
    priorSaleHistory,
    method: `${tax.method} · Itemized taxes tab targets legal description, owner, full ownership transfers, tax payment history, and prior sales from public recorder/assessor records (nationwide; disclose gaps).`,
  };
}
