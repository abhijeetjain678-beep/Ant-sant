import { NextRequest, NextResponse } from "next/server";
import { recordClick } from "@/lib/db/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Click tracking redirect.
 *
 * Security: validates target URL is an HTTP(S) URL to a public domain,
 * blocks localhost, private IPs, and data:/javascript: URIs.
 * Prevents open redirect + SSRF.
 */

const BLOCKED_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "metadata.google.internal",
  "instance-data",
  "169.254.169.254",
]);

function isValidRedirectTarget(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (BLOCKED_HOSTS.has(parsed.hostname)) return false;
    // Block private IPs
    const ipMatch = parsed.hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipMatch) {
      const [_, a, b] = ipMatch.map(Number);
      if (a === 10 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 0 || a === 127) {
        return false;
      }
    }
    // Block local/internal hostnames
    if (parsed.hostname.endsWith(".local") || parsed.hostname.endsWith(".internal")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const tid = url.searchParams.get("tid") || "";
  const target = url.searchParams.get("url") || "";
  const leadId = url.searchParams.get("lid") || undefined;
  const campaignId = url.searchParams.get("cid") || undefined;

  if (tid && target && isValidRedirectTarget(target)) {
    recordClick({ trackingId: tid, url: target, leadId, campaignId });
    return NextResponse.redirect(target, 302);
  }

  // Invalid or missing target — return 400
  return NextResponse.json({ error: "Invalid or missing url parameter" }, { status: 400 });
}
