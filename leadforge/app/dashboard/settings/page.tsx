import { getCurrentUser } from "@/lib/auth";
import SettingsClient from "./SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = (await getCurrentUser())!;
  return <SettingsClient user={{
    id: user.id,
    name: user.name,
    email: user.email,
    company: user.company,
    plan: user.plan,
    subscriptionStatus: user.subscriptionStatus,
    trialEndsAt: user.trialEndsAt,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  }} />;
}
