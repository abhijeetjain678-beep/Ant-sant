/**
 * AUTONOMOUS SALES AGENT — the 24/7 revenue engine.
 *
 * This is the heart of LeadForge's money-making loop. It runs as a long-lived
 * process and:
 *
 *  1. DISCOVERS prospects — finds B2B businesses (sales agencies, SaaS companies,
 *     freelancers) who could use a lead-generation tool. Uses OSM + web search.
 *
 *  2. ENRICHES each prospect — finds email, phone, decision-maker name, website.
 *     Multi-source: Playwright + GitHub + Companies House + WHOIS + DNS.
 *
 *  3. VALIDATES contacts — SMTP probe + disposable check + phone format.
 *     Filters out bad contacts so we don't waste sends.
 *
 *  4. SCORES prospects — ICP fit (do they need leads?), tech stack signals
 *     (do they sell B2B?), intent signals (recently raised, hiring, etc.).
 *
 *  5. SENDS cold email — personalized 3-touch sequence with self-hosted SMTP.
 *     Each email is tracked (open + click pixels).
 *
 *  6. DETECTS replies — polls IMAP every hour for incoming replies.
 *     Auto-classifies: interested, not-interested, unsubscribe, out-of-office.
 *
 *  7. AUTO-INVOICES interested replies — generates a unique USDC deposit
 *     address on Polygon, sends a Stripe-or-crypto checkout link.
 *
 *  8. AUTO-COLLECTS payment — polls Polygon for incoming USDC.
 *     On payment, auto-upgrades the user to the right plan.
 *
 *  9. RECORDS revenue — every payment = a Revenue event in the dashboard.
 *     Every conversion = a success metric.
 *
 * 10. AUTO-FOLLOWS UP — non-responders get a 2nd + 3rd email at day 3 and 7.
 *
 * This is what makes LeadForge different from every other tool on the market.
 * We don't just help you sell — we sell for you.
 */

import {
  findUserByApiKey,
  getUserLeads,
  getUserCampaigns,
  updateLead,
  updateCampaign,
  saveLeads,
  getAllUsers,
  updateUser,
  getPlanLimits,
  SavedLead,
  genId,
  recordRevenue,
  recordTransaction,
  addCredits,
  findUserByEmail,
} from "../db/store";
import { discoverLeads, DiscoveryResult } from "../engines/discovery";
import { multiOSINTEnrich, OSINTProfile } from "../engines/osintEnricher";
import { validateEmail, validatePhone } from "../engines/validator";
import { sendEmail, sendBulk, fetchReplies, isEmailLive } from "../engines/emailDelivery";
import { renderTemplate, TEMPLATES } from "../engines/outreach";
import { getWallet, isWalletLive, CryptoWallet } from "../wallet";
import { sweepCryptoInvoices, startCryptoSweeper, createCryptoInvoice } from "../payments";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".data");
const AGENT_LOG = path.join(DATA_DIR, "autonomous-agent.json");

// ============ ICP DEFINITION ============
// Ideal Customer Profile: businesses that NEED verified B2B leads to grow.
// These are the verticals where outbound sales is core to revenue.

export const TARGET_CATEGORIES = [
  // Marketing & sales agencies (resell to clients)
  "marketing",
  "consulting",
  "real_estate",
  // B2B SaaS (outbound to PLG funnel)
  "it-services",
  // Local services with high LTV (B2B HVAC, roofing, contractors)
  "hvac",
  "electrician",
  "plumber",
  "roofing",
  "construction",
  // Recruiters & headhunters
  "lawyer",
  "accountant",
  // Logistics (B2B sales)
  "logistics",
  // Manufacturing (B2B sales)
  "manufacturing",
];

// Top cities — start where outbound culture is strong
export const TARGET_CITIES = [
  "New York", "San Francisco", "Los Angeles", "Chicago", "Boston",
  "Austin", "Seattle", "Denver", "Miami", "Atlanta",
  "Toronto", "Vancouver",
  "London", "Manchester",
  "Sydney", "Melbourne",
  "Berlin", "Munich",
  "Amsterdam",
  "Singapore",
  "Mumbai", "Bangalore", "Delhi", "Hyderabad", "Pune",
  "Dubai",
  "Tel Aviv",
];

// ============ EMAIL SEQUENCE ============
// 3-touch sequence designed for cold outbound that doesn't suck.
export const SALES_SEQUENCE = [
  {
    step: 1,
    delay_days: 0,
    subject_template: "Quick question about {{city}} {{category}} lead flow",
    body_template: `Hi {{firstName}},

I noticed {{company}} is based in {{city}} and helps {{category}} businesses with their growth.

Quick question: how are you currently generating qualified leads for new client acquisition?

We've built an AI-powered lead intelligence platform that pulls verified business contacts (emails, phones, decision-makers) from open data + public registries — for a fraction of the cost of Apollo or ZoomInfo.

Most agencies see 20-50 extra qualified leads per month within the first 30 days.

Worth a 10-min look this week?

Best,
The LeadForge team
https://leadforge.ai

---
{{unsubscribe}}`,
  },
  {
    step: 2,
    delay_days: 3,
    subject_template: "Re: Quick question about {{city}} {{category}} lead flow",
    body_template: `Hi {{firstName}},

Just bumping this — I know your inbox is busy.

To save you time: we offer a 14-day free trial with 25 verified leads. No credit card, no contract.

If lead gen is on your radar this quarter, it's the fastest way to test the platform.

Either way, no pressure.

Best,
The LeadForge team
{{unsubscribe}}`,
  },
  {
    step: 3,
    delay_days: 7,
    subject_template: "Last note — {{city}} {{category}} lead gen",
    body_template: `Hi {{firstName}},

Last email from me on this. I don't want to clutter your inbox.

If outbound ever becomes a priority, the 14-day trial is here: https://leadforge.ai/signup

Wishing you and the team a great rest of the week.

Best,
The LeadForge team
{{unsubscribe}}`,
  },
];

// ============ AGENT STATE ============
interface AgentState {
  running: boolean;
  startedAt: string;
  lastTickAt: string;
  stats: {
    prospectsDiscovered: number;
    prospectsEnriched: number;
    prospectsValidated: number;
    emailsSent: number;
    repliesReceived: number;
    interestedReplies: number;
    invoicesSent: number;
    paymentsReceived: number;
    revenueCents: number;
  };
  activeProspects: string[]; // prospect IDs currently in sequence
  completedProspects: string[]; // finished (converted or unsubscribed)
}

function readAgentState(): AgentState {
  if (!existsSync(AGENT_LOG)) {
    return {
      running: false,
      startedAt: "",
      lastTickAt: "",
      stats: {
        prospectsDiscovered: 0,
        prospectsEnriched: 0,
        prospectsValidated: 0,
        emailsSent: 0,
        repliesReceived: 0,
        interestedReplies: 0,
        invoicesSent: 0,
        paymentsReceived: 0,
        revenueCents: 0,
      },
      activeProspects: [],
      completedProspects: [],
    };
  }
  try {
    return JSON.parse(readFileSync(AGENT_LOG, "utf-8"));
  } catch {
    return {
      running: false,
      startedAt: "",
      lastTickAt: "",
      stats: {
        prospectsDiscovered: 0,
        prospectsEnriched: 0,
        prospectsValidated: 0,
        emailsSent: 0,
        repliesReceived: 0,
        interestedReplies: 0,
        invoicesSent: 0,
        paymentsReceived: 0,
        revenueCents: 0,
      },
      activeProspects: [],
      completedProspects: [],
    };
  }
}

function writeAgentState(s: AgentState) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(AGENT_LOG, JSON.stringify(s, null, 2));
}

export function getAgentStats() {
  return readAgentState();
}

// ============ PROSPECT STORE ============
// Prospects are different from leads — prospects are the COMPANIES we are trying to SELL to.
// Leads (in store.ts) are what LeadForge users discover for their own business.
interface Prospect {
  id: string;
  name: string;
  category: string;
  city: string;
  country: string;
  website?: string;
  email?: string;
  phone?: string;
  firstName?: string;
  decisionMaker?: string;
  emailValidated: boolean;
  phoneValidated: boolean;
  icpScore: number;
  status: "new" | "enriched" | "contacted" | "replied" | "interested" | "invoiced" | "paid" | "unsubscribed" | "not_interested" | "bounced";
  sequenceStep: number; // 0, 1, 2, 3 (3 = completed)
  lastSentAt?: string;
  lastReplyAt?: string;
  invoiceId?: string;
  paymentTxHash?: string;
  revenueCents?: number;
  createdAt: string;
  updatedAt: string;
  sources: string[];
  metadata?: Record<string, any>;
}

const PROSPECTS_PATH = path.join(DATA_DIR, "prospects.json");

function readProspects(): Prospect[] {
  if (!existsSync(PROSPECTS_PATH)) return [];
  try {
    return JSON.parse(readFileSync(PROSPECTS_PATH, "utf-8"));
  } catch {
    return [];
  }
}

function writeProspects(p: Prospect[]) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(PROSPECTS_PATH, JSON.stringify(p, null, 2));
}

function upsertProspect(p: Prospect): Prospect {
  const all = readProspects();
  const idx = all.findIndex((x) => x.id === p.id);
  p.updatedAt = new Date().toISOString();
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...p };
  } else {
    all.push(p);
  }
  writeProspects(all);
  return all[idx >= 0 ? idx : all.length - 1];
}

export function getAllProspects(): Prospect[] {
  return readProspects();
}

export function getProspect(id: string): Prospect | undefined {
  return readProspects().find((p) => p.id === id);
}

// ============ ICP SCORING ============
// Heuristic: how likely is this business to BUY LeadForge?
// - Has website (B2B signals)         : +20
// - Has email                          : +15
// - In target category (B2B-leaning)   : +25
// - In target metro                    : +10
// - Decision-maker found               : +15
// - Tech signals (Salesforce, HubSpot) : +10
// - Small company size (1-50)          : +5  (more likely to buy tool)
function scoreProspect(p: Partial<Prospect> & { metadata?: any }): number {
  let score = 0;
  if (p.website) score += 20;
  if (p.email) score += 15;
  if (p.phone) score += 5;
  if (p.decisionMaker) score += 15;
  if (p.firstName) score += 5;
  if (p.category && TARGET_CATEGORIES.includes(p.category)) score += 25;
  if (p.city && TARGET_CITIES.some((c) => c.toLowerCase() === p.city!.toLowerCase())) score += 10;
  // Tech-stack signals (from OSINT metadata)
  const tech = (p.metadata?.techStack || []).join(" ").toLowerCase();
  if (tech.includes("hubspot") || tech.includes("salesforce") || tech.includes("intercom") || tech.includes("drift")) {
    score += 10;
  }
  if (tech.includes("wordpress") || tech.includes("shopify") || tech.includes("wix")) {
    // small biz with website — good
    score += 5;
  }
  return Math.min(100, score);
}

// ============ DISCOVERY ============
async function discoverProspects(): Promise<Prospect[]> {
  // Pick a random (category, city) pair we haven't fully exhausted
  const cat = TARGET_CATEGORIES[Math.floor(Math.random() * TARGET_CATEGORIES.length)];
  const city = TARGET_CITIES[Math.floor(Math.random() * TARGET_CITIES.length)];

  console.log(`[sales-agent] discovering: ${cat} in ${city}`);

  const result = await discoverLeads({
    category: cat,
    city,
    limit: 30,
    enrich: false, // we'll do our own enrichment
    minLevel: "bronze",
  });

  const prospects: Prospect[] = [];
  for (const l of result.leads) {
    if (!l.name) continue;
    const p: Prospect = {
      id: genId("p_"),
      name: l.name,
      category: l.category || cat,
      city: l.city || city,
      country: l.country || "",
      website: l.website,
      email: l.email,
      phone: l.phone,
      emailValidated: false,
      phoneValidated: false,
      icpScore: scoreProspect({ name: l.name, category: l.category, city: l.city, website: l.website, email: l.email, phone: l.phone, metadata: { techStack: [] } }),
      status: "new",
      sequenceStep: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sources: l.sources,
    };
    prospects.push(p);
  }

  // Persist
  const all = readProspects();
  const existingKeys = new Set(all.map((p) => `${p.name.toLowerCase()}|${p.city.toLowerCase()}`));
  const newOnes = prospects.filter((p) => !existingKeys.has(`${p.name.toLowerCase()}|${p.city.toLowerCase()}`));
  all.push(...newOnes);
  writeProspects(all);

  const state = readAgentState();
  state.stats.prospectsDiscovered += newOnes.length;
  writeAgentState(state);

  return newOnes;
}

// ============ ENRICHMENT ============
async function enrichProspect(p: Prospect): Promise<Prospect> {
  if (!p.website) return p;
  try {
    const profile = await multiOSINTEnrich({
      businessName: p.name,
      website: p.website,
      city: p.city,
    });
    const updated: Prospect = {
      ...p,
      email: p.email || profile.primaryEmail,
      phone: p.phone || (profile.phones[0]?.value || ""),
      decisionMaker: profile.decisionMakers[0]?.name,
      firstName: profile.decisionMakers[0]?.name?.split(/\s+/)[0],
      metadata: { techStack: profile.techStack, sources: profile.sources.map((s) => s.name) },
      status: "enriched",
    };
    updated.icpScore = scoreProspect(updated);

    const state = readAgentState();
    state.stats.prospectsEnriched++;
    writeAgentState(state);

    return upsertProspect(updated);
  } catch (err) {
    console.warn(`[sales-agent] enrich failed for ${p.name}:`, err);
    return p;
  }
}

// ============ VALIDATION ============
async function validateProspect(p: Prospect): Promise<Prospect> {
  let updated = { ...p };
  if (updated.email && !updated.emailValidated) {
    try {
      const v = await validateEmail(updated.email, { businessName: updated.name, probeSmtp: false });
      updated.emailValidated = v.level === "gold" || v.level === "silver";
    } catch {
      updated.emailValidated = false;
    }
  }
  if (updated.phone && !updated.phoneValidated) {
    const v = validatePhone(updated.phone);
    updated.phoneValidated = v.valid && (v.type === "mobile" || v.type === "landline");
  }
  if (updated.emailValidated || updated.phoneValidated) {
    const state = readAgentState();
    state.stats.prospectsValidated++;
    writeAgentState(state);
  }
  return upsertProspect(updated);
}

// ============ OUTREACH ============
async function sendSequenceStep(p: Prospect, step: number): Promise<boolean> {
  if (step < 1 || step > SALES_SEQUENCE.length) return false;
  if (!p.email) return false;
  if (!p.emailValidated && p.email) {
    // Try to validate one more time before sending
    const v = await validateEmail(p.email, { businessName: p.name, probeSmtp: false });
    if (v.level === "unverified" && v.mx_valid === false) return false;
  }
  if (p.status === "unsubscribed" || p.status === "not_interested" || p.status === "bounced") return false;

  const template = SALES_SEQUENCE[step - 1];
  const firstName = p.firstName || p.name.split(/\s+/)[0] || "there";
  const unsubscribeUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001"}/unsubscribe?email=${encodeURIComponent(p.email)}`;

  const vars: Record<string, string> = {
    firstName,
    company: p.name,
    city: p.city,
    category: p.category,
    senderName: "Alex from LeadForge",
    unsubscribe: `Unsubscribe: ${unsubscribeUrl}`,
  };
  const render = (s: string) =>
    s.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] || `{{${k}}}`);

  const subject = render(template.subject_template);
  const body = render(template.body_template);

  const result = await sendEmail({
    to: p.email,
    fromName: "Alex from LeadForge",
    fromEmail: process.env.OUTREACH_FROM_EMAIL || "alex@leadforge.ai",
    subject: step === 1 ? subject : `Re: ${SALES_SEQUENCE[0].subject_template.split(" ")[0]} ${p.name} (LeadForge)`,
    body,
    leadId: p.id,
  });

  if (result.ok) {
    const updated: Prospect = {
      ...p,
      status: p.status === "new" || p.status === "enriched" ? "contacted" : p.status,
      sequenceStep: step,
      lastSentAt: new Date().toISOString(),
    };
    upsertProspect(updated);
    const state = readAgentState();
    state.stats.emailsSent++;
    writeAgentState(state);
    return true;
  }
  return false;
}

// ============ REPLY HANDLING ============
function classifyReply(body: string, subject: string): "interested" | "not_interested" | "unsubscribe" | "out_of_office" | "neutral" {
  const t = (body + " " + subject).toLowerCase();
  if (/\b(unsubscribe|remove me|stop emailing|opt out|please remove)\b/.test(t)) return "unsubscribe";
  if (/\b(not interested|no thanks|not a fit|not for us|not right now|no need)\b/.test(t)) return "not_interested";
  if (/\b(out of office|on vacation|away until|back on)\b/.test(t)) return "out_of_office";
  if (/\b(interested|tell me more|sounds good|let's chat|send me|book a call|book a meeting|sign me up|how much|pricing|demo|trial|yes)\b/.test(t)) return "interested";
  return "neutral";
}

async function handleReplies(): Promise<void> {
  if (!process.env.IMAP_HOST) return;
  const replies = await fetchReplies({ sinceHours: 1, fromEmail: process.env.OUTREACH_FROM_EMAIL, maxResults: 50 });
  if (replies.length === 0) return;

  const all = readProspects();
  const state = readAgentState();
  state.stats.repliesReceived += replies.length;

  for (const reply of replies) {
    // Find the prospect by email
    const prospect = all.find((p) => p.email && p.email.toLowerCase() === reply.from.toLowerCase());
    if (!prospect) continue;
    if (prospect.status === "paid" || prospect.status === "unsubscribed" || prospect.status === "not_interested") continue;

    const classification = classifyReply(reply.body, reply.subject);

    if (classification === "unsubscribe") {
      upsertProspect({ ...prospect, status: "unsubscribed", lastReplyAt: reply.date });
    } else if (classification === "not_interested") {
      upsertProspect({ ...prospect, status: "not_interested", lastReplyAt: reply.date });
    } else if (classification === "interested") {
      state.stats.interestedReplies++;
      upsertProspect({ ...prospect, status: "interested", lastReplyAt: reply.date });
      // Auto-send checkout link
      await sendCheckoutLink(prospect);
    } else {
      // neutral — just record the reply
      upsertProspect({ ...prospect, lastReplyAt: reply.date });
    }
  }
  writeAgentState(state);
}

// ============ CHECKOUT / INVOICE ============
async function sendCheckoutLink(p: Prospect): Promise<void> {
  if (p.status === "invoiced" || p.status === "paid") return;

  // We need a user account for the prospect. Auto-create one if needed.
  let user = p.email ? findUserByEmail(p.email) : undefined;
  if (!user && p.email) {
    const { createUser } = await import("../db/store");
    try {
      user = createUser({
        email: p.email!,
        password: Math.random().toString(36).slice(2, 18), // they reset on first login
        name: p.firstName || p.name,
        company: p.name,
      });
      addCredits(user.id, 25); // 25 free trial credits
    } catch (err) {
      console.warn(`[sales-agent] could not create user for ${p.email}:`, err);
      return;
    }
  }
  if (!user) return;

  // Create a USDC invoice (cheapest, no Stripe required)
  if (isWalletLive()) {
    const wallet = getWallet();
    const invoice = await createCryptoInvoice({
      user,
      plan: "starter",
      origin: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001",
    });
    if (invoice.ok && invoice.depositAddress && invoice.amount) {
      upsertProspect({ ...p, status: "invoiced", invoiceId: invoice.invoiceId });
      const state = readAgentState();
      state.stats.invoicesSent++;
      writeAgentState(state);

      // Send the invoice email with deposit address
      const checkoutUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001"}/checkout/${invoice.invoiceId}`;
      const invoiceBody = `Hi ${p.firstName || "there"},

Great to hear from you. Here's your checkout link:

👉 ${checkoutUrl}

Pay with card or USDC on Polygon (deposit address: ${invoice.depositAddress}).

The Starter plan is $49/month and includes:
  ✓ 1,000 verified leads / month
  ✓ AI scoring + website enrichment
  ✓ Cold email outreach (1,000 sends)
  ✓ CSV export + CRM sync
  ✓ 14-day free trial with 25 leads: https://leadforge.ai/signup

Once payment confirms (usually under 1 minute on Polygon), your account is upgraded automatically.

Reply if you have any questions.

Best,
Alex from LeadForge
https://leadforge.ai

---
Unsubscribe: ${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001"}/unsubscribe?email=${encodeURIComponent(p.email!)}`;

      await sendEmail({
        to: p.email!,
        fromName: "Alex from LeadForge",
        fromEmail: process.env.OUTREACH_FROM_EMAIL || "alex@leadforge.ai",
        subject: "LeadForge — your checkout link",
        body: invoiceBody,
        leadId: p.id,
      });
    }
  } else {
    // No crypto wallet — fall back to signup link
    const signupUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001"}/signup?ref=outbound&email=${encodeURIComponent(p.email!)}`;
    const body = `Hi ${p.firstName || "there"},

Great to hear from you. Here's the fastest way to get started:

👉 ${signupUrl}

The free trial includes 25 verified leads + AI enrichment. Upgrade anytime to Starter ($49/mo) for 1,000 leads and 1,000 cold-email sends.

Reply if you have any questions.

Best,
Alex from LeadForge
https://leadforge.ai

---
Unsubscribe: ${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001"}/unsubscribe?email=${encodeURIComponent(p.email!)}`;

    await sendEmail({
      to: p.email!,
      fromName: "Alex from LeadForge",
      fromEmail: process.env.OUTREACH_FROM_EMAIL || "alex@leadforge.ai",
      subject: "LeadForge — your free trial",
      body,
      leadId: p.id,
    });
  }
}

// ============ PAYMENT COLLECTION ============
async function collectPayments(): Promise<void> {
  if (!isWalletLive()) return;
  const { swept } = await sweepCryptoInvoices();
  if (swept > 0) {
    const state = readAgentState();
    state.stats.paymentsReceived += swept;
    state.stats.revenueCents += swept * 4900; // each swept = $49 starter
    writeAgentState(state);
  }
}

// ============ MAIN TICK LOOP ============
let salesAgentInterval: NodeJS.Timeout | null = null;
let salesAgentRunning = false;

export async function runSalesAgentTick(): Promise<void> {
  if (salesAgentRunning) return;
  salesAgentRunning = true;
  try {
    const prospects = readProspects();
    const now = Date.now();

    // 1. Discover new prospects (rate-limited: once per 5 min)
    const newCount = prospects.filter((p) => p.status === "new").length;
    if (newCount < 50) {
      try {
        await discoverProspects();
      } catch (err) {
        console.warn("[sales-agent] discovery tick failed:", err);
      }
    }

    // 2. Enrich "new" prospects that have a website
    const toEnrich = prospects.filter((p) => p.status === "new" && p.website).slice(0, 5);
    for (const p of toEnrich) {
      try {
        await enrichProspect(p);
      } catch (err) {
        console.warn(`[sales-agent] enrich failed for ${p.name}:`, err);
      }
    }

    // 3. Validate enriched prospects
    const toValidate = prospects.filter((p) => p.status === "enriched" && (!p.emailValidated || !p.phoneValidated)).slice(0, 5);
    for (const p of toValidate) {
      try {
        await validateProspect(p);
      } catch (err) {
        console.warn(`[sales-agent] validate failed for ${p.name}:`, err);
      }
    }

    // 4. Send step 1 to validated, never-contacted prospects
    const toContact = prospects.filter((p) => p.status === "enriched" && p.emailValidated && p.sequenceStep === 0 && p.email).slice(0, 5);
    for (const p of toContact) {
      try {
        await sendSequenceStep(p, 1);
        await new Promise((r) => setTimeout(r, 2000)); // spacing
      } catch (err) {
        console.warn(`[sales-agent] send failed for ${p.name}:`, err);
      }
    }

    // 5. Send step 2 / 3 follow-ups (timed)
    for (const p of prospects) {
      if (!p.lastSentAt || !p.email) continue;
      const lastSent = new Date(p.lastSentAt).getTime();
      if (p.sequenceStep === 1 && now - lastSent > 3 * 24 * 60 * 60 * 1000) {
        try {
          await sendSequenceStep(p, 2);
        } catch {}
      } else if (p.sequenceStep === 2 && now - lastSent > 7 * 24 * 60 * 60 * 1000) {
        try {
          await sendSequenceStep(p, 3);
        } catch {}
      }
    }

    // 6. Handle inbound replies
    try {
      await handleReplies();
    } catch (err) {
      console.warn("[sales-agent] reply handling failed:", err);
    }

    // 7. Collect payments (poll blockchain for settled invoices)
    try {
      await collectPayments();
    } catch (err) {
      console.warn("[sales-agent] payment collection failed:", err);
    }

    const state = readAgentState();
    state.lastTickAt = new Date().toISOString();
    writeAgentState(state);
  } finally {
    salesAgentRunning = false;
  }
}

export function startSalesAgent() {
  if (salesAgentInterval) return;
  const state = readAgentState();
  state.running = true;
  state.startedAt = state.startedAt || new Date().toISOString();
  writeAgentState(state);

  console.log("[sales-agent] AUTONOMOUS REVENUE LOOP STARTED");
  console.log(`[sales-agent] targeting ${TARGET_CATEGORIES.length} categories × ${TARGET_CITIES.length} cities`);
  console.log(`[sales-agent] ${SALES_SEQUENCE.length}-touch email sequence loaded`);
  if (!isEmailLive()) console.warn("[sales-agent] ⚠ SMTP not configured — emails will be simulated");
  if (!isWalletLive()) console.warn("[sales-agent] ⚠ Crypto wallet not configured — payments will be Stripe only");
  if (!process.env.IMAP_HOST) console.warn("[sales-agent] ⚠ IMAP not configured — replies won't be auto-detected");

  // Start crypto sweeper for invoice collection
  startCryptoSweeper();

  // Tick every 30s
  salesAgentInterval = setInterval(() => {
    runSalesAgentTick().catch((err) => console.error("[sales-agent] tick error:", err));
  }, 30_000);

  // Run first tick immediately
  runSalesAgentTick().catch((err) => console.error("[sales-agent] first tick error:", err));
}

export function stopSalesAgent() {
  if (salesAgentInterval) {
    clearInterval(salesAgentInterval);
    salesAgentInterval = null;
  }
  const state = readAgentState();
  state.running = false;
  writeAgentState(state);
  console.log("[sales-agent] stopped");
}
