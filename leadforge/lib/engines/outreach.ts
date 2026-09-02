/**
 * Outreach engine.
 *
 * Renders an email template with lead-specific variables,
 * validates against spam triggers, and produces a send payload.
 *
 * In dev, sends are simulated and stored locally. In production,
 * a SMTP transport (Resend / SendGrid / SES) would be wired in.
 */

import { SavedLead } from "@/lib/db/store";

export interface OutreachTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  body: string;
}

export const TEMPLATES: OutreachTemplate[] = [
  {
    id: "tpl_intro",
    name: "Cold intro — problem aware",
    category: "generic",
    subject: "{{city}} {{category}} — quick question",
    body: `Hi {{firstName}},

I noticed {{company}} is based in {{city}} and I work with several {{category}} businesses in the area.

We're helping teams like yours find verified B2B leads and book 3-5 extra meetings per month through OSINT + AI-driven outreach.

Would you be open to a 10-min call this week to see if it's a fit?

Best,
{{senderName}}`,
  },
  {
    id: "tpl_agency",
    name: "Agency pitch",
    category: "marketing",
    subject: "Helping {{company}} add 20+ qualified leads/month",
    body: `Hi {{firstName}},

We help marketing agencies in {{city}} generate a steady pipeline of verified, decision-maker leads using open-source data + AI scoring.

Most clients see 20-50 extra qualified leads per month within the first 30 days.

Worth a 10-min look?

{{senderName}}
LeadForge AI`,
  },
  {
    id: "tpl_recuriter",
    name: "Recruiter outreach",
    category: "hr",
    subject: "Sourcing {{category}} talent in {{city}}",
    body: `Hi {{firstName}},

I'm helping recruiters source verified contact data for {{category}} professionals in {{city}} — phone, email, and LinkedIn, all triple-verified.

Curious if you're exploring better data tools this quarter.

Best,
{{senderName}}`,
  },
  {
    id: "tpl_local_svc",
    name: "Local service provider",
    category: "local",
    subject: "{{city}} customers looking for {{category}}",
    body: `Hi {{firstName}},

We connect {{category}} businesses in {{city}} with customers actively searching for their services.

Quick question: are you taking on new customers this month?

Best,
{{senderName}}`,
  },
];

const SPAM_TRIGGERS = [
  /\bact now\b/i,
  /\b100% free\b/i,
  /\bmake money fast\b/i,
  /\bviagra\b/i,
  /\bcasino\b/i,
  /\bclick here\b/i,
  /!!!/,
  /\bguaranteed\b/i,
];

export function renderTemplate(
  template: string,
  lead: SavedLead,
  sender: { name: string; company?: string }
): { subject: string; body: string; issues: string[] } {
  const issues: string[] = [];
  const firstName =
    lead.name
      .split(/\s+/)
      .filter((w) => !/ltd|llc|inc|co\.|pvt|ltd\.|corp|gmbh|srl|pte|plc|limited|company/i.test(w))[0] ||
    "there";
  const company = lead.name;

  const vars: Record<string, string> = {
    firstName,
    company,
    city: lead.city || "your area",
    category: lead.category || "business",
    senderName: sender.name,
  };

  const render = (s: string) =>
    s.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] || `{{${k}}}`);

  const subject = render(template.split("\n")[0]);
  const body = render(template.split("\n").slice(1).join("\n").trim());

  for (const re of SPAM_TRIGGERS) {
    if (re.test(subject) || re.test(body)) {
      issues.push(`Spam trigger detected: ${re.source}`);
    }
  }

  if (subject.length > 78) issues.push("Subject exceeds 78 chars (deliverability risk)");
  if (body.length > 4000) issues.push("Body exceeds 4,000 chars (Gmail truncates)");

  return { subject, body, issues };
}

export interface SimulatedSend {
  leadId: string;
  to: string;
  subject: string;
  body: string;
  sentAt: string;
  status: "queued" | "sent" | "bounced" | "failed";
  trackingId: string;
}

export function simulateSend(
  lead: SavedLead,
  subject: string,
  body: string,
  from: { name: string; email: string }
): SimulatedSend {
  if (!lead.email) {
    return {
      leadId: lead.id,
      to: "",
      subject,
      body,
      sentAt: new Date().toISOString(),
      status: "failed",
      trackingId: "",
    };
  }
  return {
    leadId: lead.id,
    to: lead.email,
    subject: `[FROM:${from.email}] ${subject}`,
    body,
    sentAt: new Date().toISOString(),
    status: "sent",
    trackingId: "trk_" + Math.random().toString(36).slice(2, 14),
  };
}
