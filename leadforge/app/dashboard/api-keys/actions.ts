"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createApiKey, deleteApiKey } from "@/lib/db/store";

export async function createApiKeyAction(input: { name: string }) {
  const user = await requireUser();
  const parsed = z.object({ name: z.string().min(1).max(60) }).safeParse(input);
  if (!parsed.success) return { error: "Name is required" };
  const result = createApiKey(user.id, parsed.data.name) as any;
  revalidatePath("/dashboard/api-keys");
  // Return both the persisted record (no plaintext) and the one-time plaintext
  const { _plaintextKey, ...stored } = result;
  return { ok: true, key: stored, plaintextKey: _plaintextKey };
}

export async function deleteApiKeyAction(keyId: string) {
  const user = await requireUser();
  const ok = deleteApiKey(user.id, keyId);
  revalidatePath("/dashboard/api-keys");
  return { ok };
}
