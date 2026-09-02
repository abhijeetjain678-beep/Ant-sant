import { NextRequest, NextResponse } from "next/server";
import { updateUser } from "@/lib/db/store";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mock Stripe checkout for local development.
 *
 * SECURITY: this endpoint is COMPLETELY DISABLED in production.
 * In any other environment, it allows upgrading to a plan without payment
 * for testing purposes only.
 */
export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 404 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  const url = new URL(req.url);
  const plan = url.searchParams.get("plan") as any;
  if (!plan || !["starter", "growth", "scale"].includes(plan)) {
    return NextResponse.redirect(new URL("/dashboard/billing", req.url));
  }
  updateUser(user.id, {
    plan,
    subscriptionStatus: "active",
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    credits: 999999,
  });
  return NextResponse.redirect(new URL("/dashboard?upgraded=true", req.url));
}
