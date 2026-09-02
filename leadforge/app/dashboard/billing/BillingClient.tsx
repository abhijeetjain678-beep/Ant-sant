"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Check, Sparkles, ArrowRight, Loader2, Wallet, Download, Receipt } from "lucide-react";
import { startCheckoutAction, mockUpgradeAction, buyCreditsAction } from "./actions";
import { isStripeLive } from "@/lib/stripe";

export default function BillingClient({ plans, currentPlan, isLive }: { plans: any[]; currentPlan: string; isLive: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const upgrade = (plan: string) => {
    setError(null);
    startTransition(async () => {
      if (isLive) {
        const res = await startCheckoutAction({ plan: plan as any });
        if (res?.error) setError(res.error);
      } else {
        const res = await mockUpgradeAction(plan as any);
        if (res?.error) setError(res.error);
        else router.refresh();
      }
    });
  };

  const buyCredits = (amount: number) => {
    startTransition(async () => {
      await buyCreditsAction({ amount });
      router.refresh();
    });
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <CreditCard className="h-7 w-7 text-brand-300" />
          Billing
        </h1>
        <p className="text-ink-400 mt-1">Manage your subscription, invoices, and credits.</p>
      </div>

      {!isLive && (
        <div className="card p-4 border-amber-500/30 bg-amber-500/5">
          <div className="flex gap-3 items-start">
            <Sparkles className="h-5 w-5 text-amber-300 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-amber-200">
              <strong>Dev mode:</strong> Stripe is not configured. Upgrades are simulated for testing.
              Add <code className="text-xs bg-ink-900 px-1 py-0.5 rounded">STRIPE_SECRET_KEY</code> to enable real billing.
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="card p-3 border-red-500/30 bg-red-500/5 text-sm text-red-200">{error}</div>
      )}

      <div>
        <h2 className="text-xl font-bold mb-4">Plans</h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-3">
          {plans.map((p) => {
            const isCurrent = currentPlan === p.name;
            return (
              <div key={p.name} className={`card p-5 ${isCurrent ? "border-brand-500/60 ring-1 ring-brand-500/30" : ""}`}>
                {isCurrent && <div className="text-xs font-semibold text-brand-300 mb-1">CURRENT PLAN</div>}
                <h3 className="text-lg font-bold">{p.label}</h3>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-2xl font-bold">${(p.priceMonthly / 100).toFixed(0)}</span>
                  <span className="text-ink-400 text-xs">/mo</span>
                </div>
                <ul className="mt-3 space-y-1 text-xs text-ink-300">
                  {p.features.slice(0, 3).map((f: string) => (
                    <li key={f} className="flex gap-1.5"><Check className="h-3 w-3 text-brand-400 mt-0.5" /> {f}</li>
                  ))}
                </ul>
                <button
                  onClick={() => upgrade(p.name)}
                  disabled={isCurrent || pending || p.name === "free"}
                  className={`mt-4 w-full ${isCurrent ? "btn-ghost" : p.popular ? "btn-primary" : "btn-secondary"} text-sm`}
                >
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : isCurrent ? "Active" : p.name === "free" ? "Default" : "Switch to " + p.label}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <h2 className="text-xl font-bold mb-4">Pay-as-you-go credits</h2>
        <div className="card p-5">
          <p className="text-sm text-ink-300 mb-4">
            Need extra leads without upgrading? Buy a credit pack — credits never expire.
          </p>
          <div className="grid sm:grid-cols-3 gap-3">
            {[
              { amount: 100, price: 4900, label: "Starter pack", per: "$0.49/lead" },
              { amount: 500, price: 19900, label: "Growth pack", per: "$0.40/lead", popular: true },
              { amount: 2000, price: 59900, label: "Scale pack", per: "$0.30/lead" },
            ].map((p) => (
              <button
                key={p.amount}
                onClick={() => buyCredits(p.amount)}
                disabled={pending}
                className={`card p-4 text-left hover:border-brand-500/40 transition ${p.popular ? "border-brand-500/40" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">{p.label}</div>
                    <div className="text-xs text-ink-400">{p.amount} credits · {p.per}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xl font-bold">${(p.price / 100).toFixed(0)}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <h2 className="text-xl font-bold mb-4">Invoices</h2>
        <div className="card p-5 text-center text-ink-400 text-sm">
          <Receipt className="h-8 w-8 mx-auto text-ink-600 mb-2" />
          No invoices yet. They'll appear here once you upgrade.
        </div>
      </div>
    </div>
  );
}
