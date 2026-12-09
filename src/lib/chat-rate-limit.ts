/**
 * Simple in-memory per-session chat caps for serverless.
 * Limits reset when the instance recycles; still blocks chat spam in a warm session.
 */

type Bucket = { count: number; resetAt: number };

const g = globalThis as typeof globalThis & {
  __pfcChatBuckets?: Map<string, Bucket>;
};

function buckets(): Map<string, Bucket> {
  if (!g.__pfcChatBuckets) g.__pfcChatBuckets = new Map();
  return g.__pfcChatBuckets;
}

const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const DEFAULT_MAX = 40; // ~few dozen chats / session / hour

function resolveMaxPerWindow(raw?: number): number {
  const fromEnv = Number(process.env.CHAT_MAX_PER_HOUR);
  const candidate =
    raw != null && Number.isFinite(raw)
      ? raw
      : Number.isFinite(fromEnv)
        ? fromEnv
        : DEFAULT_MAX;
  if (!Number.isFinite(candidate) || candidate <= 0) return DEFAULT_MAX;
  return Math.floor(candidate);
}

export function chatRateLimit(
  sessionId: string,
  maxPerWindow = resolveMaxPerWindow(),
): { ok: true; remaining: number } | { ok: false; retryAfterSec: number } {
  const max = resolveMaxPerWindow(maxPerWindow);
  const id = sessionId.trim().slice(0, 80);
  if (!id) return { ok: false, retryAfterSec: 60 };

  const now = Date.now();
  const map = buckets();
  let b = map.get(id);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + WINDOW_MS };
    map.set(id, b);
  }
  if (b.count >= max) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
  }
  b.count += 1;
  return { ok: true, remaining: Math.max(0, max - b.count) };
}
