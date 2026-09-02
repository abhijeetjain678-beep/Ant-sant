"use client";

import { useState, useTransition } from "react";
import { updateLeadAction, deleteLeadAction } from "../actions";
import { useRouter } from "next/navigation";
import { Save, Trash2, Loader2, MessageSquare, Send } from "lucide-react";
import Link from "next/link";
import { TEMPLATES, renderTemplate } from "@/lib/engines/outreach";

export default function LeadDetailClient({ lead }: { lead: any }) {
  const router = useRouter();
  const [status, setStatus] = useState(lead.status);
  const [notes, setNotes] = useState(lead.notes || "");
  const [tpl, setTpl] = useState(TEMPLATES[0].id);
  const [pending, startTransition] = useTransition();
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const template = TEMPLATES.find((t) => t.id === tpl)!;
  const rendered = renderTemplate(
    `${template.subject}\n${template.body}`,
    lead,
    { name: "Alex", company: "LeadForge" }
  );

  const save = () => {
    startTransition(async () => {
      await updateLeadAction({ leadId: lead.id, status, notes });
      setSavedAt(new Date().toLocaleTimeString());
    });
  };

  const remove = () => {
    if (!confirm("Delete this lead? This cannot be undone.")) return;
    startTransition(async () => {
      await deleteLeadAction(lead.id);
      router.push("/dashboard/leads");
    });
  };

  return (
    <>
      <div className="card p-5">
        <h3 className="text-sm font-semibold text-ink-400 uppercase tracking-wider mb-3">Pipeline</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="input">
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="qualified">Qualified</option>
              <option value="rejected">Rejected</option>
              <option value="converted">Converted</option>
            </select>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="input"
              placeholder="Internal notes about this lead..."
            />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button onClick={save} disabled={pending} className="btn-primary text-sm">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </button>
          {savedAt && <span className="text-xs text-emerald-300">Saved at {savedAt}</span>}
          <button onClick={remove} disabled={pending} className="btn-ghost text-sm text-red-300 ml-auto">
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        </div>
      </div>

      {lead.email && (
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-ink-400 uppercase tracking-wider flex items-center gap-2">
              <MessageSquare className="h-4 w-4" /> Quick outreach
            </h3>
            <Link href="/dashboard/outreach" className="text-xs text-brand-300 hover:text-brand-200">
              Open outreach →
            </Link>
          </div>
          <div className="mb-3">
            <label className="label">Template</label>
            <select value={tpl} onChange={(e) => setTpl(e.target.value)} className="input">
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-3">
            <div>
              <div className="text-xs text-ink-500 mb-1">Subject</div>
              <div className="rounded-lg bg-ink-900 border border-ink-800 p-3 text-sm">{rendered.subject}</div>
            </div>
            <div>
              <div className="text-xs text-ink-500 mb-1">Body preview</div>
              <pre className="rounded-lg bg-ink-900 border border-ink-800 p-3 text-sm whitespace-pre-wrap font-sans">{rendered.body}</pre>
            </div>
            {rendered.issues.length > 0 && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs space-y-1">
                {rendered.issues.map((i, idx) => (
                  <div key={idx} className="text-amber-200">⚠ {i}</div>
                ))}
              </div>
            )}
            <button className="btn-primary text-sm" disabled>
              <Send className="h-4 w-4" /> Send via campaign
            </button>
            <p className="text-xs text-ink-500">Add leads to a campaign to send.</p>
          </div>
        </div>
      )}
    </>
  );
}
