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

const bodySchema = z.object({
  sessionId: z.string().min(8).max(80),
  message: z.string().min(1).max(2000),
  report: z.custom<RiskReport>(),
  history: z.array(messageSchema).max(20).optional().default([]),
});

function anthropicModel(): string {
  return process.env.CLAUDE_MODEL?.trim() || "claude-haiku-5-5";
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

  try {
    const body = bodySchema.parse(await req.json());
    const limit = chatRateLimit(body.sessionId);
    if (!limit.ok) {
      return NextResponse.json(
        {
          error: `Chat limit reached for this session. Try again in ~${limit.retryAfterSec}s.`,
        },
        { status: 429 },
      );
    }

    const grounding = buildChatGrounding(body.report);
    const history = body.history
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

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

    const raw = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      error?: { message?: string };
      usage?: { input_tokens?: number; output_tokens?: number };
    };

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
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
