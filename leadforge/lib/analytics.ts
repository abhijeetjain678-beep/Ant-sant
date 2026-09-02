/**
 * Self-hosted product analytics engine.
 *
 * Drop-in replacement for Google Analytics / PostHog. Captures:
 *   - Page views
 *   - Custom events (with properties + user ID)
 *   - Funnels (signup → activation → paid)
 *   - Retention (D1, D7, D30 cohorts)
 *
 * All data stays on disk (.data/events.jsonl). No third-party service.
 *
 * Compatible with PostHog SDK on the wire — drop posthog-js in later
 * and point it at /api/track.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DATA_DIR = path.join(process.cwd(), ".data");
const EVENTS_PATH = path.join(DATA_DIR, "events.jsonl");
const VISITORS_PATH = path.join(DATA_DIR, "visitors.json");

export interface AnalyticsEvent {
  id: string;
  type: "pageview" | "identify" | "track" | "alias";
  distinctId: string; // user/visitor ID
  event?: string; // event name (for "track")
  properties?: Record<string, any>;
  timestamp: string;
  ip?: string;
  userAgent?: string;
  url?: string;
  referrer?: string;
}

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function track(event: Omit<AnalyticsEvent, "id" | "timestamp">): void {
  ensureDir();
  const e: AnalyticsEvent = {
    ...event,
    id: crypto.randomBytes(8).toString("hex"),
    timestamp: new Date().toISOString(),
  };
  fs.appendFileSync(EVENTS_PATH, JSON.stringify(e) + "\n", "utf-8");
}

export function getEvents(opts: {
  since?: Date;
  event?: string;
  distinctId?: string;
  type?: AnalyticsEvent["type"];
  limit?: number;
} = {}): AnalyticsEvent[] {
  if (!fs.existsSync(EVENTS_PATH)) return [];
  const lines = fs.readFileSync(EVENTS_PATH, "utf-8").split("\n").filter(Boolean);
  const events: AnalyticsEvent[] = [];
  for (const line of lines) {
    try {
      const e = JSON.parse(line) as AnalyticsEvent;
      if (opts.since && new Date(e.timestamp) < opts.since) continue;
      if (opts.event && e.event !== opts.event) continue;
      if (opts.distinctId && e.distinctId !== opts.distinctId) continue;
      if (opts.type && e.type !== opts.type) continue;
      events.push(e);
    } catch {}
  }
  if (opts.limit) {
    const start = Math.max(0, events.length - opts.limit);
    return events.slice(start);
  }
  return events;
}

export interface FunnelStep {
  name: string;
  event: string;
}

export interface FunnelResult {
  steps: { name: string; event: string; count: number; conversion: number }[];
  totalEntered: number;
  overallConversion: number;
}

export function funnel(steps: FunnelStep[], since?: Date): FunnelResult {
  const events = getEvents({ since });
  const out: { name: string; event: string; count: number; conversion: number }[] = [];
  let entered = 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (i === 0) {
      entered = events.filter((e) => e.event === step.event).length;
      out.push({ name: step.name, event: step.event, count: entered, conversion: 1.0 });
    } else {
      const prevEvent = steps[i - 1].event;
      const currentEvent = step.event;
      // For each user who did the previous event, check if they did the current event AFTER
      const prevUsers = new Map<string, string>();
      for (const e of events) {
        if (e.event === prevEvent) {
          if (!prevUsers.has(e.distinctId)) prevUsers.set(e.distinctId, e.timestamp);
        }
      }
      let converted = 0;
      for (const [uid, prevTs] of prevUsers) {
        const didNext = events.find(
          (e) => e.distinctId === uid && e.event === currentEvent && new Date(e.timestamp) >= new Date(prevTs)
        );
        if (didNext) converted++;
      }
      out.push({
        name: step.name,
        event: currentEvent,
        count: converted,
        conversion: prevUsers.size > 0 ? converted / prevUsers.size : 0,
      });
    }
  }
  return {
    steps: out,
    totalEntered: entered,
    overallConversion: entered > 0 ? out[out.length - 1].count / entered : 0,
  };
}

export interface CohortRetention {
  cohort: string; // e.g. "2026-08-01"
  size: number;
  retained: { d1: number; d3: number; d7: number; d14: number; d30: number };
}

export function retention(startEvent: string, returnEvent: string, days: number[] = [1, 3, 7, 14, 30]): CohortRetention[] {
  const events = getEvents();
  // Group users by signup day
  const cohorts = new Map<string, Set<string>>();
  const allCohortUsers = new Map<string, { signupAt: string; userId: string }[]>();

  for (const e of events) {
    if (e.event !== startEvent) continue;
    const day = e.timestamp.slice(0, 10);
    if (!cohorts.has(day)) cohorts.set(day, new Set());
    cohorts.get(day)!.add(e.distinctId);
  }

  const out: CohortRetention[] = [];
  for (const [day, users] of cohorts) {
    const userIdList = Array.from(users);
    const ret = days.reduce((acc, d) => ({ ...acc, [`d${d}` as any]: 0 }), {} as any);
    for (const uid of userIdList) {
      const signupEvent = events.find((e) => e.distinctId === uid && e.event === startEvent);
      if (!signupEvent) continue;
      const signupAt = new Date(signupEvent.timestamp);
      for (const d of days) {
        const cutoff = new Date(signupAt.getTime() + d * 24 * 60 * 60 * 1000);
        const retained = events.find(
          (e) => e.distinctId === uid && e.event === returnEvent && new Date(e.timestamp) >= cutoff && new Date(e.timestamp) < new Date(cutoff.getTime() + 24 * 60 * 60 * 1000)
        );
        if (retained) (ret as any)[`d${d}`]++;
      }
    }
    out.push({ cohort: day, size: userIdList.length, retained: ret });
  }

  return out.sort((a, b) => a.cohort.localeCompare(b.cohort));
}

export function analyticsMetrics(sinceDays = 30) {
  const since = new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000);
  const events = getEvents({ since });
  const pageviews = events.filter((e) => e.type === "pageview").length;
  const uniqueVisitors = new Set(events.filter((e) => e.type === "pageview").map((e) => e.distinctId)).size;
  const signups = events.filter((e) => e.event === "user_signed_up").length;
  const upgrades = events.filter((e) => e.event === "subscription_started").length;

  const topEvents = events.reduce((acc, e) => {
    if (!e.event) return acc;
    acc[e.event] = (acc[e.event] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const topEventsList = Object.entries(topEvents)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([event, count]) => ({ event, count }));

  return { pageviews, uniqueVisitors, signups, upgrades, topEvents: topEventsList, totalEvents: events.length };
}
