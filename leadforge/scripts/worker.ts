/**
 * Production worker entrypoint.
 *
 * Runs as a long-lived process on Render (or any Docker host).
 * Starts:
 *   - The autonomous sales agent (discover → send → poll replies → invoice)
 *   - The job queue worker (processes background enrichment, follow-up, etc.)
 *   - The crypto invoice sweeper (polls Polygon for incoming USDC)
 *
 * Graceful shutdown on SIGTERM/SIGINT.
 */

import { startWorker } from "../lib/agents/worker";
import { startSalesAgent } from "../lib/agents/salesAgent";
import { startCryptoSweeper } from "../lib/payments";

console.log("[leadforge-worker] booting");

// Validate required env
const required = ["DATABASE_URL", "AUTH_SECRET", "WALLET_PRIVATE_KEY"];
for (const k of required) {
  if (!process.env[k]) {
    console.error(`[leadforge-worker] FATAL: missing env var ${k}`);
    process.exit(1);
  }
}

let shutdown = false;

function shutdownHandler(signal: string) {
  if (shutdown) return;
  shutdown = true;
  console.log(`[leadforge-worker] ${signal} received, shutting down...`);
  setTimeout(() => {
    console.log("[leadforge-worker] bye");
    process.exit(0);
  }, 5000);
}

process.on("SIGTERM", () => shutdownHandler("SIGTERM"));
process.on("SIGINT", () => shutdownHandler("SIGINT"));

// Boot order matters: queue worker first (so jobs are processed as they're enqueued),
// then sales agent (which enqueues jobs), then crypto sweeper (which polls for payments).
startWorker();
startSalesAgent();
startCryptoSweeper();

console.log("[leadforge-worker] all systems running");
console.log("[leadforge-worker] - job queue worker: active");
console.log("[leadforge-worker] - autonomous sales agent: active");
console.log("[leadforge-worker] - crypto invoice sweeper: active");
