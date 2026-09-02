import { NextRequest, NextResponse } from "next/server";
import { recordOpen } from "@/lib/db/store";
import { checkRateLimit } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=",
  "base64"
);

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const tid = url.searchParams.get("tid") || "";
  const leadId = url.searchParams.get("lid") || undefined;
  const campaignId = url.searchParams.get("cid") || undefined;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";

  // Rate limit: 60 opens per minute per IP per tracking id
  const rl = checkRateLimit(`open:${ip}:${tid}`, 60, 60_000);
  if (!rl.ok) {
    return new NextResponse(PIXEL, { status: 200, headers: { "Content-Type": "image/png" } });
  }

  recordOpen({
    trackingId: tid,
    leadId,
    campaignId,
    ip,
    userAgent: req.headers.get("user-agent") || undefined,
  });

  return new NextResponse(PIXEL, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(PIXEL.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      Pragma: "no-cache",
    },
  });
}
