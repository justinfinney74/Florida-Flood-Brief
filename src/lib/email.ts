import { Resend } from "resend";
import { pfc } from "./pfc";

export async function notifyPfcLead(input: {
  name: string;
  email: string;
  phone?: string | null;
  address: string;
  searchId: string;
  floodZone?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to = process.env.PFC_NOTIFY_EMAIL?.trim() || pfc.email;
  const from = process.env.RESEND_FROM_EMAIL?.trim() || "PFC <onboarding@resend.dev>";

  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY not configured" };
  }

  try {
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from,
      to,
      subject: `New PFC flood brief lead: ${input.address}`,
      text: [
        `${input.name} unlocked a PFC flood brief.`,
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
