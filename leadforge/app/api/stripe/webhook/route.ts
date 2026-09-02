import { NextRequest, NextResponse } from "next/server";
import { getStripe, isStripeLive, handleSubscriptionEvent } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isStripeLive) {
    return NextResponse.json({ received: true, mode: "mock" });
  }
  const stripe = getStripe()!;
  const sig = req.headers.get("stripe-signature");
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sig || !whSecret) {
    return NextResponse.json({ error: "Missing signature or webhook secret" }, { status: 400 });
  }
  const body = await req.text();
  let event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, whSecret);
  } catch (err) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  handleSubscriptionEvent(event);
  return NextResponse.json({ received: true });
}
