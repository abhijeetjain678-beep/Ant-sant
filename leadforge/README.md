# LeadForge AI

> **Autonomous B2B lead intelligence + outreach + crypto billing.** Self-hosted. 100% open-source. Earns revenue 24/7.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/abhijeetjain678-beep/Ant-sant)

---

## One-click deploy to Render

Click the button above. Render will:

1. Fork this repo into your GitHub account
2. Provision a Postgres database ($7/mo)
3. Build + deploy the Next.js web app ($7/mo)
4. Build + deploy the background worker ($7/mo)
5. Wire up environment variables (Postgres URL, generated AUTH_SECRET)
6. Give you a public URL like `https://leadforge-web.onrender.com`

**Total Render cost: $21/month** (you can downgrade to free tier for the web app while testing).

After Render deploys:

```bash
# 1. Set these in the Render dashboard (Environment tab):
ADMIN_EMAIL=you@youremail.com
NEXT_PUBLIC_APP_URL=https://leadforge-web.onrender.com
WALLET_PRIVATE_KEY=0xyourpolygonprivatekey

# 2. Fund the wallet with MATIC + USDC for first payment to land in
#    (use MetaMask, network: Polygon mainnet)

# 3. Set up SMTP — pick ONE of:

#    Option A: Mailgun free tier (5K emails/mo free)
#    SMTP_HOST=smtp.mailgun.org
#    SMTP_USER=postmaster@mg.yourdomain.com
#    SMTP_PASS=your-mailgun-password
#    IMAP_HOST=imap.mailgun.org
#    IMAP_USER=outreach@yourdomain.com
#    IMAP_PASS=your-mailgun-password

#    Option B: Resend (3K emails/mo free)
#    SMTP_HOST=smtp.resend.com
#    SMTP_USER=resend
#    SMTP_PASS=re_your_api_key

#    Option C: Self-host Postal on Render (advanced — see docs/postal-render.md)

# 4. Visit https://leadforge-web.onrender.com and sign up

# 5. Visit /dashboard/sales-agent and click Start
```

That's it. The autonomous sales agent starts hunting B2B prospects, sending cold emails, detecting replies, generating USDC invoices, and detecting on-chain payments. Revenue events stream into your dashboard at `/dashboard/revenue` and `/dashboard/sales-agent`.

---

## What you get

| Component | Cost | What it does |
|---|---|---|
| **Web app** | $7/mo | Next.js 15, all 30+ pages, auth, dashboard, billing |
| **Worker** | $7/mo | Autonomous sales agent, crypto sweeper, job queue |
| **Postgres** | $7/mo | Users, leads, campaigns, revenue, transactions |
| **SMTP (Mailgun free)** | $0 | 5K cold emails/month |
| **SMTP (Resend free)** | $0 | 3K cold emails/month |
| **SMTP (self-host Postal)** | $5-10/mo | Unlimited, your own IP |
| **Polygon wallet** | $0 | Receives USDC payments (1-time $1 MATIC for gas) |
| **Domain** | $9/yr | yourname.com via Cloudflare Registrar |
| **TOTAL (minimum)** | **~$21/mo + $9/yr** | A complete, revenue-generating SaaS |

Compare to:
- **Apollo.io**: $49/mo per seat, ~$0.10/lead
- **ZoomInfo**: $15K+/year
- **Instantly.ai**: $30/mo for 5K emails
- **Hunter.io**: $49/mo for 5K verifications
- **Clay**: $149/mo per seat

LeadForge does all of the above, self-hosted, for **$21/month** with no per-lead fees.

---

## Architecture

```
┌──────────────────────┐    ┌──────────────────────┐
│  Render Web Service  │    │  Render Worker       │
│  (Next.js 15)        │    │  (Node.js 20)        │
│                      │    │                      │
│  - Marketing pages   │    │  - Sales agent       │
│  - Dashboard         │    │  - Job queue         │
│  - REST API          │    │  - Crypto sweeper    │
│  - Auth              │    │  - Analytics         │
└──────────┬───────────┘    └──────────┬───────────┘
           │                           │
           └─────────┬─────────────────┘
                     │
           ┌─────────▼──────────┐
           │  Render Postgres   │
           │  (16.x)            │
           │                    │
           │  - users           │
           │  - savedLeads      │
           │  - campaigns       │
           │  - revenue         │
           │  - transactions    │
           └────────────────────┘
```

External integrations (all open-source, all free):
- **OpenStreetMap** (lead discovery via Overpass API)
- **Polygon mainnet** (USDC payments via ethers.js)
- **SMTP provider** (Mailgun / Resend / Postal / Stalwart)
- **IMAP provider** (reply detection)
- **GitHub API** (org enrichment for B2B prospects)

No third-party SaaS dependencies. No API keys required for the core loop. The only paid service is your SMTP provider and your Polygon gas.

---

## The autonomous revenue loop

The worker runs every 30 seconds and executes this loop:

```
┌─────────────────────────────────────────────────────────────┐
│  1. DISCOVER  →  OSM finds 30 B2B businesses in a city    │
│  2. ENRICH   →  Playwright + GitHub + WHOIS + DNS          │
│  3. VALIDATE  →  SMTP probe + disposable blocklist          │
│  4. SCORE     →  ICP fit 0-100 (gold/silver/bronze)         │
│  5. SEND      →  Step 1 of 3-touch sequence (real email)    │
│  6. REPLY     →  IMAP polls every hour, classifies intent   │
│  7. INVOICE   →  USDC deposit address on Polygon            │
│  8. COLLECT   →  On-chain Transfer event detected            │
│  9. UPGRADE   →  User auto-promoted, transaction recorded   │
│ 10. REVENUE   →  Dashboard updates in real time             │
└─────────────────────────────────────────────────────────────┘
```

Target ICP: B2B service businesses that need lead generation — marketing agencies, SaaS sales teams, HVAC/roofing/plumbing contractors, law firms, accountants, real estate agents, logistics companies. 13 categories × 25 cities in `lib/agents/salesAgent.ts`.

---

## Local development

```bash
git clone https://github.com/your-username/leadforge
cd leadforge
npm install
npx playwright install --with-deps chromium
cp .env.example .env.local
# Edit .env.local (most env vars are optional in dev mode)
npm run dev
# → http://localhost:3001
```

The web app + dashboard work fully without any external services. To test the autonomous sales agent, you need SMTP + a Polygon wallet.

---

## Project structure

```
leadforge/
├── app/                          # Next.js 15 App Router
│   ├── (marketing)/              # Public pages
│   ├── dashboard/                # Authenticated app
│   │   ├── search/               # Lead discovery UI
│   │   ├── leads/                # Lead list + detail
│   │   ├── outreach/             # Email campaign builder
│   │   ├── analytics/            # Funnels + retention
│   │   ├── revenue/              # Revenue + affiliate dashboard
│   │   ├── sales-agent/          # Autonomous agent control
│   │   ├── status/               # Subsystem health
│   │   ├── billing/              # Plans + Stripe / crypto
│   │   ├── api-keys/             # REST API key mgmt
│   │   └── settings/
│   └── api/                      # REST API + webhooks
│
├── lib/
│   ├── agents/                   # 24/7 autonomous worker
│   │   ├── worker.ts             # Job queue processor
│   │   └── salesAgent.ts         # The 10-step revenue loop
│   ├── engines/
│   │   ├── osmEngine.ts          # OpenStreetMap
│   │   ├── webScraper.ts         # SSRF-safe HTTP scraper
│   │   ├── browserEnricher.ts    # Playwright + tech-stack
│   │   ├── osintEnricher.ts      # GitHub + Companies House + SEC
│   │   ├── discovery.ts          # Orchestrator
│   │   ├── leadScorer.ts         # Cross-source merge + 0-100
│   │   ├── emailDelivery.ts      # SMTP + IMAP + tracking
│   │   ├── outreach.ts           # 4 cold email templates
│   │   └── validator.ts          # Email + phone validation
│   ├── db/store.ts               # JSON store (Postgres-ready)
│   ├── payments.ts               # Stripe + USDC on Polygon
│   ├── wallet.ts                 # ethers.js crypto wallet
│   ├── analytics.ts              # Self-hosted PostHog
│   ├── stripe.ts                 # Stripe client
│   └── auth.ts                   # bcrypt + signed sessions
│
├── scripts/
│   ├── deploy.sh                 # VPS deployment (Hetzner/DO/Vultr)
│   ├── worker.ts                 # Production worker entrypoint
│   ├── real-run.ts               # Verify real data integration
│   ├── e2e-test.ts               # End-to-end test
│   └── smoke-test.ts             # Engine unit tests
│
├── render.yaml                   # Render one-click deploy
├── PATH-TO-REVENUE.md            # 7-step manual deployment
└── README.md                     # This file
```

---

## License

MIT. The entire platform. The only third-party constraint is that Stalwart Mail Server is AGPL-3.0 — but you can use Postal (MIT) or any standard SMTP instead.
