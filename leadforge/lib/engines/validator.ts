/**
 * Open-source email + phone validation engine.
 *
 * Self-hosted alternative to ZeroBounce / NeverBounce / AbstractAPI.
 * Uses:
 *   - disposable-email-domains (CC0) blocklist
 *   - freemail provider list (MIT)
 *   - DNS MX/TXT/SPF/DMARC (mailauth, MIT)
 *   - SMTP RCPT TO probe (built-in net)
 *   - libphonenumber-js (MIT) for phone validation
 *
 * Returns a 0-100 confidence score + level (gold/silver/bronze/unverified).
 */

import { promises as dns } from "node:dns";
import net from "node:net";
import { parsePhoneNumber, isValidPhoneNumber } from "libphonenumber-js";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".data");
const DISPOSABLE_PATH = path.join(DATA_DIR, "disposable-domains.txt");
const FREEMAIL_PATH = path.join(DATA_DIR, "freemail-domains.txt");

// Built-in minimal blocklists (full lists are downloaded on first use)
const FALLBACK_DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "tempmail.com", "10minutemail.com",
  "throwaway.email", "yopmail.com", "temp-mail.org", "fakeinbox.com",
  "sharklasers.com", "maildrop.cc", "trashmail.com", "mailnesia.com",
  "dispostable.com", "mintemail.com", "spamgourmet.com", "spambox.us",
  "tempr.email", "tmpmail.org", "tmpmail.net", "discard.email",
  "mohmal.com", "tempinbox.com", "getnada.com", "emailondeck.com",
]);

const FALLBACK_FREEMAIL = new Set([
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "aol.com",
  "icloud.com", "protonmail.com", "proton.me", "mail.com", "gmx.com",
  "yandex.com", "yandex.ru", "zoho.com", "fastmail.com", "tutanota.com",
  "live.com", "msn.com", "me.com", "mac.com", "qq.com", "163.com",
  "126.com", "sina.com", "naver.com", "rediffmail.com", "inbox.com",
]);

const GENERIC_PREFIXES = new Set([
  "info", "contact", "sales", "hello", "admin", "office", "enquiries",
  "inquiries", "support", "help", "noreply", "no-reply", "mailer-daemon",
  "postmaster", "webmaster", "hostmaster", "list-manage", "unsubscribe",
  "privacy", "abuse", "billing", "team", "press", "media", "marketing",
  "careers", "jobs",
]);

let disposableCache: Set<string> | null = null;
let freemailCache: Set<string> | null = null;

function getDisposableDomains(): Set<string> {
  if (disposableCache) return disposableCache;
  // Try to load from disk; fall back to minimal list
  if (fs.existsSync(DISPOSABLE_PATH)) {
    try {
      disposableCache = new Set(fs.readFileSync(DISPOSABLE_PATH, "utf-8").split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean));
      return disposableCache;
    } catch {}
  }
  disposableCache = FALLBACK_DISPOSABLE;
  return disposableCache;
}

function getFreemailDomains(): Set<string> {
  if (freemailCache) return freemailCache;
  if (fs.existsSync(FREEMAIL_PATH)) {
    try {
      freemailCache = new Set(fs.readFileSync(FREEMAIL_PATH, "utf-8").split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean));
      return freemailCache;
    } catch {}
  }
  freemailCache = FALLBACK_FREEMAIL;
  return freemailCache;
}

export interface EmailValidation {
  email: string;
  format_valid: boolean;
  domain: string;
  local_part: string;
  is_disposable: boolean;
  is_freemail: boolean;
  is_role_account: boolean;
  is_personal_likely: boolean;
  mx_hosts: string[];
  mx_valid: boolean;
  spf_record: string;
  dmarc_record: string;
  smtp_check: { attempted: boolean; deliverable: boolean | null; reason?: string; elapsed_ms: number };
  catch_all: boolean | null;
  score: number;
  level: "gold" | "silver" | "bronze" | "unverified";
  reasons: string[];
}

export interface PhoneValidation {
  input: string;
  e164: string;
  national: string;
  international: string;
  country: string;
  country_code: string;
  type: "mobile" | "landline" | "voip" | "unknown";
  valid: boolean;
  score: number;
  level: "gold" | "silver" | "bronze" | "unverified";
  reasons: string[];
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function checkLocalPart(local: string, businessName: string): { role: boolean; personal: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const lower = local.toLowerCase();
  const role = GENERIC_PREFIXES.has(lower);
  if (role) reasons.push(`Role prefix: ${lower}@`);
  const isNameLike = /^[a-z]+[._-][a-z]+$/.test(lower) || /^[a-z]+[._-][a-z]+[._-][a-z]+$/.test(lower);
  const tokens = businessName.toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter((w) => w.length >= 3);
  const matchesBrand = tokens.some((w) => lower.includes(w));
  const personal = (isNameLike || matchesBrand) && !role;
  if (matchesBrand) reasons.push(`Matches brand name token`);
  if (isNameLike) reasons.push(`Name-like local part`);
  return { role, personal, reasons };
}

async function smtpProbe(email: string, mxHost: string, timeoutMs = 7000): Promise<{ deliverable: boolean | null; reason?: string; elapsed_ms: number }> {
  const start = Date.now();
  return new Promise((resolve) => {
    const sock = net.createConnection(25, mxHost);
    let step = 0;
    let buf = "";
    const timer = setTimeout(() => {
      sock.destroy();
      resolve({ deliverable: null, reason: "timeout", elapsed_ms: Date.now() - start });
    }, timeoutMs);

    const advance = (data: Buffer) => {
      buf += data.toString();
      const lines = buf.split("\r\n").filter(Boolean);
      const lastLine = lines[lines.length - 1] || "";
      if (step === 0 && lines.some((l) => l.startsWith("220"))) {
        sock.write("EHLO leadforge.ai\r\n"); step = 1; buf = "";
      } else if (step === 1 && lastLine.startsWith("250")) {
        sock.write("MAIL FROM:<verify@leadforge.ai>\r\n"); step = 2; buf = "";
      } else if (step === 2 && lastLine.startsWith("250")) {
        sock.write(`RCPT TO:<${email}>\r\n`); step = 3; buf = "";
      } else if (step === 3 && lines.length) {
        clearTimeout(timer);
        sock.write("QUIT\r\n");
        sock.end();
        const code = parseInt(lastLine.split(" ")[0] || "0", 10);
        const deliverable = code >= 200 && code < 300;
        resolve({
          deliverable,
          reason: deliverable ? undefined : `SMTP ${code}`,
          elapsed_ms: Date.now() - start,
        });
      } else if (lastLine.startsWith("421") || lastLine.startsWith("5")) {
        clearTimeout(timer);
        sock.end();
        resolve({ deliverable: null, reason: "server_error", elapsed_ms: Date.now() - start });
      }
    };

    sock.on("data", advance);
    sock.on("error", (err: any) => {
      clearTimeout(timer);
      resolve({ deliverable: null, reason: err.code || "conn_error", elapsed_ms: Date.now() - start });
    });
  });
}

export async function validateEmail(
  email: string,
  opts: { businessName?: string; probeSmtp?: boolean; checkCatchAll?: boolean } = {}
): Promise<EmailValidation> {
  const reasons: string[] = [];
  const lower = email.toLowerCase().trim();
  const [localPart, domain] = lower.split("@");

  const result: EmailValidation = {
    email: lower,
    format_valid: EMAIL_REGEX.test(lower),
    domain: domain || "",
    local_part: localPart || "",
    is_disposable: false,
    is_freemail: false,
    is_role_account: false,
    is_personal_likely: false,
    mx_hosts: [],
    mx_valid: false,
    spf_record: "",
    dmarc_record: "",
    smtp_check: { attempted: false, deliverable: null, elapsed_ms: 0 },
    catch_all: null,
    score: 0,
    level: "unverified",
    reasons: [],
  };

  if (!result.format_valid) {
    reasons.push("Invalid email format");
    return { ...result, score: 0, level: "unverified", reasons };
  }

  const disposable = getDisposableDomains();
  const freemail = getFreemailDomains();
  result.is_disposable = isDisposableDomain(domain, disposable);
  if (result.is_disposable) reasons.push("Disposable domain");

  result.is_freemail = freemail.has(domain);
  if (result.is_freemail) reasons.push("Free email provider");

  const lp = checkLocalPart(localPart, opts.businessName || "");
  result.is_role_account = lp.role;
  result.is_personal_likely = lp.personal;
  reasons.push(...lp.reasons);

  // DNS lookups in parallel
  const [mxRecords, txtRecords, dmarcRecords] = await Promise.all([
    dns.resolveMx(domain).catch(() => []),
    dns.resolveTxt(domain).catch(() => []),
    dns.resolveTxt(`_dmarc.${domain}`).catch(() => []),
  ]);

  result.mx_hosts = mxRecords.map((m: any) => m.exchange).sort((a: string, b: string) => a.length - b.length);
  result.mx_valid = mxRecords.length > 0;
  if (!result.mx_valid) reasons.push("No MX records");

  const spfTXT = txtRecords.flat().find((t: string) => t.startsWith("v=spf1"));
  if (spfTXT) result.spf_record = spfTXT;
  const dmarc = dmarcRecords.flat().find((t: string) => t.startsWith("v=DMARC1"));
  if (dmarc) result.dmarc_record = dmarc;
  if (!dmarc) reasons.push("Missing DMARC");

  // SMTP probe (optional, rate-limited in production)
  if (opts.probeSmtp && result.mx_valid) {
    const probe = await smtpProbe(lower, result.mx_hosts[0]);
    result.smtp_check = { attempted: true, ...probe };
    if (probe.deliverable === false) reasons.push("SMTP rejected");
    if (probe.deliverable === true) reasons.push("SMTP accepted");
  }

  // Catch-all detection (probe a random address)
  if (opts.checkCatchAll && result.mx_valid) {
    const randomLocal = `catchall-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const probe = await smtpProbe(`${randomLocal}@${domain}`, result.mx_hosts[0]);
    result.catch_all = probe.deliverable === true;
    if (result.catch_all) reasons.push("Catch-all domain (any address accepted)");
  }

  // Scoring
  let score = 0;
  if (result.format_valid) score += 10;
  if (result.mx_valid) score += 25;
  if (spfTXT) score += 5;
  if (dmarc) score += 5;
  if (!result.is_disposable) score += 20;
  if (!result.is_freemail) score += 10;
  if (result.is_personal_likely) score += 10;
  if (result.is_role_account) score -= 10;
  if (result.smtp_check.deliverable === true) score += 15;
  if (result.smtp_check.deliverable === false) score -= 30;
  if (result.catch_all === true) score -= 15;
  result.score = Math.max(0, Math.min(100, score));

  if (result.score >= 80) result.level = "gold";
  else if (result.score >= 55) result.level = "silver";
  else if (result.score >= 30) result.level = "bronze";

  result.reasons = reasons;
  return result;
}

function isDisposableDomain(domain: string, blocklist: Set<string>): boolean {
  const parts = domain.split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    if (blocklist.has(parts.slice(i).join("."))) return true;
  }
  return false;
}

// ============ PHONE VALIDATION ============
export function validatePhone(input: string): PhoneValidation {
  const reasons: string[] = [];
  const trimmed = input.trim();
  let valid = false;
  let e164 = "";
  let national = "";
  let international = "";
  let country = "";
  let countryCode = "";
  let type: PhoneValidation["type"] = "unknown";
  let score = 0;

  try {
    valid = isValidPhoneNumber(trimmed);
    if (valid) {
      const p = parsePhoneNumber(trimmed);
      e164 = p.number;
      national = p.formatNational();
      international = p.formatInternational();
      country = p.country || "";
      countryCode = `+${p.countryCallingCode}`;
      type = p.getType() === "MOBILE" ? "mobile" : p.getType() === "FIXED_LINE" ? "landline" : "unknown";
      score = type === "mobile" ? 90 : type === "landline" ? 70 : 50;
    } else {
      reasons.push("Invalid phone format");
    }
  } catch (err) {
    reasons.push("Could not parse phone");
  }

  // Length sanity
  const digits = trimmed.replace(/[^\d]/g, "");
  if (digits.length < 7 || digits.length > 15) {
    reasons.push("Phone length out of range");
    score = Math.max(0, score - 30);
    valid = false;
  }

  const level: PhoneValidation["level"] = score >= 80 ? "gold" : score >= 55 ? "silver" : score >= 30 ? "bronze" : "unverified";
  return { input: trimmed, e164, national, international, country, country_code: countryCode, type, valid, score, level, reasons };
}

// ============ Download full blocklists on first call ============
export async function downloadBlocklists(): Promise<{ disposable: number; freemail: number }> {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const results = { disposable: 0, freemail: 0 };
  try {
    // disposable-email-domains (CC0)
    const disp = await fetch("https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/master/disposable_email_blocklist.conf");
    if (disp.ok) {
      const text = await disp.text();
      fs.writeFileSync(DISPOSABLE_PATH, text);
      results.disposable = text.split("\n").filter(Boolean).length;
      disposableCache = new Set(text.split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean));
    }
  } catch (err) {
    console.warn("[validator] failed to download disposable list", err);
  }
  try {
    // freemail list
    const free = await fetch("https://raw.githubusercontent.com/willwhite/freemail/master/data/domain-list.txt");
    if (free.ok) {
      const text = await free.text();
      fs.writeFileSync(FREEMAIL_PATH, text);
      results.freemail = text.split("\n").filter(Boolean).length;
      freemailCache = new Set(text.split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean));
    }
  } catch (err) {
    console.warn("[validator] failed to download freemail list", err);
  }
  return results;
}
