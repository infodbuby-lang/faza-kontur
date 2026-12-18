import { createHmac, randomBytes, timingSafeEqual } from "crypto";

type Payload = Record<string, unknown> & { exp: number };

function secret() {
  const value = process.env.SESSION_SECRET;
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV === "production") return null;
  return "dev-only-session-secret";
}

export function signToken(data: Record<string, unknown>, maxAgeSeconds: number) {
  const key = secret();
  if (!key) throw new Error("SESSION_SECRET не задан");
  const body = Buffer.from(
    JSON.stringify({ ...data, exp: Date.now() + maxAgeSeconds * 1000 }),
  ).toString("base64url");
  const signature = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function readToken<T extends Payload>(token: string | undefined | null): T | null {
  const key = secret();
  if (!key || !token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = createHmac("sha256", key).update(body).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as T;
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

export function newId() {
  return randomBytes(16).toString("hex");
}
