"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { updateLead, deleteLead, SavedLead } from "@/lib/db/store";

const UpdateInput = z.object({
  leadId: z.string().min(1),
  status: z.enum(["new", "contacted", "qualified", "rejected", "converted"]).optional(),
  notes: z.string().max(2000).optional(),
});

export async function updateLeadAction(input: { leadId: string; status?: string; notes?: string }) {
  const user = await requireUser();
  const parsed = UpdateInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message || "Invalid input" };
  const updated = updateLead(user.id, parsed.data.leadId, parsed.data as Partial<SavedLead>);
  revalidatePath("/dashboard/leads");
  return { ok: true, lead: updated };
}

export async function deleteLeadAction(leadId: string) {
  const user = await requireUser();
  const ok = deleteLead(user.id, leadId);
  revalidatePath("/dashboard/leads");
  return { ok };
}
