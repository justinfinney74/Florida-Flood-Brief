/**
 * Exhaust common public PA / recorder GIS attribute names for owner + legal
 * description (TASK-QUEUE #3 Justin mandate). No MLS fields.
 */

import { readAttr } from "./arcgis";

const OWNER_KEYS = [
  "OWNER",
  "OWNER_NAME",
  "OWNER_NAME1",
  "OWNERNAME",
  "OWNNAME2",
  "OWNNAME",
  "OWN_NAME",
  "OWN_NAME1",
  "OWNERNME",
  "OWNERNME1",
  "OWNERNME2",
  "OwnerName",
  "OWNERNAME",
  "ownerName",
  "Owner_Mail_Name",
  "owner_name",
  "NAME1",
  "NAME",
  "firstName1",
  "OWN1",
  "OWNER1",
  "TRUE_OWNER1",
  "name",
  "PRIMARY_OWNER",
  "TAXPAYER",
  "TAX_PAYER",
  "GRANTEE",
  "GRANTEE_1",
  "D_OWNER",
  "OWN_NAME1",
  "NAME_LINE_1",
  "py_owner_name",
  "NAM",
  "NAME",
  "OWNERNME1",
  "Owner",
  "MAIL_NAME",
  "MAILNAME",
  "file_as_name",
  "file_as_na",
  "FILE_AS_NA",
  "A2OWNAME",
  "NAMEREAL",
  "ownersname",
  "OWNER_NM",
  "TAXPAYER_NM",
  "OWNERSHIP",
  "owner_name_1",
  "owner_name_2",
  "OWNER_NAME",
  "ParcelOwne",
  "own_name",
  "DeedHold",
  "PRIMOWNER",
  "SECOWNER",
  "CURRENTOWNERNAME1",
  "CURRENTOWNERNAME2",
  "OWNAM1",
  "OWNAM2",
] as const;

const LEGAL_KEYS = [
  "LEGAL",
  "LEGAL_DESC",
  "legal_desc",
  "LEGALDESC",
  "LEGAL_DESCRIPTION",
  "LegalDescription",
  "legal_description",
  "S_LEGAL",
  "LEGAL1",
  "LEGAL2",
  "LEGAL_LINE_1",
  "LEGALINE1",
  "shortlegal",
  "DESLEGAL",
  "PROP_DESC",
  "PROPERTY_DESCRIPTION",
  "PARCEL_DESC",
  "DESC_",
  "DESCRIPTION",
  "SITUS_LEGAL",
  "Legal",
  "DCALEGAL",
] as const;

function asCleanString(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  if (!s || s === "null" || s === "undefined" || s === "N/A" || s === "NA") {
    return null;
  }
  return s;
}

/** Try many public GIS owner field names; join OWNER1+OWNER2 when present. */
export function pickOwnerName(attrs: Record<string, unknown> | null | undefined): string | null {
  if (!attrs) return null;
  for (const key of OWNER_KEYS) {
    const v = asCleanString(readAttr(attrs, key));
    if (v && v.length >= 2 && !/^\d+$/.test(v)) return v;
  }
  const o1 = asCleanString(
    readAttr(attrs, "OWNER1") ??
      readAttr(attrs, "OWNER_NAME1") ??
      readAttr(attrs, "OWN1") ??
      readAttr(attrs, "OWNER"),
  );
  const o2 = asCleanString(
    readAttr(attrs, "OWNER2") ??
      readAttr(attrs, "OWNER_NAME2") ??
      readAttr(attrs, "OWN2") ??
      readAttr(attrs, "SECONDARY_OWNER"),
  );
  if (o1 && o2 && o1 !== o2) return `${o1}; ${o2}`;
  if (o1) return o1;
  if (o2) return o2;
  return null;
}

/** Try many public GIS legal-description field names; concat LEGAL1+LEGAL2. */
export function pickLegalDescription(
  attrs: Record<string, unknown> | null | undefined,
): string | null {
  if (!attrs) return null;
  for (const key of LEGAL_KEYS) {
    const v = asCleanString(readAttr(attrs, key));
    if (v && v.length >= 4) return v;
  }
  const parts = [
    "LEGAL1",
    "LEGAL2",
    "LEGAL3",
    "LEGAL4",
    "LEGAL_LINE_1",
    "LEGAL_LINE_2",
    "LEGAL_LINE_3",
    "LEGAL_LINE_4",
    "LEGAL_LINE_5",
  ]
    .map((k) => asCleanString(readAttr(attrs, k)))
    .filter(Boolean) as string[];
  if (parts.length) return parts.join(" ");
  return null;
}
