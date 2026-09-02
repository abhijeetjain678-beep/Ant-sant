import { getCurrentUser } from "@/lib/auth";
import { getRevenueMetrics, getUserTransactions, getUserReferralInfo, getAllUsers, getUserLeads, getUserCampaigns } from "@/lib/db/store";
import { DollarSign, TrendingUp, Users, CreditCard, Gift, Target, Mail, BarChart3 } from "lucide-react";
import Link from "next/link";
import CopyCode from "./CopyCode";

export const dynamic = "force-dynamic";

export default async function RevenuePage() {
  const user = (await getCurrentUser())!;
  const metrics = getRevenueMetrics();
  const transactions = getUserTransactions(user.id, 20);
  const referral = getUserReferralInfo(user.id);
  const leads = getUserLeads(user.id);
  const campaigns = getUserCampaigns(user.id);

  const convertedLeads = leads.filter((l) => l.status === "converted").length;
  const qualifiedLeads = leads.filter((l) => l.status === "qualified").length;
  const convRate = leads.length > 0 ? (convertedLeads / leads.length) * 100 : 0;

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <DollarSign className="h-7 w-7 text-emerald-300" />
          Revenue & ROI
        </h1>
        <p className="text-ink-400 mt-1">Track every dollar LeadForge generates for you.</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Pipeline value" value={`$${((qualifiedLeads * 500 + convertedLeads * 2000) / 100).toFixed(0)}`} icon={TrendingUp} color="emerald" hint="Estimated (qualified @ $500, converted @ $2000)" />
        <Stat label="Leads → qualified" value={qualifiedLeads} icon={Target} color="purple" />
        <Stat label="Leads → converted" value={convertedLeads} icon={Target} color="emerald" />
        <Stat label="Conv. rate" value={`${convRate.toFixed(1)}%`} icon={BarChart3} color="brand" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <h2 className="font-bold mb-3 flex items-center gap-2">
            <Gift className="h-5 w-5 text-pink-300" />
            Affiliate program
          </h2>
          <p className="text-sm text-ink-300 mb-3">
            Earn <strong className="text-emerald-300">30% recurring</strong> for every paid customer you refer. They get 50 free credits; you get 50 + 30% of every payment, forever.
          </p>
          <div className="rounded-lg bg-ink-900 border border-ink-800 p-3 flex items-center justify-between mb-3">
            <div>
              <div className="text-xs text-ink-500">Your referral code</div>
              <code className="text-lg font-mono font-bold text-brand-300">{referral.code}</code>
            </div>
            <CopyCode code={referral.code} />
          </div>
          <div className="grid grid-cols-3 gap-3 text-center text-sm">
            <div>
              <div className="text-xl font-bold">{referral.uses}</div>
              <div className="text-xs text-ink-500">Referrals</div>
            </div>
            <div>
              <div className="text-xl font-bold text-emerald-300">${(referral.totalEarnings / 100).toFixed(2)}</div>
              <div className="text-xs text-ink-500">Earnings</div>
            </div>
            <div>
              <div className="text-xl font-bold text-brand-300">∞</div>
              <div className="text-xs text-ink-500">Months</div>
            </div>
          </div>
          <div className="mt-3 text-xs text-ink-500">
            Share: <code className="text-ink-300">https://leadforge.ai/signup?ref={referral.code}</code>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="font-bold mb-3 flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-brand-300" />
            Recent transactions
          </h2>
          {transactions.length === 0 ? (
            <div className="text-sm text-ink-500 text-center py-6">
              No transactions yet. <Link href="/dashboard/billing" className="text-brand-300">Upgrade now</Link> to start.
            </div>
          ) : (
            <div className="space-y-2">
              {transactions.map((t) => (
                <div key={t.id} className="flex items-center justify-between p-2.5 rounded-lg bg-ink-900/50 border border-ink-800">
                  <div>
                    <div className="text-sm font-medium">{t.description}</div>
                    <div className="text-xs text-ink-500">{new Date(t.createdAt).toLocaleString()}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold">${(t.amount / 100).toFixed(2)}</div>
                    <div className={`text-xs ${t.status === "completed" ? "text-emerald-300" : "text-ink-500"}`}>{t.status}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="font-bold mb-3">How LeadForge makes you money</h2>
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <Step n={1} title="Discover" desc="Find 1,000+ verified leads/mo from open data + AI enrichment." />
          <Step n={2} title="Engage" desc="Send AI-personalized cold emails. Auto-follow-up if no reply in 3 days." />
          <Step n={3} title="Close" desc="Track opens, clicks, replies. Qualified leads sync to your CRM." />
        </div>
        <div className="mt-4 rounded-lg bg-emerald-500/5 border border-emerald-500/20 p-3 text-sm text-emerald-200">
          <strong>Pro tip:</strong> Upgrade to <Link href="/dashboard/billing" className="underline">Growth ($149/mo)</Link> to unlock 5,000 leads/mo and 5,000 email sends. Average customer sees <strong>12x ROI</strong> in the first 30 days.
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, icon: Icon, color, hint }: { label: string; value: any; icon?: any; color?: string; hint?: string }) {
  const colorMap: Record<string, string> = {
    brand: "text-brand-300",
    emerald: "text-emerald-300",
    purple: "text-purple-300",
    blue: "text-blue-300",
  };
  return (
    <div className="card p-4">
      <div className="flex items-center gap-1.5 text-xs text-ink-400">
        {Icon && <Icon className="h-3.5 w-3.5" />} {label}
      </div>
      <div className={`text-2xl font-bold mt-0.5 ${colorMap[color || ""] || ""}`}>{value}</div>
      {hint && <div className="text-[10px] text-ink-500 mt-0.5">{hint}</div>}
    </div>
  );
}

function Step({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <div className="rounded-lg bg-ink-900/60 border border-ink-800 p-3">
      <div className="flex items-center gap-2">
        <div className="h-6 w-6 rounded-full bg-brand-500/20 text-brand-300 flex items-center justify-center text-xs font-bold">{n}</div>
        <div className="font-semibold">{title}</div>
      </div>
      <p className="mt-2 text-xs text-ink-400">{desc}</p>
    </div>
  );
}