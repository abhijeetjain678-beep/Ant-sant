import { getCurrentUser } from "@/lib/auth";
import { getUserCampaigns, getUserLeads } from "@/lib/db/store";
import OutreachClient from "./OutreachClient";

export const dynamic = "force-dynamic";

export default async function OutreachPage() {
  const user = (await getCurrentUser())!;
  const campaigns = getUserCampaigns(user.id);
  const leads = getUserLeads(user.id).filter((l) => l.email).map((l) => ({
    id: l.id,
    name: l.name,
    email: l.email,
    city: l.city,
    level: l.level,
  }));
  return <OutreachClient initialCampaigns={campaigns} initialLeads={leads} />;
}
