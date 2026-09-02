import { getCurrentUser } from "@/lib/auth";
import { getUserLeads } from "@/lib/db/store";
import LeadsListClient from "./LeadsListClient";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const user = (await getCurrentUser())!;
  const leads = getUserLeads(user.id);
  // Strip sensitive fields for client
  const safe = leads.map((l) => ({
    id: l.id,
    name: l.name,
    category: l.category,
    email: l.email,
    phone: l.phone,
    website: l.website,
    city: l.city,
    region: l.region,
    country: l.country,
    address: l.address,
    linkedin: l.linkedin,
    twitter: l.twitter,
    score: l.score,
    level: l.level,
    status: l.status,
    savedAt: l.savedAt,
  }));
  return <LeadsListClient initial={safe} />;
}
