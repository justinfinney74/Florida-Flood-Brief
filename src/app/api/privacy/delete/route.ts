import { NextResponse } from "next/server";
import { z } from "zod";
import { notifyJustinDeletionRequest } from "@/lib/email";
import { requestLeadDeletion } from "@/lib/store";

export const runtime = "nodejs";

const bodySchema = z.object({
  email: z.string().email().max(200),
  name: z.string().max(120).optional().nullable(),
  reason: z.string().max(500).optional().nullable(),
});

/**
 * Privacy Policy deletion request.
 * Deletes matching lead rows (name/email/phone) and records an audit entry
 * when Postgres is configured. Searched-address rows stay for operational
 * integrity but are detached from the lead (`lead_id` cleared).
 */
export async function POST(req: Request) {
  try {
    const body = bodySchema.parse(await req.json());
    const result = await requestLeadDeletion({
      email: body.email,
      name: body.name,
      reason: body.reason,
    });

    await notifyJustinDeletionRequest({
      email: body.email.trim().toLowerCase(),
      name: body.name,
      reason: body.reason,
      requestId: result.requestId,
      leadsDeleted: result.leadsDeleted,
    }).catch(() => ({ sent: false }));

    return NextResponse.json({
      ok: true,
      storage: result.storage,
      leadsDeleted: result.leadsDeleted,
      searchesUpdated: result.searchesUpdated,
      requestId: result.requestId,
      message:
        result.leadsDeleted > 0
          ? "Your lead contact records were deleted where found."
          : "No lead contact records matched that email. If you unlocked earlier without durable storage, data may already be gone.",
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Deletion request failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
