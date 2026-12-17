# Database Transactions and End-to-End Flows

This document maps the important application use cases to their PostgreSQL transaction boundaries. It reflects the current source code and does not change application behavior.

## 1. Registration — create user, initial credits and ledger grant

All three inserts are atomic. Session creation occurs after this transaction in the current route.

```mermaid
sequenceDiagram
    autonumber
    actor Browser
    participant API as Register API
    participant DB as PostgreSQL
    Browser->>API: POST /api/auth/register
    API->>API: Validate email/password, hash password
    API->>DB: BEGIN
    API->>DB: INSERT users
    API->>DB: INSERT user_credits(balance = 10)
    API->>DB: INSERT credit_transactions(INITIAL_GRANT, +10)
    API->>DB: COMMIT
    API->>DB: Create session (separate operation)
    API-->>Browser: 201 Created + user
```

If any insert inside the transaction fails, the user, credit row and initial grant all roll back. Session creation is after the account transaction; if it fails, the account still exists and the user can log in again.

## 2. Login and logout

```mermaid
sequenceDiagram
    autonumber
    actor Browser
    participant API as Auth API
    participant DB as PostgreSQL
    Browser->>API: POST /api/auth/login
    API->>DB: SELECT user by normalized email
    API->>API: Verify password hash
    API->>DB: INSERT session token hash (createSession)
    API-->>Browser: Set secure session cookie
    Browser->>API: POST /api/auth/logout
    API->>DB: DELETE current session (destroySession)
    API-->>Browser: Logout success + clear cookie
```

Login is a sequence of reads and a session insert, not one multi-table credit transaction. Logout deletes the current session and clears its cookie.

## 3. Successful generation — reservation transaction, provider call, finalization transaction

The database transaction is intentionally not held open while calling Groq.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API as Generation API
    participant DB as PostgreSQL
    participant AI as Groq provider
    User->>API: POST generation + Idempotency-Key
    API->>API: Authenticate, origin/rate/body/schema checks
    API->>DB: BEGIN T1 — reserveCredits
    API->>DB: INSERT generation_attempts(PENDING)
    API->>DB: Conditional UPDATE user_credits: balance >= cost, subtract cost
    API->>DB: INSERT credit_transactions(RESERVATION, -cost)
    API->>DB: UPDATE attempt to RESERVED + lease
    API->>DB: COMMIT T1
    API->>DB: UPDATE attempt RESERVED -> GENERATING
    API->>AI: Generate lyrics or music prompt (no DB transaction open)
    AI-->>API: Successful generated content + optional request ID
    API->>DB: BEGIN T2 — finalizeGeneration
    API->>DB: Lock/read owned attempt and verify state
    API->>DB: UPDATE attempt -> SUCCEEDED
    API->>DB: INSERT generations (unique attempt_id)
    API->>DB: INSERT credit_transactions(FINALIZED, 0)
    API->>DB: COMMIT T2
    API->>DB: Read current available balance
    API-->>User: Generated content + available credits
```

`T1` protects the reservation from concurrent spending. `T2` atomically persists the output, success state and finalization audit record. The reservation's earlier balance decrement is the only deduction.

## 4. Insufficient credits

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API
    participant DB as PostgreSQL
    User->>API: Request generation
    API->>DB: BEGIN reservation transaction
    API->>DB: INSERT PENDING attempt
    API->>DB: UPDATE user_credits WHERE balance >= required_cost
    DB-->>API: Zero rows updated
    API->>DB: ROLLBACK
    API-->>User: 402 INSUFFICIENT_CREDITS
```

The current code throws inside the transaction. The attempt insert is rolled back too; it does not leave a persisted `REJECTED` attempt. No provider request is made and no balance is deducted.

## 5. Definite provider failure — refund

Examples include a provider response that the adapter classifies as a definite rejection or another known non-execution failure.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API
    participant AI as Groq provider
    participant DB as PostgreSQL
    User->>API: Generate request
    API->>DB: T1 reserve credits and commit
    API->>DB: Mark attempt GENERATING
    API->>AI: Generate
    AI-->>API: Definite failure
    API->>DB: BEGIN refund transaction
    API->>DB: Read attempt, require RESERVED/GENERATING
    API->>DB: Conditional state update -> REFUNDED
    API->>DB: Restore user_credits by credit_cost
    API->>DB: INSERT credit_transactions(REFUND, +cost)
    API->>DB: COMMIT refund transaction
    API-->>User: Safe provider error, credits returned
```

The state transition, balance restoration and refund ledger insert must commit or roll back together. Repeated refund calls see a terminal state and do not restore the balance again.

## 6. Ambiguous provider timeout / network failure — UNKNOWN

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API
    participant AI as Groq provider
    participant DB as PostgreSQL
    User->>API: Generate request
    API->>DB: T1 reserve credits and commit
    API->>DB: Mark attempt GENERATING
    API->>AI: Generate request
    Note over AI,API: Connection times out, provider outcome cannot be proven
    API->>DB: UPDATE attempt -> UNKNOWN
    Note over DB: Reservation remains deducted from available balance
    API-->>User: 503 outcome unknown, request needs reconciliation
```

This is deliberately different from a definite provider failure. The provider may have completed the generation even though the application did not receive its response. Do not automatically refund solely because a network timeout occurred. The current `reconcile:unknown` script is an operator-assisted refund path and must only be used after confirming the provider did not complete the request.

## 7. Frontend timeout while backend continues

```mermaid
sequenceDiagram
    autonumber
    actor Browser
    participant API as Next.js API
    participant DB as PostgreSQL
    participant AI as Groq provider
    Browser->>API: POST generation
    API->>DB: Reserve credits, commit
    API->>DB: Mark GENERATING
    API->>AI: Generate
    Note over Browser: Browser fetch timeout / navigation / tab closed
    Note over API,AI: Backend request may continue
    AI-->>API: Successful output
    API->>DB: T2 persist generation + SUCCEEDED + FINALIZED
    Note over DB: Credits remain consumed for successful generation
    Browser->>API: Later request history/status
    API->>DB: Read persisted generation
    API-->>Browser: Return saved result
```

A browser timeout is not a provider failure signal. If the backend completes and persists the result, the generation is successful and the reserved credits remain consumed. If the backend later establishes a definite failure, it refunds. If provider outcome is ambiguous, it follows the `UNKNOWN` path.

## 8. Idempotency — same key, same payload

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant API
    participant DB as PostgreSQL
    Client->>API: Request (key K, payload P)
    API->>DB: Insert attempt with unique (user_id, K)
    API->>DB: Reserve credits once
    API-->>Client: Initial processing/result
    Client->>API: Retry (same key K, same payload P)
    API->>DB: Unique conflict, load existing attempt
    API->>DB: Compare request_hash, load generation if present
    alt Existing generation exists
        API-->>Client: Replay existing generation, no new reservation
    else Existing attempt still processing / terminal without result
        API-->>Client: 409 in-progress/already-processed, no new reservation
    end
```

The unique index is the cross-instance guard. The request hash prevents one idempotency key from being reused for different inputs.

## 9. Idempotency conflict — same key, different payload

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant API
    participant DB as PostgreSQL
    Client->>API: First request (key K, payload P1)
    API->>DB: Persist attempt with hash H1
    Client->>API: Second request (key K, payload P2)
    API->>DB: Unique conflict, read existing attempt
    API->>API: Compare H1 with hash(P2)
    API-->>Client: 409 IDEMPOTENCY_CONFLICT
    Note over DB: No second reservation and no second provider call
```

## 10. Concurrent requests — one remaining lyric-generation budget

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant APIA as Request A
    participant APIB as Request B
    participant DB as PostgreSQL
    Note over DB: Available balance = 5, each lyrics request costs 5
    Client->>APIA: Lyrics request A
    Client->>APIB: Lyrics request B
    APIA->>DB: Conditional UPDATE balance = balance - 5 WHERE balance >= 5
    DB-->>APIA: One row updated, balance = 0
    APIB->>DB: Same conditional UPDATE
    DB-->>APIB: Zero rows updated
    APIB-->>Client: 402 insufficient credits
    APIA->>APIA: Only request A calls provider
```

PostgreSQL serializes conflicting row updates. The conditional update ensures the second request sees the reduced balance and cannot overspend.

## 11. Crash after reservation but before provider call

```mermaid
sequenceDiagram
    autonumber
    participant API
    participant DB as PostgreSQL
    participant Job as recover:stale
    API->>DB: T1 reserve credits, status RESERVED, set lease, commit
    Note over API: Process crashes before provider call / before markGenerating
    Job->>DB: BEGIN, select expired RESERVED rows FOR UPDATE SKIP LOCKED
    Job->>DB: Conditional state change -> REFUNDED
    Job->>DB: Restore reserved credits + insert REFUND ledger row
    Job->>DB: COMMIT
```

The recovery script treats an expired `RESERVED` attempt as safe to refund because the current request flow changes the state to `GENERATING` before calling the provider. The operational lease must be configured longer than the expected gap between reservation and provider dispatch.

## 12. Crash while GENERATING / provider outcome unknown

```mermaid
sequenceDiagram
    autonumber
    participant API
    participant AI as Groq provider
    participant DB as PostgreSQL
    participant Job as recover:stale
    API->>DB: Mark attempt GENERATING
    API->>AI: Send generation request
    Note over API: Process crashes / worker disappears
    Job->>DB: Find expired GENERATING attempt FOR UPDATE SKIP LOCKED
    Job->>DB: Change status GENERATING -> UNKNOWN
    Note over DB: No refund is issued automatically
    Note over DB,AI: Operator/provider reconciliation is required
```

A `GENERATING` attempt may already have reached Groq. A stale lease is evidence that the worker stopped reporting progress, not proof that Groq failed.

## 13. Provider success but database finalization fails

```mermaid
sequenceDiagram
    autonumber
    participant API
    participant AI as Groq provider
    participant DB as PostgreSQL
    API->>AI: Generate request
    AI-->>API: Successful generated content
    API->>DB: BEGIN finalization transaction
    DB-->>API: Persistence/commit error
    Note over API: Provider success is known, but generation row may not be committed
    API->>DB: Mark attempt UNKNOWN if possible
    Note over DB: Reservation retained, no automatic refund
    API-->>API: Requires safe recovery/manual handling
```

The provider may have consumed quota and generated output. Refunding automatically would let the user receive a free generation if the output had in fact been generated. The current project does not have a provider response-retrieval store, so recovery may require operator investigation.

## 14. Duplicate finalization or refund attempts

```mermaid
sequenceDiagram
    autonumber
    participant WorkerA
    participant WorkerB
    participant DB as PostgreSQL
    par Duplicate finalization
        WorkerA->>DB: T2 conditional attempt transition + unique generation insert
    and
        WorkerB->>DB: T2 conditional attempt transition + unique generation insert
    end
    Note over DB: Only one transition/unique generation can commit
    par Duplicate refund
        WorkerA->>DB: Conditional transition to REFUNDED
    and
        WorkerB->>DB: Conditional transition to REFUNDED
    end
    Note over DB: Only the transaction that changes an eligible state restores balance
```

The implementation uses conditional status updates, the unique generation `attempt_id`, and unique credit transaction `(attempt_id, transaction_type)` constraints. A refund must only restore the balance if that invocation successfully performs the state transition.

## 15. Read-only history and balance queries

These are reads, not credit-changing transactions:

- `GET /api/credits`: read the authenticated user's `user_credits.balance`.
- `GET /api/generations`: read only rows owned by the authenticated user, newest first, with a bounded page size.
- `GET /api/generations/:id`: read one generation constrained by both generation ID and authenticated user ID.

No AI provider call or credit mutation occurs in these endpoints.

## 16. Generation rate-limit counter — atomic upsert

The fixed-window limiter uses one PostgreSQL `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement. It is atomic at the statement level; the application does not open an explicit multi-statement transaction for it.

```mermaid
sequenceDiagram
    autonumber
    participant API
    participant DB as PostgreSQL
    API->>DB: INSERT user_rate_limits(user_id, window_start, count=1)
    alt First request in this minute
        DB-->>API: RETURNING count=1
    else Counter row already exists
        DB->>DB: ON CONFLICT increment request_count atomically
        DB-->>API: RETURNING incremented count
    end
    alt Count <= configured limit
        API-->>API: Continue generation request
    else Count > configured limit
        API-->>API: Return 429 RATE_LIMITED
    end
```

The rate-limit counter increment is not rolled back when the request is later rejected for insufficient credits or provider failure. This is intentional: it counts attempted requests.

## 17. Attempt state update — mark as GENERATING

`markGenerating` is a single conditional `UPDATE`, not a multi-statement transaction. It only changes an attempt still in `RESERVED`.

```mermaid
sequenceDiagram
    autonumber
    participant Service
    participant DB as PostgreSQL
    Service->>DB: UPDATE attempt SET status=GENERATING WHERE id=? AND status=RESERVED RETURNING id
    alt One row returned
        DB-->>Service: Dispatch may proceed
    else No row returned
        DB-->>Service: State conflict, provider must not be called
    end
```

## 18. Failed database commit / rollback boundaries

```mermaid
flowchart TD
    A[Start DB transaction] --> B[Write attempt / balance / ledger or generation / status / ledger]
    B --> C{All statements succeed?}
    C -- Yes --> D[COMMIT: all changes become visible]
    C -- No --> E[ROLLBACK: none of this transaction's changes persist]
    D --> F[Continue to next external step]
    E --> G[Return/retry/recover according to operation]
```

This applies separately to reservation, registration, finalization, and refund transactions. It does not include the external Groq request: PostgreSQL cannot atomically commit or roll back a third-party HTTP request.

## 19. Read-only endpoints

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API
    participant DB as PostgreSQL
    User->>API: GET /api/credits or /api/generations
    API->>API: Resolve authenticated user ID from session
    API->>DB: SELECT with user_id ownership predicate
    DB-->>API: User's balance/history only
    API-->>User: JSON response
```

These endpoints do not mutate credits or call Groq. The generation-detail endpoint additionally filters by both the requested generation ID and authenticated user ID.

## 20. Late provider response after a terminal decision

```mermaid
sequenceDiagram
    autonumber
    participant API as Original request worker
    participant DB as PostgreSQL
    participant AI as Groq
    API->>AI: Start generation
    Note over API,AI: Network outcome is ambiguous, attempt becomes UNKNOWN
    Note over DB: Operator may refund only after confirming provider did not complete
    AI-->>API: Late response arrives
    API->>DB: Finalize only if attempt is still RESERVED/GENERATING
    DB-->>API: Conditional transition rejected for UNKNOWN/REFUNDED
    Note over API,DB: Do not silently turn a refunded attempt into success
```

The application must not accept a late result after a terminal refund. This is why an operator must not classify an unknown attempt as failed without reliable provider-side evidence.