import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import fs from "node:fs";
import path from "node:path";
import CheckoutClient from "./CheckoutClient";

export const dynamic = "force-dynamic";

const DATA_DIR = path.join(process.cwd(), ".data");
const INVOICES_PATH = path.join(DATA_DIR, "invoices.json");

export default async function CheckoutPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  // Optional user check
  await getCurrentUser();

  let invoice: any = null;
  if (fs.existsSync(INVOICES_PATH)) {
    try {
      const all = JSON.parse(fs.readFileSync(INVOICES_PATH, "utf-8"));
      invoice = all.find((i: any) => i.id === invoiceId);
    } catch {}
  }
  if (!invoice) notFound();

  return <CheckoutClient invoice={invoice} />;
}
