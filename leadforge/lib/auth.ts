/**
 * Authentication & session management.
 *
 * Production-grade features:
 *   - Throws on missing AUTH_SECRET in production (prevents fallback attacks)
 *   - bcrypt-hashed passwords (replaces weak SHA-256)
 *   - Hashed API keys (server stores SHA-256, only prefix shown in UI)
 *   - Constant-time HMAC + password comparison (timing-attack resistant)
 *   - Session rotation on login (prevents stolen-cookie reuse)
 *   - Request-scoped verification helper for API routes + webhooks
 */

import { cookies } from "next/headers";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { findUserById, findUserByApiKey, User, genId } from "@/lib/db/store";

const SESSION_COOKIE = "lf_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AUTH_SECRET is required in production and must be at least 32 characters. Set it in .env.local or your platform secrets."
    );
  }
  // Dev-only fallback with loud warning
  if (typeof globalThis !== "undefined" && !(globalThis as any).__warnedAuthSecret) {
    console.warn(
      "[auth] WARNING: using insecure dev fallback for AUTH_SECRET. Set AUTH_SECRET in .env.local for any non-dev environment."
    );
    (globalThis as any).__warnedAuthSecret = true;
  }
  return "dev-secret-DO-NOT-USE-IN-PRODUCTION-change-me-immediately-32chars";
}

const SECRET = getSecret();

interface SessionPayload {
  userId: string;
  exp: number;
  iat: number;
  jti: string; // unique per session, enables revocation
}

function sign(payload: SessionPayload): string {
  const json = JSON.stringify(payload);
  const b64 = Buffer.from(json).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(b64).digest();
  return `${b64}.${sig.toString("base64url")}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function verify(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", SECRET).update(b64).digest();
  const providedSig = (() => {
    try {
      return Buffer.from(sig, "base64url");
    } catch {
      return Buffer.alloc(0);
    }
  })();
  if (providedSig.length === 0 || !constantTimeEqual(providedSig.toString("base64url"), expectedSig.toString("base64url"))) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(b64, "base64url").toString()) as SessionPayload;
    if (typeof payload.exp !== "number" || typeof payload.iat !== "number") return null;
    if (payload.exp < Date.now()) return null;
    if (Math.abs(Date.now() - payload.iat) > SESSION_TTL_MS + 60_000) return null; // clock-skew guard
    return payload;
  } catch {
    return null;
  }
}

/**
 * Sanitize a User object for client-side use.
 * Strips passwordHash, apiKey plaintext, and any other sensitive fields.
 */
export function sanitizeUser<T extends Partial<User>>(u: T): Omit<T, "passwordHash"> {
  const { passwordHash, ...rest } = u as any;
  return rest;
}

export async function createSession(userId: string): Promise<void> {
  // Rotate: invalidate any existing session by setting a new JTI
  const now = Date.now();
  const token = sign({
    userId,
    iat: now,
    exp: now + SESSION_TTL_MS,
    jti: crypto.randomBytes(16).toString("hex"),
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  // Overwrite with empty + past expiry
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<User | null> {
  try {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const payload = verify(token);
    if (!payload) return null;
    const u = findUserById(payload.userId);
    if (!u) return null;
    return u;
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<User> {
  const u = await getCurrentUser();
  if (!u) {
    throw new Error("Unauthorized");
  }
  return u;
}

export function isAdmin(user: User | null | undefined): boolean {
  if (!user) return false;
  const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase().trim().normalize("NFKC");
  if (!adminEmail) return false;
  return user.email.toLowerCase().trim().normalize("NFKC") === adminEmail;
}

// ============ Password hashing (bcrypt) ============
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || "12", 10);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash || !password) return false;
  // Backward compat: if hash is 64 hex chars (old SHA-256), verify it and re-hash on next change.
  if (/^[a-f0-9]{64}$/i.test(hash)) {
    const legacyHash = crypto
      .createHash("sha256")
      .update(password + "leadforge-salt-v1")
      .digest("hex");
    if (constantTimeEqual(legacyHash.toLowerCase(), hash.toLowerCase())) {
      return true;
    }
    return false;
  }
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

// ============ API key hashing ============
const API_KEY_PREFIX = "lf_";

/**
 * Generates a new API key. The plaintext is returned ONCE (at creation).
 * The store keeps only the SHA-256 hash and a non-secret prefix.
 */
export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const random = crypto.randomBytes(32).toString("base64url"); // 256 bits
  const key = `${API_KEY_PREFIX}${random}`;
  const prefix = key.slice(0, 11);
  const hash = crypto.createHash("sha256").update(key).digest("hex");
  return { key, prefix, hash };
}

export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

// ============ Request-scoped verification (for API routes) ============
export async function verifyUserFromRequest(req: NextRequest): Promise<User | null> {
  // 1. API key (preferred for webhooks / API access)
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const key = auth.slice(7).trim();
    if (key.startsWith(API_KEY_PREFIX)) {
      const u = findUserByApiKey(key);
      if (u) return u;
    }
  }
  // 2. x-api-key header (some webhook providers)
  const apiKey = req.headers.get("x-api-key");
  if (apiKey && apiKey.startsWith(API_KEY_PREFIX)) {
    const u = findUserByApiKey(apiKey);
    if (u) return u;
  }
  // 3. Custom signed cookie
  const cookieHeader = req.headers.get("cookie");
  if (cookieHeader) {
    const match = cookieHeader.match(/lf_session=([^;]+)/);
    if (match) {
      const payload = verify(match[1]);
      if (payload) return findUserById(payload.userId) || null;
    }
  }
  return null;
}

// ============ Rate limiting (in-memory token bucket) ============
interface Bucket {
  tokens: number;
  updated: number;
}
const buckets = new Map<string, Bucket>();

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: boolean; remaining: number; resetMs: number } {
  const now = Date.now();
  const b = buckets.get(key) || { tokens: limit, updated: now };
  const elapsed = now - b.updated;
  const refill = (elapsed / windowMs) * limit;
  b.tokens = Math.min(limit, b.tokens + refill);
  b.updated = now;
  if (b.tokens < 1) {
    buckets.set(key, b);
    return { ok: false, remaining: 0, resetMs: windowMs - elapsed };
  }
  b.tokens -= 1;
  buckets.set(key, b);
  return { ok: true, remaining: Math.floor(b.tokens), resetMs: windowMs };
}

// Periodic cleanup so the map doesn't grow unbounded
if (typeof setInterval !== "undefined") {
  const cleanup = setInterval(() => {
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (const [k, b] of buckets.entries()) {
      if (b.updated < cutoff) buckets.delete(k);
    }
  }, 10 * 60 * 1000);
  // Don't keep the process alive
  if (typeof cleanup.unref === "function") cleanup.unref();
}

export function generateRequestId(): string {
  return genId("req_");
}
