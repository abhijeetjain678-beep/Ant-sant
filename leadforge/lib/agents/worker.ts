/**
 * Autonomous revenue agent.
 *
 * Runs as a long-lived background process (started by `npm run worker`).
 * Continuously:
 *
 *  1. Pulls jobs from a queue (in-memory for MVP, Redis for prod)
 *  2. Discovers leads from OSM + web search
 *  3. Deep-enriches each via Playwright + multi-OSINT
 *  4. Scores & ranks
 *  5. For paying customers: launches auto-outreach campaigns
 *  6. Tracks opens, clicks, replies
 *  7. Auto-follows up after 3 days if no reply
 *  8. Notifies on hot leads (replied, clicked multiple times)
 *
 * This is the difference between a tool and a revenue-generating business.
 * The tool waits for the user. The agent hunts 24/7.
 */

import { discoverLeads } from "../engines/discovery";
import { multiOSINTEnrich } from "../engines/osintEnricher";
import { sendEmail, sendBulk, fetchReplies, isEmailLive } from "../engines/emailDelivery";
import { renderTemplate, simulateSend, TEMPLATES } from "../engines/outreach";
import { sweepCryptoInvoices, startCryptoSweeper, stopCryptoSweeper } from "../payments";
import { startSalesAgent, stopSalesAgent, getAgentStats } from "./salesAgent";
import { downloadBlocklists } from "../engines/validator";
import { track } from "../analytics";
import { log, instrument } from "../logger";
import {
  findUserByApiKey,
  getUserLeads,
  getUserCampaigns,
  getUserSearchCount,
  updateLead,
  updateCampaign,
  saveLeads,
  logSearch,
  addCredits,
  useCredit,
  getAllUsers,
  updateUser,
  getPlanLimits,
  SavedLead,
  User,
  genId,
} from "../db/store";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".data");
const QUEUE_PATH = path.join(DATA_DIR, "agent-queue.json");
const ACTIVITY_PATH = path.join(DATA_DIR, "agent-activity.json");

interface QueueJob {
  id: string;
  type: "discover" | "enrich" | "outreach" | "followup" | "inbound-scan";
  userId?: string;
  payload: any;
  scheduledAt: string;
  attempts: number;
  maxAttempts: number;
  status: "pending" | "running" | "done" | "failed";
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

interface Activity {
  id: string;
  type: string;
  userId?: string;
  message: string;
  metadata?: Record<string, any>;
  timestamp: string;
}

interface QueueState {
  jobs: QueueJob[];
  activity: Activity[];
  stats: {
    leadsDiscovered: number;
    leadsEnriched: number;
    emailsSent: number;
    repliesDetected: number;
    hotLeadsFlagged: number;
    revenueCents: number;
    lastRunAt?: string;
    runsCompleted: number;
  };
}

function ensureDataDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

function readState(): QueueState {
  ensureDataDir();
  if (!existsSync(QUEUE_PATH)) {
    return {
      jobs: [],
      activity: [],
      stats: {
        leadsDiscovered: 0,
        leadsEnriched: 0,
        emailsSent: 0,
        repliesDetected: 0,
        hotLeadsFlagged: 0,
        revenueCents: 0,
        runsCompleted: 0,
      },
    };
  }
  try {
    return JSON.parse(readFileSync(QUEUE_PATH, "utf-8"));
  } catch {
    return {
      jobs: [],
      activity: [],
      stats: {
        leadsDiscovered: 0,
        leadsEnriched: 0,
        emailsSent: 0,
        repliesDetected: 0,
        hotLeadsFlagged: 0,
        revenueCents: 0,
        runsCompleted: 0,
      },
    };
  }
}

function writeState(s: QueueState) {
  ensureDataDir();
  writeFileSync(QUEUE_PATH, JSON.stringify(s, null, 2));
}

export function enqueueJob(input: Omit<QueueJob, "id" | "createdAt" | "attempts" | "status" | "scheduledAt"> & { scheduledAt?: string }): QueueJob {
  const state = readState();
  const job: QueueJob = {
    ...input,
    id: genId("job_"),
    createdAt: new Date().toISOString(),
    attempts: 0,
    status: "pending",
    scheduledAt: input.scheduledAt || new Date().toISOString(),
  };
  state.jobs.push(job);
  if (state.jobs.length > 5000) state.jobs = state.jobs.slice(-2500);
  writeState(state);
  logActivity(state, { type: input.type, userId: input.userId, message: `Job enqueued: ${input.type}` });
  return job;
}

export function logActivity(state: QueueState, ev: Omit<Activity, "id" | "timestamp">) {
  const a: Activity = {
    ...ev,
    id: genId("act_"),
    timestamp: new Date().toISOString(),
  };
  state.activity.push(a);
  if (state.activity.length > 1000) state.activity = state.activity.slice(-500);
}

export function getAgentState() {
  return readState();
}

export function getAgentActivity(limit = 50) {
  return readState().activity.slice(-limit).reverse();
}

async function runDiscoverJob(job: QueueJob): Promise<void> {
  const { category, city, limit = 50, save = true } = job.payload;
  console.log(`[agent] discover: ${category} in ${city} (limit ${limit})`);

  const result = await discoverLeads({ category, city, limit, enrich: false });
  const state = readState();
  state.stats.leadsDiscovered += result.leads.length;
  logActivity(state, {
    type: "discover",
    userId: job.userId,
    message: `Discovered ${result.leads.length} ${category} in ${city} (${result.stats.elapsedMs}ms)`,
    metadata: { category, city, count: result.leads.length, sources: result.stats.byLevel },
  });

  if (save && job.userId) {
    const saved = saveLeads(job.userId, result.leads);
    logSearch(job.userId, category, category, city, saved.length);
    logActivity(state, {
      type: "save",
      userId: job.userId,
      message: `Saved ${saved.length} new leads for user`,
      metadata: { count: saved.length },
    });
  }
  state.stats.runsCompleted++;
  state.stats.lastRunAt = new Date().toISOString();
  writeState(state);
}

async function runEnrichJob(job: QueueJob): Promise<void> {
  const { leadId } = job.payload;
  console.log(`[agent] enrich: lead ${leadId}`);

  if (!job.userId) throw new Error("userId required for enrich job");
  const leads = getUserLeads(job.userId);
  const lead = leads.find((l: SavedLead) => l.id === leadId);
  if (!lead) throw new Error("Lead not found");

  if (!lead.website) {
    console.log(`[agent] enrich: lead has no website, skipping`);
    return;
  }

  const profile = await multiOSINTEnrich({
    businessName: lead.name,
    website: lead.website,
    city: lead.city,
  });

  const state = readState();
  state.stats.leadsEnriched++;

  // Merge OSINT findings into lead
  const updates: any = {};
  if (profile.primaryEmail && !lead.email) {
    updates.email = profile.primaryEmail;
  }
  if (profile.phones[0] && !lead.phone) {
    updates.phone = profile.phones[0].value;
  }
  if (profile.socials.linkedin) updates.linkedin = profile.socials.linkedin;
  if (profile.socials.twitter) updates.twitter = profile.socials.twitter;
  if (profile.description && !lead.description) {
    updates.description = profile.description;
  }
  if (Object.keys(updates).length > 0) {
    updateLead(job.userId, leadId, updates);
  }

  logActivity(state, {
    type: "enrich",
    userId: job.userId,
    message: `Enriched ${lead.name}: ${profile.emails.length} emails, ${profile.phones.length} phones, ${profile.decisionMakers.length} decision makers`,
    metadata: { leadId, sources: profile.sources.map((s) => s.name) },
  });
  writeState(state);
}

async function runOutreachJob(job: QueueJob): Promise<void> {
  const { campaignId } = job.payload;
  if (!job.userId) throw new Error("userId required for outreach job");
  console.log(`[agent] outreach: campaign ${campaignId}`);

  const campaigns = getUserCampaigns(job.userId);
  const campaign = campaigns.find((c: any) => c.id === campaignId);
  if (!campaign) throw new Error("Campaign not found");

  const allLeads = getUserLeads(job.userId);
  const leads = allLeads.filter((l: SavedLead) => campaign.leadIds.includes(l.id) && l.email);
  if (leads.length === 0) {
    console.log(`[agent] outreach: no leads with email, skipping`);
    return;
  }

  const payloads = leads.map((lead: SavedLead) => {
    const rendered = renderTemplate(
      `${campaign.subject}\n${campaign.body}`,
      lead,
      { name: campaign.fromName }
    );
    return {
      to: lead.email,
      fromName: campaign.fromName,
      fromEmail: campaign.fromEmail,
      subject: rendered.subject,
      body: rendered.body,
      leadId: lead.id,
      campaignId: campaign.id,
    };
  });

  const results = await sendBulk(payloads, { batchSize: 5, delayMs: 300 });
  const sent = results.filter((r) => r.ok).length;
  const failed = results.length - sent;

  const state = readState();
  state.stats.emailsSent += sent;

  updateCampaign(job.userId, campaignId, {
    status: "sent",
    sentAt: new Date().toISOString(),
    sentCount: sent,
  });

  logActivity(state, {
    type: "outreach",
    userId: job.userId,
    message: `Sent ${sent} emails for campaign "${campaign.name}"${failed > 0 ? ` (${failed} failed)` : ""}`,
    metadata: { campaignId, sent, failed },
  });

  // Schedule a 3-day follow-up if no replies
  enqueueJob({
    type: "followup",
    userId: job.userId,
    payload: { campaignId, attempt: 1 },
    scheduledAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    maxAttempts: 1,
  });

  writeState(state);
}

async function runFollowupJob(job: QueueJob): Promise<void> {
  const { campaignId, attempt = 1 } = job.payload;
  if (!job.userId) return;
  if (attempt > 2) return; // max 2 follow-ups
  console.log(`[agent] followup attempt ${attempt} for campaign ${campaignId}`);

  const campaigns = getUserCampaigns(job.userId);
  const campaign = campaigns.find((c: any) => c.id === campaignId);
  if (!campaign) return;

  const allLeads = getUserLeads(job.userId);
  const leads = allLeads.filter((l: SavedLead) => campaign.leadIds.includes(l.id) && l.email);

  // Only follow up with non-repliers (status still "new" or "contacted" without reply)
  const followupLeads = leads.filter((l: SavedLead) => l.status === "new" || l.status === "contacted");
  if (followupLeads.length === 0) return;

  const followupSubject = `Re: ${campaign.subject}`;
  const followupBody = `Just bumping this up — wanted to make sure it didn't get lost.\n\n${campaign.body.split("\n").slice(0, 3).join("\n")}…\n\nWorth a quick reply?\n\n${campaign.fromName}`;

  const payloads = followupLeads.map((lead: SavedLead) => ({
    to: lead.email,
    fromName: campaign.fromName,
    fromEmail: campaign.fromEmail,
    subject: followupSubject,
    body: followupBody,
    leadId: lead.id,
    campaignId: campaign.id,
  }));

  const results = await sendBulk(payloads, { batchSize: 3, delayMs: 400 });
  const sent = results.filter((r) => r.ok).length;

  const state = readState();
  state.stats.emailsSent += sent;
  logActivity(state, {
    type: "followup",
    userId: job.userId,
    message: `Sent ${sent} follow-up emails (attempt ${attempt}) for "${campaign.name}"`,
    metadata: { campaignId, sent, attempt },
  });
  writeState(state);
}

async function runInboundScanJob(job: QueueJob): Promise<void> {
  console.log(`[agent] inbound reply scan`);
  const replies = await fetchReplies({ sinceHours: 24, maxResults: 100 });
  if (replies.length === 0) return;

  const state = readState();
  state.stats.repliesDetected += replies.length;

  // For each reply, find the matching lead and update status
  for (const reply of replies) {
    const allUsers = getAllUsers();
    for (const u of allUsers) {
      const leads = getUserLeads(u.id);
      const lead = leads.find((l: SavedLead) => l.email && reply.from.toLowerCase().includes(l.email.split("@")[0]?.toLowerCase() || ""));
      if (lead) {
        updateLead(u.id, lead.id, { status: "qualified", notes: (lead.notes || "") + `\n\n[Reply ${reply.date}] ${reply.body.slice(0, 500)}` });
        state.stats.hotLeadsFlagged++;
        logActivity(state, {
          type: "reply",
          userId: u.id,
          message: `🔥 Hot lead: ${lead.name} replied`,
          metadata: { leadId: lead.id, from: reply.from, subject: reply.subject },
        });
        break;
      }
    }
  }
  writeState(state);
}

async function processJob(job: QueueJob): Promise<void> {
  const state = readState();
  const idx = state.jobs.findIndex((j) => j.id === job.id);
  if (idx < 0) return;
  state.jobs[idx].status = "running";
  state.jobs[idx].startedAt = new Date().toISOString();
  state.jobs[idx].attempts++;
  writeState(state);

  try {
    switch (job.type) {
      case "discover":
        await runDiscoverJob(job);
        break;
      case "enrich":
        await runEnrichJob(job);
        break;
      case "outreach":
        await runOutreachJob(job);
        break;
      case "followup":
        await runFollowupJob(job);
        break;
      case "inbound-scan":
        await runInboundScanJob(job);
        break;
      default:
        throw new Error(`Unknown job type: ${job.type}`);
    }
    const finalState = readState();
    const i = finalState.jobs.findIndex((j) => j.id === job.id);
    if (i >= 0) {
      finalState.jobs[i].status = "done";
      finalState.jobs[i].completedAt = new Date().toISOString();
      writeState(finalState);
    }
  } catch (err: any) {
    const finalState = readState();
    const i = finalState.jobs.findIndex((j) => j.id === job.id);
    if (i >= 0) {
      if (finalState.jobs[i].attempts < finalState.jobs[i].maxAttempts) {
        // Re-queue with backoff
        finalState.jobs[i].status = "pending";
        finalState.jobs[i].scheduledAt = new Date(Date.now() + Math.pow(2, finalState.jobs[i].attempts) * 60_000).toISOString();
        finalState.jobs[i].error = err.message;
      } else {
        finalState.jobs[i].status = "failed";
        finalState.jobs[i].error = err.message;
        finalState.jobs[i].completedAt = new Date().toISOString();
      }
      writeState(finalState);
    }
    throw err;
  }
}

let workerInterval: NodeJS.Timeout | null = null;
let workerRunning = false;

export function startWorker() {
  if (workerRunning) return;
  workerRunning = true;
  console.log("[agent] worker started — full autonomous mode");
  track({ type: "track", distinctId: "system", event: "agent_started" });

  // Initialize all autonomous data sources on startup (non-blocking)
  (async () => {
    try {
      const { swept, errors } = await sweepCryptoInvoices();
      log.info("crypto sweep on boot", { swept, errors });
    } catch (err) {
      log.error("crypto sweep on boot failed", { error: (err as Error).message });
    }
    try {
      const lists = await downloadBlocklists();
      log.info("blocklists refreshed", { disposable: lists.disposable, freemail: lists.freemail });
    } catch (err) {
      log.error("blocklist refresh failed", { error: (err as Error).message });
    }
  })();

  // Start crypto invoice sweeper
  startCryptoSweeper();

  // Start the autonomous sales agent
  startSalesAgent();

  const tick = async () => {
    if (!workerRunning) return;
    try {
      const state = readState();
      const now = Date.now();
      const due = state.jobs.filter(
        (j) => j.status === "pending" && new Date(j.scheduledAt).getTime() <= now
      );
      // Process up to 3 jobs in parallel
      const batch = due.slice(0, 3);
      if (batch.length > 0) {
        log.info("worker tick", { jobs: batch.length, pending: state.jobs.filter((j) => j.status === "pending").length });
      }
      await Promise.all(
        batch.map((j) =>
          processJob(j).catch((err) => {
            log.error("job failed", { jobId: j.id, type: j.type, error: (err as Error).message });
          })
        )
      );
    } catch (err) {
      log.error("worker tick error", { error: (err as Error).message });
    }
  };
  workerInterval = setInterval(tick, 5000);
  // Schedule periodic inbound scans
  setInterval(() => {
    enqueueJob({ type: "inbound-scan", payload: {}, maxAttempts: 3 });
  }, 60 * 60 * 1000); // every hour
  // Run once immediately
  tick();
}

export function stopWorker() {
  workerRunning = false;
  if (workerInterval) {
    clearInterval(workerInterval);
    workerInterval = null;
  }
  stopCryptoSweeper();
  stopSalesAgent();
  track({ type: "track", distinctId: "system", event: "agent_stopped" });
  console.log("[agent] worker stopped");
}

// ============ Cron-style scheduled jobs ============
export function scheduleDailyDiscovery(userId: string, category: string, city: string, limit: number) {
  return enqueueJob({
    type: "discover",
    userId,
    payload: { category, city, limit, save: true },
    maxAttempts: 3,
  });
}
