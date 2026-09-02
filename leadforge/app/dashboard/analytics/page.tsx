import { getCurrentUser } from "@/lib/auth";
import { getUserLeads, getUserCampaigns, getUserSearchCount } from "@/lib/db/store";
import { BarChart3, TrendingUp, Search, Users, Mail, CheckCircle } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const user = (await getCurrentUser())!;
  const leads = getUserLeads(user.id);
  const campaigns = getUserCampaigns(user.id);
  const last7d = getUserSearchCount(user.id, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());
  const last30d = getUserSearchCount(user.id, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());
  const last90d = getUserSearchCount(user.id, new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString());

  const byStatus: Record<string, number> = {};
  const byLevel: Record<string, number> = { gold: 0, silver: 0, bronze: 0, unverified: 0 };
  const byCategory: Record<string, number> = {};
  const byCity: Record<string, number> = {};

  for (const l of leads) {
    byStatus[l.status] = (byStatus[l.status] || 0) + 1;
    byLevel[l.level] = (byLevel[l.level] || 0) + 1;
    byCategory[l.category] = (byCategory[l.category] || 0) + 1;
    if (l.city) byCity[l.city] = (byCity[l.city] || 0) + 1;
  }

  const totalSent = campaigns.reduce((s, c) => s + c.sentCount, 0);
  const totalOpens = campaigns.reduce((s, c) => s + c.openCount, 0);
  const totalClicks = campaigns.reduce((s, c) => s + c.clickCount, 0);
  const totalReplies = campaigns.reduce((s, c) => s + c.replyCount, 0);

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <BarChart3 className="h-7 w-7 text-brand-300" />
          Analytics
        </h1>
        <p className="text-ink-400 mt-1">Your pipeline health at a glance.</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Leads saved" value={leads.length} icon={Users} />
        <Stat label="Searches 7d / 30d / 90d" value={`${last7d} / ${last30d} / ${last90d}`} icon={Search} />
        <Stat label="Emails sent" value={totalSent} icon={Mail} />
        <Stat label="Reply rate" value={totalSent ? `${((totalReplies / totalSent) * 100).toFixed(1)}%` : "—"} icon={TrendingUp} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <h3 className="font-bold mb-3">Lead quality breakdown</h3>
          <BarRow label="🥇 Gold" value={byLevel.gold} max={leads.length} color="bg-yellow-400" />
          <BarRow label="🥈 Silver" value={byLevel.silver} max={leads.length} color="bg-slate-400" />
          <BarRow label="🥉 Bronze" value={byLevel.bronze} max={leads.length} color="bg-orange-400" />
          <BarRow label="Unverified" value={byLevel.unverified} max={leads.length} color="bg-ink-600" />
        </div>

        <div className="card p-5">
          <h3 className="font-bold mb-3">Pipeline status</h3>
          <BarRow label="New" value={byStatus.new || 0} max={leads.length} color="bg-ink-500" />
          <BarRow label="Contacted" value={byStatus.contacted || 0} max={leads.length} color="bg-blue-400" />
          <BarRow label="Qualified" value={byStatus.qualified || 0} max={leads.length} color="bg-violet-400" />
          <BarRow label="Converted" value={byStatus.converted || 0} max={leads.length} color="bg-emerald-400" />
          <BarRow label="Rejected" value={byStatus.rejected || 0} max={leads.length} color="bg-red-400" />
        </div>

        <div className="card p-5">
          <h3 className="font-bold mb-3">Top categories</h3>
          {Object.entries(byCategory).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([cat, count]) => (
            <BarRow key={cat} label={cat} value={count} max={leads.length} color="bg-brand-400" />
          ))}
          {Object.keys(byCategory).length === 0 && <div className="text-sm text-ink-500">No leads yet.</div>}
        </div>

        <div className="card p-5">
          <h3 className="font-bold mb-3">Top cities</h3>
          {Object.entries(byCity).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([city, count]) => (
            <BarRow key={city} label={city} value={count} max={leads.length} color="bg-emerald-400" />
          ))}
          {Object.keys(byCity).length === 0 && <div className="text-sm text-ink-500">No leads yet.</div>}
        </div>
      </div>

      {campaigns.length > 0 && (
        <div className="card p-5">
          <h3 className="font-bold mb-3">Outreach performance</h3>
          <div className="grid sm:grid-cols-4 gap-3">
            <Stat label="Sent" value={totalSent} icon={Mail} />
            <Stat label="Opens" value={totalOpens} icon={CheckCircle} />
            <Stat label="Clicks" value={totalClicks} icon={TrendingUp} />
            <Stat label="Replies" value={totalReplies} icon={CheckCircle} />
          </div>
          <p className="mt-3 text-xs text-ink-500">
            Open rate: {totalSent ? ((totalOpens / totalSent) * 100).toFixed(1) : "0"}% ·
            Click rate: {totalOpens ? ((totalClicks / totalOpens) * 100).toFixed(1) : "0"}% ·
            Reply rate: {totalSent ? ((totalReplies / totalSent) * 100).toFixed(1) : "0"}%
          </p>
        </div>
      )}

      {leads.length === 0 && (
        <div className="card p-10 text-center">
          <BarChart3 className="h-10 w-10 mx-auto text-ink-600" />
          <h3 className="mt-3 font-semibold">No data yet</h3>
          <p className="mt-1 text-sm text-ink-400">Start a search to populate your analytics.</p>
          <Link href="/dashboard/search" className="mt-3 inline-flex btn-primary text-sm">
            <Search className="h-4 w-4" /> Find leads
          </Link>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: any; icon: any }) {
  return (
    <div className="rounded-lg bg-ink-900/60 border border-ink-800 p-3">
      <div className="flex items-center gap-1.5 text-xs text-ink-400">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="text-2xl font-bold mt-0.5">{value}</div>
    </div>
  );
}

function BarRow({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div className="mb-2.5">
      <div className="flex items-center justify-between text-sm mb-1">
        <span className="text-ink-300 capitalize">{label}</span>
        <span className="font-mono text-xs text-ink-400">{value}</span>
      </div>
      <div className="h-2 rounded-full bg-ink-800 overflow-hidden">
        <div className={`h-full ${color} transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
