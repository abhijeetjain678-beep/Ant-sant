import { getCurrentUser, isAdmin } from "@/lib/auth";
import { getAgentStats, getAllProspects } from "@/lib/agents/salesAgent";
import { getRevenueMetrics } from "@/lib/db/store";
import { startSalesAgentAction, stopSalesAgentAction, runSalesAgentTickAction } from "./actions";
import { revalidatePath } from "next/cache";
import { Bot, Target, Send, Reply, FileText, DollarSign, TrendingUp, CheckCircle2, Mail, Users, Wallet, Play, Pause, Zap } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function SalesAgentPage() {
  const user = (await getCurrentUser())!;
  if (!isAdmin(user)) {
    return (
      <div className="max-w-2xl card p-8 text-center">
        <Bot className="h-10 w-10 text-amber-300 mx-auto" />
        <h1 className="mt-3 text-2xl font-bold">Admin only</h1>
        <p className="mt-2 text-ink-400 text-sm">The autonomous sales agent control is restricted to admins.</p>
      </div>
    );
  }

  const stats = getAgentStats();
  const prospects = getAllProspects();
  const revenue = getRevenueMetrics();

  const recentProspects = [...prospects]
    .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
    .slice(0, 20);

  const interested = prospects.filter((p) => p.status === "interested" || p.status === "invoiced" || p.status === "paid").length;
  const contacted = prospects.filter((p) => p.status === "contacted" || p.status === "replied" || p.status === "interested" || p.status === "invoiced" || p.status === "paid").length;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Bot className="h-7 w-7 text-emerald-300" />
            Autonomous Sales Agent
          </h1>
          <p className="text-ink-400 mt-1">
            24/7 revenue loop: discover → enrich → validate → send → reply → invoice → collect.
          </p>
          {stats.running && (
            <div className="mt-2 inline-flex items-center gap-2 text-xs text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Live · last tick {stats.lastTickAt ? new Date(stats.lastTickAt).toLocaleString() : "—"}
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <form action={async () => { "use server"; await startSalesAgentAction(); revalidatePath("/dashboard/sales-agent"); }}>
            <button className="btn-primary text-sm">
              <Play className="h-4 w-4" /> Start
            </button>
          </form>
          <form action={async () => { "use server"; await stopSalesAgentAction(); revalidatePath("/dashboard/sales-agent"); }}>
            <button className="btn-secondary text-sm">
              <Pause className="h-4 w-4" /> Stop
            </button>
          </form>
          <form action={async () => { "use server"; await runSalesAgentTickAction(); revalidatePath("/dashboard/sales-agent"); }}>
            <button className="btn-secondary text-sm">
              <Zap className="h-4 w-4" /> Run tick
            </button>
          </form>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Prospects discovered" value={stats.stats.prospectsDiscovered.toLocaleString()} icon={Target} color="brand" />
        <Stat label="Enriched + validated" value={stats.stats.prospectsValidated.toLocaleString()} icon={Users} color="purple" />
        <Stat label="Emails sent" value={stats.stats.emailsSent.toLocaleString()} icon={Send} color="blue" />
        <Stat label="Replies received" value={stats.stats.repliesReceived.toLocaleString()} icon={Reply} color="emerald" />
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Interested replies" value={stats.stats.interestedReplies.toLocaleString()} icon={CheckCircle2} color="emerald" />
        <Stat label="Invoices sent" value={stats.stats.invoicesSent.toLocaleString()} icon={FileText} color="amber" />
        <Stat label="Payments received" value={stats.stats.paymentsReceived.toLocaleString()} icon={DollarSign} color="emerald" />
        <Stat label="Revenue (cents)" value={`$${(stats.stats.revenueCents / 100).toFixed(2)}`} icon={TrendingUp} color="emerald" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <h2 className="font-bold mb-3">The loop</h2>
          <ol className="space-y-2 text-sm">
            <Loop n={1} title="Discover" desc="OSM + web search finds B2B prospects in target cities & categories" />
            <Loop n={2} title="Enrich" desc="Playwright + GitHub + WHOIS finds email, phone, decision-maker" />
            <Loop n={3} title="Validate" desc="SMTP probe + DNS + disposable blocklist verifies each contact" />
            <Loop n={4} title="Send" desc="3-touch cold email sequence via self-hosted SMTP" />
            <Loop n={5} title="Reply" desc="IMAP polling detects interested replies within minutes" />
            <Loop n={6} title="Invoice" desc="Auto-creates USDC deposit address, emails checkout link" />
            <Loop n={7} title="Collect" desc="Polls Polygon; on payment, user auto-upgraded" />
            <Loop n={8} title="Revenue" desc="Transaction + revenue event recorded, dashboard updated" />
          </ol>
        </div>

        <div className="card p-5">
          <h2 className="font-bold mb-3">ICP & targets</h2>
          <p className="text-sm text-ink-300 mb-2">The agent targets B2B service businesses most likely to need lead gen.</p>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {["marketing", "consulting", "real_estate", "it-services", "hvac", "electrician", "plumber", "roofing", "construction", "logistics", "lawyer", "accountant", "manufacturing"].map((c) => (
              <span key={c} className="badge-silver text-xs">{c}</span>
            ))}
          </div>
          <p className="text-sm text-ink-300 mb-1">Cities ({25}):</p>
          <p className="text-xs text-ink-400">NYC, SF, LA, Chicago, Boston, Austin, Seattle, Denver, Miami, Atlanta, Toronto, Vancouver, London, Manchester, Sydney, Melbourne, Berlin, Munich, Amsterdam, Singapore, Mumbai, Bangalore, Delhi, Hyderabad, Dubai, Tel Aviv</p>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-ink-800 flex items-center justify-between">
          <h2 className="font-bold">Recent prospects</h2>
          <span className="text-xs text-ink-500">{prospects.length} total · {interested} engaged · {contacted} contacted</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-ink-900/60 text-xs uppercase text-ink-400">
              <tr>
                <th className="px-4 py-3 text-left">Name</th>
                <th className="px-4 py-3 text-left">Category / City</th>
                <th className="px-4 py-3 text-left">Email</th>
                <th className="px-4 py-3 text-left">ICP</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">Last activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-800">
              {recentProspects.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-sm text-ink-500">
                    No prospects yet. Start the agent to begin discovering.
                  </td>
                </tr>
              ) : (
                recentProspects.map((p) => (
                  <tr key={p.id} className="hover:bg-ink-800/30">
                    <td className="px-4 py-3 font-medium">{p.name}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="text-ink-300 capitalize">{p.category}</div>
                      <div className="text-ink-500">{p.city}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-400 font-mono">{p.email || "—"}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs">{p.icpScore}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-500">
                      {p.lastSentAt && <div>Sent: {new Date(p.lastSentAt).toLocaleDateString()}</div>}
                      {p.lastReplyAt && <div>Replied: {new Date(p.lastReplyAt).toLocaleDateString()}</div>}
                      {p.revenueCents && <div className="text-emerald-300">+${(p.revenueCents / 100).toFixed(2)}</div>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, icon: Icon, color }: { label: string; value: any; icon?: any; color?: string }) {
  const colorMap: Record<string, string> = {
    brand: "text-brand-300",
    emerald: "text-emerald-300",
    blue: "text-blue-300",
    purple: "text-purple-300",
    amber: "text-amber-300",
  };
  return (
    <div className="card p-4">
      <div className="flex items-center gap-1.5 text-xs text-ink-400">
        {Icon && <Icon className="h-3.5 w-3.5" />} {label}
      </div>
      <div className={`text-2xl font-bold mt-0.5 ${colorMap[color || ""] || ""}`}>{value}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    new: "badge-silver",
    enriched: "badge-silver",
    contacted: "badge-bronze",
    replied: "badge-bronze",
    interested: "badge-gold",
    invoiced: "badge-gold",
    paid: "badge-gold",
    unsubscribed: "badge-unverified",
    not_interested: "badge-unverified",
    bounced: "badge-unverified",
  };
  return <span className={map[status] || "badge-silver"}>{status.replace(/_/g, " ")}</span>;
}

function Loop({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <li className="flex items-start gap-3">
      <div className="h-6 w-6 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center text-xs font-bold flex-shrink-0">{n}</div>
      <div>
        <div className="font-semibold text-ink-100">{title}</div>
        <div className="text-xs text-ink-400">{desc}</div>
      </div>
    </li>
  );
}
