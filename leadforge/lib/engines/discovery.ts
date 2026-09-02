/**
 * Lead Discovery Orchestrator
 *
 * Combines OSM discovery + web scraping + AI enrichment to produce
 * a list of verified leads for a given category + city.
 *
 * Pipeline:
 * 1. Query OSM for businesses (primary source, very high signal)
 * 2. For each result, enrich via website scraping
 * 3. Cross-reference & score
 * 4. Dedupe by name+phone+email
 * 5. Filter by min score
 */

import { searchOSM, OSMCategory, OSMBusiness } from "./osmEngine";
import { scrapeWebsite, searchWeb, ScrapedContact } from "./webScraper";
import {
  mergeAndScore,
  osmToSource,
  scrapedToSource,
  VerifiedLead,
  VerificationLevel,
} from "./leadScorer";

export interface DiscoveryRequest {
  category: OSMCategory | string;
  city: string;
  limit?: number;
  enrich?: boolean;
  minScore?: number;
  minLevel?: VerificationLevel;
}

export interface DiscoveryResult {
  leads: VerifiedLead[];
  stats: {
    osmFound: number;
    enriched: number;
    afterFilter: number;
    byLevel: Record<VerificationLevel, number>;
    elapsedMs: number;
  };
  request: DiscoveryRequest;
}

const LEVEL_ORDER: Record<VerificationLevel, number> = {
  gold: 4,
  silver: 3,
  bronze: 2,
  unverified: 1,
};

const CONCURRENCY = 4;

async function pMap<T, R>(
  items: T[],
  fn: (item: T, idx: number) => Promise<R>,
  concurrency: number
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const i = cursor++;
      if (i >= items.length) break;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

function dedupe(leads: VerifiedLead[]): VerifiedLead[] {
  const seen = new Map<string, VerifiedLead>();
  for (const l of leads) {
    const keys: string[] = [];
    if (l.email) keys.push(`e:${l.email.toLowerCase()}`);
    if (l.phone) keys.push(`p:${l.phone.replace(/[^\d]/g, "").slice(-10)}`);
    if (!keys.length) keys.push(`n:${l.name.toLowerCase()}|${l.city.toLowerCase()}`);
    let exists = false;
    for (const k of keys) {
      if (seen.has(k)) {
        exists = true;
        break;
      }
    }
    if (!exists) {
      for (const k of keys) seen.set(k, l);
    } else {
      // Merge: keep higher-scored lead
      for (const k of keys) {
        const prev = seen.get(k);
        if (prev && prev.score < l.score) {
          seen.set(k, l);
        }
      }
    }
  }
  return Array.from(new Set(seen.values()));
}

export async function discoverLeads(
  req: DiscoveryRequest
): Promise<DiscoveryResult> {
  const start = Date.now();
  const limit = req.limit ?? 100;
  const enrich = req.enrich ?? true;
  const minScore = req.minScore ?? 0;
  const minLevel = req.minLevel ?? "bronze";

  // Phase 1: OSM primary
  const osmResults = await searchOSM(req.category, req.city, limit * 2);

  // Phase 2: Web search fallback / supplement
  let webResults: OSMBusiness[] = [];
  if (osmResults.length < limit / 2) {
    const query = `${req.category} in ${req.city} contact email phone`;
    const searchResults = await searchWeb(query, 20);
    webResults = searchResults
      .filter((r) => !r.url.includes("wikipedia.org") && !r.url.includes("youtube.com"))
      .map((r, i) => ({
        id: `web-${i}-${Date.now()}`,
        name: r.title.split(/[|\-–]/)[0].trim(),
        category: req.category,
        lat: 0,
        lon: 0,
        address: req.city,
        city: req.city,
        state: "",
        country: "",
        phone: "",
        website: r.url,
        email: "",
        openingHours: "",
        source: "osm" as const,
      }));
  }

  const all: OSMBusiness[] = [...osmResults, ...webResults];

  // Phase 3: enrich
  let enriched = 0;
  const leads: VerifiedLead[] = await pMap(
    all.slice(0, limit * 2),
    async (biz) => {
      const sources: Record<string, unknown> = { osm: osmToSource(biz) };
      if (enrich && biz.website) {
        try {
          const scraped: ScrapedContact = await scrapeWebsite(biz.website);
          sources.web = scrapedToSource(biz.name, scraped);
          enriched++;
        } catch {
          // ignore enrichment failure
        }
      }
      const lead = mergeAndScore(biz.name, biz.category, sources as never);
      return lead;
    },
    CONCURRENCY
  );

  // Phase 4: dedupe + filter
  const deduped = dedupe(leads);
  const filtered = deduped.filter(
    (l) => l.score >= minScore && LEVEL_ORDER[l.level] >= LEVEL_ORDER[minLevel]
  );

  // Sort by score desc
  filtered.sort((a, b) => b.score - a.score);
  const final = filtered.slice(0, limit);

  // Stats
  const byLevel: Record<VerificationLevel, number> = {
    gold: 0,
    silver: 0,
    bronze: 0,
    unverified: 0,
  };
  for (const l of final) byLevel[l.level]++;

  return {
    leads: final,
    stats: {
      osmFound: osmResults.length,
      enriched,
      afterFilter: final.length,
      byLevel,
      elapsedMs: Date.now() - start,
    },
    request: req,
  };
}
