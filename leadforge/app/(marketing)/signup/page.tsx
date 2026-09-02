"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signupAction } from "./actions";
import { Logo } from "@/components/Logo";
import { Mail, Lock, User, Building, ArrowRight, Loader2, Check } from "lucide-react";

export default function SignupPage() {
  const [state, action, pending] = useActionState(signupAction, null as any);

  return (
    <div className="container-prose py-16 max-w-md">
      <div className="card p-8">
        <div className="flex items-center gap-2 justify-center mb-6">
          <Logo className="h-8 w-8" />
          <span className="text-xl font-bold grad-text">LeadForge AI</span>
        </div>
        <h1 className="text-2xl font-bold text-center">Create your account</h1>
        <p className="mt-1 text-sm text-ink-400 text-center">14-day free trial · 25 free leads · No credit card</p>

        <form action={action} className="mt-6 space-y-4">
          <div>
            <label className="label">Full name</label>
            <div className="relative">
              <User className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input name="name" required minLength={2} className="input pl-9" placeholder="Alex Patel" />
            </div>
          </div>
          <div>
            <label className="label">Work email</label>
            <div className="relative">
              <Mail className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input name="email" type="email" required className="input pl-9" placeholder="alex@company.com" />
            </div>
          </div>
          <div>
            <label className="label">Company (optional)</label>
            <div className="relative">
              <Building className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input name="company" className="input pl-9" placeholder="Acme Inc" />
            </div>
          </div>
          <div>
            <label className="label">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input name="password" type="password" required minLength={8} className="input pl-9" placeholder="••••••••" />
            </div>
            <p className="text-xs text-ink-500 mt-1">At least 8 characters</p>
          </div>

          {state?.error && (
            <div className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
              {state.error}
            </div>
          )}

          <button type="submit" disabled={pending} className="btn-primary w-full">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Create account <ArrowRight className="h-4 w-4" /></>}
          </button>

          <ul className="text-xs text-ink-400 space-y-1 pt-2">
            <li className="flex gap-2"><Check className="h-3.5 w-3.5 text-brand-400 mt-0.5" /> 25 free verified leads</li>
            <li className="flex gap-2"><Check className="h-3.5 w-3.5 text-brand-400 mt-0.5" /> AI scoring & outreach</li>
            <li className="flex gap-2"><Check className="h-3.5 w-3.5 text-brand-400 mt-0.5" /> Cancel anytime, no questions asked</li>
          </ul>
        </form>

        <p className="mt-6 text-sm text-center text-ink-400">
          Already have an account?{" "}
          <Link href="/login" className="text-brand-300 hover:text-brand-200 font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
