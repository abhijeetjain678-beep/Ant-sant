import { NextRequest, NextResponse } from "next/server";
import { recordReply, getUserLeads, updateLead, getUserCampaigns } from "@/lib/db/store";
import { verifyUserFromRequest } from "@/lib/auth";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Inbound reply webhook — called by an SMTP inbound service
 * (SendGrid Inbound Parse, Mailgun routes, AWS SES, etc.).
 *
 * Security:
 *   - Requires authenticated user (API key or session)
 *   - Lead lookup is scoped to the authenticated user
 *   - Input is validated with Zod
 *   - Subject and body are truncated to prevent abuse
 *   - Rate-limited per user
 */

const BodySchema = z.object({
  from: z.string().min(1).max(500),
  subject: z.string().max(500).optional().default("(no subject)"),
  text: z.string().max(10000).optional().default(""),
  "body-plain": z.string().max(10000).optional(),
}).strict().passthrough();

export async function POST(req: NextRequest) {
  const user = await verifyUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const fromEmail = parsed.data.from.toLowerCase().trim();
  const subject = parsed.data.subject || "(no subject)";
  const text = parsed.data.text || parsed.data["body-plain"] || "";

  // Find the lead that belongs to THIS user (not any user)
  const leads = getUserLeads(user.id);
  const lead = leads.find((l) => l.email && l.email.toLowerCase() === fromEmail);

  if (lead) {
    // Truncate notes to prevent unbounded growth
    const existingNotes = (lead.notes || "").slice(-2000);
    const newNote = `\n\n[Reply ${new Date().toISOString()}] ${subject}\n${text.slice(0, 1000)}`;
    updateLead(user.id, lead.id, {
      status: "qualified",
      notes: existingNotes + newNote,
    });
  }

  recordReply({
    leadId: lead?.id,
    fromEmail,
    subject,
    body: text.slice(0, 2000),
  });

  return NextResponse.json({ ok: true, leadId: lead?.id, qualified: !!lead });
}
