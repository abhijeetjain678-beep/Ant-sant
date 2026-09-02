import { NextRequest, NextResponse } from "next/server";
import { track, AnalyticsEvent } from "@/lib/analytics";
import { checkRateLimit } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";

  // Rate limit: 100 events per minute per IP
  const rl = checkRateLimit(`event:${ip}`, 100, 60_000);
  if (!rl.ok) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const events: AnalyticsEvent[] = Array.isArray(body) ? body.slice(0, 50) : [body]; // max 50 per batch
  const userAgent = req.headers.get("user-agent") || undefined;
  const referrer = req.headers.get("referer") || undefined;

  for (const e of events) {
    if (!e.distinctId || !e.type) continue;
    track({
      type: e.type,
      distinctId: e.distinctId,
      event: e.event,
      properties: e.properties,
      ip,
      userAgent,
      url: e.url || e.properties?.$current_url,
      referrer,
    });
  }

  return NextResponse.json({ status: "ok", received: events.length });
}

export async function GET() {
  return NextResponse.json({
    endpoint: "POST /api/track/event",
    description: "Self-hosted analytics capture (PostHog-compatible).",
  });
}
