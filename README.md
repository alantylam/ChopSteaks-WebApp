# ChopSteaks

Receipt-splitting and group expense tracking web app built with React, Vite, Firebase (Auth + Firestore), and Gemini Vision receipt scanning.

## Features

- **Quick Split** — Scan a receipt photo or add items manually, assign items to participants, and allocate tax and tip proportionally with exact cent rounding.
- **Shared Groups** — Track recurring group expenses, join via invite code, and compute minimal settle-up transfers.
- **AI Receipt Scanning** — Extracts merchant, currency, line items, discounts, taxes, tips, and fees via Gemini (with automatic fallback retry when a lite scan has a subtotal/total mismatch).
- **Cloud Sync & Privacy** — Firebase Auth + strict owner/member-scoped Firestore security rules (see `security_spec.md`).

## Project Structure

- `src/` — React + TypeScript frontend (Vite, Tailwind CSS v4).
- `src/lib/math.ts` — Pure split, tax/tip allocation, balance, and debt-simplification helpers.
- `worker/` — Zero-dependency Cloudflare Worker API (`chopsteaks-api`) handling `/api/health` and `/api/scan-receipt` with Firebase JWT verification.
- `server.ts` — Local full-stack Express + Vite dev server.
- `firestore.rules` & `firebase-blueprint.json` — Firestore security rules and schema reference.
- `.github/workflows/` — CI (`ci.yml`), GitHub Pages deploy (`deploy-pages.yml`), and Cloudflare Worker deploy (`deploy-worker.yml`).

## Getting Started

```bash
bun install
cp .env.example .env
bun run dev
```

### Environment Variables

See `.env.example`:

- `GEMINI_API_KEY` — Gemini API key for `/api/scan-receipt` in `server.ts`.
- `APP_URL` — Hosted app URL.
- `VITE_API_BASE_URL` — Backend API base URL when hosting the static frontend on GitHub Pages (leave empty for same-origin `/api/*`).
- `VITE_BASE_PATH` — Base path for GitHub Pages project sites (e.g. `/ChopSteaks-WebApp/`).

## Scripts & Tests

```bash
bun run lint        # TypeScript type-check (tsc --noEmit)
bunx eslint firestore.rules
bun run test:web    # Math unit tests (src/lib/math.test.mjs)
bun run test:worker # Cloudflare Worker tests (worker/index.test.mjs)
bun run test        # Run both test suites
bun run build       # Production Vite build
```

## Deployment

- **Frontend (GitHub Pages):** Automatically deploys on push to `main` via `.github/workflows/deploy-pages.yml`.
- **Worker (Cloudflare):** Automatically deploys on push to `main` when `worker/**` changes via `.github/workflows/deploy-worker.yml`. Requires `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets, and `GEMINI_API_KEY` set as a Worker secret (`npx wrangler secret put GEMINI_API_KEY` in `worker/`).
- **Firestore Rules (Firebase):** Automatically deploys on push to `main` when `firestore.rules`, `firebase.json`, or `.firebaserc` changes via `.github/workflows/deploy-firestore-rules.yml`. Requires a `FIREBASE_SERVICE_ACCOUNT` repository secret (JSON key for a service account with the **Firebase Rules Admin** role).
- **CI:** `.github/workflows/ci.yml` runs type-checking, Firestore rules ESLint, math tests, frontend build, and Worker tests on pull requests and pushes to `main`.
