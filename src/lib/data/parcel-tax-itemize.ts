/**
 * Normalize parcel tax records into the nationwide itemized taxes-tab shape
 * (TASK-QUEUE #3): legal description, owner, ownership transfers, tax payments,
 * prior sales — for every searched address, not a single-county demo.
 *
 * Adapters populate what public GIS/portals publish; missing fields stay null
 * and the UI discloses the gap. Re-run on every report lookup (auto-update).
 */

import type {
  ParcelOwnershipTransfer,
  ParcelTaxPayment,
  ParcelTaxRecord,
} from "../types";

export function itemizeParcelTaxRecord(tax: ParcelTaxRecord): ParcelTaxRecord {
  const ownershipHistory: ParcelOwnershipTransfer[] =
    tax.ownershipHistory && tax.ownershipHistory.length
      ? tax.ownershipHistory
      : tax.lastSalePriceUsd || tax.lastSaleDate
        ? [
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
          ]
        : [];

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

  const priorSaleHistory: ParcelOwnershipTransfer[] =
    tax.priorSaleHistory && tax.priorSaleHistory.length
      ? tax.priorSaleHistory
      : ownershipHistory.filter((t) => t.amountUsd != null || t.dateLabel != null);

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
