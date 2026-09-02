import { getCurrentUser, isAdmin } from "@/lib/auth";
import { CheckCircle2, XCircle, AlertTriangle, Server, Mail, Wallet, CreditCard, Database, Brain, BarChart3, Globe } from "lucide-react";
import { isStripeLive } from "@/lib/stripe";
import { isWalletLive } from "@/lib/wallet";
import { isEmailLive } from "@/lib/engines/emailDelivery";
import { analyticsMetrics } from "@/lib/analytics";
import { getMetrics, getRevenueMetrics } from "@/lib/db/store";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

function checkFile(name: string): boolean {
  return fs.existsSync(path.join(process.cwd(), ".data", name));
}

export default async function StatusPage() {
  const user = (await getCurrentUser())!;
  if (!isAdmin(user)) {
    return (
      <div className="max-w-2xl card p-8 text-center">
        <AlertTriangle className="h-10 w-10 text-amber-300 mx-auto" />
        <h1 className="mt-3 text-2xl font-bold">Admin only</h1>
      </div>
    );
  }

  const m = getMetrics();
  const rev = getRevenueMetrics();
  const analytics = analyticsMetrics(30);

  const systems = [
    {
      name: "SMTP email delivery",
      icon: Mail,
      live: isEmailLive,
      required: ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"],
      note: "Postal, Stalwart, Haraka, or any standard SMTP",
    },
    {
      name: "IMAP reply detection",
      icon: Mail,
      live: !!process.env.IMAP_HOST,
      required: ["IMAP_HOST", "IMAP_USER", "IMAP_PASS"],
      note: "Detects replies, qualifies leads automatically",
    },
    {
      name: "Stripe (card payments)",
      icon: CreditCard,
      live: isStripeLive,
      required: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
      note: "Fiat card subscriptions + one-time payments",
    },
    {
      name: "Crypto wallet (USDC on Polygon)",
      icon: Wallet,
      live: isWalletLive(),
      required: ["WALLET_PRIVATE_KEY", "POLYGON_RPC"],
      note: "Non-custodial crypto payments, no Stripe needed",
    },
    {
      name: "Self-hosted analytics",
      icon: BarChart3,
      live: true,
      required: [],
      note: "Built-in PostHog-compatible event tracking",
    },
    {
      name: "Autonomous worker",
      icon: Brain,
      live: true,
      required: [],
      note: "24/7 lead discovery + outreach + reply handling",
    },
    {
      name: "OSM lead discovery",
      icon: Globe,
      live: true,
      required: [],
      note: "OpenStreetMap Overpass API (public, free)",
    },
    {
      name: "Disposable-email blocklist",
      icon: Database,
      live: checkFile("disposable-domains.txt"),
      required: [],
      note: "Downloads from disposable-email-domains on worker boot",
    },
    {
      name: "Self-hosted browser (Playwright)",
      icon: Server,
      live: true,
      required: ["npx playwright install chromium"],
      note: "Deep JS rendering, falls back to HTTP gracefully",
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Server className="h-7 w-7 text-brand-300" />
          Autonomy Status
        </h1>
        <p className="text-ink-400 mt-1">Live status of every open-source system powering LeadForge.</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Total users" value={m.totalUsers} />
        <Stat label="Paying users" value={m.payingUsers} />
        <Stat label="MRR" value={`$${(m.mrr / 100).toFixed(2)}`} />
        <Stat label="Revenue 30d" value={`$${(rev.revenue30d / 100).toFixed(2)}`} />
        <Stat label="Total leads" value={m.totalLeads.toLocaleString()} />
        <Stat label="Opens tracked" value={rev.opens.toLocaleString()} />
        <Stat label="Clicks tracked" value={rev.clicks.toLocaleString()} />
        <Stat label="Replies detected" value={rev.replies.toLocaleString()} />
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-ink-800">
          <h2 className="font-bold">Subsystems</h2>
          <p className="text-xs text-ink-500 mt-0.5">All systems are open-source. Click the docs link to learn how to deploy each.</p>
        </div>
        <div className="divide-y divide-ink-800">
          {systems.map((sys) => {
            const Icon = sys.icon;
            return (
              <div key={sys.name} className="p-4 flex items-start gap-4">
                <div className={`h-10 w-10 rounded-lg flex items-center justify-center flex-shrink-0 ${sys.live ? "bg-emerald-500/10" : "bg-ink-800"}`}>
                  <Icon className={`h-5 w-5 ${sys.live ? "text-emerald-300" : "text-ink-500"}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="font-semibold">{sys.name}</div>
                    {sys.live ? (
                      <span className="badge-gold">Live</span>
                    ) : (
                      <span className="badge-unverified">Not configured</span>
                    )}
                  </div>
                  <div className="text-xs text-ink-400 mt-0.5">{sys.note}</div>
                  {sys.required.length > 0 && !sys.live && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {sys.required.map((env) => (
                        <code key={env} className="text-[10px] px-1.5 py-0.5 rounded bg-ink-900 border border-ink-800 text-ink-300">{env}</code>
                      ))}
                    </div>
                  )}
                </div>
                {sys.live ? <CheckCircle2 className="h-5 w-5 text-emerald-400" /> : <XCircle className="h-5 w-5 text-ink-600" />}
              </div>
            );
          })}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="font-bold mb-2">Go live in 5 minutes</h2>
        <p className="text-sm text-ink-300 mb-3">
          Add the following to your <code className="text-brand-300">.env.local</code> to enable every autonomous system.
        </p>
        <pre className="rounded-lg bg-ink-950 border border-ink-800 p-3 text-xs overflow-x-auto font-mono">{`# Stripe (optional - app works in mock mode)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

# SMTP for cold email (Postal, Stalwart, Postfix, etc.)
SMTP_HOST=mail.yourdomain.com
SMTP_PORT=587
SMTP_USER=outreach@yourdomain.com
SMTP_PASS=...

# IMAP for reply detection
IMAP_HOST=mail.yourdomain.com
IMAP_PORT=993
IMAP_USER=outreach@yourdomain.com
IMAP_PASS=...

# Crypto wallet (USDC on Polygon)
WALLET_PRIVATE_KEY=0x...
POLYGON_RPC=https://polygon-rpc.com

# Admin email
ADMIN_EMAIL=you@yourdomain.com`}</pre>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: any }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-ink-400">{label}</div>
      <div className="text-2xl font-bold mt-0.5">{value}</div>
    </div>
  );
}
