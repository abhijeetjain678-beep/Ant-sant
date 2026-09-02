import { NextRequest, NextResponse } from "next/server";
import { getAgentState, getAgentActivity, startWorker, stopWorker } from "@/lib/agents/worker";
import { isAdmin, findUserByApiKey, recordOpen } from "@/lib/db/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function auth(req: NextRequest) {
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ")) {
    const user = findUserByApiKey(header.slice(7).trim());
    if (user) return user;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const user = auth(req);
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }
  const state = getAgentState();
  return NextResponse.json({
    state,
    activity: getAgentActivity(50),
  });
}

export async function POST(req: NextRequest) {
  const user = auth(req);
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const action = body?.action;
  if (action === "start") {
    startWorker();
    return NextResponse.json({ ok: true, status: "started" });
  }
  if (action === "stop") {
    stopWorker();
    return NextResponse.json({ ok: true, status: "stopped" });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
