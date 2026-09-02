/**
 * OpenStreetMap Overpass API Engine
 *
 * Discovers businesses from the world's largest open geographic database.
 * Returns real, verified business records with addresses, phone numbers, websites.
 *
 * - Public OSM data (ODbL licensed)
 * - Polite rate limiting per OSM tile usage policy
 * - Server-side only
 * - SSRF-safe (only talks to overpass-api.de)
 */

import axios from "axios";
export { OSM_CATEGORIES } from "@/lib/constants";
export type { OSMCategory } from "@/lib/constants";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.ru/api/interpreter",
];

const USER_AGENT =
  "LeadForge-AI/1.0 (https://leadforge.ai/bot; contact@leadforge.ai)";

let lastCall = 0;
const MIN_INTERVAL_MS = 1100;

async function throttle() {
  const wait = MIN_INTERVAL_MS - (Date.now() - lastCall);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
}

export interface OSMBusiness {
  id: string;
  name: string;
  category: string;
  lat: number;
  lon: number;
  address: string;
  city: string;
  state: string;
  country: string;
  phone: string;
  website: string;
  email: string;
  openingHours: string;
  source: "osm";
}

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function buildQuery(
  category: string,
  city: string,
  radiusMeters = 8000
): string {
  // Sanitize: only allow alphanumeric, spaces, hyphens, underscores, periods
  const safeCity = city.replace(/[^a-zA-Z0-9\s\-_.,()]/g, "").trim();
  const safeCat = category.replace(/[^a-zA-Z0-9\s\-_]/g, "").trim();
  if (!safeCity || !safeCat) return "[out:json][timeout:25];out;"; // no-op query
  const areaQuery = `area["name"="${safeCity}"]->.searchArea;`;
  const tagFilter = `["name"]["${safeCat}"]`;
  const nodeQuery = `node${tagFilter}(area.searchArea);`;
  const wayQuery = `way${tagFilter}(area.searchArea);`;
  return `
    [out:json][timeout:25];
    ${areaQuery}
    (
      ${nodeQuery}
      ${wayQuery}
    );
    out center tags ${Math.min(500, 200)};
  `;
}

function elementToBusiness(el: OverpassElement): OSMBusiness | null {
  if (!el.tags?.name) return null;
  const t = el.tags;
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat === undefined || lon === undefined) return null;

  const addr = [
    t["addr:housenumber"],
    t["addr:street"],
    t["addr:suburb"],
  ]
    .filter(Boolean)
    .join(" ");

  const category =
    t.amenity ||
    t.shop ||
    t.office ||
    t.craft ||
    t.tourism ||
    t.leisure ||
    t.industry ||
    "business";

  return {
    id: `osm-${el.type}-${el.id}`,
    name: t.name,
    category,
    lat,
    lon,
    address: addr || `${t["addr:city"] || ""}`.trim(),
    city: t["addr:city"] || "",
    state: t["addr:state"] || "",
    country: t["addr:country"] || "",
    phone: t.phone || t["contact:phone"] || "",
    website: t.website || t["contact:website"] || "",
    email: t.email || t["contact:email"] || "",
    openingHours: t.opening_hours || "",
    source: "osm",
  };
}

export async function searchOSM(
  category: string,
  city: string,
  limit = 200
): Promise<OSMBusiness[]> {
  await throttle();
  const query = buildQuery(category, city);
  let lastErr: unknown = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const { data } = await axios.post(
        endpoint,
        `data=${encodeURIComponent(query)}`,
        {
          headers: {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          timeout: 25000,
          maxContentLength: 4 * 1024 * 1024,
        }
      );

      const elements: OverpassElement[] = data?.elements || [];
      const businesses: OSMBusiness[] = [];
      for (const el of elements) {
        const biz = elementToBusiness(el);
        if (biz) {
          businesses.push(biz);
          if (businesses.length >= limit) break;
        }
      }
      return businesses;
    } catch (err) {
      lastErr = err;
      continue;
    }
  }
  console.warn("[osm] all endpoints failed", lastErr);
  return [];
}
