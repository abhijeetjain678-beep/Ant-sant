"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createUser, findUserByEmail, recordReferredUser, getReferralByCode, addCredits } from "@/lib/db/store";
import { createSession, checkRateLimit } from "@/lib/auth";

const SignupSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(200),
  name: z.string().min(2).max(80),
  company: z.string().max(120).optional(),
  referral: z.string().max(40).optional(),
});

export async function signupAction(_prev: unknown, formData: FormData) {
  // Rate limit by IP (we can't read IP from server actions directly, so use a global key)
  const rl = checkRateLimit("signup:global", 20, 60_000); // 20 per minute
  if (!rl.ok) {
    return { error: "Too many signup attempts. Please wait a moment." };
  }

  const parsed = SignupSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    name: formData.get("name"),
    company: formData.get("company") || undefined,
    referral: formData.get("referral") || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || "Invalid input" };
  }
  if (findUserByEmail(parsed.data.email)) {
    return { error: "An account with that email already exists." };
  }
  const user = createUser({
    email: parsed.data.email,
    password: parsed.data.password, // createUser uses hashPasswordSync internally
    name: parsed.data.name,
    company: parsed.data.company,
  });
  if (parsed.data.referral) {
    const ref = getReferralByCode(parsed.data.referral);
    if (ref && ref.userId !== user.id) {
      recordReferredUser(user.id, parsed.data.referral);
      addCredits(user.id, 50);
      addCredits(ref.userId, 50);
    }
  }
  await createSession(user.id);
  redirect("/dashboard?welcome=1");
}
