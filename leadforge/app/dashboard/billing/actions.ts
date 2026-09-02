"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PLANS, updateUser, User, Plan, addCredits } from "@/lib/db/store";
import { createCheckoutSession, isStripeLive } from "@/lib/stripe";
import { headers } from "next/headers";

const BuySchema = z.object({
  plan: z.enum(["starter", "growth", "scale"]),
});

export async function buyCreditsAction(input: { amount: number }) {
  const user = await requireUser();
  // Simulated purchase — add credits
  addCredits(user.id, input.amount);
  return { ok: true, credits: input.amount };
}

export async function startCheckoutAction(input: { plan: Plan }) {
  const user = await requireUser();
  const parsed = BuySchema.safeParse({ plan: input.plan });
  if (!parsed.success) return { error: "Invalid plan" };
  const h = await headers();
  const origin = h.get("origin") || `http://localhost:3001`;
  const session = await createCheckoutSession({ user, plan: parsed.data.plan, origin });
  if (session.url) {
    redirect(session.url);
  }
  return { error: "Could not create checkout" };
}

export async function mockUpgradeAction(plan: Plan) {
  const user = await requireUser();
  if (process.env.NODE_ENV === "production") {
    return { error: "Mock upgrade not allowed in production" };
  }
  if (isStripeLive) return { error: "Mock upgrade not allowed in live mode" };
  const planData = PLANS.find((p) => p.name === plan);
  if (!planData) return { error: "Invalid plan" };
  updateUser(user.id, {
    plan,
    subscriptionStatus: "active",
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    credits: 999999,
  });
  redirect("/dashboard?upgraded=true");
}
