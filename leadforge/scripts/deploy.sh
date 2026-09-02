#!/usr/bin/env bash
# LeadForge AI — production deployment script
#
# Run this on a fresh Ubuntu 22.04+ VPS as root.
# Tested on Hetzner CX22, DigitalOcean basic droplet, Vultr.
#
# Before running:
#   1. Buy a domain and point its A record to this server's public IP
#   2. Set DOMAIN, LETSENCRYPT_EMAIL, ADMIN_EMAIL, OUTREACH_FROM_EMAIL below
#   3. Generate a Polygon wallet:  node -e "console.log(require('ethers').Wallet.createRandom().privateKey)"
#   4. Fund it with a few MATIC (for tx fees) and the USDC you'll accept

set -euo pipefail

# ============ CONFIGURATION ============
DOMAIN="${LEADFORGE_DOMAIN:-leadforge.example.com}"
LETSENCRYPT_EMAIL="${LETSENCRYPT_EMAIL:-you@example.com}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@${DOMAIN}}"
OUTREACH_FROM_EMAIL="${OUTREACH_FROM_EMAIL:-alex@${DOMAIN}}"
APP_DIR="/opt/leadforge"
DATA_DIR="/opt/leadforge/data"

# These will be generated if missing
AUTH_SECRET="${AUTH_SECRET:-}"
WALLET_PRIVATE_KEY="${WALLET_PRIVATE_KEY:-}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(openssl rand -hex 24)}"
APP_SECRET="${APP_SECRET:-$(openssl rand -hex 32)}"

if [ -z "$AUTH_SECRET" ]; then
  AUTH_SECRET=$(openssl rand -hex 32)
  echo "Generated AUTH_SECRET: $AUTH_SECRET"
fi

if [ -z "$WALLET_PRIVATE_KEY" ]; then
  WALLET_PRIVATE_KEY=$(node -e "console.log(require('ethers').Wallet.createRandom().privateKey)" 2>/dev/null || echo "0x$(openssl rand -hex 32)")
  echo "Generated WALLET_PRIVATE_KEY: $WALLET_PRIVATE_KEY"
  echo "FUND THIS WALLET WITH MATIC + USDC BEFORE STARTING THE SALES AGENT"
fi

# ============ PREFLIGHT ============
if [ "$EUID" -ne 0 ]; then
  echo "Please run as root:  sudo $0"
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
  sh /tmp/get-docker.sh
  systemctl enable --now docker
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Installing Node.js 20..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

# ============ APP DIRECTORY ============
mkdir -p "$APP_DIR" "$DATA_DIR"
cd "$APP_DIR"

# Copy this repo to the server (assumes it's already on the server)
if [ ! -f "$APP_DIR/package.json" ]; then
  echo "ERROR: $APP_DIR/package.json not found."
  echo "Clone the repo first:  git clone https://github.com/abhijeetjain678-beep/Ant-sant.git $APP_DIR"
  echo "Then cd $APP_DIR/leadforge"
  exit 1
fi

# ============ ENV FILE ============
cat > "$APP_DIR/.env.production" <<EOF
NODE_ENV=production
NEXT_PUBLIC_APP_URL=https://${DOMAIN}
APP_DIR=${APP_DIR}
DATA_DIR=${DATA_DIR}

# Auth
AUTH_SECRET=${AUTH_SECRET}

# Admin
ADMIN_EMAIL=${ADMIN_EMAIL}

# Crypto
WALLET_PRIVATE_KEY=${WALLET_PRIVATE_KEY}
POLYGON_RPC=https://polygon-rpc.com

# Outreach
OUTREACH_FROM_EMAIL=${OUTREACH_FROM_EMAIL}
OUTREACH_FROM_NAME=Alex from LeadForge

# Postgres
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
DATABASE_URL=postgresql://leadforge:${POSTGRES_PASSWORD}@postgres:5432/leadforge

# Stripe (optional, fill in if you have keys)
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=

# SMTP (set after Postal is running)
SMTP_HOST=postal
SMTP_PORT=587
SMTP_USER=outreach@${DOMAIN}
SMTP_PASS=
IMAP_HOST=postal
IMAP_PORT=993
IMAP_USER=outreach@${DOMAIN}
IMAP_PASS=
EOF

chmod 600 "$APP_DIR/.env.production"

# ============ DOCKER COMPOSE ============
cat > "$APP_DIR/docker-compose.yml" <<'EOF'
services:
  caddy:
    image: caddy:2-alpine
    restart: always
    ports: ["80:80", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    networks: [leadforge]
    depends_on: [app, postal]

  app:
    build: .
    restart: always
    env_file: .env.production
    volumes:
      - app_data:/app/.data
    networks: [leadforge]
    depends_on:
      postgres:
        condition: service_healthy

  worker:
    build: .
    restart: always
    command: ["node", "scripts/worker.ts"]
    env_file: .env.production
    volumes:
      - app_data:/app/.data
    networks: [leadforge]
    depends_on: [app, postgres]

  postgres:
    image: postgres:16-alpine
    restart: always
    environment:
      POSTGRES_USER: leadforge
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: leadforge
    volumes:
      - pg_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U leadforge"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks: [leadforge]

  postal:
    image: ghcr.io/postalserver/postal:latest
    restart: always
    hostname: postal
    environment:
      POSTAL_HOSTNAME: ${LETSENCRYPT_EMAIL}
      POSTAL_DB_HOST: postal-db
      POSTAL_DB_NAME: postal
      POSTAL_DB_USER: postal
      POSTAL_DB_PASS: ${POSTGRES_PASSWORD}
      POSTAL_DB_PORT: 5432
    volumes:
      - postal_config:/opt/postal/config
    networks: [leadforge]
    depends_on:
      postal-db:
        condition: service_healthy

  postal-db:
    image: postgres:16-alpine
    restart: always
    environment:
      POSTGRES_USER: postal
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: postal
    volumes:
      - postal_pg:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postal"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks: [leadforge]

volumes:
  caddy_data:
  caddy_config:
  app_data:
  pg_data:
  postal_config:
  postal_pg:

networks:
  leadforge:
    driver: bridge
EOF

# ============ CADDYFILE ============
cat > "$APP_DIR/Caddyfile" <<EOF
${DOMAIN} {
    reverse_proxy app:3000
    encode zstd gzip
}

mail.${DOMAIN} {
    reverse_proxy postal:5000
}
EOF

# ============ DOCKERFILE ============
cat > "$APP_DIR/Dockerfile" <<'EOF'
FROM node:20-alpine
RUN apk add --no-cache python3 make g++ openssl
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN npx playwright install --with-deps chromium
RUN npm run build
EXPOSE 3000
CMD ["npm", "run", "start"]
EOF

# ============ START ============
echo "Starting services..."
cd "$APP_DIR"
docker compose up -d --build

echo ""
echo "================================================"
echo "  LeadForge deployed!"
echo "================================================"
echo "  App:        https://${DOMAIN}"
echo "  Postal UI:  https://mail.${DOMAIN}"
echo "  Admin:      ${ADMIN_EMAIL}"
echo ""
echo "  Next steps:"
echo "  1. Visit https://mail.${DOMAIN} and create the 'outreach@${DOMAIN}' mailbox"
echo "  2. Add the SMTP_PASS and IMAP_PASS to .env.production, then:"
echo "     cd ${APP_DIR} && docker compose restart app worker"
echo "  3. Set the DNS records printed by Postal (SPF/DKIM/DMARC) at your registrar"
echo "  4. Fund your wallet with MATIC + USDC: ${WALLET_PRIVATE_KEY}"
echo "  5. Visit https://${DOMAIN}/dashboard/sales-agent and click Start"
echo "================================================"
