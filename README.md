# Songcraft — AI Songwriting Studio

A modular-monolith Next.js application for two constrained AI workflows: original lyric generation (5 credits) and music-production prompt generation (2 credits). Each account receives 10 credits. PostgreSQL is the source of truth for identity, sessions, generation history, credit balance, reservations, and audit transactions.

## Requirements

- Node.js 22+
- Docker Desktop or PostgreSQL 16+
- A GroqCloud account and API key on the **Free plan** (do not upgrade to Developer/paid tier)
- npm

## Quick start

1. Copy `.env.example` to `.env.local` and set `DATABASE_URL`, `APP_URL`, and `GROQ_API_KEY`.
2. Start PostgreSQL: `docker compose up -d postgres`.
3. Install dependencies: `npm install`.
4. Apply the initial migration: `npm run db:migrate`.
5. Start the app: `npm run dev`.
6. Open http://localhost:3000 and register. New accounts receive 10 credits.

Keep `.env.local` private; it is ignored by Git. Never use a `NEXT_PUBLIC_` prefix for provider secrets.

## Environment variables

| Variable | Required | Description |
|---|---:|---|
| `DATABASE_URL` | yes | PostgreSQL connection string; use TLS in hosted environments |
| `APP_URL` | yes | Canonical origin used by origin checks |
| `GROQ_API_KEY` | yes for generation | Server-only GroqCloud API key |
| `GROQ_MODEL` | no | Defaults to `openai/gpt-oss-120b`; must be available to the Free plan |
| `GROQ_BASE_URL` | no | Base URL for the Groq-compatible API endpoint |
| `GENERATION_RATE_LIMIT` | no | Per-user generation requests per minute; default 5 |

## AI provider and free-tier verification

The implementation uses GroqCloud's OpenAI-compatible chat completions API through the official `groq-sdk`. The default model is `openai/gpt-oss-120b`, listed in Groq's Free Plan rate-limit table and model catalogue when this project specification was checked on 16 December 2026. The published Free Plan table lists 10 requests/minute, 100 requests/day, 8,000 tokens/minute, and 200,000 tokens/day for this model. Limits apply at organization level, may have exceptions, and the exact current limits are shown in the account's Limits page. These are not a guaranteed quota or SLA.

The Groq Developer tier is usage-billed and requires a payment method; do not upgrade if the assessment requires no paid API usage. If your free account/model availability differs, choose another model currently listed in the Free Plan table and set `GROQ_MODEL`. The app does not fall back to fake output. A missing or exhausted provider returns a safe error and triggers a refund only when failure is definite.

Provider privacy: Groq's Trust Center states that inputs/outputs may be retained for up to 30 days in certain reliability/abuse circumstances, and that customer data is not used to train Groq's models for its own purposes. Review current privacy/data controls before sending sensitive material. See official links below.

Official references: [Groq rate limits](https://console.groq.com/docs/rate-limits), [supported models](https://console.groq.com/docs/models), [billing FAQ](https://console.groq.com/docs/billing-faqs), and [Trust Center privacy FAQ](https://trust.groq.com/faq).

## Commands

- `npm run dev` — development server
- `npm run build` — production build
- `npm start` — production server
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript
- `npm test` — Vitest (PostgreSQL integration tests run when `TEST_DATABASE_URL` is set and migrations are applied)
- `npm run test:e2e` — Playwright
- `npm run db:migrate` — apply initial SQL migration
- `npm run db:generate` — generate Drizzle migrations from schema
- `npm run db:studio` — Drizzle Studio
- `npm run recover:stale` — refund expired `RESERVED` attempts that never reached the provider-call state
- `CONFIRM_REFUND_UNKNOWN=YES npm run reconcile:unknown -- <attempt-uuid>` — operator-only refund after confirming definite provider failure

For PostgreSQL integration tests, create a disposable test database, set `TEST_DATABASE_URL` to its connection string, temporarily set `DATABASE_URL` to that same test connection string, apply migrations with `npm run db:migrate`, then run `npm test`. Install Playwright's browser once with `npx playwright install chromium`.

## API

- `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout`
- `POST /api/lyrics/generate`
- `POST /api/music-prompts/generate`
- `GET /api/credits`
- `GET /api/generations`
- `GET /api/generations/:id`
- `GET /api/auth/me`

Generation requests require a valid session and an `Idempotency-Key` header. Payload schemas are strict; the server chooses generation type, model, prompt template, and credit cost. User identity always comes from the session cookie.

## Credit reservation design

The balance is the available balance. A generation request creates an attempt and atomically decrements available credits in one short transaction using `UPDATE ... WHERE balance >= cost RETURNING`. It writes a reservation ledger row and commits before contacting the provider. Success stores the content and marks the attempt `SUCCEEDED`; the reservation is then considered finalized and is not deducted again. A definite failure transitions the attempt to `REFUNDED` and restores credits in a transaction. Unique constraints and conditional status updates prevent duplicate refunds/finalization. See `docs/ARCHITECTURE.md`.

A network timeout/disconnect is an ambiguous provider outcome. The app marks the attempt `UNKNOWN` and keeps the reservation rather than refunding blindly. Groq does not provide an application-level idempotency guarantee in this integration, and the SDK cannot prove whether a timed-out request completed. An operator must reconcile the provider request/usage records before changing the attempt; do not automatically refund unknown attempts. This is a documented limitation, not an exactly-once guarantee across an external provider boundary.

## Authentication and security notes

Passwords are hashed with bcrypt. Sessions use random opaque tokens in HttpOnly, SameSite=Lax cookies; only SHA-256 token hashes are stored. Registration/login/logout and generation mutation routes check request origin. Server endpoints enforce strict Zod schemas, request size limits, per-user database-backed rate limits, user ownership filters, and generic error messages. SQL uses Drizzle parameterized operations. Generated text is rendered as escaped text in `<pre>`, never injected as HTML.

PostgreSQL row-level security is not enabled in this standalone deployment: it uses a trusted server-only database role and app-layer session-derived ownership checks. If deploying with Supabase or another shared database boundary, configure RLS policies and set the authenticated subject transaction-locally; do not enable policies without wiring that identity context, because it would either block legitimate requests or create a false sense of isolation.

## Deployment

Deploy as a Node.js Next.js application on Vercel or another compatible host. Provision managed PostgreSQL, set all environment variables, run `npm run db:migrate` as a release step, then deploy. Use a TLS database URL, rotate credentials, restrict database network access, and keep `GROQ_API_KEY` server-only. The Free Plan has organization-level quotas; a production workload may exceed them. Do not silently upgrade to a paid tier.

## Technical answers

See `docs/TECHNICAL_ANSWERS.md` for the five assessment responses, AI usage note template, and two-hour improvement plan.

## Current implementation status

This repository is an assessment implementation. Run all checks in your environment before claiming production readiness. End-to-end tests currently cover protected-page redirect and registration copy; provider-backed E2E generation requires a configured Groq key and is intentionally not faked.
