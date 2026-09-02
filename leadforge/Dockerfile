# LeadForge AI - Production Dockerfile for Render
#
# Render will:
# 1. Use this Dockerfile to build the image
# 2. Set env vars from the dashboard
# 3. Run `npm start` (Next.js) or `npm run worker` (background)
#
# This single Dockerfile is used for BOTH the web service and the worker.
# Render sets the `RENDER_SERVICE_TYPE` or our `SERVICE_ROLE` env var.

FROM node:20-alpine AS base
RUN apk add --no-cache python3 make g++ openssl chromium

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

WORKDIR /app

# Install deps with cache
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# Build (skip if just running the worker)
ARG SKIP_BUILD=false
COPY . .
RUN if [ "$SKIP_BUILD" != "true" ]; then npm run build; fi

# Install Playwright (only if browser enrichment is needed)
RUN npx playwright install chromium || true

# Use exec form for proper signal handling
CMD ["sh", "-c", "if [ \"$SERVICE_ROLE\" = \"worker\" ]; then npm run worker; else npm start; fi"]
