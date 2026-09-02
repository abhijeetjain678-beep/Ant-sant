import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { discoverLeads, DiscoveryRequest } from "@/lib/engines/discovery";
import { findUserByApiKey, useCredit, saveLeads, getPlanLimits, logSearch } from "@/lib/db/store";
import { OSMCategory } from "@/lib/engines/osmEngine";
import { checkRateLimit } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SearchSchema = z.object({
  category: z.string().min(2).max(80).regex(/^[a-zA-Z0-9\-_]+$/, "category must be alphanumeric"),
  city: z.string().min(2).max(120),
  limit: z.number().int().min(1).max(500).default(50),
  enrich: z.boolean().default(true),
  minLevel: z.enum(["gold", "silver", "bronze", "unverified"]).default("bronze"),
  minScore: z.number().int().min(0).max(100).default(0),
});

function auth(req: NextRequest) {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const key = header.slice(7).trim();
  return findUserByApiKey(key) || null;
}

export async function POST(req: NextRequest) {
  const user = auth(req);
  if (!user) {
    return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401 });
  }

  // Rate limit per user: 1000 requests per hour
  const rl = checkRateLimit(`api:search:${user.id}`, 1000, 60 * 60 * 1000);
  if (!rl.ok) {
    return NextResponse.json({ error: "Rate limit exceeded", resetMs: rl.resetMs }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = SearchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid parameters", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const plan = getPlanLimits(user.plan);
  const limit = Math.min(parsed.data.limit, plan.leadsPerMonth === 999999 ? 500 : plan.leadsPerMonth);
  if (user.plan === "free" && user.credits < 1) {
    return NextResponse.json(
      { error: "Out of credits. Upgrade your plan or buy more credits." },
      { status: 402 }
    );
  }
  useCredit(user.id, 1);

  const request: DiscoveryRequest = {
    category: parsed.data.category as OSMCategory,
    city: parsed.data.city,
    limit,
    enrich: parsed.data.enrich,
    minLevel: parsed.data.minLevel,
    minScore: parsed.data.minScore,
  };

  const result = await discoverLeads(request);
  const saved = saveLeads(user.id, result.leads);
  logSearch(user.id, parsed.data.category, parsed.data.category, parsed.data.city, result.leads.length);

  return NextResponse.json({
    request_id: `req_${Date.now().toString(36)}`,
    leads: saved.map((l) => ({
      id: l.id,
      name: l.name,
      category: l.category,
      email: l.email,
      phone: l.phone,
      website: l.website,
      city: l.city,
      region: l.region,
      country: l.country,
      address: l.address,
      linkedin: l.linkedin,
      twitter: l.twitter,
      score: l.score,
      level: l.level,
      sources: l.sources,
    })),
    stats: result.stats,
    credits_remaining: user.plan === "free" ? user.credits - 1 : "unlimited",
  });
}

export async function GET() {
  return NextResponse.json({
    endpoint: "POST /v1/search",
    description: "Search and enrich leads by category + city",
    authentication: "Authorization: Bearer YOUR_API_KEY",
    body: {
      category: "string (required) — e.g. restaurant, lawyer, marketing",
      city: "string (required) — e.g. 'New York', 'Mumbai'",
      limit: "number (1-500, default 50)",
      enrich: "boolean (default true) — scrape website for contacts",
      minLevel: "gold | silver | bronze | unverified (default bronze)",
      minScore: "number 0-100 (default 0)",
    },
  });
}
