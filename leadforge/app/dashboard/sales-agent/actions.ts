"use server";

import { requireUser, isAdmin } from "@/lib/auth";
import { startSalesAgent, stopSalesAgent, runSalesAgentTick } from "@/lib/agents/salesAgent";
import { revalidatePath } from "next/cache";

export async function startSalesAgentAction() {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  startSalesAgent();
  revalidatePath("/dashboard/sales-agent");
  return { ok: true };
}

export async function stopSalesAgentAction() {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  stopSalesAgent();
  revalidatePath("/dashboard/sales-agent");
  return { ok: true };
}

export async function runSalesAgentTickAction() {
  const user = await requireUser();
  if (!isAdmin(user)) return { error: "Admin only" };
  await runSalesAgentTick();
  revalidatePath("/dashboard/sales-agent");
  return { ok: true };
}
