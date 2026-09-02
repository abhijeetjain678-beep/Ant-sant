/**
 * Lead Verifier + Scorer
 *
 * Cross-references contacts from multiple sources and assigns:
 * - verification level (gold/silver/bronze)
 * - score (0-100) based on data completeness + quality signals
 *
 * Scoring weights:
 *   - has website         : +15
 *   - has email           : +20
 *   - has phone           : +15
 *   - has social          : +10
 *   - has full address    : +10
 *   - has opening hours   : +5
 *   - has description     : +5
 *   - cross-source match  : +15
 *   - email has name      : +5  (e.g., john@acme.com, not info@)
 *   - phone is mobile     : +5  (in some markets)
 */

import { OSMBusiness } from "./osmEngine";
import { ScrapedContact } from "./webScraper";

export type VerificationLevel = "gold" | "silver" | "bronze" | "unverified";

export interface VerifiedLead {
  name: string;
  category: string;
  address: string;
  city: string;
  region: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  linkedin: string;
  twitter: string;
  facebook: string;
  description: string;
  score: number;
  level: VerificationLevel;
  sources: string[];
  rawSources: Record<string, unknown>;
  scrapedAt: string;
  enrichmentAttempts: number;
}

interface SourceCandidate {
  name: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  description?: string;
  linkedin?: string;
  twitter?: string;
  facebook?: string;
  openingHours?: string;
}

const GENERIC_EMAIL_PREFIXES = [
  "info",
  "contact",
  "sales",
  "hello",
  "admin",
  "office",
  "enquiries",
  "inquiries",
  "support",
  "help",
  "noreply",
  "no-reply",
  "mailer-daemon",
];

function normalizePhone(p: string): string {
  return p.replace(/[^\d]/g, "").slice(-10);
}

function normalizeEmail(e: string): string {
  return e.toLowerCase().trim();
}

function normalizeWebsite(w: string): string {
  try {
    const u = new URL(w.startsWith("http") ? w : `https://${w}`);
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return w.toLowerCase().trim();
  }
}

function emailHasName(email: string, businessName: string): boolean {
  const local = email.split("@")[0] || "";
  if (GENERIC_EMAIL_PREFIXES.includes(local)) return false;
  const nameWords = businessName
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  for (const w of nameWords) {
    if (local.includes(w)) return true;
  }
  return /[a-z]+\.[a-z]+/.test(local) || /[a-z]+[._-][a-z]+/.test(local);
}

function isMobilePhone(p: string): boolean {
  const cleaned = p.replace(/[^\d]/g, "");
  if (cleaned.length < 7) return false;
  const indian = cleaned.length === 10 && /^[6-9]/.test(cleaned);
  const us = cleaned.length === 10;
  return indian || us;
}

function crossSourceMatch(
  candidates: SourceCandidate[]
): { field: string; matches: number }[] {
  const fields: (keyof SourceCandidate)[] = [
    "phone",
    "email",
    "website",
    "address",
  ];
  const out: { field: string; matches: number }[] = [];

  for (const f of fields) {
    if (f === "phone") {
      const phones = candidates
        .map((c) => c.phone)
        .filter((p): p is string => Boolean(p))
        .map(normalizePhone);
      if (phones.length < 2) continue;
      const set = new Set(phones);
      out.push({ field: f, matches: phones.length - set.size });
    } else {
      const values = candidates
        .map((c) => c[f])
        .filter(Boolean)
        .map((v) =>
          f === "website" ? normalizeWebsite(v as string) : (v as string).toLowerCase().trim()
        );
      if (values.length < 2) continue;
      const set = new Set(values);
      out.push({ field: f, matches: values.length - set.size });
    }
  }
  return out;
}

export function mergeAndScore(
  name: string,
  category: string,
  sources: Record<string, SourceCandidate | undefined>
): VerifiedLead {
  const validSources = Object.entries(sources).filter(([_, v]) => v);
  const candidates: SourceCandidate[] = validSources
    .map(([_, v]) => v as SourceCandidate)
    .filter((c) => c.name);

  // Pick canonical name (longest non-empty)
  const canonicalName =
    candidates
      .map((c) => c.name)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)[0] || name;

  // Pick canonical category (longest)
  const canonicalCategory = candidates
    .map((c) => c.description && !category ? c.description.split(" ").slice(0, 3).join(" ") : "")
    .filter((s): s is string => Boolean(s))[0] || category;

  // Pick first non-empty for each scalar
  const pick = (k: keyof SourceCandidate) =>
    candidates.map((c) => c[k]).find((v) => v && String(v).trim() !== "");

  // Cross-source match
  const matches = crossSourceMatch(candidates);
  const totalCrossMatches = matches.reduce((s, m) => s + m.matches, 0);

  // Build base lead
  const lead: VerifiedLead = {
    name: canonicalName,
    category: canonicalCategory,
    address: (pick("address") as string) || "",
    city: (pick("city") as string) || "",
    region: (pick("state") as string) || "",
    country: (pick("country") as string) || "",
    phone: (pick("phone") as string) || "",
    email: (pick("email") as string) || "",
    website: (pick("website") as string) || "",
    linkedin: (pick("linkedin") as string) || "",
    twitter: (pick("twitter") as string) || "",
    facebook: (pick("facebook") as string) || "",
    description: (pick("description") as string) || "",
    score: 0,
    level: "unverified",
    sources: validSources.map(([k]) => k),
    rawSources: sources,
    scrapedAt: new Date().toISOString(),
    enrichmentAttempts: validSources.length,
  };

  // Score
  let score = 0;
  if (lead.website) score += 15;
  if (lead.email) score += 20;
  if (lead.phone) score += 15;
  if (lead.linkedin || lead.twitter || lead.facebook) score += 10;
  if (lead.address) score += 10;
  if (lead.description) score += 5;
  if (totalCrossMatches > 0) score += Math.min(20, totalCrossMatches * 7);
  if (lead.email && emailHasName(lead.email, lead.name)) score += 5;
  if (lead.phone && isMobilePhone(lead.phone)) score += 5;

  lead.score = Math.min(100, score);

  if (lead.score >= 75 && lead.email && lead.phone) lead.level = "gold";
  else if (lead.score >= 50 && (lead.email || lead.phone)) lead.level = "silver";
  else if (lead.score >= 25) lead.level = "bronze";
  else lead.level = "unverified";

  return lead;
}

export function osmToSource(b: OSMBusiness): SourceCandidate {
  return {
    name: b.name,
    phone: b.phone,
    email: b.email,
    website: b.website,
    address: b.address,
    city: b.city,
    state: b.state,
    country: b.country,
    openingHours: b.openingHours,
  };
}

export function scrapedToSource(
  businessName: string,
  s: ScrapedContact
): SourceCandidate {
  return {
    name: s.title || businessName,
    phone: s.phones[0],
    email: s.emails[0],
    website: "",
    address: "",
    city: "",
    state: "",
    country: "",
    description: s.description,
    linkedin: s.socials.linkedin,
    twitter: s.socials.twitter,
    facebook: s.socials.facebook,
  };
}
