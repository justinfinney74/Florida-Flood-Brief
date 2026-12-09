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

export function chatRateLimit(
  sessionId: string,
  maxPerWindow = Number(process.env.CHAT_MAX_PER_HOUR || DEFAULT_MAX),
): { ok: true; remaining: number } | { ok: false; retryAfterSec: number } {
  const id = sessionId.trim().slice(0, 80);
  if (!id) return { ok: false, retryAfterSec: 60 };

  const now = Date.now();
  const map = buckets();
  let b = map.get(id);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + WINDOW_MS };
    map.set(id, b);
  }
  if (b.count >= maxPerWindow) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
  }
  b.count += 1;
  return { ok: true, remaining: Math.max(0, maxPerWindow - b.count) };
}
