import { getCurrentUser, isAdmin } from "@/lib/auth";
import { getAgentState, getAgentActivity } from "@/lib/agents/worker";
import { getRevenueMetrics } from "@/lib/db/store";
import { Bot, Activity, DollarSign, Users, Mail, Zap, Play, Pause, AlertTriangle } from "lucide-react";
import { startWorkerAction, stopWorkerAction, enqueueDiscoveryAction, enqueueOutreachAction } from "./actions";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const user = (await getCurrentUser())!;
  if (!isAdmin(user)) {
    return (
      <div className="max-w-2xl card p-8 text-center">
        <AlertTriangle className="h-10 w-10 text-amber-300 mx-auto" />
        <h1 className="mt-3 text-2xl font-bold">Admin only</h1>
        <p className="mt-2 text-ink-400 text-sm">
          The agent control panel is restricted to admins. Set <code className="text-brand-300">ADMIN_EMAIL</code> to your email to enable it.
        </p>
      </div>
    );
  }

  const state = getAgentState();
  const activity = getAgentActivity(50);
  const revenue = getRevenueMetrics();

  const pendingJobs = state.jobs.filter((j: any) => j.status === "pending").length;
  const runningJobs = state.jobs.filter((j: any) => j.status === "running").length;
  const doneJobs = state.jobs.filter((j: any) => j.status === "done").length;
  const failedJobs = state.jobs.filter((j: any) => j.status === "failed").length;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Bot className="h-7 w-7 text-brand-300" />
            Autonomous Agent
          </h1>
          <p className="text-ink-400 mt-1">The 24/7 revenue engine. Hunts leads, enriches, and closes.</p>
        </div>
        <div className="flex gap-2">
          <form action={async () => { "use server"; await startWorkerAction(); }}>
            <button className="btn-primary text-sm">
              <Play className="h-4 w-4" /> Start worker
            </button>
          </form>
          <form action={async () => { "use server"; await stopWorkerAction(); }}>
            <button className="btn-secondary text-sm">
              <Pause className="h-4 w-4" /> Stop worker
            </button>
          </form>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Leads discovered" value={state.stats.leadsDiscovered.toLocaleString()} icon={Users} color="brand" />
        <Stat label="Leads enriched" value={state.stats.leadsEnriched.toLocaleString()} icon={Zap} color="purple" />
        <Stat label="Emails sent" value={state.stats.emailsSent.toLocaleString()} icon={Mail} color="blue" />
        <Stat label="Hot leads" value={state.stats.hotLeadsFlagged.toLocaleString()} icon={Activity} color="emerald" />
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Pending jobs" value={pendingJobs} />
        <Stat label="Running" value={runningJobs} color="amber" />
        <Stat label="Completed" value={doneJobs} color="emerald" />
        <Stat label="Failed" value={failedJobs} color="red" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <h2 className="font-bold mb-3">Revenue (30d)</h2>
          <div className="text-4xl font-bold">${(revenue.revenue30d / 100).toFixed(2)}</div>
          <div className="text-xs text-ink-500 mt-1">All-time: ${(revenue.revenueAllTime / 100).toFixed(2)}</div>
          <div className="mt-4 space-y-2">
            {Object.entries(revenue.byType30d).map(([type, amt]: [string, any]) => (
              <div key={type} className="flex items-center justify-between text-sm">
                <span className="text-ink-300 capitalize">{type.replace(/_/g, " ")}</span>
                <span className="font-mono">${(Number(amt) / 100).toFixed(2)}</span>
              </div>
            ))}
            {Object.keys(revenue.byType30d).length === 0 && (
              <div className="text-sm text-ink-500">No revenue events yet.</div>
            )}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="font-bold mb-3">Quick actions</h2>
          <form action={async (fd: FormData) => { "use server"; await enqueueDiscoveryAction({ category: fd.get("category") as string, city: fd.get("city") as string, limit: Number(fd.get("limit") || 50) }); revalidatePath("/dashboard/agent"); }} className="space-y-2">
            <div>
              <label className="label">Manual discovery</label>
              <div className="grid grid-cols-3 gap-2">
                <input name="category" placeholder="category" defaultValue="restaurant" className="input text-sm" />
                <input name="city" placeholder="city" defaultValue="New York" className="input text-sm" />
                <input name="limit" type="number" placeholder="limit" defaultValue={50} className="input text-sm" />
              </div>
            </div>
            <button type="submit" className="btn-secondary text-sm w-full">
              <Zap className="h-4 w-4" /> Enqueue discovery job
            </button>
          </form>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-ink-800 flex items-center justify-between">
          <h2 className="font-bold">Activity feed</h2>
          <span className="text-xs text-ink-500">Last {activity.length} events</span>
        </div>
        <div className="max-h-[600px] overflow-y-auto divide-y divide-ink-800">
          {activity.length === 0 ? (
            <div className="p-6 text-center text-sm text-ink-500">No activity yet. Start the worker to begin.</div>
          ) : (
            activity.map((a: any) => (
              <div key={a.id} className="p-3 hover:bg-ink-800/30">
                <div className="flex items-start gap-3">
                  <div className={`h-2 w-2 rounded-full mt-2 ${activityColor(a.type)}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm">{a.message}</div>
                    <div className="text-xs text-ink-500 mt-0.5">
                      {new Date(a.timestamp).toLocaleString()} · {a.type}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, icon: Icon, color }: { label: string; value: any; icon?: any; color?: string }) {
  const colorMap: Record<string, string> = {
    brand: "text-brand-300",
    purple: "text-purple-300",
    blue: "text-blue-300",
    emerald: "text-emerald-300",
    amber: "text-amber-300",
    red: "text-red-300",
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

function activityColor(type: string) {
  if (type === "reply" || type === "save") return "bg-emerald-400";
  if (type === "enrich") return "bg-purple-400";
  if (type === "outreach" || type === "followup") return "bg-blue-400";
  if (type === "discover") return "bg-brand-400";
  return "bg-ink-500";
}