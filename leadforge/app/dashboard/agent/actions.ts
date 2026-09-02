"use server";

import { requireUser, isAdmin } from "@/lib/auth";
import { startWorker, stopWorker, enqueueJob, scheduleDailyDiscovery } from "@/lib/agents/worker";
import { recordRevenue, payReferralEarnings, getUserReferralInfo, getAllUsers, updateUser } from "@/lib/db/store";
import { revalidatePath } from "next/cache";

export async function startWorkerAction() {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  startWorker();
  revalidatePath("/dashboard/agent");
  return { ok: true };
}

export async function stopWorkerAction() {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  stopWorker();
  revalidatePath("/dashboard/agent");
  return { ok: true };
}

export async function enqueueDiscoveryAction(input: { category: string; city: string; limit: number }) {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  const job = enqueueJob({
    type: "discover",
    userId: user.id,
    payload: { category: input.category, city: input.city, limit: input.limit, save: true },
    maxAttempts: 3,
  });
  revalidatePath("/dashboard/agent");
  return { ok: true, jobId: job.id };
}

export async function enqueueOutreachAction(input: { campaignId: string }) {
  const user = await requireUser();
  const job = enqueueJob({
    type: "outreach",
    userId: user.id,
    payload: { campaignId: input.campaignId },
    maxAttempts: 3,
  });
  revalidatePath("/dashboard/agent");
  return { ok: true, jobId: job.id };
}

export async function scheduleDailyAction(input: { category: string; city: string; limit: number }) {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  scheduleDailyDiscovery(user.id, input.category, input.city, input.limit);
  revalidatePath("/dashboard/agent");
  return { ok: true };
}

/**
 * Record a manual revenue event (admin only).
 * Used to log conversions, affiliate payouts, or partner revenue.
 */
export async function recordRevenueAction(input: {
  userId: string;
  type: "subscription_started" | "subscription_renewed" | "credit_pack_purchased" | "referral_payout" | "agent_converted";
  amount: number; // cents
  metadata?: Record<string, any>;
}) {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  const ev = recordRevenue({
    type: input.type,
    userId: input.userId,
    amount: input.amount,
    currency: "USD",
    metadata: input.metadata,
  });
  revalidatePath("/dashboard/agent");
  return { ok: true, eventId: ev.id };
}

export async function payReferralAction(input: { code: string; amount: number }) {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  payReferralEarnings(input.code, input.amount);
  revalidatePath("/dashboard/agent");
  return { ok: true };
}

export async function upgradeUserAction(input: { userId: string; plan: "starter" | "growth" | "scale" }) {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  updateUser(input.userId, {
    plan: input.plan,
    subscriptionStatus: "active",
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    credits: 999999,
  });
  recordRevenue({
    type: "subscription_started",
    userId: input.userId,
    amount: input.plan === "starter" ? 4900 : input.plan === "growth" ? 14900 : 39900,
    currency: "USD",
  });
  revalidatePath("/dashboard/agent");
  return { ok: true };
}
