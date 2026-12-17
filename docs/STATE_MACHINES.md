# State Machines

## 1. Generation-attempt state machine

```mermaid
stateDiagram-v2
    [*] --> PENDING: Attempt inserted inside reservation transaction
    PENDING --> RESERVED: Credits atomically reserved; transaction commits
    PENDING --> [*]: Insufficient balance; transaction rolls back (no persisted attempt)
    RESERVED --> GENERATING: Worker marks request as dispatched
    RESERVED --> REFUNDED: Expired reservation proven not dispatched
    GENERATING --> SUCCEEDED: Provider output persisted with generation row
    GENERATING --> REFUNDED: Definite provider failure
    GENERATING --> UNKNOWN: Provider outcome ambiguous / process lost
    UNKNOWN --> REFUNDED: Operator confirms provider did not complete
    UNKNOWN --> SUCCEEDED: Only if successful output can be safely recovered and persisted
    SUCCEEDED --> [*]
    REFUNDED --> [*]
```

### State meanings

| State | Meaning | Credit position |
|---|---|---|
| `PENDING` | Attempt row is being created inside the reservation transaction | Not externally visible before commit; no committed reservation yet |
| `RESERVED` | Required credits have been removed from available balance; provider call has not started | Temporarily held |
| `GENERATING` | Provider call is in progress or being processed | Temporarily held |
| `SUCCEEDED` | Generated content and successful attempt have been committed | Consumed; no second debit at finalization |
| `FAILED` | Failure marker in the enum/lifecycle vocabulary | Current code generally moves eligible failed attempts directly to `REFUNDED` |
| `REFUNDED` | Reservation has been returned to the available balance | Returned exactly once |
| `REJECTED` | Request could not reserve credits | Current insufficient-credit transaction rolls back; no `REJECTED` row is persisted |
| `UNKNOWN` | The provider outcome or persistence outcome cannot be established safely | Remains reserved until safe reconciliation |

## 2. Credit transaction state / ledger semantics

Credit transactions are immutable-style audit events, not a separate mutable state machine. The attempt state determines which event is expected.

```mermaid
stateDiagram-v2
    [*] --> NoReservation
    NoReservation --> Reserved: RESERVATION (-cost)
    Reserved --> Consumed: FINALIZED (0) after SUCCEEDED
    Reserved --> Returned: REFUND (+cost) after REFUNDED
    Consumed --> [*]
    Returned --> [*]
```

A new account starts with `INITIAL_GRANT (+10)`. Lyrics reserve 5; music prompts reserve 2. The `user_credits.balance` is the available balance and is changed when the reservation is made and, if needed, when the refund is made.

## 3. Allowed transitions and guards

| From | To | Guard / operation |
|---|---|---|
| `PENDING` | `RESERVED` | Conditional balance update succeeds and reservation ledger row is inserted in the same DB transaction |
| `RESERVED` | `GENERATING` | Provider dispatch path marks the attempt as generating |
| `RESERVED` | `REFUNDED` | Recovery proves provider call was not started; balance restore and refund ledger insert are atomic |
| `GENERATING` | `SUCCEEDED` | Provider returned content and finalization transaction persists generation + status + audit event |
| `GENERATING` | `REFUNDED` | Provider failure is definite; refund transaction wins conditional status update |
| `GENERATING` | `UNKNOWN` | Network/provider outcome or worker outcome is ambiguous |
| `UNKNOWN` | `REFUNDED` | Operator verifies provider did not complete; guarded reconciliation transaction |
| `UNKNOWN` | `SUCCEEDED` | Only if actual generated output is recovered and can be persisted safely; no such automatic Groq retrieval is assumed by this project |

Terminal states for normal processing: `SUCCEEDED`, `REFUNDED`. `UNKNOWN` is a parked/reconciliation state, not a success or failure.

## 4. Important timeout distinction

- **Browser/frontend timeout:** the browser stopped waiting. It does not change the backend attempt state and does not itself cause a refund. The backend may still complete and persist the generation.
- **Provider/network timeout with ambiguous outcome:** transition `GENERATING -> UNKNOWN`; do not infer that Groq did not generate the content.
- **Definite provider failure:** transition `GENERATING -> REFUNDED` in one database transaction.
- **Crash while still `RESERVED`:** recovery may refund only when the architecture guarantees that the provider call cannot have started before the state becomes `GENERATING`.
- **Crash while `GENERATING`:** recovery moves to `UNKNOWN`, not directly to `REFUNDED`.

## 5. Safety invariants

1. Never call Groq before a successful reservation.
2. Never hold a PostgreSQL transaction open during the external AI call.
3. Never debit a second time when moving `RESERVED/GENERATING -> SUCCEEDED`.
4. Never restore credits unless the attempt's guarded transition to `REFUNDED` succeeds.
5. Never refund an `UNKNOWN` attempt solely because a timeout or lease expiry occurred.
6. Never let a retry with the same idempotency key reserve credits a second time.
7. Never allow two concurrent reservations to reduce the same user's available balance below zero.
8. Persist the generated output and `SUCCEEDED` state in the same database transaction.
