# Database Design — ER Diagram and Constraints

This document describes the database that is actually present in `lib/db/schema.ts` and `drizzle/0000_initial.sql`. It is documentation-only; it does not change the schema or migration.

## 1. Entity relationship diagram

```mermaid
erDiagram
    USERS ||--o| USER_CREDITS : owns
    USERS ||--o{ SESSIONS : authenticates_with
    USERS ||--o{ GENERATION_ATTEMPTS : submits
    USERS ||--o{ GENERATIONS : owns
    USERS ||--o{ CREDIT_TRANSACTIONS : records
    USERS ||--o{ USER_RATE_LIMITS : throttled_by
    GENERATION_ATTEMPTS ||--o| GENERATIONS : produces
    GENERATION_ATTEMPTS ||--o{ CREDIT_TRANSACTIONS : accounts_for

    USERS {
        uuid id PK
        varchar email UK
        text password_hash
        timestamptz created_at
    }
    SESSIONS {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz created_at
    }
    USER_CREDITS {
        uuid user_id PK,FK
        integer balance
        timestamptz created_at
        timestamptz updated_at
    }
    GENERATION_ATTEMPTS {
        uuid id PK
        uuid user_id FK
        generation_type generation_type
        integer credit_cost
        attempt_status status
        varchar idempotency_key
        varchar request_hash
        varchar provider_request_id
        text error_message
        timestamptz created_at
        timestamptz updated_at
        timestamptz reserved_at
        timestamptz lease_expires_at
    }
    GENERATIONS {
        uuid id PK
        uuid attempt_id FK,UK
        uuid user_id FK
        generation_type generation_type
        jsonb input_data
        text generated_content
        timestamptz created_at
    }
    CREDIT_TRANSACTIONS {
        uuid id PK
        uuid user_id FK
        uuid generation_attempt_id FK
        credit_transaction_type transaction_type
        integer amount
        timestamptz created_at
    }
    USER_RATE_LIMITS {
        uuid user_id FK
        timestamptz window_start
        integer request_count
    }
```

## 2. Table responsibilities

| Table | Responsibility | Important constraints |
|---|---|---|
| `users` | Account identity and password hash | Primary key; unique email |
| `sessions` | Hashed opaque session tokens and expiry | Unique token hash; user FK; user/expiry indexes |
| `user_credits` | Current available credit balance | One row per user; non-negative balance check |
| `generation_attempts` | Idempotency, reservation lifecycle, provider metadata and recovery lease | Unique `(user_id, idempotency_key)`; positive credit cost; status/lease index |
| `generations` | Persisted successful input and generated output | Unique `attempt_id`, so one attempt produces at most one generation |
| `credit_transactions` | Append-only-style audit records for grants, reservations, finalization and refunds | Unique `(generation_attempt_id, transaction_type)`; user/time index |
| `user_rate_limits` | Per-user fixed-window request counters | Unique `(user_id, window_start)` |

## 3. Enumerations

- `generation_type`: `lyrics`, `music_prompt`.
- `attempt_status`: `PENDING`, `RESERVED`, `GENERATING`, `SUCCEEDED`, `FAILED`, `REFUNDED`, `REJECTED`, `UNKNOWN`.
- `credit_transaction_type`: `INITIAL_GRANT`, `RESERVATION`, `FINALIZED`, `REFUND`.

## 4. Credit balance semantics

`user_credits.balance` is the **currently available** balance. The reservation transaction decreases it immediately so concurrent requests cannot spend the same credits. This is a temporary hold in business terms, not a final charge decision.

The corresponding ledger entries are:

| Event | `credit_transactions.transaction_type` | `amount` | Effect on `user_credits.balance` |
|---|---|---:|---:|
| New account grant | `INITIAL_GRANT` | `+10` | `+10` |
| Reserve lyrics | `RESERVATION` | `-5` | `-5` |
| Reserve music prompt | `RESERVATION` | `-2` | `-2` |
| Successful finalization | `FINALIZED` | `0` | No additional change |
| Refund lyrics | `REFUND` | `+5` | `+5` |
| Refund music prompt | `REFUND` | `+2` | `+2` |

A successful generation does not subtract credits again: the reservation already reduced the available balance. `FINALIZED` is an audit event with amount zero.

## 5. Key invariants

1. The server derives the generation type and cost; the client cannot choose a cost.
2. Available balance must never be negative (`CHECK balance >= 0`).
3. One user/idempotency-key pair identifies one logical request.
4. Reusing an idempotency key with a different request hash is a conflict.
5. One generation attempt can have at most one `generations` row.
6. One attempt can have at most one ledger event of each transaction type.
7. Refund balance restoration and the `REFUNDED` state transition happen in one database transaction.
8. The provider call is outside database transactions.
9. A timeout does not by itself prove provider failure. Ambiguous provider outcomes enter `UNKNOWN` and retain the reservation until reconciled.

## 6. Implementation notes and current limitations

- `REJECTED` exists in the enum, but the current insufficient-credit path throws inside the reservation transaction. That transaction rolls back, so it does not persist a `REJECTED` attempt row.
- `FINALIZED` is a zero-value audit record; the available balance was already reduced at reservation time.
- `credit_transactions` has a nullable `generation_attempt_id`; the unique constraint prevents duplicate event types for a non-null attempt. PostgreSQL permits multiple NULL values under this unique constraint, which allows initial grants for different users.
- `user_rate_limits` uses a composite unique key and has no separate surrogate primary key in the current migration.
- Foreign keys cascade on user/attempt deletion. For a financial-style audit ledger, a production system may instead prefer retention/soft-delete policies; that would be a schema change and is not applied here.
