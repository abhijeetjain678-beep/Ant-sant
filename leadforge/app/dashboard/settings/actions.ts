"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { updateUser } from "@/lib/db/store";

const UpdateSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  company: z.string().max(120).optional(),
  email: z.string().email().optional(),
});

export async function updateProfileAction(input: z.infer<typeof UpdateSchema>) {
  const user = await requireUser();
  const parsed = UpdateSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message || "Invalid input" };
  updateUser(user.id, parsed.data);
  revalidatePath("/dashboard/settings");
  return { ok: true };
}
