"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { findUserByEmail, verifyPassword, updateUser } from "@/lib/db/store";
import { createSession, checkRateLimit } from "@/lib/auth";

const LoginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
});

export async function loginAction(_prev: unknown, formData: FormData) {
  // Rate limit by email to prevent brute force
  const email = (formData.get("email") as string || "").toLowerCase();
  const rl = checkRateLimit(`login:${email}`, 5, 60_000); // 5 per minute per email
  if (!rl.ok) {
    return { error: "Too many login attempts. Please wait a moment." };
  }

  const parsed = LoginSchema.safeParse({
    email,
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: "Invalid email or password" };
  }
  const user = findUserByEmail(parsed.data.email);
  if (!user) {
    return { error: "Invalid email or password" };
  }
  const ok = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!ok) {
    return { error: "Invalid email or password" };
  }
  updateUser(user.id, { lastLoginAt: new Date().toISOString() });
  await createSession(user.id);
  redirect("/dashboard");
}

export async function logoutAction() {
  const { destroySession } = await import("@/lib/auth");
  await destroySession();
  redirect("/");
}
