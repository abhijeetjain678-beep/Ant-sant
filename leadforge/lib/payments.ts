/**
 * Autonomous payment processing.
 *
 * Supports:
 *   - Stripe (existing, for fiat cards)
 *   - USDC on Polygon (via ethers.js, MIT)
 *   - BTC/Lightning (via BTCPay Server, MIT)
 *
 * Strategy:
 *   - User picks "Pay with card" or "Pay with crypto"
 *   - Crypto invoices auto-poll the chain for payment
 *   - Card uses Stripe Checkout (with mock fallback in dev)
 *   - Both paths record a Transaction in the store
 *
 * License: ethers.js (MIT), BTCPay Server Docker (MIT)
 */

import { getStripe, createCheckoutSession, handleSubscriptionEvent, createBillingPortalSession } from "./stripe";
import { isStripeLive } from "./stripe";
import { CryptoWallet, getWallet, isWalletLive, Payment, DepositAddress } from "./wallet";
import { recordTransaction, recordRevenue, findUserByEmail, getPlanLimits, PLANS, updateUser, Plan, User, addCredits } from "./db/store";
import { genId } from "./db/store";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".data");
const INVOICES_PATH = path.join(DATA_DIR, "invoices.json");

interface Invoice {
  id: string;
  userId: string;
  type: "subscription" | "credit_pack" | "api_access" | "white_label";
  amount_cents: number;
  currency: string;
  status: "pending" | "paid" | "expired" | "failed";
  payment_method: "stripe" | "usdc_polygon" | "btc_lightning";
  deposit_address?: string;
  tx_hash?: string;
  metadata?: Record<string, any>;
  createdAt: string;
  paidAt?: string;
  expiresAt: string;
}

function readInvoices(): Invoice[] {
  ensureDataDir();
  if (!fs.existsSync(INVOICES_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(INVOICES_PATH, "utf-8"));
  } catch {
    return [];
  }
}

function writeInvoices(invoices: Invoice[]) {
  ensureDataDir();
  fs.writeFileSync(INVOICES_PATH, JSON.stringify(invoices, null, 2));
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

// ============ STRIPE ============
export { isStripeLive, getStripe, handleSubscriptionEvent, createBillingPortalSession };

// ============ CRYPTO INVOICES (USDC) ============
export interface CreateCryptoInvoiceInput {
  user: User;
  plan: Plan;
  origin: string;
}

export async function createCryptoInvoice(input: CreateCryptoInvoiceInput): Promise<{
  ok: boolean;
  invoiceId?: string;
  depositAddress?: string;
  amount?: string;
  currency?: string;
  qrData?: string;
  expiresAt?: string;
  error?: string;
}> {
  const planData = PLANS.find((p) => p.name === input.plan);
  if (!planData || planData.name === "free") {
    return { ok: false, error: "Invalid plan" };
  }

  if (!isWalletLive()) {
    return { ok: false, error: "Crypto payments not configured. Set WALLET_PRIVATE_KEY." };
  }

  const wallet = getWallet();
  const invoiceId = genId("inv_");
  const amountUsd = (planData.priceMonthly / 100).toFixed(2);

  // Generate unique deposit address for this invoice
  const deposit = await wallet.generateDepositAddress(invoiceId);

  const invoice: Invoice = {
    id: invoiceId,
    userId: input.user.id,
    type: "subscription",
    amount_cents: planData.priceMonthly,
    currency: "USD",
    status: "pending",
    payment_method: "usdc_polygon",
    deposit_address: deposit.address,
    metadata: { plan: input.plan, businessName: input.user.name },
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  };

  const invoices = readInvoices();
  invoices.push(invoice);
  writeInvoices(invoices);

  return {
    ok: true,
    invoiceId,
    depositAddress: deposit.address,
    amount: amountUsd,
    currency: "USDC",
    qrData: `https://app.metamask.io/send?address=${deposit.address}&chainId=137&asset=ERC20&tokenAddress=0x3c499c542cef5e3811e1192ce70d8cc03d5c3359&amount=${amountUsd}`,
    expiresAt: invoice.expiresAt,
  };
}

/**
 * Poll for crypto payment to a specific invoice.
 * Used by the agent worker to auto-upgrade users when they pay.
 */
export async function checkInvoicePayment(invoiceId: string): Promise<{
  paid: boolean;
  payment?: Payment;
  invoice?: Invoice;
}> {
  const invoices = readInvoices();
  const invoice = invoices.find((i) => i.id === invoiceId);
  if (!invoice || invoice.status !== "pending") {
    return { paid: false };
  }

  if (invoice.expiresAt && new Date(invoice.expiresAt) < new Date()) {
    invoice.status = "expired";
    writeInvoices(invoices);
    return { paid: false, invoice };
  }

  if (!invoice.deposit_address) return { paid: false, invoice };

  if (!isWalletLive()) return { paid: false, invoice };

  const wallet = getWallet();
  const expectedAmount = (invoice.amount_cents / 100).toFixed(2);
  const payments = await wallet.checkIncomingPayments(invoice.deposit_address, 0, expectedAmount, "USDC");

  if (payments.length > 0) {
    const p = payments[0];
    invoice.status = "paid";
    invoice.tx_hash = p.txHash;
    invoice.paidAt = new Date().toISOString();
    writeInvoices(invoices);

    // Upgrade user
    const plan = (invoice.metadata?.plan || "growth") as Plan;
    updateUser(invoice.userId, {
      plan,
      subscriptionStatus: "active",
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      credits: 999999,
    });

    // Record transaction + revenue
    recordTransaction({
      userId: invoice.userId,
      type: "subscription",
      amount: invoice.amount_cents,
      currency: "USD",
      status: "completed",
      description: `Crypto payment for ${plan} plan`,
      metadata: { txHash: p.txHash, chain: "polygon" },
    });
    recordRevenue({
      type: "subscription_started",
      userId: invoice.userId,
      amount: invoice.amount_cents,
      currency: "USD",
      metadata: { method: "crypto", txHash: p.txHash },
    });

    return { paid: true, payment: p, invoice };
  }

  return { paid: false, invoice };
}

/**
 * Sweep all pending crypto invoices. Called by the agent worker every minute.
 */
export async function sweepCryptoInvoices(): Promise<{ swept: number; errors: number }> {
  const invoices = readInvoices();
  let swept = 0;
  let errors = 0;
  for (const inv of invoices) {
    if (inv.status !== "pending" || inv.payment_method !== "usdc_polygon") continue;
    try {
      const result = await checkInvoicePayment(inv.id);
      if (result.paid) swept++;
    } catch {
      errors++;
    }
  }
  return { swept, errors };
}

// ============ CREDIT PACKS (mixed payment) ============
export async function buyCreditsWithCrypto(input: {
  userId: string;
  creditsAmount: number;
  priceUsd: number; // cents
  origin: string;
}): Promise<{ ok: boolean; invoiceId?: string; depositAddress?: string; amount?: string; error?: string }> {
  if (!isWalletLive()) {
    return { ok: false, error: "Crypto payments not configured" };
  }
  const wallet = getWallet();
  const invoiceId = genId("cr_");
  const deposit = await wallet.generateDepositAddress(invoiceId);
  const amountUsd = (input.priceUsd / 100).toFixed(2);

  const invoice: Invoice = {
    id: invoiceId,
    userId: input.userId,
    type: "credit_pack",
    amount_cents: input.priceUsd,
    currency: "USD",
    status: "pending",
    payment_method: "usdc_polygon",
    deposit_address: deposit.address,
    metadata: { credits: input.creditsAmount, privateKey: deposit.privateKey },
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  };

  const invoices = readInvoices();
  invoices.push(invoice);
  writeInvoices(invoices);

  return {
    ok: true,
    invoiceId,
    depositAddress: deposit.address,
    amount: amountUsd,
  };
}

// ============ Hybrid checkout (card OR crypto) ============
export interface CheckoutResult {
  ok: boolean;
  paymentUrl?: string; // redirect URL
  method: "stripe" | "usdc_polygon";
  invoiceId?: string;
  depositAddress?: string;
  amount?: string;
  currency?: string;
  expiresAt?: string;
  mock?: boolean;
  error?: string;
}

export async function startCheckoutHybrid(input: {
  user: User;
  plan: Plan;
  method: "stripe" | "usdc_polygon" | "auto";
  origin: string;
}): Promise<CheckoutResult> {
  // Auto-pick: prefer card if Stripe live, else crypto if wallet live
  let method = input.method;
  if (method === "auto") {
    if (isStripeLive) method = "stripe";
    else if (isWalletLive()) method = "usdc_polygon";
    else method = "stripe"; // will use mock
  }

  if (method === "usdc_polygon") {
    const invoice = await createCryptoInvoice({ user: input.user, plan: input.plan, origin: input.origin });
    if (!invoice.ok) {
      return { ok: false, method: "usdc_polygon", error: invoice.error };
    }
    return {
      ok: true,
      method: "usdc_polygon",
      invoiceId: invoice.invoiceId,
      depositAddress: invoice.depositAddress,
      amount: invoice.amount,
      currency: invoice.currency,
      expiresAt: invoice.expiresAt,
    };
  }

  // Stripe path
  const session = await createCheckoutSession({ user: input.user, plan: input.plan, origin: input.origin });
  if (!session.url) {
    return { ok: false, method: "stripe", error: "Could not create Stripe session" };
  }
  return {
    ok: true,
    method: "stripe",
    paymentUrl: session.url,
    mock: session.mock,
  };
}

// ============ Auto-sweep worker (called by agent) ============
let sweepInterval: NodeJS.Timeout | null = null;
export function startCryptoSweeper() {
  if (sweepInterval) return;
  sweepInterval = setInterval(async () => {
    try {
      const { swept, errors } = await sweepCryptoInvoices();
      if (swept > 0 || errors > 0) {
        console.log(`[payments] swept ${swept} crypto invoices, ${errors} errors`);
      }
    } catch (err) {
      console.warn("[payments] sweep error", err);
    }
  }, 60_000);
}
export function stopCryptoSweeper() {
  if (sweepInterval) {
    clearInterval(sweepInterval);
    sweepInterval = null;
  }
}
