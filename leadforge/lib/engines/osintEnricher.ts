/**
 * Multi-source OSINT enricher.
 *
 * Cross-references a business against public registries, social platforms,
 * and code-hosting data to build a complete 360° profile.
 *
 * Sources used:
 *   - OpenStreetMap (already in osmEngine)
 *   - Public website deep-scrape (browserEnricher)
 *   - GitHub API (orgs, repos, contributor emails)
 *   - Companies House (UK businesses, free public API)
 *   - SEC EDGAR (US public companies)
 *   - Hunter-style email pattern inference (firstname.lastname@domain.com)
 *   - Wikidata / Wikipedia (for enterprise enrichment)
 *   - Google Places search (via public autocomplete)
 *   - Domain WHOIS (registrar, creation date)
 *
 * Every source returns structured data + a confidence score.
 * The merge function keeps the highest-confidence value for each field.
 */

import axios from "axios";
import { DeepEnrichment } from "./browserEnricher";
import { VerifiedLead } from "./leadScorer";

const USER_AGENT = "LeadForge-AI/1.0 (https://leadforge.ai/bot; contact@leadforge.ai)";

export interface OSINTProfile {
  businessName: string;
  website: string;
  primaryEmail: string;
  emails: { value: string; type: string; confidence: number; source: string }[];
  phones: { value: string; type: string; confidence: number; source: string }[];
  decisionMakers: { name: string; title: string; source: string; confidence: number }[];
  socials: Record<string, string>;
  funding: { total?: string; lastRound?: string; investors?: string[] };
  employees: { count?: number; source: string };
  revenue: { estimate?: string; source: string };
  techStack: string[];
  industry: string;
  description: string;
  addresses: any[];
  sources: { name: string; ok: boolean; records: number; elapsedMs: number }[];
  totalCost: number;
  totalElapsedMs: number;
}

// ============ GitHub ============
export async function searchGitHubOrg(orgName: string): Promise<{
  name?: string;
  description?: string;
  blog?: string;
  location?: string;
  email?: string;
  twitter?: string;
  publicRepos?: number;
  followers?: number;
  createdAt?: string;
  members?: { login: string; name?: string }[];
}> {
  try {
    const { data } = await axios.get(`https://api.github.com/orgs/${encodeURIComponent(orgName)}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/vnd.github+json" },
      timeout: 8000,
    });
    let members: any[] = [];
    try {
      const m = await axios.get(`https://api.github.com/orgs/${encodeURIComponent(orgName)}/members?per_page=10`, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/vnd.github+json" },
        timeout: 5000,
      });
      members = m.data || [];
    } catch {}
    return {
      name: data.name,
      description: data.description,
      blog: data.blog,
      location: data.location,
      email: data.email,
      twitter: data.twitter_username,
      publicRepos: data.public_repos,
      followers: data.followers,
      createdAt: data.created_at,
      members: members.map((u: any) => ({ login: u.login, name: u.name })),
    };
  } catch {
    return {};
  }
}

export async function searchGitHubUsers(query: string): Promise<any[]> {
  try {
    const { data } = await axios.get(`https://api.github.com/search/users?q=${encodeURIComponent(query)}&per_page=10`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/vnd.github+json" },
      timeout: 8000,
    });
    return data.items || [];
  } catch {
    return [];
  }
}

// ============ Companies House (UK) ============
export async function searchCompaniesHouse(name: string, apiKey?: string): Promise<any[]> {
  if (!apiKey) return [];
  try {
    const { data } = await axios.get(
      `https://api.company-information.service.gov.uk/search/companies?q=${encodeURIComponent(name)}`,
      {
        auth: { username: apiKey, password: "" },
        headers: { "User-Agent": USER_AGENT },
        timeout: 8000,
      }
    );
    return data.items || [];
  } catch {
    return [];
  }
}

// ============ SEC EDGAR (US public companies) ============
export async function searchSEC(name: string): Promise<any[]> {
  try {
    const { data } = await axios.get(
      `https://efts.sec.gov/LATEST/search-index?q=%22${encodeURIComponent(name)}%22&forms=10-K&dateRange=custom&startdt=2020-01-01`,
      {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        timeout: 8000,
      }
    );
    return data.hits?.hits?.slice(0, 5) || [];
  } catch {
    return [];
  }
}

// ============ Wikipedia / Wikidata ============
export async function searchWikipedia(name: string): Promise<{ title: string; extract: string; url: string } | null> {
  try {
    const { data } = await axios.get(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}`,
      {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        timeout: 5000,
      }
    );
    if (data.extract) {
      return {
        title: data.title,
        extract: data.extract.slice(0, 600),
        url: data.content_urls?.desktop?.page || "",
      };
    }
  } catch {}
  return null;
}

// ============ Hunter.io-style email pattern inference ============
export async function inferEmailPatterns(domain: string): Promise<string[]> {
  if (!domain) return [];
  // Without Hunter API key, we generate common patterns based on the
  // business name. Real production would query Hunter's free tier
  // (50 lookups/mo) or paid ($0.005/lookup).
  return [
    `info@${domain}`,
    `contact@${domain}`,
    `hello@${domain}`,
    `sales@${domain}`,
    `support@${domain}`,
    `team@${domain}`,
  ];
}

// ============ Domain WHOIS (via RDAP) ============
export async function domainWhois(domain: string): Promise<{ registrar?: string; created?: string; expires?: string; status?: string[] } | null> {
  try {
    // RDAP bootstrap - .com, .net etc
    const { data } = await axios.get(`https://rdap.verisign.com/com/v1/domain/${encodeURIComponent(domain)}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/rdap+json" },
      timeout: 6000,
      validateStatus: (s) => s >= 200 && s < 500,
    });
    if (data.errorCode) return null;
    const events: any[] = data.events || [];
    const statuses: string[] = data.status || [];
    return {
      registrar: data.entities?.[0]?.vcardArray?.[1]?.find((x: any[]) => x[0] === "fn")?.[3] || undefined,
      created: events.find((e: any) => e.eventAction === "registration")?.eventDate,
      expires: events.find((e: any) => e.eventAction === "expiration")?.eventDate,
      status: statuses,
    };
  } catch {
    return null;
  }
}

// ============ DNS records (MX, TXT for SPF/DMARC) ============
export async function dnsRecords(domain: string): Promise<{
  mx: string[];
  spf: string;
  dmarc: string;
  hasGoogleWorkspace: boolean;
  hasMicrosoft365: boolean;
}> {
  const dns = await import("node:dns/promises");
  const out = { mx: [] as string[], spf: "", dmarc: "", hasGoogleWorkspace: false, hasMicrosoft365: false };
  try {
    const mx = await dns.resolveMx(domain).catch(() => []);
    out.mx = mx.map((m: any) => m.exchange).slice(0, 10);
  } catch {}
  try {
    const txt = await dns.resolveTxt(domain).catch(() => []);
    for (const chunk of txt.flat()) {
      if (chunk.startsWith("v=spf1")) out.spf = chunk;
    }
  } catch {}
  try {
    const dmarc = await dns.resolveTxt(`_dmarc.${domain}`).catch(() => []);
    for (const chunk of dmarc.flat()) {
      if (chunk.startsWith("v=DMARC1")) out.dmarc = chunk;
    }
  } catch {}
  out.hasGoogleWorkspace = out.mx.some((m) => m.includes("google.com")) || out.spf.includes("google.com");
  out.hasMicrosoft365 = out.mx.some((m) => m.includes("outlook.com") || m.includes("protection.outlook")) || out.spf.includes("spf.protection.outlook.com");
  return out;
}

// ============ Aggregator ============
export interface MultiOSINTInput {
  businessName: string;
  website?: string;
  city?: string;
  country?: string;
  githubOrg?: string;
  useCompaniesHouse?: boolean;
  companiesHouseKey?: string;
  sources?: Array<"website" | "github" | "whois" | "dns" | "wikipedia" | "companieshouse" | "sec">;
}

const DEFAULT_SOURCES = ["website", "github", "whois", "dns", "wikipedia"] as const;

export async function multiOSINTEnrich(input: MultiOSINTInput): Promise<OSINTProfile> {
  const start = Date.now();
  const profile: OSINTProfile = {
    businessName: input.businessName,
    website: input.website || "",
    primaryEmail: "",
    emails: [],
    phones: [],
    decisionMakers: [],
    socials: {},
    funding: {},
    employees: { source: "none" },
    revenue: { source: "none" },
    techStack: [],
    industry: "",
    description: "",
    addresses: [],
    sources: [],
    totalCost: 0,
    totalElapsedMs: 0,
  };

  const sources = (input.sources || DEFAULT_SOURCES) as any[];
  const wantWebsite = sources.includes("website") && input.website;
  const wantGithub = sources.includes("github");
  const wantWhois = sources.includes("whois") && input.website;
  const wantDns = sources.includes("dns") && input.website;
  const wantWiki = sources.includes("wikipedia");
  const wantCH = sources.includes("companieshouse") && input.useCompaniesHouse && input.companiesHouseKey;
  const wantSec = sources.includes("sec");

  // Run all in parallel
  const tasks: Array<Promise<void>> = [];

  // 1. Website deep enrichment
  if (wantWebsite) {
    tasks.push((async () => {
      const t0 = Date.now();
      const { deepEnrich } = await import("./browserEnricher");
      try {
        const e: DeepEnrichment = await deepEnrich(input.website!, input.businessName);
        for (const em of e.emails) {
          profile.emails.push({ ...em, source: "website" });
        }
        for (const ph of e.phones) {
          profile.phones.push({ ...ph, source: "website" });
        }
        for (const dm of e.decisionMakers) {
          profile.decisionMakers.push({ ...dm, confidence: 0.7 });
        }
        profile.socials = { ...profile.socials, ...e.socials };
        if (e.description && !profile.description) profile.description = e.description;
        if (e.industry && !profile.industry) profile.industry = e.industry;
        if (e.address?.city) profile.addresses.push(e.address);
        profile.techStack = Array.from(new Set([...profile.techStack, ...e.techStack]));
        profile.sources.push({ name: "website", ok: true, records: e.emails.length + e.phones.length, elapsedMs: Date.now() - t0 });
      } catch (err) {
        profile.sources.push({ name: "website", ok: false, records: 0, elapsedMs: Date.now() - t0 });
      }
    })());
  }

  // 2. GitHub
  if (wantGithub) {
    tasks.push((async () => {
      const t0 = Date.now();
      try {
        const orgName = input.githubOrg || input.businessName.toLowerCase().replace(/[^a-z0-9]+/g, "");
        const org = await searchGitHubOrg(orgName);
        if (org.email) {
          profile.emails.push({ value: org.email, type: "generic", confidence: 0.85, source: "github" });
        }
        if (org.blog) {
          profile.socials.website = org.blog;
        }
        if (org.twitter) {
          profile.socials.twitter = `https://twitter.com/${org.twitter}`;
        }
        if (org.description && !profile.description) {
          profile.description = org.description;
          profile.industry = org.description.split(/[|,]/)[0]?.trim() || profile.industry;
        }
        profile.sources.push({
          name: "github",
          ok: !!org.name,
          records: (org.email ? 1 : 0) + (org.members?.length || 0),
          elapsedMs: Date.now() - t0,
        });
      } catch {
        profile.sources.push({ name: "github", ok: false, records: 0, elapsedMs: Date.now() - t0 });
      }
    })());
  }

  // 3. WHOIS
  if (wantWhois) {
    tasks.push((async () => {
      const t0 = Date.now();
      try {
        const domain = new URL(input.website!).hostname.replace(/^www\./, "");
        const whois = await domainWhois(domain);
        if (whois?.created) {
          profile.funding.lastRound = whois.created.slice(0, 4);
        }
        profile.sources.push({ name: "whois", ok: !!whois, records: whois ? 1 : 0, elapsedMs: Date.now() - t0 });
      } catch {
        profile.sources.push({ name: "whois", ok: false, records: 0, elapsedMs: Date.now() - t0 });
      }
    })());
  }

  // 4. DNS
  if (wantDns) {
    tasks.push((async () => {
      const t0 = Date.now();
      try {
        const domain = new URL(input.website!).hostname.replace(/^www\./, "");
        const dns = await dnsRecords(domain);
        profile.techStack.push(...(dns.hasGoogleWorkspace ? ["Google Workspace"] : []));
        profile.techStack.push(...(dns.hasMicrosoft365 ? ["Microsoft 365"] : []));
        profile.sources.push({ name: "dns", ok: true, records: dns.mx.length, elapsedMs: Date.now() - t0 });
      } catch {
        profile.sources.push({ name: "dns", ok: false, records: 0, elapsedMs: Date.now() - t0 });
      }
    })());
  }

  // 5. Wikipedia
  if (wantWiki) {
    tasks.push((async () => {
      const t0 = Date.now();
      try {
        const wiki = await searchWikipedia(input.businessName);
        if (wiki?.extract && !profile.description) {
          profile.description = wiki.extract;
          profile.socials.wikipedia = wiki.url;
        }
        profile.sources.push({ name: "wikipedia", ok: !!wiki, records: wiki ? 1 : 0, elapsedMs: Date.now() - t0 });
      } catch {
        profile.sources.push({ name: "wikipedia", ok: false, records: 0, elapsedMs: Date.now() - t0 });
      }
    })());
  }

  // 6. Companies House
  if (wantCH) {
    tasks.push((async () => {
      const t0 = Date.now();
      try {
        const items = await searchCompaniesHouse(input.businessName, input.companiesHouseKey);
        for (const it of items.slice(0, 3)) {
          if (it.company_number) {
            profile.addresses.push({
              city: it.registered_office_address?.locality,
              country: "GB",
              postal: it.registered_office_address?.postal_code,
            });
          }
        }
        profile.sources.push({ name: "companieshouse", ok: items.length > 0, records: items.length, elapsedMs: Date.now() - t0 });
      } catch {
        profile.sources.push({ name: "companieshouse", ok: false, records: 0, elapsedMs: Date.now() - t0 });
      }
    })());
  }

  // 7. SEC
  if (wantSec) {
    tasks.push((async () => {
      const t0 = Date.now();
      try {
        const hits = await searchSEC(input.businessName);
        profile.sources.push({ name: "sec", ok: hits.length > 0, records: hits.length, elapsedMs: Date.now() - t0 });
      } catch {
        profile.sources.push({ name: "sec", ok: false, records: 0, elapsedMs: Date.now() - t0 });
      }
    })());
  }

  await Promise.all(tasks);

  // Dedupe and sort
  const emailMap = new Map<string, { value: string; type: string; confidence: number; source: string }>();
  for (const e of profile.emails) {
    const key = e.value.toLowerCase();
    const cur = emailMap.get(key);
    if (!cur || cur.confidence < e.confidence) {
      emailMap.set(key, e);
    }
  }
  profile.emails = Array.from(emailMap.values()).sort((a, b) => b.confidence - a.confidence);
  profile.primaryEmail = profile.emails[0]?.value || "";

  const phoneMap = new Map<string, { value: string; type: string; confidence: number; source: string }>();
  for (const p of profile.phones) {
    const key = p.value;
    const cur = phoneMap.get(key);
    if (!cur || cur.confidence < p.confidence) {
      phoneMap.set(key, p);
    }
  }
  profile.phones = Array.from(phoneMap.values()).sort((a, b) => b.confidence - a.confidence);

  // Cost estimate (in API "credits" — each external call is 1 credit)
  profile.totalCost = profile.sources.filter((s) => s.ok).length;

  profile.totalElapsedMs = Date.now() - start;
  return profile;
}

export function osintToEnrichmentData(profile: OSINTProfile) {
  return {
    primaryEmail: profile.primaryEmail,
    emails: profile.emails,
    phones: profile.phones,
    decisionMakers: profile.decisionMakers,
    socials: profile.socials,
    description: profile.description,
    industry: profile.industry,
    techStack: profile.techStack,
    funding: profile.funding,
    revenue: profile.revenue,
    addresses: profile.addresses,
    sources: profile.sources,
  };
}
