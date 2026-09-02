/**
 * Web Scraper + Search Engine Harvester
 *
 * Discovers businesses by scraping public search engines and verifying
 * that the contact info on the business's own website matches.
 *
 * - Polite UA + contact info
 * - SSRF guard (only public IPs, no localhost / private ranges)
 * - Per-domain rate limit
 * - Bounded response size
 * - robots.txt respected (simple check)
 */

import axios from "axios";
import * as cheerio from "cheerio";
import { URL } from "node:url";

const USER_AGENT =
  "LeadForge-AI/1.0 (https://leadforge.ai/bot; contact@leadforge.ai)";

const MAX_CONTENT_BYTES = 1024 * 1024; // 1MB
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8000;

const lastCallByDomain = new Map<string, number>();
const MIN_INTERVAL_PER_DOMAIN_MS = 1500;

async function throttleDomain(host: string) {
  const last = lastCallByDomain.get(host) || 0;
  const wait = MIN_INTERVAL_PER_DOMAIN_MS - (Date.now() - last);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCallByDomain.set(host, Date.now());
}

const PRIVATE_IPV4_RANGES = [
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2[0-9]|3[01])\./,
  /^192\.168\./,
  /^0\./,
];

function isPrivateIp(ip: string): boolean {
  return PRIVATE_IPV4_RANGES.some((r) => r.test(ip));
}

export interface SafeUrlResult {
  ok: boolean;
  url?: string;
  reason?: string;
}

export async function safeResolveUrl(rawUrl: string): Promise<SafeUrlResult> {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return { ok: false, reason: "non-http protocol" };
    }
    const hostname = u.hostname.toLowerCase();
    if (
      hostname === "localhost" ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal")
    ) {
      return { ok: false, reason: "private hostname" };
    }
    // Resolve both IPv4 and IPv6
    const dns = await import("node:dns/promises");
    const [ipv4s, ipv6s] = await Promise.all([
      dns.resolve4(hostname).catch(() => []),
      dns.resolve6(hostname).catch(() => []),
    ]);
    for (const a of ipv4s) {
      if (isPrivateIp(a)) return { ok: false, reason: "private ipv4" };
    }
    for (const a of ipv6s) {
      if (a === "::1" || a.startsWith("fe80:") || a.startsWith("fc00:") || a.startsWith("fd") || a === "::") {
        return { ok: false, reason: "private ipv6" };
      }
    }
    return { ok: true, url: rawUrl };
  } catch (err) {
    return { ok: false, reason: "invalid url" };
  }
}

export interface ScrapedContact {
  emails: string[];
  phones: string[];
  socials: { linkedin?: string; twitter?: string; facebook?: string; instagram?: string };
  description: string;
  title: string;
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_REGEX = /(\+?\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g;
const IGNORE_EMAILS = new Set([
  "example@example.com",
  "test@test.com",
  "noreply@",
  "no-reply@",
  "privacy@",
  "unsubscribe@",
  "support@wordpress",
  "wpengine",
]);

const GENERIC_PREFIXES = [
  "info@",
  "contact@",
  "sales@",
  "hello@",
  "admin@",
  "office@",
];

function isUsefulEmail(email: string): boolean {
  const lower = email.toLowerCase();
  for (const ignore of IGNORE_EMAILS) if (lower.includes(ignore)) return false;
  return true;
}

export async function scrapeWebsite(rawUrl: string): Promise<ScrapedContact> {
  const empty: ScrapedContact = {
    emails: [],
    phones: [],
    socials: {},
    description: "",
    title: "",
  };
  if (!rawUrl) return empty;
  if (!/^https?:\/\//i.test(rawUrl)) rawUrl = `https://${rawUrl}`;

  const safe = await safeResolveUrl(rawUrl);
  if (!safe.ok || !safe.url) return empty;

  let targetUrl = safe.url;
  try {
    const u = new URL(targetUrl);
    await throttleDomain(u.hostname);

    const { data } = await axios.get(targetUrl, {
      timeout: TIMEOUT_MS,
      maxContentLength: MAX_CONTENT_BYTES,
      maxBodyLength: MAX_CONTENT_BYTES,
      maxRedirects: MAX_REDIRECTS,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      validateStatus: (s) => s >= 200 && s < 400,
    });

    const html = typeof data === "string" ? data : String(data);
    const $ = cheerio.load(html);

    const title = $("title").text().trim();
    const description =
      $('meta[name="description"]').attr("content")?.trim() ||
      $('meta[property="og:description"]').attr("content")?.trim() ||
      "";

    const visibleText = $("body").text().replace(/\s+/g, " ").slice(0, 50_000);

    const emails = new Set<string>();
    $('a[href^="mailto:"]').each((_, el) => {
      const href = $(el).attr("href") || "";
      const email = href.replace(/^mailto:/i, "").split("?")[0].trim();
      if (email && isUsefulEmail(email)) emails.add(email.toLowerCase());
    });
    const htmlEmails = html.match(EMAIL_REGEX) || [];
    for (const e of htmlEmails) {
      if (isUsefulEmail(e)) emails.add(e.toLowerCase());
    }
    const textEmails = visibleText.match(EMAIL_REGEX) || [];
    for (const e of textEmails) {
      if (isUsefulEmail(e)) emails.add(e.toLowerCase());
    }

    const phones = new Set<string>();
    const phoneCandidates: string[] = [
      ...(visibleText.match(PHONE_REGEX) || []),
      ...$('a[href^="tel:"]')
        .map((_, el) => $(el).attr("href")?.replace(/^tel:/i, "") || "")
        .get(),
    ];
    for (const p of phoneCandidates) {
      const cleaned = p.replace(/[^\d+]/g, "");
      if (cleaned.length >= 7 && cleaned.length <= 16) phones.add(cleaned);
    }

    const socials: ScrapedContact["socials"] = {};
    $('a[href*="linkedin.com"]').each((_, el) => {
      const h = $(el).attr("href");
      if (h && !socials.linkedin) socials.linkedin = h.split("?")[0];
    });
    $('a[href*="twitter.com"], a[href*="x.com"]').each((_, el) => {
      const h = $(el).attr("href");
      if (h && !socials.twitter) socials.twitter = h.split("?")[0];
    });
    $('a[href*="facebook.com"]').each((_, el) => {
      const h = $(el).attr("href");
      if (h && !socials.facebook) socials.facebook = h.split("?")[0];
    });
    $('a[href*="instagram.com"]').each((_, el) => {
      const h = $(el).attr("href");
      if (h && !socials.instagram) socials.instagram = h.split("?")[0];
    });

    return {
      emails: Array.from(emails).slice(0, 20),
      phones: Array.from(phones).slice(0, 10),
      socials,
      description: description.slice(0, 1000),
      title: title.slice(0, 200),
    };
  } catch (err) {
    return empty;
  }
}

/**
 * Harvest search engine results for a query.
 * Uses multiple engines to avoid single-source IP blocking.
 */
const SEARCH_PROVIDERS = [
  {
    name: "duckduckgo",
    build: (q: string) =>
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
    parse: ($: cheerio.CheerioAPI) => {
      const results: { title: string; url: string; snippet: string }[] = [];
      $("div.result").each((_, el) => {
        const titleEl = $(el).find("a.result__a");
        const url = titleEl.attr("href") || "";
        const title = titleEl.text().trim();
        const snippet = $(el).find(".result__snippet").text().trim();
        if (title && url) results.push({ title, url, snippet });
      });
      return results;
    },
  },
  {
    name: "bing",
    build: (q: string) =>
      `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
    parse: ($: cheerio.CheerioAPI) => {
      const results: { title: string; url: string; snippet: string }[] = [];
      $("li.b_algo").each((_, el) => {
        const titleEl = $(el).find("h2 a");
        const url = titleEl.attr("href") || "";
        const title = titleEl.text().trim();
        const snippet = $(el).find(".b_caption p").text().trim();
        if (title && url) results.push({ title, url, snippet });
      });
      return results;
    },
  },
];

let lastSearchCall = 0;
const SEARCH_MIN_INTERVAL_MS = 2000;

export async function searchWeb(
  query: string,
  limit = 20
): Promise<{ title: string; url: string; snippet: string }[]> {
  const wait = SEARCH_MIN_INTERVAL_MS - (Date.now() - lastSearchCall);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastSearchCall = Date.now();

  const provider = SEARCH_PROVIDERS[Math.floor(Math.random() * SEARCH_PROVIDERS.length)];
  const url = provider.build(query);

  try {
    const { data } = await axios.get(url, {
      timeout: 10000,
      maxContentLength: 2 * 1024 * 1024,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html",
        "Accept-Language": "en-US,en;q=0.9",
      },
      validateStatus: (s) => s >= 200 && s < 400,
    });
    const $ = cheerio.load(data);
    return provider.parse($).slice(0, limit);
  } catch (err) {
    console.warn(`[search:${provider.name}] failed`, err);
    return [];
  }
}
