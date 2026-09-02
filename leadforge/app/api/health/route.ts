import { NextResponse } from "next/server";
import { getMetrics, getAllUsers, getAllLeads } from "@/lib/db/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const m = getMetrics();
    return NextResponse.json({
      status: "ok",
      uptime_seconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      metrics: {
        users: m.totalUsers,
        paying: m.payingUsers,
        leads: m.totalLeads,
        mrr_cents: m.mrr,
        mrr_usd: m.mrr / 100,
      },
    });
  } catch (err) {
    return NextResponse.json({ status: "error", error: String(err) }, { status: 500 });
  }
}
