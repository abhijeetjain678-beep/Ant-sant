import { notFound } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getUserLeads, updateLead } from "@/lib/db/store";
import { ArrowLeft, Mail, Phone, Globe, MapPin, Building2, Linkedin, Twitter, Facebook, ExternalLink, Save } from "lucide-react";
import LeadDetailClient from "./LeadDetailClient";

export const dynamic = "force-dynamic";

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await getCurrentUser())!;
  const leads = getUserLeads(user.id);
  const lead = leads.find((l) => l.id === id);
  if (!lead) notFound();

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/dashboard/leads" className="text-sm text-ink-400 hover:text-white inline-flex items-center gap-1">
          <ArrowLeft className="h-4 w-4" /> Back to leads
        </Link>
      </div>

      <div className="card p-6">
        <div className="flex items-start gap-4">
          <div className="h-14 w-14 rounded-xl bg-brand-500/10 flex items-center justify-center text-brand-300 font-bold text-2xl flex-shrink-0">
            {lead.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold">{lead.name}</h1>
              <span className={`badge-${lead.level === "unverified" ? "unverified" : lead.level}`}>{lead.level}</span>
              <span className="text-sm text-ink-400">Score <span className="font-mono text-ink-200">{lead.score}</span></span>
            </div>
            <div className="mt-1 text-ink-400 capitalize">{lead.category} · {lead.city}{lead.region ? `, ${lead.region}` : ""}{lead.country ? `, ${lead.country}` : ""}</div>
            {lead.description && <p className="mt-3 text-sm text-ink-300">{lead.description}</p>}
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-400 uppercase tracking-wider mb-3">Contact</h3>
          <div className="space-y-2.5">
            {lead.email && (
              <a href={`mailto:${lead.email}`} className="flex items-center gap-2 text-sm hover:text-brand-300">
                <Mail className="h-4 w-4 text-ink-500" /> {lead.email}
              </a>
            )}
            {lead.phone && (
              <a href={`tel:${lead.phone}`} className="flex items-center gap-2 text-sm hover:text-brand-300">
                <Phone className="h-4 w-4 text-ink-500" /> {lead.phone}
              </a>
            )}
            {lead.website && (
              <a href={lead.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm hover:text-brand-300">
                <Globe className="h-4 w-4 text-ink-500" /> {lead.website} <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {lead.address && (
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="h-4 w-4 text-ink-500" /> {lead.address}
              </div>
            )}
            {!lead.email && !lead.phone && !lead.website && (
              <div className="text-sm text-ink-500">No contact info on file.</div>
            )}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-ink-400 uppercase tracking-wider mb-3">Social</h3>
          <div className="space-y-2.5">
            {lead.linkedin && (
              <a href={lead.linkedin} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm hover:text-brand-300">
                <Linkedin className="h-4 w-4 text-ink-500" /> LinkedIn <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {lead.twitter && (
              <a href={lead.twitter} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm hover:text-brand-300">
                <Twitter className="h-4 w-4 text-ink-500" /> Twitter / X <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {lead.facebook && (
              <a href={lead.facebook} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm hover:text-brand-300">
                <Facebook className="h-4 w-4 text-ink-500" /> Facebook <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {!lead.linkedin && !lead.twitter && !lead.facebook && (
              <div className="text-sm text-ink-500">No social profiles found.</div>
            )}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <h3 className="text-sm font-semibold text-ink-400 uppercase tracking-wider mb-3">Verification</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <DataPoint label="Source" value={(lead.sources || []).join(" + ") || "osm"} />
          <DataPoint label="Enrichment attempts" value={lead.enrichmentAttempts?.toString() || "1"} />
          <DataPoint label="Saved" value={new Date(lead.savedAt).toLocaleString()} />
          <DataPoint label="Scraped" value={new Date(lead.scrapedAt).toLocaleString()} />
        </div>
      </div>

      <LeadDetailClient lead={lead} />
    </div>
  );
}

function DataPoint({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-ink-500">{label}</div>
      <div className="font-mono text-sm">{value}</div>
    </div>
  );
}
