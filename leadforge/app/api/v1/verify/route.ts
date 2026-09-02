import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findUserByApiKey } from "@/lib/db/store";
import { checkRateLimit } from "@/lib/auth";

export const runtime = "nodejs";

const VerifySchema = z.object({
  email: z.string().email().max(254).optional(),
  phone: z.string().min(7).max(20).optional(),
}).refine((d) => d.email || d.phone, { message: "Provide email or phone" });

function auth(req: NextRequest) {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const key = header.slice(7).trim();
  return findUserByApiKey(key) || null;
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "tempmail.com", "10minutemail.com",
  "throwaway.email", "yopmail.com", "temp-mail.org",
]);

export async function POST(req: NextRequest) {
  const user = auth(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Rate limit: 200/hour per user (verify is lighter than search)
  const rl = checkRateLimit(`api:verify:${user.id}`, 200, 60 * 60 * 1000);
  if (!rl.ok) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = VerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  if (parsed.data.email) {
    const email = parsed.data.email.toLowerCase();
    const [, domain] = email.split("@");
    const result: any = {
      email,
      format_valid: EMAIL_REGEX.test(email),
      domain,
      mx_valid: false,
      disposable: DISPOSABLE_DOMAINS.has(domain),
      role_account: /^(info|contact|sales|admin|support|noreply)@/.test(email),
      score: 0,
      level: "unverified",
    };
    if (!result.format_valid) return NextResponse.json({ ...result, score: 0 });
    if (result.disposable) return NextResponse.json({ ...result, score: 10, level: "unverified" });

    // DNS MX check
    try {
      const dns = await import("node:dns/promises");
      const mx = await dns.resolveMx(domain).catch(() => []);
      result.mx_valid = mx.length > 0;
    } catch {
      result.mx_valid = false;
    }

    let score = 50;
    if (result.mx_valid) score += 30;
    if (!result.role_account) score += 15;
    if (result.disposable) score -= 40;
    result.score = Math.max(0, Math.min(100, score));
    result.level = score >= 75 ? "gold" : score >= 50 ? "silver" : score >= 25 ? "bronze" : "unverified";
    return NextResponse.json(result);
  }

  if (parsed.data.phone) {
    const phone = parsed.data.phone.replace(/[^\d+]/g, "");
    const result: any = {
      phone,
      length_valid: phone.length >= 7 && phone.length <= 16,
      country: null,
      type: null,
      score: 0,
      level: "unverified",
    };
    if (!result.length_valid) return NextResponse.json(result);
    if (phone.length === 10 && /^[6-9]/.test(phone)) {
      result.country = "IN"; result.type = "mobile";
    } else if (phone.length === 11 && phone.startsWith("1")) {
      result.country = "US"; result.type = "mobile";
    } else if (phone.length === 11 && phone.startsWith("44")) {
      result.country = "GB"; result.type = "mobile";
    } else if (phone.length >= 10) {
      result.country = "??";
      result.type = "unknown";
    }
    let score = 50;
    if (result.type === "mobile") score += 35;
    if (result.country) score += 10;
    result.score = Math.min(100, score);
    result.level = score >= 75 ? "gold" : score >= 50 ? "silver" : "bronze";
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "No data" }, { status: 400 });
}

export async function GET() {
  return NextResponse.json({
    endpoint: "POST /v1/verify",
    description: "Verify a single email or phone number",
    body: { email: "string (optional)", phone: "string (optional, E.164 or local)" },
  });
}
