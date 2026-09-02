"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginAction } from "./actions";
import { Logo } from "@/components/Logo";
import { Mail, Lock, ArrowRight, Loader2 } from "lucide-react";

export default function LoginPage() {
  const [state, action, pending] = useActionState(loginAction, null as any);

  return (
    <div className="container-prose py-16 max-w-md">
      <div className="card p-8">
        <div className="flex items-center gap-2 justify-center mb-6">
          <Logo className="h-8 w-8" />
          <span className="text-xl font-bold grad-text">LeadForge AI</span>
        </div>
        <h1 className="text-2xl font-bold text-center">Welcome back</h1>
        <p className="mt-1 text-sm text-ink-400 text-center">Sign in to your LeadForge account</p>

        <form action={action} className="mt-6 space-y-4">
          <div>
            <label className="label">Email</label>
            <div className="relative">
              <Mail className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input name="email" type="email" required className="input pl-9" placeholder="you@company.com" />
            </div>
          </div>
          <div>
            <label className="label">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input name="password" type="password" required className="input pl-9" placeholder="••••••••" />
            </div>
          </div>

          {state?.error && (
            <div className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
              {state.error}
            </div>
          )}

          <button type="submit" disabled={pending} className="btn-primary w-full">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Sign in <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>

        <p className="mt-6 text-sm text-center text-ink-400">
          No account?{" "}
          <Link href="/signup" className="text-brand-300 hover:text-brand-200 font-medium">
            Start free trial
          </Link>
        </p>
      </div>
    </div>
  );
}
