# Architecture

## Boundaries

- **Presentation:** App Router pages and client components under `app/` and `components/`.
- **HTTP/application:** Route handlers parse requests, require a session, enforce origin/rate/size checks, validate strict payloads, and map errors.
- **Domain:** `lib/credits/service.ts` owns costs, reservations, finalization, and refunds; `lib/services/generation.ts` coordinates a generation use case.
- **Persistence:** Drizzle schema and PostgreSQL migrations under `lib/db/` and `drizzle/`.
- **AI adapter:** `AIProvider` interface in `lib/ai/provider.ts`; Groq implementation is replaceable without changing domain credit logic.
- **Identity/security:** Opaque cookie sessions, password hashing, request origin validation, and rate limiting under `lib/auth` and `lib/security`.

## Generation lifecycle

1. The route authenticates the session before parsing or contacting the provider.
2. Strict Zod schema validates the exact feature contract. Unexpected fields (including `userId`, `credits`, `systemPrompt`, `model`, `provider`, `admin`, `execute`, and `tools`) are rejected.
3. A required idempotency key and stable request fingerprint are checked. Reusing a key with different input returns conflict.
4. In a short transaction: create attempt, atomically decrement available credits only if sufficient, insert reservation ledger entry, set `RESERVED`, and commit.
5. Mark `GENERATING`, then call the provider outside any DB transaction/row lock.
6. On success, transactionally store output, set `SUCCEEDED`, and add a zero-value `FINALIZED` audit event. No second balance decrement occurs.
7. On a definite provider error, conditionally transition to `REFUNDED`, restore credits, and insert a refund ledger entry. Repeated refund calls become no-ops.
8. On ambiguous network failure, set `UNKNOWN`, retain the reservation, and require reconciliation. A lease timestamp is recorded for operational recovery.

## Concurrency

For a 5-credit balance and two simultaneous 5-credit requests, PostgreSQL serializes conflicting row updates. The conditional `UPDATE user_credits SET balance = balance - cost WHERE user_id = ... AND balance >= cost RETURNING balance` allows one reservation. The other sees no returned row and gets HTTP 402. The provider is called only after reservation succeeds. Unique `(user_id, idempotency_key)` and `(attempt_id, transaction_type)` constraints protect retries and duplicate ledger events.

## Persistence model

- `users`: account credentials.
- `sessions`: hashed opaque token, owner, expiry.
- `user_credits`: currently available balance (never negative).
- `generation_attempts`: state machine, cost, request fingerprint, idempotency key, provider ID, lease.
- `generations`: successful generated input/output; one per attempt.
- `credit_transactions`: initial grant, reservation, finalization audit, refund.
- `user_rate_limits`: fixed-window per-user counters.

The balance is a materialized available-credit value, with `credit_transactions` as the audit trail. The `recover:stale` operator job refunds expired `RESERVED` attempts only; this state is set before the provider call, so an expired reservation in that state is safe to release. Stale `GENERATING` attempts are moved to `UNKNOWN`, never automatically refunded. Run the recovery job on a schedule in a deployed environment.

## API contract

Errors follow `{ success: false, error: { code, message, details? } }`. Statuses include 401 unauthenticated, 400 validation, 402 insufficient credits, 404 missing/foreign resource, 409 idempotency/state conflict, 429 rate limit, 502 definite provider failure, and 503 uncertain provider outcome.

## Important trade-offs

- A modular monolith is appropriate for two synchronous AI workflows and keeps transaction boundaries understandable.
- PostgreSQL is authoritative for credits and idempotency; in-memory locks would not work across instances.
- The provider call cannot participate in a PostgreSQL transaction. This creates an unavoidable distributed failure window; `UNKNOWN` avoids a potentially incorrect refund.
- The current rate limiter is database-backed and works across instances, but fixed windows can allow bursts at minute boundaries.
- Custom auth avoids introducing an external identity dependency for the assessment. A mature hosted identity provider is preferable for production MFA, password reset, breach detection, and account recovery.

## Manual UNKNOWN reconciliation

`scripts/reconcile-unknown.ts` can refund an attempt only after an operator verifies in the provider console that the provider definitely did not complete the request. It requires `CONFIRM_REFUND_UNKNOWN=YES` and locks the attempt row before changing state and credit balance. It cannot reconstruct a successful response that was lost after provider completion; such cases require a provider-supported replay/retrieval path or manual customer support. Do not refund merely because a lease expired.
