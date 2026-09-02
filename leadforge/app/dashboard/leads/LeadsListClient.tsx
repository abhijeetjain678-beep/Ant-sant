"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteLeadAction, updateLeadAction } from "./actions";
import { Users, Download, Trash2, Filter, Search, Mail, Phone, Globe, ExternalLink, ArrowUpDown, Loader2, FileText } from "lucide-react";
import { useTransition } from "react";

export default function LeadsListClient({ initial }: { initial: any[] }) {
  const router = useRouter();
  const [leads, setLeads] = useState(initial);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = leads.filter((l) => {
    if (q) {
      const Q = q.toLowerCase();
      if (
        !l.name.toLowerCase().includes(Q) &&
        !(l.email || "").toLowerCase().includes(Q) &&
        !(l.city || "").toLowerCase().includes(Q) &&
        !(l.category || "").toLowerCase().includes(Q)
      ) {
        return false;
      }
    }
    if (statusFilter !== "all" && l.status !== statusFilter) return false;
    if (levelFilter !== "all" && l.level !== levelFilter) return false;
    return true;
  });

  const exportCsv = () => {
    const rows = selected.size > 0 ? filtered.filter((l) => selected.has(l.id)) : filtered;
    if (!rows.length) return;
    const headers = ["name", "category", "email", "phone", "website", "city", "region", "country", "address", "linkedin", "twitter", "score", "level", "status", "savedAt"];
    const csv = [
      headers.join(","),
      ...rows.map((l) => headers.map((h) => JSON.stringify(l[h] ?? "")).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `leadforge-leads-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const bulkDelete = () => {
    if (selected.size === 0) return;
    if (!confirm(`Delete ${selected.size} leads?`)) return;
    startTransition(async () => {
      const ids = Array.from(selected);
      for (const id of ids) {
        await deleteLeadAction(id);
        setLeads((cur) => cur.filter((l) => l.id !== id));
      }
      setSelected(new Set());
      router.refresh();
    });
  };

  const setStatus = (id: string, status: string) => {
    startTransition(async () => {
      await updateLeadAction({ leadId: id, status });
      setLeads((cur) => cur.map((l) => (l.id === id ? { ...l, status } : l)));
    });
  };

  const toggleSelect = (id: string) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const stats = {
    total: leads.length,
    gold: leads.filter((l) => l.level === "gold").length,
    silver: leads.filter((l) => l.level === "silver").length,
    bronze: leads.filter((l) => l.level === "bronze").length,
    withEmail: leads.filter((l) => l.email).length,
    withPhone: leads.filter((l) => l.phone).length,
    contacted: leads.filter((l) => l.status === "contacted" || l.status === "qualified" || l.status === "converted").length,
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Users className="h-7 w-7 text-brand-300" />
            My Leads
          </h1>
          <p className="text-ink-400 mt-1">{leads.length} saved leads across all your searches.</p>
        </div>
        <div className="flex gap-2">
          {selected.size > 0 && (
            <button onClick={bulkDelete} disabled={pending} className="btn-secondary text-sm">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete ({selected.size})
            </button>
          )}
          <button onClick={exportCsv} className="btn-primary text-sm">
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <Stat label="Total" value={stats.total} />
        <Stat label="🥇 Gold" value={stats.gold} />
        <Stat label="🥈 Silver" value={stats.silver} />
        <Stat label="🥉 Bronze" value={stats.bronze} />
        <Stat label="With email" value={stats.withEmail} />
        <Stat label="With phone" value={stats.withPhone} />
        <Stat label="Contacted+" value={stats.contacted} />
      </div>

      <div className="card p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email, city, category..." className="input pl-9" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input w-auto">
          <option value="all">All status</option>
          <option value="new">New</option>
          <option value="contacted">Contacted</option>
          <option value="qualified">Qualified</option>
          <option value="rejected">Rejected</option>
          <option value="converted">Converted</option>
        </select>
        <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="input w-auto">
          <option value="all">All levels</option>
          <option value="gold">Gold only</option>
          <option value="silver">Silver+</option>
          <option value="bronze">Bronze+</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <FileText className="h-10 w-10 mx-auto text-ink-600" />
          <h3 className="mt-3 font-semibold">No leads found</h3>
          <p className="mt-1 text-ink-400 text-sm">Try adjusting your filters or <Link href="/dashboard/search" className="text-brand-300">run a new search</Link>.</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ink-900/60 text-xs uppercase text-ink-400">
                <tr>
                  <th className="px-3 py-3 text-left w-8">
                    <input
                      type="checkbox"
                      checked={selected.size === filtered.length && filtered.length > 0}
                      onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((l) => l.id)) : new Set())}
                    />
                  </th>
                  <th className="px-3 py-3 text-left">Name</th>
                  <th className="px-3 py-3 text-left">Contact</th>
                  <th className="px-3 py-3 text-left">Location</th>
                  <th className="px-3 py-3 text-left">Score</th>
                  <th className="px-3 py-3 text-left">Status</th>
                  <th className="px-3 py-3 text-left">Saved</th>
                  <th className="px-3 py-3 text-left"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-800">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-ink-800/30">
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(l.id)}
                        onChange={() => toggleSelect(l.id)}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <Link href={`/dashboard/leads/${l.id}`} className="font-medium text-ink-100 hover:text-brand-300">
                        {l.name}
                      </Link>
                      <div className="text-xs text-ink-500 capitalize">{l.category}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="space-y-0.5">
                        {l.email && (
                          <a href={`mailto:${l.email}`} className="text-xs text-ink-300 hover:text-brand-300 flex items-center gap-1">
                            <Mail className="h-3 w-3" /> {l.email}
                          </a>
                        )}
                        {l.phone && (
                          <a href={`tel:${l.phone}`} className="text-xs text-ink-300 hover:text-brand-300 flex items-center gap-1">
                            <Phone className="h-3 w-3" /> {l.phone}
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-ink-300 text-xs">{l.city}{l.region ? `, ${l.region}` : ""}</td>
                    <td className="px-3 py-3">
                      <span className={`badge-${l.level === "unverified" ? "unverified" : l.level}`}>{l.level}</span>
                      <span className="ml-1 text-xs text-ink-500 font-mono">{l.score}</span>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        value={l.status}
                        onChange={(e) => setStatus(l.id, e.target.value)}
                        className="text-xs bg-ink-900 border border-ink-700 rounded px-2 py-1"
                      >
                        <option value="new">new</option>
                        <option value="contacted">contacted</option>
                        <option value="qualified">qualified</option>
                        <option value="rejected">rejected</option>
                        <option value="converted">converted</option>
                      </select>
                    </td>
                    <td className="px-3 py-3 text-xs text-ink-500">{new Date(l.savedAt).toLocaleDateString()}</td>
                    <td className="px-3 py-3 text-right">
                      <Link href={`/dashboard/leads/${l.id}`} className="text-brand-300 hover:text-brand-200 text-xs">
                        View →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card p-3">
      <div className="text-xs text-ink-400">{label}</div>
      <div className="text-xl font-bold">{value}</div>
    </div>
  );
}
