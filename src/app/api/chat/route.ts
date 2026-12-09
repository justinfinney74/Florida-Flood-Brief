import { NextResponse } from "next/server";
import { z } from "zod";
import { buildChatGrounding, CHAT_SYSTEM_PROMPT } from "@/lib/chat-context";
import { chatRateLimit } from "@/lib/chat-rate-limit";
import type { RiskReport } from "@/lib/types";

export const runtime = "nodejs";

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(4000),
});

/** Lean report checks — enough for grounding without re-spec'ing the full RiskReport. */
const sourceResultSchema = z
  .object({
    status: z.string().min(1),
    note: z.string().optional(),
    data: z.unknown().nullable().optional(),
  })
  .passthrough();

const reportSchema = z
  .object({
    geocode: z
      .object({
        address: z.string().min(1),
        lat: z.number().finite(),
        lng: z.number().finite(),
        zip: z.string().nullable().optional(),
      })
      .passthrough(),
    regionCode: z.string().min(1),
    floodZone: sourceResultSchema,
    elevation: sourceResultSchema,
    evacuation: sourceResultSchema,
    surge: sourceResultSchema,
    hazards: sourceResultSchema,
    premium: sourceResultSchema,
    homeowners: sourceResultSchema,
    parcelTax: sourceResultSchema,
    preview: z
      .object({
        floodZoneLabel: z.string(),
        elevationFt: z.number().finite().nullable(),
        sfha: z.boolean().nullable(),
      })
      .passthrough(),
  })
  .passthrough();

const bodySchema = z.object({
  sessionId: z.string().min(8).max(80),
  message: z.string().min(1).max(2000),
  report: reportSchema,
  history: z.array(messageSchema).max(20).optional().default([]),
});

function anthropicModel(): string {
  return process.env.CLAUDE_MODEL?.trim() || "claude-haiku-5-5";
}

/** Drop trailing user turns so the grounded question is the only latest user message. */
function historyWithoutTrailingUser(
  history: Array<{ role: "user" | "assistant"; content: string }>,
): Array<{ role: "user" | "assistant"; content: string }> {
  const out = history.slice();
  while (out.length > 0 && out[out.length - 1]?.role === "user") {
    out.pop();
  }
  return out;
}

export async function POST(req: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Chat is not configured. Set ANTHROPIC_API_KEY (and optional CLAUDE_MODEL) in the environment.",
      },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    const message =
      e instanceof z.ZodError
        ? e.issues[0]?.message || "Invalid chat request"
        : e instanceof Error
          ? e.message
          : "Invalid chat request";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const limit = chatRateLimit(body.sessionId);
  if (!limit.ok) {
    return NextResponse.json(
      {
        error: `Chat limit reached for this session. Try again in ~${limit.retryAfterSec}s.`,
      },
      { status: 429 },
    );
  }

  try {
    const grounding = buildChatGrounding(body.report as RiskReport);
    const history = historyWithoutTrailingUser(
      body.history
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content })),
    );

    const messages = [
      ...history,
      {
        role: "user" as const,
        content: `Property context:\n${grounding}\n\nQuestion: ${body.message.trim()}`,
      },
    ];

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: anthropicModel(),
        max_tokens: 700,
        system: CHAT_SYSTEM_PROMPT,
        messages,
      }),
      signal: AbortSignal.timeout(45_000),
    });

    let raw: {
      content?: Array<{ type?: string; text?: string }>;
      error?: { message?: string };
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    try {
      raw = (await res.json()) as typeof raw;
    } catch {
      return NextResponse.json(
        {
          error: `Anthropic returned a non-JSON response (${res.status})`,
        },
        { status: 502 },
      );
    }

    if (!res.ok) {
      return NextResponse.json(
        {
          error: raw.error?.message || `Anthropic error (${res.status})`,
        },
        { status: 502 },
      );
    }

    const reply =
      raw.content
        ?.filter((c) => c.type === "text" && c.text)
        .map((c) => c.text)
        .join("\n")
        .trim() || "No reply generated.";

    return NextResponse.json({
      reply,
      model: anthropicModel(),
      remaining: "remaining" in limit ? limit.remaining : undefined,
      usage: raw.usage ?? null,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Chat failed";
    const timedOut =
      e instanceof Error &&
      (e.name === "TimeoutError" ||
        e.name === "AbortError" ||
        /timeout|aborted/i.test(e.message));
    return NextResponse.json(
      { error: message },
      { status: timedOut ? 504 : 502 },
    );
  }
}
