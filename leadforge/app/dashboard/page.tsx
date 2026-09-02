import Link from "next/link";
import { Search, Users, Mail, TrendingUp, Sparkles, ArrowRight, Database, Globe, Zap, BarChart3 } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getUserLeads, getUserCampaigns, getPlanLimits, getUserSearchCount } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ welcome?: string; upgraded?: string }> }) {
  const params = await searchParams;
  const user = (await getCurrentUser())!;
  const plan = getPlanLimits(user.plan);
  const leads = getUserLeads(user.id, { limit: 5 });
  const campaigns = getUserCampaigns(user.id);
  const searchesThisMonth = getUserSearchCount(user.id, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());

  return (
    <div className="space-y-6 max-w-6xl">
      {params.welcome && <WelcomeBanner />}
      {params.upgraded && (
        <div className="card p-4 border-emerald-500/40 bg-emerald-500/5">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-emerald-300" />
            <div>
              <div className="font-semibold text-emerald-200">Welcome to {plan.label}!</div>
              <div className="text-sm text-emerald-300/80">Your account has been upgraded. All limits unlocked.</div>
            </div>
          </div>
        </div>
      )}

      <div>
        <h1 className="text-3xl font-bold">Welcome back, {user.name.split(" ")[0]}</h1>
        <p className="text-ink-400 mt-1">Find verified B2B leads, score them with AI, and launch outreach — all in one place.</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Credits remaining" value={user.plan === "free" ? user.credits.toString() : "∞"} icon={Database} />
        <Stat label="Leads saved" value={getUserLeads(user.id).length.toString()} icon={Users} />
        <Stat label="Campaigns" value={campaigns.length.toString()} icon={Mail} />
        <Stat label="Searches / 30d" value={searchesThisMonth.toString()} icon={Search} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Link href="/dashboard/search" className="card-hover p-6 lg:col-span-2 group">
          <div className="flex items-start justify-between">
            <div>
              <div className="inline-flex p-2 rounded-lg bg-brand-500/10 mb-3">
                <Search className="h-5 w-5 text-brand-300" />
              </div>
              <h2 className="text-xl font-bold">Find new leads</h2>
              <p className="text-ink-400 mt-1 max-w-md">
                Pick a category and city. Get 100+ verified businesses with emails, phones, and AI scores in 60 seconds.
              </p>
            </div>
            <ArrowRight className="h-5 w-5 text-ink-500 group-hover:text-brand-300 group-hover:translate-x-1 transition" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {["Restaurants", "Law firms", "Marketing agencies", "HVAC", "Real estate"].map((s) => (
              <span key={s} className="badge-silver">{s}</span>
            ))}
          </div>
        </Link>

        <Link href="/dashboard/outreach" className="card-hover p-6 group">
          <div className="flex items-start justify-between">
            <div>
              <div className="inline-flex p-2 rounded-lg bg-emerald-500/10 mb-3">
                <Mail className="h-5 w-5 text-emerald-300" />
              </div>
              <h2 className="text-xl font-bold">Launch outreach</h2>
              <p className="text-ink-400 text-sm mt-1">Send personalized cold emails with AI templates.</p>
            </div>
            <ArrowRight className="h-5 w-5 text-ink-500 group-hover:text-emerald-300 group-hover:translate-x-1 transition" />
          </div>
          <div className="mt-4 text-2xl font-bold">{campaigns.length}</div>
          <div className="text-xs text-ink-500">active campaigns</div>
        </Link>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-lg">Recent leads</h2>
            <Link href="/dashboard/leads" className="text-sm text-brand-300 hover:text-brand-200">View all</Link>
          </div>
          {leads.length === 0 ? (
            <EmptyLeads />
          ) : (
            <div className="space-y-2">
              {leads.map((l) => (
                <Link key={l.id} href={`/dashboard/leads/${l.id}`} className="flex items-center gap-3 p-3 rounded-lg hover:bg-ink-800/50 transition">
                  <div className="h-9 w-9 rounded-lg bg-brand-500/10 flex items-center justify-center text-brand-300 font-bold text-sm">
                    {l.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{l.name}</div>
                    <div className="text-xs text-ink-400 truncate">{l.email || l.phone || "no contact"} · {l.city}</div>
                  </div>
                  <LevelBadge level={l.level} />
                  <span className="text-sm font-mono text-ink-300">{l.score}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="card p-6">
          <h2 className="font-bold text-lg mb-4">Your plan</h2>
          <div className="rounded-xl bg-gradient-to-br from-brand-900/40 to-ink-900 border border-brand-500/20 p-5">
            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-xs uppercase tracking-wider text-brand-300">Current</div>
                <div className="text-2xl font-bold mt-1">{plan.label}</div>
              </div>
              <div className="text-right">
                <div className="text-3xl font-bold">${(plan.priceMonthly / 100).toFixed(0)}</div>
                <div className="text-xs text-ink-400">/ month</div>
              </div>
            </div>
            <div className="mt-4 space-y-1.5 text-sm">
              <PlanRow label={`${plan.leadsPerMonth.toLocaleString()} leads / month`} ok />
              <PlanRow label={`${plan.enrichmentIncluded.toLocaleString()} enrichments`} ok />
              <PlanRow label={`${plan.campaignsPerMonth === 999 ? "Unlimited" : plan.campaignsPerMonth} campaigns`} ok />
              <PlanRow label="API access" ok={plan.apiAccess} />
              <PlanRow label="White-label portal" ok={plan.whiteLabel} />
            </div>
            {user.plan !== "scale" && (
              <Link href="/pricing" className="mt-5 btn-primary w-full">
                Upgrade <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon: any }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 text-ink-400 text-xs">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
    </div>
  );
}

function PlanRow({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={ok ? "text-emerald-400" : "text-ink-600"}>{ok ? "✓" : "—"}</span>
      <span className={ok ? "text-ink-200" : "text-ink-500 line-through"}>{label}</span>
    </div>
  );
}

function LevelBadge({ level }: { level: string }) {
  const cls = level === "gold" ? "badge-gold" : level === "silver" ? "badge-silver" : level === "bronze" ? "badge-bronze" : "badge-unverified";
  return <span className={cls}>{level}</span>;
}

function EmptyLeads() {
  return (
    <div className="text-center py-8">
      <Database className="h-10 w-10 mx-auto text-ink-600" />
      <p className="mt-3 text-sm text-ink-400">No leads yet. Start your first search to build your list.</p>
      <Link href="/dashboard/search" className="mt-3 inline-flex btn-primary text-sm">
        Search leads <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

function WelcomeBanner() {
  return (
    <div className="card p-5 border-brand-500/40 bg-gradient-to-r from-brand-900/30 to-ink-900">
      <div className="flex items-center gap-3">
        <Sparkles className="h-6 w-6 text-brand-300" />
        <div>
          <div className="font-bold">Welcome to LeadForge AI 🎉</div>
          <div className="text-sm text-ink-300">
            You have <strong>25 free lead credits</strong> to start. Try searching for{" "}
            <Link href="/dashboard/search?category=restaurant&city=New+York" className="text-brand-300 underline">restaurants in New York</Link>.
          </div>
        </div>
      </div>
    </div>
  );
}
