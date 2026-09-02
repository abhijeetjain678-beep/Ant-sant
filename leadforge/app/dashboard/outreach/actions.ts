"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createCampaign, getUserCampaigns, updateCampaign, getUserLeads } from "@/lib/db/store";
import { TEMPLATES, renderTemplate, simulateSend } from "@/lib/engines/outreach";

const CreateInput = z.object({
  name: z.string().min(2).max(120),
  fromName: z.string().min(2).max(80),
  fromEmail: z.string().email(),
  templateId: z.string().min(1),
  leadIds: z.array(z.string()).min(1).max(1000),
});

export async function createCampaignAction(input: z.infer<typeof CreateInput>) {
  const user = await requireUser();
  const parsed = CreateInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message || "Invalid input" };
  const tpl = TEMPLATES.find((t) => t.id === parsed.data.templateId);
  if (!tpl) return { error: "Invalid template" };

  const c = createCampaign(user.id, {
    name: parsed.data.name,
    fromName: parsed.data.fromName,
    fromEmail: parsed.data.fromEmail,
    subject: tpl.subject,
    body: tpl.body,
    leadIds: parsed.data.leadIds,
  });
  revalidatePath("/dashboard/outreach");
  return { ok: true, campaign: c };
}

export async function sendCampaignAction(campaignId: string) {
  const user = await requireUser();
  const campaigns = getUserCampaigns(user.id);
  const campaign = campaigns.find((c) => c.id === campaignId);
  if (!campaign) return { error: "Campaign not found" };

  const allLeads = getUserLeads(user.id);
  const targetLeads = allLeads.filter((l) => campaign.leadIds.includes(l.id));

  let sent = 0;
  for (const lead of targetLeads) {
    const rendered = renderTemplate(
      `${campaign.subject}\n${campaign.body}`,
      lead,
      { name: campaign.fromName }
    );
    const result = simulateSend(lead, rendered.subject, rendered.body, {
      name: campaign.fromName,
      email: campaign.fromEmail,
    });
    if (result.status === "sent") sent++;
  }

  // Simulate some open / click / reply rates
  const opens = Math.floor(sent * (0.35 + Math.random() * 0.25));
  const clicks = Math.floor(opens * (0.15 + Math.random() * 0.15));
  const replies = Math.floor(clicks * (0.05 + Math.random() * 0.1));

  updateCampaign(user.id, campaignId, {
    status: "sent",
    sentAt: new Date().toISOString(),
    sentCount: sent,
    openCount: opens,
    clickCount: clicks,
    replyCount: replies,
  });

  revalidatePath("/dashboard/outreach");
  return { ok: true, sent, opens, clicks, replies };
}

export async function deleteCampaignAction(campaignId: string) {
  // Soft delete via status update
  const user = await requireUser();
  updateCampaign(user.id, campaignId, { status: "paused" });
  revalidatePath("/dashboard/outreach");
  return { ok: true };
}
