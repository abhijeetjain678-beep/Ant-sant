/**
 * Open-source crypto wallet for autonomous payments.
 *
 * Uses ethers.js to receive ETH/USDC payments on Polygon (low fees).
 * Generates a unique deposit address per invoice. Polls for incoming
 * payments. No custodial service, no KYC, no Stripe.
 *
 * For BTC/Lightning, the BTCPay Server integration is in payments.ts.
 *
 * License: All libs (ethers.js, polygon) are MIT.
 */

import { ethers } from "ethers";

export interface WalletConfig {
  privateKey: string;
  rpcUrl: string;
  chainId: number;
  usdcAddress: string;
}

export interface DepositAddress {
  address: string;
  index: number;
  privateKey: string;
}

export interface Payment {
  txHash: string;
  from: string;
  to: string;
  amount: string;
  token: "ETH" | "USDC";
  blockNumber: number;
  timestamp: number;
  confirmations: number;
}

// USDC ABI (minimal)
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
];

const DEFAULT_POLYGON_RPC = "https://polygon-rpc.com";
const POLYGON_USDC = "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"; // native USDC on Polygon

export class CryptoWallet {
  private provider: ethers.JsonRpcProvider;
  private masterWallet: ethers.Wallet;
  private config: WalletConfig;

  constructor(config?: Partial<WalletConfig>) {
    this.config = {
      privateKey: config?.privateKey || process.env.WALLET_PRIVATE_KEY || ethers.Wallet.createRandom().privateKey,
      rpcUrl: config?.rpcUrl || process.env.POLYGON_RPC || DEFAULT_POLYGON_RPC,
      chainId: config?.chainId || 137,
      usdcAddress: config?.usdcAddress || POLYGON_USDC,
    };
    this.provider = new ethers.JsonRpcProvider(this.config.rpcUrl, this.config.chainId);
    this.masterWallet = new ethers.Wallet(this.config.privateKey, this.provider);
  }

  /**
   * Get the master wallet address (the company's main receiving address).
   */
  getAddress(): string {
    return this.masterWallet.address;
  }

  /**
   * Get balance in MATIC (native) and USDC.
   */
  async getBalances(): Promise<{ matic: string; usdc: string }> {
    const matic = await this.provider.getBalance(this.masterWallet.address);
    const usdc = new ethers.Contract(this.config.usdcAddress, ERC20_ABI, this.provider);
    const usdcBal = await usdc.balanceOf(this.masterWallet.address);
    return {
      matic: ethers.formatEther(matic),
      usdc: ethers.formatUnits(usdcBal, 6),
    };
  }

  /**
   * Derive a unique deposit address for an invoice using HD wallet pattern.
   * In production, this would be a proper BIP-44 HD derivation. For MVP,
   * we use deterministic addresses per invoice ID.
   */
  async generateDepositAddress(invoiceId: string): Promise<DepositAddress> {
    // Deterministic: hash(invoiceId + masterKey) -> new wallet
    const seed = ethers.keccak256(
      ethers.toUtf8Bytes(invoiceId + this.config.privateKey)
    );
    const child = new ethers.Wallet(seed, this.provider);
    return {
      address: child.address,
      index: parseInt(invoiceId.slice(-8), 16) || 0,
      privateKey: child.privateKey,
    };
  }

  /**
   * Check for incoming payments to an address.
   * Used to poll for invoice settlement.
   */
  async checkIncomingPayments(
    address: string,
    sinceBlock: number = 0,
    expectedAmount: string,
    token: "ETH" | "USDC" = "USDC"
  ): Promise<Payment[]> {
    const payments: Payment[] = [];
    const currentBlock = await this.provider.getBlockNumber();
    const fromBlock = Math.max(sinceBlock, currentBlock - 1000); // last ~5 min on Polygon

    if (token === "ETH") {
      // For MATIC/ETH, look at native transfers
      // This is a simplified version; for production, use a logs indexer
      const balance = await this.provider.getBalance(address);
      if (balance > 0n) {
        payments.push({
          txHash: "pending",
          from: "unknown",
          to: address,
          amount: ethers.formatEther(balance),
          token: "ETH",
          blockNumber: currentBlock,
          timestamp: Date.now(),
          confirmations: 1,
        });
      }
    } else {
      // For ERC20 (USDC), look at Transfer events
      const usdc = new ethers.Contract(this.config.usdcAddress, ERC20_ABI, this.provider);
      const filter = usdc.filters.Transfer(undefined, address);
      const events = await usdc.queryFilter(filter, fromBlock, currentBlock);
      for (const ev of events) {
        const args = (ev as ethers.EventLog).args;
        if (!args) continue;
        const amount = ethers.formatUnits(args[2], 6);
        if (parseFloat(amount) >= parseFloat(expectedAmount) * 0.99) {
          const tx = await ev.getTransaction();
          const block = await ev.getBlock();
          payments.push({
            txHash: tx.hash,
            from: args[0],
            to: args[1],
            amount,
            token: "USDC",
            blockNumber: ev.blockNumber,
            timestamp: block.timestamp * 1000,
            confirmations: currentBlock - ev.blockNumber,
          });
        }
      }
    }
    return payments;
  }

  /**
   * Send a payment (e.g., affiliate payout, refund).
   */
  async sendUSDC(to: string, amountUsd: string): Promise<{ txHash: string; ok: boolean }> {
    try {
      const usdc = new ethers.Contract(this.config.usdcAddress, ERC20_ABI, this.masterWallet);
      const amount = ethers.parseUnits(amountUsd, 6);
      const tx = await usdc.transfer(to, amount);
      const receipt = await tx.wait();
      return { txHash: receipt?.hash || "", ok: true };
    } catch (err) {
      return { txHash: "", ok: false };
    }
  }

  /**
   * Send MATIC (for gas refunds, micro-rewards).
   */
  async sendMatic(to: string, amountMatic: string): Promise<{ txHash: string; ok: boolean }> {
    try {
      const tx = await this.masterWallet.sendTransaction({
        to,
        value: ethers.parseEther(amountMatic),
      });
      const receipt = await tx.wait();
      return { txHash: receipt?.hash || "", ok: true };
    } catch (err) {
      return { txHash: "", ok: false };
    }
  }
}

// Singleton instance
let _wallet: CryptoWallet | null = null;
export function getWallet(): CryptoWallet {
  if (!_wallet) _wallet = new CryptoWallet();
  return _wallet;
}

/**
 * Check if crypto payments are configured.
 */
export function isWalletLive(): boolean {
  return !!process.env.WALLET_PRIVATE_KEY;
}
