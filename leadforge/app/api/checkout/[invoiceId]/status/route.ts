import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { checkInvoicePayment } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATA_DIR = path.join(process.cwd(), ".data");
const INVOICES_PATH = path.join(DATA_DIR, "invoices.json");

export async function GET(req: NextRequest, { params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;

  // Check if paid (this also polls the chain)
  const result = await checkInvoicePayment(invoiceId);
  if (result.paid) {
    return NextResponse.json({ status: "paid", txHash: result.invoice?.tx_hash });
  }
  if (result.invoice?.status === "expired") {
    return NextResponse.json({ status: "expired" });
  }
  return NextResponse.json({ status: "pending" });
}
