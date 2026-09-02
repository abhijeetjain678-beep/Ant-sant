/**
 * Open-source SMTP delivery for cold email.
 *
 * Backend: any standard SMTP server (Postal, Stalwart, Haraka, Mailu,
 * WildDuck, Mailtrain, or self-hosted Postfix). Configured via env.
 *
 * In dev mode, simulates sends and logs to a JSON file.
 *
 * License: nodemailer (MIT), imapflow (MIT), mailparser (MIT)
 */

import nodemailer, { Transporter } from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface EmailPayload {
  to: string;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  subject: string;
  body: string;
  htmlBody?: string;
  leadId?: string;
  campaignId?: string;
  trackingBaseUrl?: string;
  customHeaders?: Record<string, string>;
  unsubscribeUrl?: string;
  listUnsubscribe?: string;
}

export interface SendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  trackingId: string;
  sentAt: string;
  simulated: boolean;
  smtpHost?: string;
}

let transporter: Transporter | null = null;
let transporterConfig: { host: string; port: number } | null = null;

function getTransporter(): Transporter | null {
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  if (transporter && transporterConfig?.host === host) return transporter;
  transporter = nodemailer.createTransport({
    host,
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" }
      : undefined,
    pool: true,
    maxConnections: 10,
    rateDelta: 1000,
    rateLimit: 100,
    tls: { rejectUnauthorized: process.env.SMTP_TLS_REJECT !== "false" },
  });
  transporterConfig = { host, port: parseInt(process.env.SMTP_PORT || "587", 10) };
  return transporter;
}

export function isEmailLive(): boolean {
  return !!process.env.SMTP_HOST;
}

export function generateTrackingId(): string {
  return crypto.randomBytes(12).toString("hex");
}

/**
 * Inject open-tracking pixel + link-tracking redirects into HTML.
 * Also adds List-Unsubscribe header (RFC 8058) for Gmail compliance.
 */
export function instrumentEmail(
  html: string,
  trackingId: string,
  trackingBaseUrl: string,
  unsubscribeUrl?: string
): string {
  const pixelUrl = `${trackingBaseUrl}/api/track/open?tid=${trackingId}`;
  const pixelTag = `<img src="${pixelUrl}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />`;
  let instrumented = html.replace(/<\/body>/i, `${pixelTag}</body>`);
  if (!instrumented.includes(pixelTag)) instrumented += pixelTag;

  // Link tracking
  instrumented = instrumented.replace(
    /<a\s+([^>]*?)href=["']([^"']+)["']([^>]*)>/gi,
    (match, pre, href, post) => {
      if (
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("#") ||
        href.startsWith(trackingBaseUrl)
      )
        return match;
      const clickUrl = `${trackingBaseUrl}/api/track/click?tid=${trackingId}&url=${encodeURIComponent(href)}`;
      return `<a ${pre}href="${clickUrl}"${post}>`;
    }
  );

  // Footer with unsubscribe link
  if (unsubscribeUrl) {
    const footer = `<br><br><hr><p style="font-size:11px;color:#999;text-align:center">You received this because you're a business contact. <a href="${unsubscribeUrl}">Unsubscribe</a></p>`;
    instrumented = instrumented.replace(/<\/body>/i, `${footer}</body>`) || instrumented + footer;
  }

  return instrumented;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export async function sendEmail(payload: EmailPayload): Promise<SendResult> {
  const trackingId = generateTrackingId();
  const sentAt = new Date().toISOString();
  const trackingBaseUrl =
    payload.trackingBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";
  const unsubscribeUrl = payload.unsubscribeUrl || `${trackingBaseUrl}/unsubscribe?email=${encodeURIComponent(payload.to)}`;

  let html = payload.htmlBody || "";
  if (html) {
    html = instrumentEmail(html, trackingId, trackingBaseUrl, unsubscribeUrl);
  }
  const text = payload.body || htmlToText(html);

  const t = getTransporter();
  if (t) {
    try {
      const info = await t.sendMail({
        from: `"${payload.fromName}" <${payload.fromEmail}>`,
        to: payload.to,
        replyTo: payload.replyTo || payload.fromEmail,
        subject: payload.subject,
        text,
        html: html || undefined,
        headers: {
          "X-LeadForge-Tracking": trackingId,
          "List-Unsubscribe": `<${unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          ...(payload.leadId ? { "X-LeadForge-Lead": payload.leadId } : {}),
          ...(payload.campaignId ? { "X-LeadForge-Campaign": payload.campaignId } : {}),
          ...(payload.customHeaders || {}),
        },
      });
      // Log send for analytics
      logSend({ trackingId, to: payload.to, from: payload.fromEmail, subject: payload.subject, sentAt, status: "sent" });
      return {
        ok: true,
        messageId: info.messageId,
        trackingId,
        sentAt,
        simulated: false,
        smtpHost: transporterConfig?.host,
      };
    } catch (err: any) {
      logSend({ trackingId, to: payload.to, from: payload.fromEmail, subject: payload.subject, sentAt, status: "failed", error: err.message });
      return { ok: false, error: err.message, trackingId, sentAt, simulated: false, smtpHost: transporterConfig?.host };
    }
  }

  // Simulated send (dev) - log to JSON file
  logSend({ trackingId, to: payload.to, from: payload.fromEmail, subject: payload.subject, sentAt, status: "simulated" });
  return {
    ok: true,
    messageId: `simulated-${trackingId}@leadforge.local`,
    trackingId,
    sentAt,
    simulated: true,
  };
}

export async function sendBulk(
  payloads: EmailPayload[],
  opts: { batchSize?: number; delayMs?: number; perHour?: number } = {}
): Promise<SendResult[]> {
  const batchSize = opts.batchSize || 10;
  const delayMs = opts.delayMs || 300;
  const results: SendResult[] = [];
  for (let i = 0; i < payloads.length; i += batchSize) {
    const batch = payloads.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch.map((p) => sendEmail(p)));
    results.push(...batchResults);
    if (i + batchSize < payloads.length) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return results;
}

// ============ IMAP reply detection ============
export interface DetectedReply {
  messageId: string;
  from: string;
  subject: string;
  body: string;
  date: string;
  inReplyTo?: string;
  references?: string[];
}

export async function fetchReplies(opts: {
  sinceHours?: number;
  fromEmail?: string;
  maxResults?: number;
} = {}): Promise<DetectedReply[]> {
  const host = process.env.IMAP_HOST;
  const user = process.env.IMAP_USER;
  const pass = process.env.IMAP_PASS;
  if (!host || !user || !pass) return [];

  const client = new ImapFlow({
    host,
    port: parseInt(process.env.IMAP_PORT || "993", 10),
    secure: true,
    auth: { user, pass },
    logger: false,
  });

  const replies: DetectedReply[] = [];
  const since = new Date(Date.now() - (opts.sinceHours || 24) * 60 * 60 * 1000);

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = await client.search({ since });
      const max = opts.maxResults || 100;
      for (const uid of (uids || []).slice(-max)) {
        const msg = await client.fetchOne(String(uid), { source: true, envelope: true, headers: ["message-id", "in-reply-to", "references"] });
        if (!msg || !msg.source) continue;
        const parsed = await simpleParser(msg.source as Buffer);
        const inReplyTo = parsed.inReplyTo || "";
        if (!inReplyTo) continue;
        const fromAddr = parsed.from?.value?.[0]?.address || "";
        if (opts.fromEmail && fromAddr.toLowerCase() === opts.fromEmail.toLowerCase()) continue;
        replies.push({
          messageId: parsed.messageId || "",
          from: fromAddr,
          subject: parsed.subject || "",
          body: parsed.text || "",
          date: parsed.date?.toISOString() || new Date().toISOString(),
          inReplyTo,
          references: Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [],
        });
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (err) {
    console.warn("[email] reply fetch failed", err);
  }
  return replies;
}

// ============ Send log (for analytics) ============
const SEND_LOG = path.join(process.cwd(), ".data", "send-log.json");

function logSend(entry: any) {
  try {
    const dir = path.dirname(SEND_LOG);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    let log: any[] = [];
    if (fs.existsSync(SEND_LOG)) {
      try { log = JSON.parse(fs.readFileSync(SEND_LOG, "utf-8")); } catch {}
    }
    log.push(entry);
    if (log.length > 10000) log = log.slice(-5000);
    fs.writeFileSync(SEND_LOG, JSON.stringify(log, null, 2));
  } catch {}
}
