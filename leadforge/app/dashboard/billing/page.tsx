import { getCurrentUser } from "@/lib/auth";
import { PLANS } from "@/lib/db/store";
import { isStripeLive } from "@/lib/stripe";
import BillingClient from "./BillingClient";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const user = (await getCurrentUser())!;
  return <BillingClient plans={PLANS} currentPlan={user.plan} isLive={isStripeLive} />;
}
