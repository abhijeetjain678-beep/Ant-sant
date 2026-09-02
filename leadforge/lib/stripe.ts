/**
 * Stripe client + helpers.
 *
 * In production, this requires STRIPE_SECRET_KEY env var.
 * In dev mode without keys, we operate in "mock mode" so the
 * app is fully functional for local testing.
 */

import Stripe from "stripe";
import { Plan, PLANS, updateUser, User } from "@/lib/db/store";

export const isStripeLive = !!process.env.STRIPE_SECRET_KEY;

let _stripe: Stripe | null = null;
export function getStripe(): Stripe | null {
  if (!isStripeLive) return null;
  if (!_stripe) {
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: "2024-12-18.acacia" as any,
    });
  }
  return _stripe;
}

export interface CheckoutSessionInput {
  user: User;
  plan: Plan;
  origin: string;
}

export async function createCheckoutSession(input: CheckoutSessionInput) {
  const plan = PLANS.find((p) => p.name === input.plan);
  if (!plan || plan.name === "free") {
    throw new Error("Invalid plan");
  }

  if (!isStripeLive) {
    // Mock checkout for dev
    return {
      url: `/api/stripe/mock-checkout?plan=${input.plan}`,
      mock: true,
    };
  }

  const stripe = getStripe()!;

  // Create or get customer
  let customerId = input.user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: input.user.email,
      name: input.user.name,
      metadata: { userId: input.user.id },
    });
    customerId = customer.id;
    updateUser(input.user.id, { stripeCustomerId: customerId });
  }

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

  return { url: session.url, mock: false };
}

export async function createBillingPortalSession(user: User, returnUrl: string) {
  if (!isStripeLive || !user.stripeCustomerId) {
    return { url: `/api/stripe/mock-portal`, mock: true };
  }
  const stripe = getStripe()!;
  const session = await stripe.billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: returnUrl,
  });
  return { url: session.url, mock: false };
}

export function handleSubscriptionEvent(event: {
  type: string;
  data: { object: any };
}) {
  const obj = event.data.object;
  const userId = obj?.metadata?.userId;
  if (!userId) return;

  switch (event.type) {
    case "checkout.session.completed": {
      const subId = obj.subscription;
      const plan = (obj.metadata?.plan as Plan) || "growth";
      updateUser(userId, {
        plan,
        subscriptionStatus: "active",
        stripeSubscriptionId: subId,
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        credits: 999999,
      });
      break;
    }
    case "customer.subscription.updated": {
      const status = obj.status === "active" ? "active" : obj.status;
      const plan = (obj.metadata?.plan as Plan) || "growth";
      updateUser(userId, {
        plan,
        subscriptionStatus: status,
        currentPeriodEnd: new Date(obj.current_period_end * 1000).toISOString(),
      });
      break;
    }
    case "customer.subscription.deleted": {
      updateUser(userId, {
        plan: "free",
        subscriptionStatus: "canceled",
      });
      break;
    }
  }
}
