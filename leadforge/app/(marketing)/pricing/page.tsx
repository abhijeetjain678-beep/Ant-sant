import Link from "next/link";
import { Check, X, ArrowRight, Sparkles } from "lucide-react";
import { PLANS } from "@/lib/db/store";

export const metadata = { title: "Pricing" };

const FAQ = [
  {
    q: "How fresh is the data?",
    a: "Our discovery index refreshes daily from open sources. Verified contacts are re-checked weekly.",
  },
  {
    q: "Are the leads GDPR-compliant?",
    a: "Yes. We only collect business contact info from public sources, never personal data. We provide suppression tools and honor opt-outs automatically.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes — cancel from your dashboard in one click. No contracts, no questions.",
  },
  {
    q: "Do you offer a free trial?",
    a: "Yes — 14 days, 25 free leads, no credit card required.",
  },
  {
    q: "What integrations are supported?",
    a: "CSV export on every plan. HubSpot, Salesforce, Pipedrive, Zapier, and a full REST API on Growth and above.",
  },
  {
    q: "Do you do refunds?",
    a: "30-day money-back guarantee, no questions asked.",
  },
];

export default function PricingPage() {
  return (
    <div className="container-prose py-20">
      <div className="text-center max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-xs font-medium text-brand-200 mb-6">
          <Sparkles className="h-3.5 w-3.5" />
          Simple, transparent pricing
        </div>
        <h1 className="text-5xl lg:text-6xl font-bold grad-text">Pay for what you use</h1>
        <p className="mt-5 text-lg text-ink-300">
          Start with 25 free leads. Scale to 25,000+ per month. No surprises.
        </p>
      </div>

      <div className="mt-16 grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        {PLANS.map((p) => (
          <div
            key={p.name}
            className={`card p-6 flex flex-col ${p.popular ? "border-brand-500/60 shadow-glow ring-1 ring-brand-500/30 relative" : ""}`}
          >
            {p.popular && (
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-500 text-white text-xs font-semibold px-3 py-1 rounded-full whitespace-nowrap">
                Most popular
              </div>
            )}
            <h3 className="text-xl font-bold">{p.label}</h3>
            <p className="mt-1 text-sm text-ink-400 min-h-[48px]">{p.description}</p>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-bold">${(p.priceMonthly / 100).toFixed(0)}</span>
              <span className="text-ink-400 text-sm">/mo</span>
            </div>
            <Link
              href={p.name === "free" ? "/signup" : `/signup?plan=${p.name}`}
              className={`mt-6 ${p.popular ? "btn-primary" : "btn-secondary"} w-full`}
            >
              {p.name === "free" ? "Start free" : "Subscribe"} <ArrowRight className="h-4 w-4" />
            </Link>
            <div className="mt-6 pt-6 border-t border-ink-800 space-y-3 flex-1">
              {p.features.map((f) => (
                <div key={f} className="flex gap-2 text-sm text-ink-300">
                  <Check className="h-4 w-4 text-brand-400 mt-0.5 flex-shrink-0" />
                  <span>{f}</span>
                </div>
              ))}
              <div className="pt-2 space-y-1.5 text-xs">
                {p.apiAccess ? (
                  <div className="flex gap-2 text-ink-400"><Check className="h-3.5 w-3.5 text-brand-400" /> API access</div>
                ) : (
                  <div className="flex gap-2 text-ink-500"><X className="h-3.5 w-3.5" /> No API</div>
                )}
                {p.whiteLabel ? (
                  <div className="flex gap-2 text-ink-400"><Check className="h-3.5 w-3.5 text-brand-400" /> White-label portal</div>
                ) : (
                  <div className="flex gap-2 text-ink-500"><X className="h-3.5 w-3.5" /> No white-label</div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-20 max-w-2xl mx-auto">
        <h2 className="text-3xl font-bold text-center grad-text">FAQ</h2>
        <div className="mt-8 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="card p-5 group">
              <summary className="font-semibold cursor-pointer list-none flex items-center justify-between">
                {f.q}
                <span className="text-brand-300 text-xl group-open:rotate-45 transition-transform">+</span>
              </summary>
              <p className="mt-3 text-ink-300 text-sm">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
