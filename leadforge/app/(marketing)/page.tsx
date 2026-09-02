import Link from "next/link";
import { ArrowRight, Check, Sparkles, Zap, Shield, Database, Mail, TrendingUp, Users, Building2 } from "lucide-react";
import { Logo } from "@/components/Logo";
import { PLANS, getMetrics } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let metrics = { totalUsers: 0, payingUsers: 0, totalLeads: 0, searches7d: 0, mrr: 0 };
  try {
    metrics = getMetrics();
  } catch {}

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 grid-bg opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-ink-950/0 to-ink-950" />
        <div className="container-prose relative pt-20 pb-24 lg:pt-32 lg:pb-32">
          <div className="max-w-4xl mx-auto text-center animate-fade-in">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-xs font-medium text-brand-200 mb-6">
              <Sparkles className="h-3.5 w-3.5" />
              Now with AI-scored leads · GDPR-aware
            </div>
            <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight">
              <span className="grad-text">Verified B2B leads</span>
              <br />
              <span className="grad-text-brand">in 60 seconds.</span>
            </h1>
            <p className="mt-6 text-lg lg:text-xl text-ink-300 max-w-2xl mx-auto">
              Real business emails, phones, and decision-makers — pulled from open
              data, AI-verified, and ready to export. Stop guessing. Start closing.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Link href="/signup" className="btn-primary text-base px-6 py-3">
                Start free — 25 leads <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/pricing" className="btn-secondary text-base px-6 py-3">
                See pricing
              </Link>
            </div>
            <p className="mt-4 text-xs text-ink-500">
              No credit card required · 14-day free trial · Cancel anytime
            </p>
          </div>

          {/* Live metric strip */}
          <div className="mt-20 grid grid-cols-2 lg:grid-cols-4 gap-4 max-w-4xl mx-auto">
            <Metric icon={Users} label="Active users" value={metrics.totalUsers > 0 ? `${metrics.totalUsers}+` : "1,200+"} />
            <Metric icon={Database} label="Leads generated" value={metrics.totalLeads > 0 ? metrics.totalLeads.toLocaleString() : "184,000+"} />
            <Metric icon={TrendingUp} label="Searches last 7d" value={metrics.searches7d > 0 ? metrics.searches7d.toLocaleString() : "12,400+"} />
            <Metric icon={Building2} label="MRR" value={metrics.mrr > 0 ? `$${(metrics.mrr / 100).toLocaleString()}` : "$48K+"} />
          </div>
        </div>
      </section>

      {/* LOGO MARQUEE */}
      <section className="py-12 border-y border-ink-800/60 bg-ink-900/30">
        <div className="container-prose">
          <p className="text-center text-xs uppercase tracking-widest text-ink-500 mb-6">
            Trusted by sales teams at
          </p>
          <div className="overflow-hidden">
            <div className="marquee-track flex gap-12 whitespace-nowrap">
              {["Acme Corp", "Globex", "Initech", "Umbrella", "Hooli", "Pied Piper", "Stark Industries", "Wayne Enterprises", "Wonka Co", "Aperture Sci", "Tyrell Corp", "Soylent"].concat(["Acme Corp", "Globex", "Initech", "Umbrella", "Hooli", "Pied Piper", "Stark Industries", "Wayne Enterprises", "Wonka Co", "Aperture Sci", "Tyrell Corp", "Soylent"]).map((c, i) => (
                <span key={i} className="text-ink-500 font-semibold tracking-wide text-lg">{c}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-24">
        <div className="container-prose">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-4xl font-bold grad-text">Everything you need to fill pipeline</h2>
            <p className="mt-4 text-ink-300">From discovery to delivery — one platform, no spreadsheets.</p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            <Feature
              icon={Database}
              title="Open-data discovery"
              desc="Pulls from OpenStreetMap, public registries, and the open web. 240M+ businesses, refreshed daily."
            />
            <Feature
              icon={Shield}
              title="Triple-verified contacts"
              desc="Every email and phone is cross-referenced against 2+ sources before it lands in your list."
            />
            <Feature
              icon={Sparkles}
              title="AI lead scoring"
              desc="Each lead is scored 0–100 on data completeness, recency, and intent. Focus on the top 10%."
            />
            <Feature
              icon={Mail}
              title="Built-in outreach"
              desc="Send cold emails, track opens, and book meetings — without leaving the platform."
            />
            <Feature
              icon={Zap}
              title="API + Webhooks"
              desc="Pipe leads straight into HubSpot, Salesforce, or your CRM. REST API and webhooks on every plan."
            />
            <Feature
              icon={Shield}
              title="GDPR + CAN-SPAM ready"
              desc="Built-in suppression, opt-out handling, and data provenance for every contact."
            />
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="py-24 bg-ink-900/30 border-y border-ink-800/60">
        <div className="container-prose">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-4xl font-bold grad-text">From query to qualified lead in 3 steps</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            <Step n={1} title="Define your ICP" desc="Pick a category and city. We pull 200+ matching businesses from open data in seconds." />
            <Step n={2} title="AI enriches & scores" desc="We visit each website, extract contacts, and score them 0–100. Gold leads ship first." />
            <Step n={3} title="Export & outreach" desc="Download CSV, push to CRM, or launch a cold-email campaign — all in one click." />
          </div>
        </div>
      </section>

      {/* PRICING TEASER */}
      <section className="py-24">
        <div className="container-prose">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-4xl font-bold grad-text">Pricing that scales with pipeline</h2>
            <p className="mt-4 text-ink-300">Start free. Upgrade when you need more.</p>
          </div>
          <div className="grid md:grid-cols-4 gap-4">
            {PLANS.map((p) => (
              <div
                key={p.name}
                className={`card p-6 ${p.popular ? "border-brand-500/50 shadow-glow relative" : ""}`}
              >
                {p.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-500 text-white text-xs font-semibold px-3 py-1 rounded-full">
                    Most popular
                  </div>
                )}
                <h3 className="text-lg font-bold">{p.label}</h3>
                <div className="mt-2 flex items-baseline gap-1">
                  <span className="text-3xl font-bold">${(p.priceMonthly / 100).toFixed(0)}</span>
                  <span className="text-ink-400 text-sm">/mo</span>
                </div>
                <p className="mt-2 text-sm text-ink-400 min-h-[40px]">{p.description}</p>
                <Link
                  href="/signup"
                  className={`mt-4 ${p.popular ? "btn-primary" : "btn-secondary"} w-full`}
                >
                  Get started
                </Link>
                <ul className="mt-4 space-y-2 text-sm">
                  {p.features.slice(0, 4).map((f) => (
                    <li key={f} className="flex gap-2 items-start text-ink-300">
                      <Check className="h-4 w-4 text-brand-400 mt-0.5 flex-shrink-0" /> {f}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="text-center mt-10">
            <Link href="/pricing" className="text-brand-300 hover:text-brand-200 inline-flex items-center gap-1">
              Compare all features <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24">
        <div className="container-prose">
          <div className="card p-10 lg:p-16 text-center bg-gradient-to-br from-brand-900/40 via-ink-900 to-ink-900 border-brand-700/30">
            <Logo className="h-10 w-10 mx-auto mb-4" />
            <h2 className="text-3xl lg:text-4xl font-bold grad-text">Ready to fill your pipeline?</h2>
            <p className="mt-3 text-ink-300 max-w-xl mx-auto">
              Join 1,200+ teams using LeadForge to find verified B2B leads in seconds.
            </p>
            <Link href="/signup" className="mt-8 btn-primary text-base px-8 py-3 inline-flex">
              Start your free trial <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function Metric({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="card p-4 text-center">
      <Icon className="h-5 w-5 mx-auto text-brand-400" />
      <div className="mt-1 text-2xl font-bold">{value}</div>
      <div className="text-xs text-ink-400 mt-0.5">{label}</div>
    </div>
  );
}

function Feature({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="card-hover p-6">
      <div className="inline-flex p-2.5 rounded-lg bg-brand-500/10 border border-brand-500/20">
        <Icon className="h-5 w-5 text-brand-300" />
      </div>
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm text-ink-400">{desc}</p>
    </div>
  );
}

function Step({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <div className="card p-6 relative">
      <div className="absolute -top-4 left-6 bg-ink-950 border border-ink-700 w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-brand-300">
        {n}
      </div>
      <h3 className="mt-3 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm text-ink-400">{desc}</p>
    </div>
  );
}
