# Assessment technical answers

## 1. Free AI provider selection

I selected GroqCloud because its official model and rate-limit documentation lists `openai/gpt-oss-120b` on the Free Plan and exposes an OpenAI-compatible chat-completions API suitable for both constrained text-generation tasks. At the time checked (16 December 2026), the published sample Free Plan limits for this model are 10 requests/minute, 100 requests/day, 8,000 tokens/minute, and 200,000 tokens/day, with actual organization limits shown in the console. These limits are shared at organization level and may change; the paid Developer tier is usage-billed and is not required or used by this implementation. The provider is isolated behind `AIProvider`, so another compatible provider can replace the adapter while preserving validation and credit logic.

## 2. Concurrent credit protection

The application reserves credits with one conditional PostgreSQL update that decrements only when the current balance is at least the server-computed cost. PostgreSQL serializes competing updates to the same user row, so from a 5-credit balance only one simultaneous 5-credit request can reserve successfully. Attempt creation, balance update, and reservation-ledger insert occur in one short transaction before the provider call. Unique idempotency and ledger constraints plus conditional state transitions prevent duplicate reservations and refunds.

## 3. AI coding tools used

**Editable response — replace this with the tools actually used during your implementation walkthrough:** I used [tool name/version] to [specific task, such as scaffold the Next.js route or review a schema]. One useful result was [specific correct suggestion] because [reason]. One incorrect result was [specific incorrect output], which I identified by [test/review] and corrected by [actual fix]. I verified the final behavior with [actual commands/tests]. Do not submit this answer unchanged unless it accurately describes your real tool usage.

## 4. Future Stripe subscriptions and recurring credits

I would add subscription and billing tables linked to the user, then create Stripe Checkout Sessions on the server for a selected recurring plan. The webhook endpoint must verify the Stripe signature against the raw request body before trusting events, and store Stripe event IDs under a unique constraint so duplicate deliveries are idempotent. A single database transaction would mark the invoice/event as processed, grant the recurring credits, and append a credit-ledger transaction; retries would then become safe. Stripe is deliberately not implemented in this assessment.

## 5. Investigating sudden application slowness

I would first compare frontend real-user metrics and request latency percentiles to establish when and where the regression began. Distributed traces and structured logs would separate time spent in Next.js handlers, PostgreSQL, and the AI provider, while preserving request/attempt IDs and avoiding sensitive prompt content. I would inspect database slow-query statistics, query plans, connection pool saturation, lock waits, and index usage, then compare provider latency, rate-limit responses, and retry behavior. Finally, I would reproduce the affected flow with browser performance tools, inspect bundle/network waterfalls, and validate a targeted fix with before/after metrics.

## AI usage note template

> AI assistance was used for [planning / code review / test ideas / documentation]. I reviewed and modified generated suggestions, and verified the implementation using [commands and test results]. No AI-generated test result or personal experience is claimed without verification.

## Three realistic improvements with another two hours

1. Add a scheduled reconciliation worker and operator-only workflow for `UNKNOWN` attempts, including explicit provider usage evidence and an auditable manual decision.
2. Add database-backed integration tests that exercise real concurrent transactions, idempotency races, refund retries, and cross-user authorization against disposable PostgreSQL.
3. Add a stronger operational layer: request correlation IDs, metrics for generation latency/state counts/provider 429s, and a structured health/readiness endpoint.
