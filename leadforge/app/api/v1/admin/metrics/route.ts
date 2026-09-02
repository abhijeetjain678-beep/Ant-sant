import { NextRequest, NextResponse } from "next/server";
import { findUserByApiKey, getAllUsers, getMetrics, isAdmin } from "@/lib/db/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function auth(req: NextRequest) {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const key = header.slice(7).trim();
  return findUserByApiKey(key) || null;
}

export async function GET(req: NextRequest) {
  const user = auth(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!isAdmin(user)) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }

  const m = getMetrics();
  return NextResponse.json({
    ...m,
    users: getAllUsers().map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      plan: u.plan,
      status: u.subscriptionStatus,
      createdAt: u.createdAt,
    })),
  });
}
