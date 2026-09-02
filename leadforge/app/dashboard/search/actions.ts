"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { discoverLeads, DiscoveryRequest } from "@/lib/engines/discovery";
import { requireUser } from "@/lib/auth";
import { logSearch, useCredit, saveLeads, getPlanLimits, OSM_CATEGORIES } from "@/lib/db/store";
import { OSMCategory } from "@/lib/engines/osmEngine";

const SearchSchema = z.object({
  category: z.string().min(2).max(80),
  city: z.string().min(2).max(120),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  enrich: z.coerce.boolean().default(true),
  minLevel: z.enum(["gold", "silver", "bronze", "unverified"]).default("bronze"),
  minScore: z.coerce.number().int().min(0).max(100).default(0),
});

export interface SearchResult {
  ok: boolean;
  error?: string;
  leads?: any[];
  stats?: any;
  category?: string;
  city?: string;
}

export async function runSearchAction(_prev: unknown, formData: FormData): Promise<SearchResult> {
  let user;
  try {
    user = await requireUser();
  } catch {
    return { ok: false, error: "Not signed in" };
  }

  const parsed = SearchSchema.safeParse({
    category: formData.get("category"),
    city: formData.get("city"),
    limit: formData.get("limit") || 50,
    enrich: formData.get("enrich") === "on" || formData.get("enrich") === "true",
    minLevel: formData.get("minLevel") || "bronze",
    minScore: formData.get("minScore") || 0,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || "Invalid input" };
  }

  // Map category string to OSM category if possible
  const categoryKey = parsed.data.category.toLowerCase().trim();
  const osmCat = (OSM_CATEGORIES as Record<string, string>)[categoryKey]
    ? (categoryKey as OSMCategory)
    : (categoryKey as OSMCategory);

  // Estimate cost: 1 credit per 5 leads returned
  const plan = getPlanLimits(user.plan);
  const limit = Math.min(parsed.data.limit, plan.leadsPerMonth === 999999 ? 500 : plan.leadsPerMonth);

  const request: DiscoveryRequest = {
    category: osmCat,
    city: parsed.data.city,
    limit,
    enrich: parsed.data.enrich,
    minLevel: parsed.data.minLevel,
    minScore: parsed.data.minScore,
  };

  // Cost estimate = 1 credit per result (capped)
  const estimatedCost = Math.max(1, Math.ceil(limit / 5));
  const hasCredit = useCredit(user.id, 1); // charge 1 per search, regardless of result count
  if (!hasCredit) {
    return { ok: false, error: "Out of credits. Upgrade your plan to continue." };
  }

  const result = await discoverLeads(request);

  // Save the leads
  saveLeads(user.id, result.leads);
  logSearch(user.id, parsed.data.category, parsed.data.category, parsed.data.city, result.leads.length);

  return {
    ok: true,
    leads: result.leads,
    stats: result.stats,
    category: parsed.data.category,
    city: parsed.data.city,
  };
}
