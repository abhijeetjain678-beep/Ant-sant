"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Copy, Clock, ExternalLink, Loader2, Wallet, AlertCircle } from "lucide-react";

export default function CheckoutClient({ invoice }: { invoice: any }) {
  const router = useRouter();
  const [status, setStatus] = useState<"pending" | "confirming" | "paid" | "expired">("pending");
  const [copied, setCopied] = useState(false);

  const isExpired = invoice.expiresAt && new Date(invoice.expiresAt) < new Date();
  const isPaid = invoice.status === "paid";

  useEffect(() => {
    if (isPaid) {
      setStatus("paid");
      return;
    }
    if (isExpired) {
      setStatus("expired");
      return;
    }
    // Poll every 5s
    const id = setInterval(async () => {
      try {
        const r = await fetch(`/api/checkout/${invoice.id}/status`);
        const j = await r.json();
        if (j.status === "paid") {
          setStatus("paid");
          clearInterval(id);
          setTimeout(() => router.push("/dashboard?upgraded=true"), 2000);
        } else if (j.status === "expired") {
          setStatus("expired");
          clearInterval(id);
        }
      } catch {}
    }, 5000);
    return () => clearInterval(id);
  }, [invoice.id, isPaid, isExpired, router]);

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (status === "paid" || isPaid) {
    return (
      <div className="container-prose py-20 max-w-lg">
        <div className="card p-10 text-center">
          <CheckCircle2 className="h-16 w-16 mx-auto text-emerald-300" />
          <h1 className="mt-4 text-3xl font-bold grad-text">Payment received!</h1>
          <p className="mt-2 text-ink-300">
            Your account has been upgraded to <strong className="capitalize text-ink-100">{invoice.metadata?.plan || "starter"}</strong>.
          </p>
          <p className="text-xs text-ink-500 mt-1 font-mono break-all">tx: {invoice.tx_hash}</p>
          <Link href="/dashboard" className="mt-6 btn-primary inline-flex">
            Open dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (status === "expired" || isExpired) {
    return (
      <div className="container-prose py-20 max-w-lg">
        <div className="card p-10 text-center">
          <AlertCircle className="h-16 w-16 mx-auto text-amber-300" />
          <h1 className="mt-4 text-2xl font-bold">Invoice expired</h1>
          <p className="mt-2 text-ink-300">This invoice expired. Please start over.</p>
          <Link href="/signup" className="mt-6 btn-primary inline-flex">Sign up again</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container-prose py-12 max-w-2xl">
      <div className="card p-8">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold">Complete your subscription</h1>
          <p className="mt-1 text-sm text-ink-400">
            Send exactly <strong className="text-ink-100">${(invoice.amount_cents / 100).toFixed(2)} USDC</strong> on the Polygon network to the address below.
            Your account upgrades automatically once payment is detected.
          </p>
        </div>

        <div className="rounded-xl bg-gradient-to-br from-brand-900/30 to-ink-900 border border-brand-500/30 p-6 text-center">
          <div className="text-xs text-ink-400 mb-1">Send exactly</div>
          <div className="text-4xl font-bold">${(invoice.amount_cents / 100).toFixed(2)}</div>
          <div className="text-sm text-ink-400">USDC on Polygon</div>
        </div>

        <div className="mt-5">
          <div className="text-xs text-ink-500 mb-1.5 uppercase tracking-wider">Deposit address</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-ink-950 border border-ink-800 rounded-lg px-3 py-2.5 text-sm font-mono break-all">
              {invoice.deposit_address}
            </code>
            <button onClick={() => copy(invoice.deposit_address)} className="btn-secondary text-sm">
              {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="mt-5 grid sm:grid-cols-2 gap-3">
          <a
            href={`https://metamask.app.link/send/polygon?address=${invoice.deposit_address}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary text-sm"
          >
            <Wallet className="h-4 w-4" /> Pay with MetaMask
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href={`https://polygonscan.com/address/${invoice.deposit_address}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary text-sm"
          >
            View on Polygonscan
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="mt-6 rounded-lg bg-ink-900/60 border border-ink-800 p-4 text-sm">
          <div className="flex items-center gap-2 text-ink-300">
            <Loader2 className="h-4 w-4 animate-spin text-brand-300" />
            <span>Waiting for payment...</span>
          </div>
          <p className="text-xs text-ink-500 mt-1.5">
            This page auto-detects your payment. Usually confirms in 30-60 seconds on Polygon.
          </p>
        </div>

        <div className="mt-5 text-xs text-ink-500 space-y-1">
          <div>• Network: <strong>Polygon mainnet</strong> (chain ID 137)</div>
          <div>• Token: <strong>USDC</strong> (contract 0x3c499c542cef5e3811e1192ce70d8cc03d5c3359)</div>
          <div>• Expires: {new Date(invoice.expiresAt).toLocaleString()}</div>
          <div>• Or pay with card via{" "}
            <Link href="/dashboard/billing" className="text-brand-300">billing page</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
