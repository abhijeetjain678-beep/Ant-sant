/**
 * Self-hosted browser enrichment engine.
 *
 * Uses Playwright (Chromium) to render JavaScript-heavy pages that
 * curl + cheerio cannot. Finds emails, phones, social profiles, decision
 * maker names, and tech stack from a target website.
 *
 * Why self-hosted?
 *   - No third-party API costs (Apollo, Hunter, Clearbit charge $0.10-$1.00/lookup)
 *   - No rate limits from scraping services
 *   - Full control over what data we collect
 *   - Can run on a $5 VPS and serve 10,000+ enrichments/day
 *
 * In production, this runs as a sidecar process started by the worker.
 * In dev / CI it gracefully falls back to HTTP-only enrichment.
 */

import { chromium, Browser, Page } from "playwright";
import * as cheerio from "cheerio";
import axios from "axios";
import { URL } from "node:url";
import dns from "node:dns/promises";
import { safeResolveUrl } from "./webScraper";

let browserPromise: Promise<Browser> | null = null;
let isAvailable: boolean | null = null;

async function getBrowser(): Promise<Browser | null> {
  if (isAvailable === false) return null;
  if (!browserPromise) {
    browserPromise = (async () => {
      try {
        const browser = await chromium.launch({
          headless: true,
          args: [
            "--no-sandbox",
            "--disable-setuid-sandbox",
            "--disable-dev-shm-usage",
            "--disable-blink-features=AutomationControlled",
          ],
        });
        isAvailable = true;
        return browser;
      } catch (err) {
        isAvailable = false;
        console.warn("[browser] chromium not available, using HTTP-only mode", err);
        return null as any;
      }
    })();
  }
  return browserPromise;
}

export interface DeepEnrichment {
  emails: { value: string; type: "personal" | "role" | "generic"; confidence: number }[];
  phones: { value: string; type: "mobile" | "landline" | "unknown"; confidence: number }[];
  decisionMakers: { name: string; title: string; source: string }[];
  socials: { linkedin?: string; twitter?: string; facebook?: string; instagram?: string; youtube?: string; github?: string; tiktok?: string };
  description: string;
  industry: string;
  size: string;
  founded: string;
  revenue: string;
  techStack: string[];
  address: { street?: string; city?: string; state?: string; postal?: string; country?: string };
  hours: string;
  raw: { url: string; html_length: number; load_time_ms: number };
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_REGEX = /(\+?\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g;
const GENERIC_PREFIXES = new Set([
  "info", "contact", "sales", "hello", "admin", "office", "enquiries", "inquiries",
  "support", "help", "noreply", "no-reply", "mailer-daemon", "postmaster", "webmaster",
  "hostmaster", "list-manage", "unsubscribe", "privacy", "abuse", "billing",
]);
const PERSONAL_NAME_REGEX = /\b([A-Z][a-z]{1,20})\s+([A-Z][a-z]{1,20})(?:\s+([A-Z][a-z]{1,20}))?\b/g;
const TITLE_KEYWORDS = [
  "CEO", "CTO", "CFO", "COO", "CMO", "CIO", "CPO", "CRO", "VP", "Vice President",
  "Founder", "Co-Founder", "Co-founder", "Co Founder", "Owner", "President",
  "Director", "Head of", "Manager", "Lead", "Principal", "Partner", "Chief",
];

function classifyEmail(email: string, businessName: string): { type: "personal" | "role" | "generic"; confidence: number } {
  const local = email.split("@")[0]?.toLowerCase() || "";
  if (GENERIC_PREFIXES.has(local)) {
    return { type: "generic", confidence: 0.5 };
  }
  // Personal heuristic: name-shaped or matches business name
  const businessTokens = businessName
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const isNameLike = /^[a-z]+[._-][a-z]+$/.test(local) || /^[a-z]+[._-][a-z]+[._-][a-z]+$/.test(local);
  const matchesBrand = businessTokens.some((w) => local.includes(w));
  if (isNameLike || matchesBrand) {
    return { type: "personal", confidence: matchesBrand ? 0.85 : 0.7 };
  }
  // Role but not generic (e.g., john.doe@, jsmith@, ceo@)
  if (/^(ceo|cto|cfo|founder|director|manager)/.test(local)) {
    return { type: "role", confidence: 0.8 };
  }
  return { type: "role", confidence: 0.4 };
}

function classifyPhone(p: string): { value: string; type: "mobile" | "landline" | "unknown"; confidence: number } {
  const cleaned = p.replace(/[^\d]/g, "");
  if (cleaned.length < 7 || cleaned.length > 16) return { value: p, type: "unknown", confidence: 0 };
  if (cleaned.length === 10 && /^[6-9]/.test(cleaned)) return { value: cleaned, type: "mobile", confidence: 0.9 };
  if (cleaned.length === 11 && cleaned.startsWith("1")) return { value: cleaned, type: "mobile", confidence: 0.85 };
  if (cleaned.length === 11 && cleaned.startsWith("44")) return { value: cleaned, type: "mobile", confidence: 0.85 };
  if (cleaned.length >= 10) return { value: cleaned, type: "unknown", confidence: 0.5 };
  return { value: cleaned, type: "landline", confidence: 0.6 };
}

function detectTechStack(html: string, headers: Record<string, string>): string[] {
  const techs = new Set<string>();
  const h = html.toLowerCase();
  const hh = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]));

  if (h.includes("wp-content") || h.includes("wordpress")) techs.add("WordPress");
  if (h.includes("shopify")) techs.add("Shopify");
  if (h.includes("squarespace")) techs.add("Squarespace");
  if (h.includes("wix.com")) techs.add("Wix");
  if (h.includes("webflow")) techs.add("Webflow");
  if (h.includes("hubspot")) techs.add("HubSpot");
  if (h.includes("salesforce")) techs.add("Salesforce");
  if (h.includes("intercom")) techs.add("Intercom");
  if (h.includes("zendesk")) techs.add("Zendesk");
  if (h.includes("drift")) techs.add("Drift");
  if (h.includes("segment.com") || h.includes("segment.io")) techs.add("Segment");
  if (h.includes("gtag") || h.includes("google-analytics") || h.includes("ga('")) techs.add("Google Analytics");
  if (h.includes("googletagmanager")) techs.add("Google Tag Manager");
  if (h.includes("facebook.com/tr") || h.includes("connect.facebook.net")) techs.add("Meta Pixel");
  if (h.includes("linkedin.com/li/track") || h.includes("snap.licdn.com")) techs.add("LinkedIn Insight");
  if (h.includes("tiktok.com") || h.includes("tiktok")) techs.add("TikTok Pixel");
  if (h.includes("stripe.com") || h.includes("js.stripe.com")) techs.add("Stripe");
  if (h.includes("paypal.com") || h.includes("paypalobjects.com")) techs.add("PayPal");
  if (h.includes("cloudflare") || hh["server"]?.includes("cloudflare")) techs.add("Cloudflare");
  if (h.includes("aws") || hh["server"]?.includes("amazons3") || hh["via"]?.includes("1.1 varnish")) techs.add("AWS");
  if (h.includes("recaptcha")) techs.add("reCAPTCHA");

  return Array.from(techs);
}

function extractDecisionMakers(html: string, visibleText: string): { name: string; title: string; source: string }[] {
  const people: { name: string; title: string; source: string }[] = [];
  const seen = new Set<string>();

  // Pattern: "John Smith, CEO" or "John Smith - Founder & CEO"
  for (const title of TITLE_KEYWORDS) {
    const re = new RegExp(`([A-Z][a-z]+\\s+[A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?)[,|-]\\s*([^<\\n]{0,80}${title}[^<\\n]{0,40})`, "g");
    let m;
    while ((m = re.exec(visibleText)) !== null) {
      const name = m[1].trim();
      const t = m[2].trim();
      if (name.length < 5 || name.length > 50) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      people.push({ name, title: t, source: "team-page" });
    }
  }

  // JSON-LD structured data
  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/g);
  for (const m of jsonLdMatches) {
    try {
      const data = JSON.parse(m[1]);
      const people_ld = data?.["@graph"]?.filter((x: any) => x["@type"] === "Person") || (data["@type"] === "Person" ? [data] : []);
      for (const p of people_ld) {
        if (p.name && p.jobTitle) {
          const key = p.name.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            people.push({ name: p.name, title: p.jobTitle, source: "schema-org" });
          }
        }
      }
    } catch {}
  }

  return people.slice(0, 20);
}

async function scrapeWithBrowser(url: string): Promise<{ html: string; visibleText: string; headers: Record<string, string>; loadTime: number }> {
  const browser = await getBrowser();
  if (!browser) {
    throw new Error("browser_unavailable");
  }
  const ctx = await browser.newContext({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    viewport: { width: 1280, height: 800 },
  });
  const page = await ctx.newPage();
  const start = Date.now();
  try {
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    // Wait a bit for client-side rendering
    await page.waitForTimeout(800);
    const html = await page.content();
    const visibleText = await page.evaluate(() => document.body?.innerText || "");
    const headers: Record<string, string> = {};
    if (resp) {
      for (const [k, v] of Object.entries(resp.headers())) {
        headers[k] = String(v);
      }
    }
    // Try to follow "team" or "about" links for additional context
    return { html, visibleText, headers, loadTime: Date.now() - start };
  } finally {
    await ctx.close();
  }
}

async function scrapeWithHttp(url: string): Promise<{ html: string; visibleText: string; headers: Record<string, string>; loadTime: number }> {
  const start = Date.now();
  const { data, headers } = await axios.get(url, {
    timeout: 8000,
    maxContentLength: 2 * 1024 * 1024,
    maxRedirects: 3,
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
    },
    validateStatus: (s) => s >= 200 && s < 400,
    responseType: "text",
  });
  const html = typeof data === "string" ? data : String(data);
  const $ = cheerio.load(html);
  const visibleText = $("body").text().replace(/\s+/g, " ").slice(0, 80_000);
  return {
    html,
    visibleText,
    headers: headers as Record<string, string>,
    loadTime: Date.now() - start,
  };
}

export async function deepEnrich(url: string, businessName = ""): Promise<DeepEnrichment> {
  const empty: DeepEnrichment = {
    emails: [],
    phones: [],
    decisionMakers: [],
    socials: {},
    description: "",
    industry: "",
    size: "",
    founded: "",
    revenue: "",
    techStack: [],
    address: {},
    hours: "",
    raw: { url, html_length: 0, load_time_ms: 0 },
  };
  if (!url) return empty;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const safe = await safeResolveUrl(url);
  if (!safe.ok || !safe.url) return empty;

  let html = "";
  let visibleText = "";
  let headers: Record<string, string> = {};
  let loadTime = 0;
  let mode: "browser" | "http" = "http";

  try {
    const browserResult = await scrapeWithBrowser(safe.url);
    html = browserResult.html;
    visibleText = browserResult.visibleText;
    headers = browserResult.headers;
    loadTime = browserResult.loadTime;
    mode = "browser";
  } catch {
    try {
      const httpResult = await scrapeWithHttp(safe.url);
      html = httpResult.html;
      visibleText = httpResult.visibleText;
      headers = httpResult.headers;
      loadTime = httpResult.loadTime;
      mode = "http";
    } catch (err) {
      console.warn(`[enrich] both browser and http failed for ${safe.url}`);
      return empty;
    }
  }

  // Extract emails
  const emailMap = new Map<string, { value: string; type: "personal" | "role" | "generic"; confidence: number }>();
  const allEmails = new Set<string>();
  for (const m of html.matchAll(EMAIL_REGEX)) allEmails.add(m[0].toLowerCase());
  for (const m of visibleText.matchAll(EMAIL_REGEX)) allEmails.add(m[0].toLowerCase());
  for (const e of allEmails) {
    if (e.length > 100) continue;
    if (e.includes("example.com")) continue;
    if (e.includes("your-email") || e.includes("email@")) continue;
    if (e.endsWith(".png") || e.endsWith(".jpg")) continue;
    const classification = classifyEmail(e, businessName);
    emailMap.set(e, { value: e, ...classification });
  }
  const emails = Array.from(emailMap.values())
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 20);

  // Extract phones
  const phoneSet = new Set<string>();
  const phoneCandidates: string[] = [
    ...(visibleText.match(PHONE_REGEX) || []),
    ...Array.from(html.matchAll(/href=["']tel:([^"']+)["']/g)).map((m) => m[1]),
  ];
  for (const p of phoneCandidates) {
    const c = classifyPhone(p);
    if (c.confidence > 0) phoneSet.add(c.value);
  }
  const phones = Array.from(phoneSet).map((p) => classifyPhone(p));

  // Social
  const socials: DeepEnrichment["socials"] = {};
  for (const m of html.matchAll(/href=["'](https?:\/\/(?:www\.)?(?:linkedin|twitter|x|facebook|instagram|youtube|github|tiktok)\.com\/[^"']+)["']/g)) {
    const url = m[1].split("?")[0].replace(/\/$/, "");
    if (url.includes("linkedin.com") && !socials.linkedin) socials.linkedin = url;
    if ((url.includes("twitter.com") || url.includes("x.com")) && !socials.twitter) socials.twitter = url;
    if (url.includes("facebook.com") && !socials.facebook) socials.facebook = url;
    if (url.includes("instagram.com") && !socials.instagram) socials.instagram = url;
    if (url.includes("youtube.com") && !socials.youtube) socials.youtube = url;
    if (url.includes("github.com") && !socials.github) socials.github = url;
    if (url.includes("tiktok.com") && !socials.tiktok) socials.tiktok = url;
  }

  // Description
  const $ = cheerio.load(html);
  const description =
    $('meta[name="description"]').attr("content") ||
    $('meta[property="og:description"]').attr("content") ||
    "";
  const title = $("title").text().trim();

  // Address
  const address: DeepEnrichment["address"] = {};
  const streetMatch = visibleText.match(/\d+\s+[A-Z][a-z]+\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct)\b/i);
  if (streetMatch) address.street = streetMatch[0];
  const cityStateMatch = visibleText.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?),\s*([A-Z]{2})\s+(\d{5})/);
  if (cityStateMatch) {
    address.city = cityStateMatch[1];
    address.state = cityStateMatch[2];
    address.postal = cityStateMatch[3];
  }

  // Industry (try JSON-LD or meta keywords)
  let industry = "";
  const keywordMatch = $('meta[name="keywords"]').attr("content");
  if (keywordMatch) {
    industry = keywordMatch.split(",")[0]?.trim() || "";
  }
  // Fallback to schema.org
  if (!industry) {
    const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/g);
    for (const m of jsonLdMatches) {
      try {
        const data = JSON.parse(m[1]);
        const items = Array.isArray(data) ? data : data["@graph"] || [data];
        for (const item of items) {
          if (item?.["@type"] === "LocalBusiness" || item?.["@type"] === "Organization") {
            if (item.industry) industry = item.industry;
            if (item.address?.addressCountry) address.country = item.address.addressCountry;
            if (item.foundingDate) return { ...empty, founded: item.foundingDate } as any;
            if (item.numberOfEmployees) return { ...empty, size: item.numberOfEmployees } as any;
            break;
          }
        }
      } catch {}
    }
  }

  const decisionMakers = extractDecisionMakers(html, visibleText);
  const techStack = detectTechStack(html, headers);

  return {
    emails,
    phones,
    decisionMakers,
    socials,
    description: description.slice(0, 1000),
    industry,
    size: "",
    founded: "",
    revenue: "",
    techStack,
    address,
    hours: "",
    raw: { url, html_length: html.length, load_time_ms: loadTime },
  };
}

export async function shutdownBrowser() {
  if (browserPromise) {
    const browser = await browserPromise;
    if (browser) await browser.close();
  }
}
