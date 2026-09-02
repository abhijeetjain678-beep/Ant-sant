/**
 * In-memory data store (MVP).
 *
 * Persists to JSON file at .data/store.json so data survives restarts.
 * In production this is replaced by Postgres + Drizzle (same shape).
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { VerifiedLead, VerificationLevel } from "@/lib/engines/leadScorer";

export { OSM_CATEGORIES } from "@/lib/constants";
export type { OSMCategory } from "@/lib/constants";

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

export type Plan = "free" | "starter" | "growth" | "scale";
export type SubscriptionStatus = "active" | "trialing" | "canceled" | "past_due";

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  company?: string;
  plan: Plan;
  subscriptionStatus: SubscriptionStatus;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  credits: number; // pay-as-you-go lead credits
  createdAt: string;
  lastLoginAt?: string;
}

export interface SavedLead extends VerifiedLead {
  id: string;
  userId: string;
  listId?: string;
  notes?: string;
  status: "new" | "contacted" | "qualified" | "rejected" | "converted";
  savedAt: string;
}

export interface OutreachCampaign {
  id: string;
  userId: string;
  name: string;
  fromName: string;
  fromEmail: string;
  subject: string;
  body: string;
  leadIds: string[];
  status: "draft" | "scheduled" | "sending" | "sent" | "paused";
  sentCount: number;
  openCount: number;
  clickCount: number;
  replyCount: number;
  createdAt: string;
  sentAt?: string;
}

export interface ApiKey {
  id: string;
  userId: string;
  name: string;
  /** SHA-256 hash of the plaintext key. Plaintext is NEVER stored. */
  keyHash: string;
  /** Non-secret prefix shown in UI for identification ("lf_xxxxxxxx"). */
  prefix: string;
  lastUsedAt?: string;
  createdAt: string;
}

export interface SearchLog {
  id: string;
  userId: string;
  query: string;
  category: string;
  city: string;
  resultCount: number;
  createdAt: string;
}

export interface ReferralCode {
  id: string;
  userId: string;
  code: string;
  uses: number;
  totalEarnings: number; // cents
  createdAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  type: "subscription" | "credit_pack" | "api_access" | "white_label";
  amount: number; // cents
  currency: string;
  status: "pending" | "completed" | "refunded" | "failed";
  stripePaymentId?: string;
  description: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface RevenueEvent {
  id: string;
  type: "subscription_started" | "subscription_renewed" | "credit_pack_purchased" | "referral_payout" | "agent_converted";
  userId: string;
  amount: number; // cents
  currency: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface Store {
  users: User[];
  savedLeads: SavedLead[];
  campaigns: OutreachCampaign[];
  apiKeys: ApiKey[];
  searchLogs: SearchLog[];
  referralCodes: ReferralCode[];
  referredBy: { userId: string; referralCode: string; createdAt: string }[];
  transactions: Transaction[];
  revenue: RevenueEvent[];
  openEvents: { id: string; trackingId: string; leadId?: string; campaignId?: string; userAgent?: string; ip?: string; createdAt: string }[];
  clickEvents: { id: string; trackingId: string; url: string; leadId?: string; campaignId?: string; createdAt: string }[];
  replyEvents: { id: string; leadId?: string; campaignId?: string; fromEmail: string; subject: string; body: string; createdAt: string }[];
}

const EMPTY_STORE: Store = {
  users: [],
  savedLeads: [],
  campaigns: [],
  apiKeys: [],
  searchLogs: [],
  referralCodes: [],
  referredBy: [],
  transactions: [],
  revenue: [],
  openEvents: [],
  clickEvents: [],
  replyEvents: [],
};

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

let cache: Store | null = null;
let cacheTime = 0;
const CACHE_TTL_MS = 1000;

function read(): Store {
  if (cache && Date.now() - cacheTime < CACHE_TTL_MS) return cache;
  ensureDir();
  if (!fs.existsSync(STORE_PATH)) {
    cache = { ...EMPTY_STORE };
    cacheTime = Date.now();
    return cache;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    cache = {
      users: parsed.users || [],
      savedLeads: parsed.savedLeads || [],
      campaigns: parsed.campaigns || [],
      apiKeys: parsed.apiKeys || [],
      searchLogs: parsed.searchLogs || [],
      referralCodes: parsed.referralCodes || [],
      referredBy: parsed.referredBy || [],
      transactions: parsed.transactions || [],
      revenue: parsed.revenue || [],
      openEvents: parsed.openEvents || [],
      clickEvents: parsed.clickEvents || [],
      replyEvents: parsed.replyEvents || [],
    };
    cacheTime = Date.now();
    return cache;
  } catch {
    cache = { ...EMPTY_STORE };
    cacheTime = Date.now();
    return cache;
  }
}

/**
 * Atomic write: write to .tmp, fsync, then rename.
 * Prevents corruption if the process is killed mid-write.
 */
function write(store: Store) {
  ensureDir();
  const tmp = STORE_PATH + ".tmp." + process.pid + "." + Date.now();
  const data = JSON.stringify(store, null, 2);
  const fd = fs.openSync(tmp, "w");
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, STORE_PATH);
  cache = store;
  cacheTime = Date.now();
}

function mutate<T>(fn: (s: Store) => T): T {
  const s = read();
  const result = fn(s);
  write(s);
  return result;
}

export function genId(prefix = ""): string {
  return prefix + crypto.randomBytes(8).toString("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export function hashPasswordSync(password: string): string {
  return bcrypt.hashSync(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash || !password) return false;
  return bcrypt.compare(password, hash);
}

export function findUserByEmail(email: string): User | undefined {
  return read().users.find((u) => u.email.toLowerCase() === email.toLowerCase());
}

export function findUserById(id: string): User | undefined {
  return read().users.find((u) => u.id === id);
}

export function createUser(input: {
  email: string;
  password: string;
  name: string;
  company?: string;
}): User {
  return mutate((s) => {
    if (s.users.find((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
      throw new Error("Email already registered");
    }
    const trialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const user: User = {
      id: genId("u_"),
      email: input.email.toLowerCase(),
      passwordHash: hashPasswordSync(input.password),
      name: input.name,
      company: input.company,
      plan: "free",
      subscriptionStatus: "trialing",
      trialEndsAt: trialEnd,
      credits: 25,
      createdAt: new Date().toISOString(),
    };
    s.users.push(user);
    return user;
  });
}

export function updateUser(id: string, patch: Partial<User>): User | undefined {
  return mutate((s) => {
    const u = s.users.find((x) => x.id === id);
    if (!u) return undefined;
    Object.assign(u, patch);
    return u;
  });
}

export function saveLeads(
  userId: string,
  leads: VerifiedLead[],
  listId?: string
): SavedLead[] {
  return mutate((s) => {
    const saved: SavedLead[] = [];
    for (const l of leads) {
      const id = genId("l_");
      const savedLead: SavedLead = {
        ...l,
        id,
        userId,
        listId,
        status: "new",
        savedAt: new Date().toISOString(),
      };
      s.savedLeads.push(savedLead);
      saved.push(savedLead);
    }
    return saved;
  });
}

export function getUserLeads(
  userId: string,
  opts?: { status?: SavedLead["status"]; q?: string; limit?: number }
): SavedLead[] {
  let leads = read().savedLeads.filter((l) => l.userId === userId);
  if (opts?.status) leads = leads.filter((l) => l.status === opts.status);
  if (opts?.q) {
    const q = opts.q.toLowerCase();
    leads = leads.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.city.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q)
    );
  }
  leads.sort((a, b) => +new Date(b.savedAt) - +new Date(a.savedAt));
  if (opts?.limit) leads = leads.slice(0, opts.limit);
  return leads;
}

export function updateLead(
  userId: string,
  leadId: string,
  patch: Partial<SavedLead>
): SavedLead | undefined {
  return mutate((s) => {
    const l = s.savedLeads.find((x) => x.id === leadId && x.userId === userId);
    if (!l) return undefined;
    Object.assign(l, patch);
    return l;
  });
}

export function deleteLead(userId: string, leadId: string): boolean {
  return mutate((s) => {
    const i = s.savedLeads.findIndex((x) => x.id === leadId && x.userId === userId);
    if (i < 0) return false;
    s.savedLeads.splice(i, 1);
    return true;
  });
}

export function createCampaign(
  userId: string,
  input: Omit<OutreachCampaign, "id" | "userId" | "sentCount" | "openCount" | "clickCount" | "replyCount" | "createdAt" | "status">
): OutreachCampaign {
  return mutate((s) => {
    const c: OutreachCampaign = {
      ...input,
      id: genId("c_"),
      userId,
      status: "draft",
      sentCount: 0,
      openCount: 0,
      clickCount: 0,
      replyCount: 0,
      createdAt: new Date().toISOString(),
    };
    s.campaigns.push(c);
    return c;
  });
}

export function getUserCampaigns(userId: string): OutreachCampaign[] {
  return read()
    .campaigns.filter((c) => c.userId === userId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
}

export function updateCampaign(
  userId: string,
  campaignId: string,
  patch: Partial<OutreachCampaign>
): OutreachCampaign | undefined {
  return mutate((s) => {
    const c = s.campaigns.find((x) => x.id === campaignId && x.userId === userId);
    if (!c) return undefined;
    Object.assign(c, patch);
    return c;
  });
}

export function createApiKey(
  userId: string,
  name: string
): ApiKey {
  const random = crypto.randomBytes(32).toString("base64url");
  const plaintextKey = `lf_${random}`;
  const keyHash = crypto.createHash("sha256").update(plaintextKey).digest("hex");
  return mutate((s) => {
    const apiKey: ApiKey = {
      id: genId("k_"),
      userId,
      name,
      keyHash,
      prefix: plaintextKey.slice(0, 11),
      createdAt: new Date().toISOString(),
    };
    s.apiKeys.push(apiKey);
    return { ...apiKey, _plaintextKey: plaintextKey } as ApiKey & { _plaintextKey: string };
  });
}

export function getUserApiKeys(userId: string): ApiKey[] {
  return read().apiKeys.filter((k) => k.userId === userId);
}

export function deleteApiKey(userId: string, keyId: string): boolean {
  return mutate((s) => {
    const i = s.apiKeys.findIndex((k) => k.id === keyId && k.userId === userId);
    if (i < 0) return false;
    s.apiKeys.splice(i, 1);
    return true;
  });
}

/**
 * Look up a user by their plaintext API key.
 * Compares SHA-256 hashes — the plaintext key is never stored on disk.
 */
export function findUserByApiKey(plaintextKey: string): User | undefined {
  if (!plaintextKey || !plaintextKey.startsWith("lf_")) return undefined;
  const keyHash = crypto.createHash("sha256").update(plaintextKey).digest("hex");
  const apiKey = read().apiKeys.find((k) => k.keyHash === keyHash);
  if (!apiKey) return undefined;
  // Update lastUsed — don't rewrite the whole store for a timestamp update
  // We'll do this lazily in the next mutate
  const now = new Date().toISOString();
  if (apiKey.lastUsedAt === undefined) {
    // Only update once per read cycle
    mutate((s) => {
      const k = s.apiKeys.find((x) => x.id === apiKey.id);
      if (k) k.lastUsedAt = now;
    });
  }
  return findUserById(apiKey.userId);
}

export function logSearch(
  userId: string,
  query: string,
  category: string,
  city: string,
  resultCount: number
): void {
  mutate((s) => {
    s.searchLogs.push({
      id: genId("s_"),
      userId,
      query,
      category,
      city,
      resultCount,
      createdAt: new Date().toISOString(),
    });
    if (s.searchLogs.length > 10_000) s.searchLogs = s.searchLogs.slice(-5_000);
  });
}

export function getUserSearchCount(userId: string, sinceISO?: string): number {
  const since = sinceISO ? +new Date(sinceISO) : 0;
  return read().searchLogs.filter(
    (l) => l.userId === userId && +new Date(l.createdAt) >= since
  ).length;
}

export function useCredit(userId: string, amount: number): boolean {
  return mutate((s) => {
    const u = s.users.find((x) => x.id === userId);
    if (!u) return false;
    if (u.plan !== "free" && u.subscriptionStatus === "active") return true; // unlimited
    if (u.credits < amount) return false;
    u.credits -= amount;
    return true;
  });
}

export function addCredits(userId: string, amount: number): void {
  mutate((s) => {
    const u = s.users.find((x) => x.id === userId);
    if (u) u.credits += amount;
  });
}

export interface PlanLimits {
  name: Plan;
  label: string;
  priceMonthly: number;
  leadsPerMonth: number;
  enrichmentIncluded: number;
  campaignsPerMonth: number;
  apiAccess: boolean;
  whiteLabel: boolean;
  description: string;
  features: string[];
  popular?: boolean;
}

export const PLANS: PlanLimits[] = [
  {
    name: "free",
    label: "Free Trial",
    priceMonthly: 0,
    leadsPerMonth: 25,
    enrichmentIncluded: 25,
    campaignsPerMonth: 1,
    apiAccess: false,
    whiteLabel: false,
    description: "Try LeadForge with 25 free lead credits for 14 days. No credit card required.",
    features: [
      "25 verified leads",
      "Basic OSM discovery",
      "CSV export",
      "Email support",
    ],
  },
  {
    name: "starter",
    label: "Starter",
    priceMonthly: 4900,
    leadsPerMonth: 1000,
    enrichmentIncluded: 1000,
    campaignsPerMonth: 10,
    apiAccess: false,
    whiteLabel: false,
    description: "For solo founders and freelancers starting outbound.",
    features: [
      "1,000 verified leads / month",
      "Website enrichment",
      "AI lead scoring",
      "CSV / CRM export",
      "Email outreach (500 sends)",
      "Priority support",
    ],
  },
  {
    name: "growth",
    label: "Growth",
    priceMonthly: 14900,
    leadsPerMonth: 5000,
    enrichmentIncluded: 5000,
    campaignsPerMonth: 50,
    apiAccess: true,
    whiteLabel: false,
    popular: true,
    description: "For growing sales teams and agencies.",
    features: [
      "5,000 verified leads / month",
      "All sources + AI enrichment",
      "Email outreach (5,000 sends)",
      "Open tracking + replies",
      "API access",
      "A/B test subject lines",
      "Team seats (up to 3)",
    ],
  },
  {
    name: "scale",
    label: "Scale",
    priceMonthly: 39900,
    leadsPerMonth: 25000,
    enrichmentIncluded: 25000,
    campaignsPerMonth: 999,
    apiAccess: true,
    whiteLabel: true,
    description: "For high-volume outbound operations.",
    features: [
      "25,000 verified leads / month",
      "Dedicated success manager",
      "Custom data sources",
      "White-label portal",
      "Unlimited team seats",
      "SLA + 99.9% uptime",
      "On-prem option",
    ],
  },
];

export function getPlanLimits(plan: Plan): PlanLimits {
  return PLANS.find((p) => p.name === plan) || PLANS[0];
}

export function isAdmin(user: User | null | undefined): boolean {
  if (!user) return false;
  const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase();
  return !!adminEmail && user.email.toLowerCase() === adminEmail;
}

export function getAllUsers(): User[] {
  return read().users;
}

export function getAllLeads(): SavedLead[] {
  return read().savedLeads;
}

export function getMetrics() {
  const s = read();
  const now = Date.now();
  const last7d = now - 7 * 24 * 60 * 60 * 1000;
  const last30d = now - 30 * 24 * 60 * 60 * 1000;

  return {
    totalUsers: s.users.length,
    payingUsers: s.users.filter(
      (u) => u.plan !== "free" && u.subscriptionStatus === "active"
    ).length,
    trialingUsers: s.users.filter((u) => u.subscriptionStatus === "trialing").length,
    totalLeads: s.savedLeads.length,
    searches7d: s.searchLogs.filter((l) => +new Date(l.createdAt) >= last7d).length,
    searches30d: s.searchLogs.filter((l) => +new Date(l.createdAt) >= last30d).length,
    campaignsTotal: s.campaigns.length,
    mrr: s.users
      .filter((u) => u.plan !== "free" && u.subscriptionStatus === "active")
      .reduce((sum, u) => {
        const plan = PLANS.find((p) => p.name === u.plan);
        return sum + (plan?.priceMonthly || 0);
      }, 0),
  };
}

// ============ REFERRAL / AFFILIATE ============
export function getOrCreateReferralCode(userId: string): ReferralCode {
  return mutate((s) => {
    let code = s.referralCodes.find((c) => c.userId === userId);
    if (!code) {
      const user = s.users.find((u) => u.id === userId);
      const base = (user?.name || "user")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "")
        .slice(0, 8);
      const suffix = crypto.randomBytes(2).toString("hex");
      code = {
        id: genId("ref_"),
        userId,
        code: `${base}${suffix}`,
        uses: 0,
        totalEarnings: 0,
        createdAt: new Date().toISOString(),
      };
      s.referralCodes.push(code);
    }
    return code;
  });
}

export function getReferralByCode(code: string): ReferralCode | undefined {
  return read().referralCodes.find((c) => c.code === code);
}

export function recordReferredUser(userId: string, code: string): void {
  mutate((s) => {
    if (s.referredBy.find((r) => r.userId === userId)) return;
    s.referredBy.push({ userId, referralCode: code, createdAt: new Date().toISOString() });
    const ref = s.referralCodes.find((c) => c.code === code);
    if (ref) ref.uses++;
  });
}

export function payReferralEarnings(code: string, amount: number): void {
  mutate((s) => {
    const ref = s.referralCodes.find((c) => c.code === code);
    if (ref) ref.totalEarnings += amount;
  });
}

export function getUserReferralInfo(userId: string) {
  const code = getOrCreateReferralCode(userId);
  return code;
}

// ============ TRANSACTIONS & REVENUE ============
export function recordTransaction(t: Omit<Transaction, "id" | "createdAt">): Transaction {
  return mutate((s) => {
    const tr: Transaction = {
      ...t,
      id: genId("tx_"),
      createdAt: new Date().toISOString(),
    };
    s.transactions.push(tr);
    return tr;
  });
}

export function recordRevenue(ev: Omit<RevenueEvent, "id" | "createdAt">): RevenueEvent {
  return mutate((s) => {
    const e: RevenueEvent = {
      ...ev,
      id: genId("rev_"),
      createdAt: new Date().toISOString(),
    };
    s.revenue.push(e);
    return e;
  });
}

export function getUserTransactions(userId: string, limit = 50): Transaction[] {
  return read()
    .transactions.filter((t) => t.userId === userId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, limit);
}

export function getRevenueMetrics() {
  const s = read();
  const now = Date.now();
  const last30d = now - 30 * 24 * 60 * 60 * 1000;

  const recent = s.revenue.filter((r) => +new Date(r.createdAt) >= last30d);
  const total30d = recent.reduce((sum, r) => sum + r.amount, 0);
  const all = s.revenue.reduce((sum, r) => sum + r.amount, 0);

  const byType: Record<string, number> = {};
  for (const r of recent) {
    byType[r.type] = (byType[r.type] || 0) + r.amount;
  }

  // Affiliate payouts owed
  const referrals = s.referralCodes.map((c) => ({ code: c.code, uses: c.uses, earnings: c.totalEarnings }));

  return {
    revenue30d: total30d,
    revenueAllTime: all,
    byType30d: byType,
    transactions30d: s.transactions.filter((t) => +new Date(t.createdAt) >= last30d && t.status === "completed").length,
    referrals,
    totalLeadsGenerated: s.savedLeads.length,
    emailsSent: s.openEvents.length > 0 ? Math.max(s.openEvents.length, 1) : 0,
    opens: s.openEvents.length,
    clicks: s.clickEvents.length,
    replies: s.replyEvents.length,
  };
}

// ============ EMAIL EVENT TRACKING ============
export function recordOpen(t: { trackingId: string; leadId?: string; campaignId?: string; userAgent?: string; ip?: string }) {
  return mutate((s) => {
    s.openEvents.push({ ...t, id: genId("o_"), createdAt: new Date().toISOString() });
    if (s.openEvents.length > 50000) s.openEvents = s.openEvents.slice(-25000);
  });
}

export function recordClick(t: { trackingId: string; url: string; leadId?: string; campaignId?: string }) {
  return mutate((s) => {
    s.clickEvents.push({ ...t, id: genId("c_"), createdAt: new Date().toISOString() });
    if (s.clickEvents.length > 50000) s.clickEvents = s.clickEvents.slice(-25000);
  });
}

export function recordReply(t: { leadId?: string; campaignId?: string; fromEmail: string; subject: string; body: string }) {
  return mutate((s) => {
    s.replyEvents.push({ ...t, id: genId("r_"), createdAt: new Date().toISOString() });
  });
}

export function getOpenCount(trackingId?: string): number {
  const events = read().openEvents;
  if (trackingId) return events.filter((e) => e.trackingId === trackingId).length;
  return events.length;
}

export function getClickCount(trackingId?: string): number {
  const events = read().clickEvents;
  if (trackingId) return events.filter((e) => e.trackingId === trackingId).length;
  return events.length;
}

export function getReplyCount(): number {
  return read().replyEvents.length;
}
