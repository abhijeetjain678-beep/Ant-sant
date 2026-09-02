"use client";

import { useState, useTransition } from "react";
import { Mail, Send, Plus, X, Loader2, TrendingUp, MousePointerClick, Reply, Eye, Trash2 } from "lucide-react";
import { TEMPLATES, renderTemplate } from "@/lib/engines/outreach";
import { createCampaignAction, sendCampaignAction, deleteCampaignAction } from "./actions";

export default function OutreachClient({ initialCampaigns, initialLeads }: { initialCampaigns: any[]; initialLeads: any[] }) {
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [leads] = useState(initialLeads);
  const [showNew, setShowNew] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [fromName, setFromName] = useState("Alex Patel");
  const [fromEmail, setFromEmail] = useState("alex@mycompany.com");
  const [tpl, setTpl] = useState(TEMPLATES[0].id);
  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set());
  const [leadQuery, setLeadQuery] = useState("");

  const template = TEMPLATES.find((t) => t.id === tpl)!;
  const sampleLead = leads[0] || { name: "Sample Co", city: "Mumbai", category: "restaurant" };
  const rendered = renderTemplate(
    `${template.subject}\n${template.body}`,
    sampleLead,
    { name: fromName }
  );

  const filteredLeads = leads.filter((l) => {
    if (!leadQuery) return true;
    const Q = leadQuery.toLowerCase();
    return l.name.toLowerCase().includes(Q) || (l.email || "").toLowerCase().includes(Q) || (l.city || "").toLowerCase().includes(Q);
  }).slice(0, 100);

  const createCampaign = () => {
    if (selectedLeads.size === 0) return alert("Select at least one lead.");
    if (!name || !fromName || !fromEmail) return alert("Fill in all fields.");
    startTransition(async () => {
      const res = await createCampaignAction({
        name,
        fromName,
        fromEmail,
        templateId: tpl,
        leadIds: Array.from(selectedLeads),
      });
      if (res?.error) return alert(res.error);
      setShowNew(false);
      setName("");
      setSelectedLeads(new Set());
    });
  };

  const sendCampaign = (id: string) => {
    if (!confirm("Send this campaign now?")) return;
    startTransition(async () => {
      const res = await sendCampaignAction(id);
      if (res?.error) return alert(res.error);
      // Update local state
      setCampaigns((cur) =>
        cur.map((c) =>
          c.id === id
            ? { ...c, status: "sent", sentAt: new Date().toISOString(), sentCount: res.sent, openCount: res.opens, clickCount: res.clicks, replyCount: res.replies }
            : c
        )
      );
    });
  };

  const deleteCampaign = (id: string) => {
    if (!confirm("Pause this campaign?")) return;
    startTransition(async () => {
      await deleteCampaignAction(id);
      setCampaigns((cur) => cur.map((c) => (c.id === id ? { ...c, status: "paused" } : c)));
    });
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Mail className="h-7 w-7 text-brand-300" />
            Outreach Campaigns
          </h1>
          <p className="text-ink-400 mt-1">Send personalized cold emails. Track opens, clicks, and replies.</p>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary">
          <Plus className="h-4 w-4" /> New campaign
        </button>
      </div>

      {campaigns.length === 0 ? (
        <div className="card p-10 text-center">
          <Mail className="h-10 w-10 mx-auto text-ink-600" />
          <h3 className="mt-3 font-semibold">No campaigns yet</h3>
          <p className="mt-1 text-sm text-ink-400">Create your first campaign to start reaching out.</p>
          <button onClick={() => setShowNew(true)} className="mt-3 btn-primary text-sm">
            <Plus className="h-4 w-4" /> Create campaign
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {campaigns.map((c) => (
            <div key={c.id} className="card p-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-lg">{c.name}</h3>
                    <StatusBadge status={c.status} />
                  </div>
                  <div className="text-xs text-ink-500 mt-0.5">
                    {c.leadIds.length} leads · from {c.fromName} &lt;{c.fromEmail}&gt; · {c.sentAt ? new Date(c.sentAt).toLocaleString() : "draft"}
                  </div>
                </div>
                <div className="flex gap-2">
                  {c.status === "draft" && (
                    <button onClick={() => sendCampaign(c.id)} disabled={pending} className="btn-primary text-sm">
                      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send now
                    </button>
                  )}
                  {c.status !== "draft" && (
                    <button onClick={() => deleteCampaign(c.id)} disabled={pending} className="btn-ghost text-sm">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              {c.status === "sent" && (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Metric icon={Send} label="Sent" value={c.sentCount} color="brand" />
                  <Metric icon={Eye} label="Opens" value={c.openCount} color="blue" rate={c.sentCount ? c.openCount / c.sentCount : 0} />
                  <Metric icon={MousePointerClick} label="Clicks" value={c.clickCount} color="purple" rate={c.openCount ? c.clickCount / c.openCount : 0} />
                  <Metric icon={Reply} label="Replies" value={c.replyCount} color="emerald" rate={c.sentCount ? c.replyCount / c.sentCount : 0} />
                </div>
              )}
              {c.status === "sent" && (
                <div className="mt-3 text-xs text-ink-500">
                  <div className="font-semibold text-ink-300">Subject:</div> {c.subject}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 bg-ink-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="card max-w-3xl w-full p-6 my-8">
            <div className="flex items-start justify-between mb-4">
              <h2 className="text-xl font-bold">New campaign</h2>
              <button onClick={() => setShowNew(false)} className="btn-ghost p-1.5"><X className="h-4 w-4" /></button>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="label">Campaign name</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className="input" placeholder="Q4 outreach — agencies" />
              </div>
              <div>
                <label className="label">From name</label>
                <input value={fromName} onChange={(e) => setFromName(e.target.value)} className="input" />
              </div>
              <div className="md:col-span-2">
                <label className="label">From email</label>
                <input value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} className="input" type="email" />
              </div>
              <div className="md:col-span-2">
                <label className="label">Template</label>
                <select value={tpl} onChange={(e) => setTpl(e.target.value)} className="input">
                  {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>

            <div className="mt-4">
              <label className="label">Subject preview</label>
              <div className="rounded-lg bg-ink-900 border border-ink-800 p-3 text-sm">{rendered.subject}</div>
            </div>
            <div className="mt-3">
              <label className="label">Body preview</label>
              <pre className="rounded-lg bg-ink-900 border border-ink-800 p-3 text-sm whitespace-pre-wrap font-sans max-h-48 overflow-y-auto">{rendered.body}</pre>
            </div>
            {rendered.issues.length > 0 && (
              <div className="mt-3 rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs space-y-1">
                {rendered.issues.map((i, idx) => <div key={idx} className="text-amber-200">⚠ {i}</div>)}
              </div>
            )}

            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <label className="label !mb-0">Select leads ({selectedLeads.size} selected)</label>
                <div className="flex gap-2 text-xs">
                  <button onClick={() => setSelectedLeads(new Set(filteredLeads.map((l) => l.id)))} className="text-brand-300">Select all</button>
                  <button onClick={() => setSelectedLeads(new Set())} className="text-ink-400">Clear</button>
                </div>
              </div>
              <input value={leadQuery} onChange={(e) => setLeadQuery(e.target.value)} className="input mb-2" placeholder="Search leads by name, email, city..." />
              <div className="border border-ink-800 rounded-lg max-h-64 overflow-y-auto">
                {filteredLeads.length === 0 ? (
                  <div className="p-4 text-center text-sm text-ink-500">No leads with email available</div>
                ) : (
                  filteredLeads.map((l) => (
                    <label key={l.id} className="flex items-center gap-3 p-2.5 hover:bg-ink-800/50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedLeads.has(l.id)}
                        onChange={(e) => {
                          setSelectedLeads((cur) => {
                            const next = new Set(cur);
                            if (e.target.checked) next.add(l.id);
                            else next.delete(l.id);
                            return next;
                          });
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{l.name}</div>
                        <div className="text-xs text-ink-500 truncate">{l.email} · {l.city}</div>
                      </div>
                      <span className={`badge-${l.level === "unverified" ? "unverified" : l.level} text-xs`}>{l.level}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button onClick={() => setShowNew(false)} className="btn-ghost">Cancel</button>
              <button onClick={createCampaign} disabled={pending} className="btn-primary">
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create campaign"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: "badge-silver",
    scheduled: "badge-silver",
    sending: "badge-bronze",
    sent: "badge-gold",
    paused: "badge-unverified",
  };
  return <span className={map[status] || "badge-silver"}>{status}</span>;
}

function Metric({ icon: Icon, label, value, color, rate }: { icon: any; label: string; value: number; color?: string; rate?: number }) {
  return (
    <div className="rounded-lg bg-ink-900/60 border border-ink-800 p-3">
      <div className="flex items-center gap-1.5 text-xs text-ink-400">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="text-2xl font-bold mt-0.5">{value}</div>
      {rate !== undefined && <div className="text-xs text-ink-500">{(rate * 100).toFixed(1)}% rate</div>}
    </div>
  );
}
