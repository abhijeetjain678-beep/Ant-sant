"use client";

import { useActionState, useState, useTransition } from "react";
import { runSearchAction } from "./actions";
import { Search, Loader2, MapPin, Sparkles, Download, Save, ExternalLink, Filter, Mail, Phone, Globe, Building2 } from "lucide-react";
import Link from "next/link";
import { OSM_CATEGORIES } from "@/lib/constants";

const POPULAR_CITIES = ["New York", "San Francisco", "London", "Mumbai", "Bangalore", "Berlin", "Toronto", "Sydney", "Singapore", "Dubai"];

const POPULAR_CATEGORIES = Object.entries(OSM_CATEGORIES).slice(0, 12);

export default function SearchPage() {
  const [state, action, pending] = useActionState(runSearchAction, null as any);
  const [category, setCategory] = useState("restaurant");
  const [city, setCity] = useState("New York");
  const [limit, setLimit] = useState(50);
  const [minLevel, setMinLevel] = useState("bronze");
  const [enrich, setEnrich] = useState(true);

  const leads = state?.leads || [];
  const stats = state?.stats;
  const isPro = pending;

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Search className="h-7 w-7 text-brand-300" />
          Search Leads
        </h1>
        <p className="text-ink-400 mt-1">Define your ideal customer profile. Get verified businesses in 60 seconds.</p>
      </div>

      <form action={action} className="card p-5">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="label">Category</label>
            <select
              name="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input"
            >
              <optgroup label="Popular">
                {POPULAR_CATEGORIES.map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </optgroup>
              <optgroup label="All">
                {Object.entries(OSM_CATEGORIES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </optgroup>
            </select>
          </div>
          <div>
            <label className="label">City</label>
            <input
              name="city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="input"
              placeholder="e.g. Mumbai, London, NYC"
              list="popular-cities"
            />
            <datalist id="popular-cities">
              {POPULAR_CITIES.map((c) => <option key={c} value={c} />)}
            </datalist>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {POPULAR_CITIES.slice(0, 4).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCity(c)}
                  className="text-xs px-2 py-1 rounded-md bg-ink-800 hover:bg-ink-700 text-ink-300"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">Result limit</label>
            <select name="limit" value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="input">
              <option value={25}>25 leads</option>
              <option value={50}>50 leads</option>
              <option value={100}>100 leads</option>
              <option value={250}>250 leads</option>
              <option value={500}>500 leads</option>
            </select>
          </div>
          <div>
            <label className="label">Min. quality</label>
            <select name="minLevel" value={minLevel} onChange={(e) => setMinLevel(e.target.value)} className="input">
              <option value="gold">🥇 Gold only (top 20%)</option>
              <option value="silver">🥈 Silver + Gold (top 50%)</option>
              <option value="bronze">🥉 All verified</option>
              <option value="unverified">Everything</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-ink-300">
            <input
              type="checkbox"
              name="enrich"
              checked={enrich}
              onChange={(e) => setEnrich(e.target.checked)}
              className="rounded border-ink-700 bg-ink-900 text-brand-500 focus:ring-brand-500"
            />
            Enrich via website scraping <span className="text-ink-500 text-xs">(recommended)</span>
          </label>
          <button type="submit" disabled={pending} className="btn-primary">
            {pending ? <><Loader2 className="h-4 w-4 animate-spin" /> Discovering…</> : <><Search className="h-4 w-4" /> Search</>}
          </button>
        </div>

        {state?.error && (
          <div className="mt-3 text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
            {state.error}
          </div>
        )}
      </form>

      {state?.ok && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <StatCard label="Found" value={stats?.osmFound ?? 0} />
            <StatCard label="Enriched" value={stats?.enriched ?? 0} />
            <StatCard label="Returned" value={leads.length} accent />
            <StatCard label="🥇 Gold" value={stats?.byLevel?.gold ?? 0} color="yellow" />
            <StatCard label="Elapsed" value={`${((stats?.elapsedMs ?? 0) / 1000).toFixed(1)}s`} />
          </div>

          <div className="card p-0 overflow-hidden">
            <div className="px-5 py-3 border-b border-ink-800 flex items-center justify-between">
              <div>
                <div className="font-semibold">{leads.length} leads · {state.category} in {state.city}</div>
                <div className="text-xs text-ink-400">Sorted by AI score (highest first)</div>
              </div>
              <div className="flex gap-2">
                <ExportButton leads={leads} />
              </div>
            </div>
            <div className="divide-y divide-ink-800 max-h-[700px] overflow-y-auto">
              {leads.map((l: any) => (
                <LeadRow key={l.id || l.name} lead={l} />
              ))}
            </div>
          </div>
        </>
      )}

      {!state && !pending && <EmptyState />}
    </div>
  );
}

function StatCard({ label, value, accent, color }: { label: string; value: any; accent?: boolean; color?: string }) {
  return (
    <div className={`card p-4 ${accent ? "border-brand-500/40 bg-brand-500/5" : ""}`}>
      <div className="text-xs text-ink-400">{label}</div>
      <div className={`text-2xl font-bold ${color === "yellow" ? "text-yellow-300" : ""}`}>{value}</div>
    </div>
  );
}

function LeadRow({ lead }: { lead: any }) {
  return (
    <div className="p-4 hover:bg-ink-800/30 transition">
      <div className="flex items-start gap-4">
        <div className="h-10 w-10 rounded-lg bg-brand-500/10 flex items-center justify-center text-brand-300 font-bold flex-shrink-0">
          {lead.name.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="font-semibold truncate">{lead.name}</div>
            <LevelBadge level={lead.level} />
            <span className="text-xs px-2 py-0.5 rounded-md bg-ink-800 text-ink-300 font-mono">
              {lead.score}
            </span>
          </div>
          <div className="mt-1 text-sm text-ink-400 flex flex-wrap gap-x-4 gap-y-1">
            {lead.email && (
              <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1 hover:text-brand-300">
                <Mail className="h-3 w-3" /> {lead.email}
              </a>
            )}
            {lead.phone && (
              <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1 hover:text-brand-300">
                <Phone className="h-3 w-3" /> {lead.phone}
              </a>
            )}
            {lead.website && (
              <a href={lead.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-brand-300">
                <Globe className="h-3 w-3" /> Website <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
            {lead.city && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {lead.city}
              </span>
            )}
            <span className="inline-flex items-center gap-1 capitalize">
              <Building2 className="h-3 w-3" /> {lead.category}
            </span>
          </div>
          {lead.description && (
            <p className="mt-1 text-xs text-ink-500 line-clamp-1">{lead.description}</p>
          )}
        </div>
        <div className="text-xs text-ink-500 flex flex-col items-end gap-1">
          <span>via {lead.sources?.join(" + ") || "osm"}</span>
        </div>
      </div>
    </div>
  );
}

function LevelBadge({ level }: { level: string }) {
  const cls = level === "gold" ? "badge-gold" : level === "silver" ? "badge-silver" : level === "bronze" ? "badge-bronze" : "badge-unverified";
  return <span className={cls}>{level}</span>;
}

function ExportButton({ leads }: { leads: any[] }) {
  const exportCsv = () => {
    if (!leads.length) return;
    const headers = ["name", "category", "email", "phone", "website", "city", "region", "country", "address", "linkedin", "twitter", "score", "level", "sources"];
    const rows = leads.map((l) => headers.map((h) => JSON.stringify(l[h] ?? "")).join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `leadforge-leads-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <button onClick={exportCsv} className="btn-secondary text-sm">
      <Download className="h-4 w-4" /> Export CSV
    </button>
  );
}

function EmptyState() {
  return (
    <div className="card p-10 text-center">
      <Sparkles className="h-10 w-10 mx-auto text-brand-300" />
      <h3 className="mt-3 font-semibold text-lg">Ready to find your next 100 leads?</h3>
      <p className="mt-1 text-ink-400 max-w-md mx-auto">
        Pick a category, type a city, hit search. We'll discover, enrich, and score
        verified businesses from open data + the public web.
      </p>
    </div>
  );
}
