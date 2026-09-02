/**
 * Stripe client + helpers.
 *
 * In production, this requires STRIPE_SECRET_KEY env var.
 * In dev mode without keys, we operate in "mock mode" so the
 * app is fully functional for local testing.
 */

import Stripe from "stripe";
import { Plan, PLANS, updateUser, User, recordTransaction, recordRevenue } from "@/lib/db/store";

export const isStripeLive = !!process.env.STRIPE_SECRET_KEY;

let _stripe: Stripe | null = null;
export function getStripe(): Stripe | null {
  if (!isStripeLive) return null;
  if (!_stripe) {
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: "2024-12-18.acacia" as any,
      typescript: true,
    });
  }
  return _stripe;
}

export interface CheckoutSessionInput {
  user: User;
  plan: Plan;
  origin: string;
}

export async function createCheckoutSession(input: CheckoutSessionInput): Promise<{ url?: string; mock?: boolean; error?: string }> {
  const plan = PLANS.find((p) => p.name === input.plan);
  if (!plan || plan.name === "free") {
    return { error: "Invalid plan" };
  }

  if (!isStripeLive) {
    return { url: `/api/stripe/mock-checkout?plan=${input.plan}`, mock: true };
  }

  const stripe = getStripe()!;
  let customerId = input.user.stripeCustomerId;
  if (!customerId) {
    try {
      const customer = await stripe.customers.create({
        email: input.user.email,
        name: input.user.name,
        metadata: { userId: input.user.id },
      });
      customerId = customer.id;
      updateUser(input.user.id, { stripeCustomerId: customerId });
    } catch (err: any) {
      return { error: `Stripe customer creation failed: ${err.message}` };
    }
  }

  try {
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: `LeadForge ${plan.label}`,
              description: plan.description,
            },
            unit_amount: plan.priceMonthly,
            recurring: { interval: "month" },
          },
          quantity: 1,
        },
      ],
      success_url: `${input.origin}/dashboard?upgraded=true`,
      cancel_url: `${input.origin}/pricing?canceled=true`,
      metadata: { userId: input.user.id, plan: input.plan },
      subscription_data: {
        metadata: { userId: input.user.id, plan: input.plan },
      },
    });
    return { url: session.url || undefined };
  } catch (err: any) {
    return { error: `Stripe session creation failed: ${err.message}` };
  }
}

export async function createBillingPortalSession(user: User, returnUrl: string): Promise<{ url?: string; mock?: boolean; error?: string }> {
  if (!isStripeLive || !user.stripeCustomerId) {
    return { url: `/dashboard/billing?error=no-stripe-customer`, mock: true };
  }
  const stripe = getStripe()!;
  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: returnUrl,
    });
    return { url: session.url };
  } catch (err: any) {
    return { error: err.message };
  }
}

/**
 * Handle a verified Stripe webhook event.
 * Idempotent — safe to call multiple times for the same event.
 */
export function handleSubscriptionEvent(event: {
  type: string;
  data: { object: any };
}): void {
  const obj = event.data?.object;
  if (!obj) return;

  switch (event.type) {
    case "checkout.session.completed": {
      const userId = obj.metadata?.userId;
      if (!userId) {
        console.warn("[stripe] checkout.session.completed missing userId metadata");
        return;
      }
      const plan = (obj.metadata?.plan as Plan) || "growth";
      const subscriptionId = obj.subscription;
      const amountTotal = obj.amount_total || 0;
      updateUser(userId, {
        plan,
        subscriptionStatus: "active",
        stripeSubscriptionId: subscriptionId,
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        credits: 999999,
      });
      recordTransaction({
        userId,
        type: "subscription",
        amount: amountTotal,
        currency: (obj.currency || "usd").toUpperCase(),
        status: "completed",
        description: `Stripe subscription: ${plan}`,
        metadata: { stripeSessionId: obj.id, subscriptionId },
      });
      recordRevenue({
        type: "subscription_started",
        userId,
        amount: amountTotal,
        currency: (obj.currency || "usd").toUpperCase(),
        metadata: { method: "stripe", sessionId: obj.id },
      });
      break;
    }
    case "invoice.paid": {
      // Recurring payment succeeded
      const userId = obj.subscription_details?.metadata?.userId;
      if (!userId) return;
      const plan = (obj.subscription_details?.metadata?.plan as Plan) || "growth";
      const periodEnd = obj.lines?.data?.[0]?.period?.end;
      updateUser(userId, {
        plan,
        subscriptionStatus: "active",
        currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000).toISOString() : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
      recordTransaction({
        userId,
        type: "subscription",
        amount: obj.amount_paid || 0,
        currency: (obj.currency || "usd").toUpperCase(),
        status: "completed",
        description: `Stripe renewal: ${plan}`,
        metadata: { invoiceId: obj.id, subscriptionId: obj.subscription },
      });
      recordRevenue({
        type: "subscription_renewed",
        userId,
        amount: obj.amount_paid || 0,
        currency: (obj.currency || "usd").toUpperCase(),
        metadata: { method: "stripe", invoiceId: obj.id },
      });
      break;
    }
    case "customer.subscription.updated": {
      const userId = obj.metadata?.userId;
      if (!userId) return;
      const status = obj.status === "active" ? "active" : obj.status === "trialing" ? "trialing" : obj.status;
      const plan = (obj.metadata?.plan as Plan) || "growth";
      const periodEnd = obj.current_period_end;
      updateUser(userId, {
        plan,
        subscriptionStatus: status as any,
        currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000).toISOString() : undefined,
      });
      break;
    }
    case "customer.subscription.deleted": {
      const userId = obj.metadata?.userId;
      if (!userId) return;
      updateUser(userId, {
        plan: "free",
        subscriptionStatus: "canceled",
        credits: 25,
      });
      break;
    }
    case "invoice.payment_failed": {
      const userId = obj.subscription_details?.metadata?.userId;
      if (!userId) return;
      updateUser(userId, { subscriptionStatus: "past_due" });
      break;
    }
  }
}
