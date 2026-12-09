import { Resend } from "resend";
import { justin } from "./justin";

function notifyTarget(): { apiKey: string | null; to: string; from: string } {
  return {
    apiKey: process.env.RESEND_API_KEY?.trim() || null,
    to: process.env.JUSTIN_NOTIFY_EMAIL?.trim() || justin.email,
    from: process.env.RESEND_FROM_EMAIL?.trim() || "Flood Brief <onboarding@resend.dev>",
  };
}

export async function notifyJustinLead(input: {
  name: string;
  email: string;
  phone?: string | null;
  address: string;
  searchId: string;
  floodZone?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const { apiKey, to, from } = notifyTarget();

  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY not configured" };
  }

  try {
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from,
      to,
      subject: `New flood brief lead: ${input.address}`,
      text: [
        `${input.name} unlocked a Florida flood brief.`,
        `Email: ${input.email}`,
        input.phone ? `Phone: ${input.phone}` : null,
        `Address: ${input.address}`,
        input.floodZone ? `FEMA zone (preview): ${input.floodZone}` : null,
        `Search ID: ${input.searchId}`,
      ]
        .filter(Boolean)
        .join("\n"),
    });
    return { sent: true };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : "Resend send failed",
    };
  }
}

/** Secondary alert when a visitor requests lead deletion. */
export async function notifyJustinDeletionRequest(input: {
  email: string;
  name?: string | null;
  reason?: string | null;
  requestId: string;
  leadsDeleted: number;
}): Promise<{ sent: boolean; reason?: string }> {
  const { apiKey, to, from } = notifyTarget();
  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY not configured" };
  }
  try {
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from,
      to,
      subject: `Privacy deletion request: ${input.email}`,
      text: [
        "A visitor requested deletion of unlock lead records.",
        `Email: ${input.email}`,
        input.name ? `Name: ${input.name}` : null,
        input.reason ? `Reason: ${input.reason}` : null,
        `Leads deleted: ${input.leadsDeleted}`,
        `Request ID: ${input.requestId}`,
      ]
        .filter(Boolean)
        .join("\n"),
    });
    return { sent: true };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : "Resend send failed",
    };
  }
}

/** Notify a watcher that ownership/tax public records changed (TASK-QUEUE #11). */
export async function notifyWatchChange(input: {
  to: string;
  address: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const { apiKey, from } = notifyTarget();
  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY not configured" };
  }
  try {
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from,
      to: input.to,
      subject: `Property record change: ${input.address}`,
      text: [
        "A tracked property’s public ownership or tax records changed on the next lookup.",
        `Address: ${input.address}`,
        "Open Parcel and Property USA and re-run the address for the updated brief.",
        "Educational public-record notice only — not a title update or tax bill.",
      ].join("\n"),
    });
    return { sent: true };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : "Resend send failed",
    };
  }
}

/** Alert Justin the moment the full-section product is live on Vercel. */
export async function notifyJustinGoLive(input: {
  url: string;
  sections: string[];
  verifiedAt: string;
}): Promise<{ sent: boolean; reason?: string; to?: string }> {
  const { apiKey, to, from } = notifyTarget();

  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY not configured", to };
  }

  try {
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from,
      to,
      subject: "PFC live on Vercel — full brief sections ready",
      text: [
        "Parcel and Property USA is deployed and viewable.",
        `URL: ${input.url}`,
        `Verified: ${input.verifiedAt}`,
        "",
        "Sections live in the unlocked brief:",
        ...input.sections.map((s) => `• ${s}`),
        "",
        "Open the URL, run an address, unlock with name/email, and walk the new deal-cost sections with clients.",
      ].join("\n"),
    });
    return { sent: true, to };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : "Resend send failed",
      to,
    };
  }
}
