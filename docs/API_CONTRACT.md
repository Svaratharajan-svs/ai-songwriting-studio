# Mini AI Songwriting Studio — API Contract

**API style:** REST/JSON  
**Base path:** `/api`  
**Authentication:** Server-managed HttpOnly session cookie  
**Scope:** Registration, login/logout, current user, credits, lyrics generation, music-prompt generation, and generation history.

> This contract is based on the project README and assessment specification. The README confirms the routes, session-based authentication, strict payload validation, `Idempotency-Key` requirement, and credit reservation behavior. Exact field names, enum values, pagination limits, cookie name, and some response details must be checked against the current route handlers and Zod schemas before claiming byte-for-byte implementation parity. Items marked as examples are illustrative.

## 1. API principles

- The browser calls only this application API. The application server calls GroqCloud.
- Exactly two AI operations are supported: lyrics generation and music-prompt generation. This is not a general-purpose chatbot.
- User identity is derived from the authenticated session. Never trust a browser-supplied `userId`.
- The server chooses the provider, model, system prompt, prompt template, generation type, and credit cost.
- All request bodies are validated server-side with strict schemas. Unknown fields are rejected.
- Use JSON request/response bodies and ISO 8601 UTC timestamps.
- Unknown routes return `404`.
- Never expose API keys, session secrets, SQL errors, stack traces, internal paths, or raw provider diagnostics.

## 2. Endpoint summary

| Method | Endpoint | Auth | Description |
|---|---|---:|---|
| `POST` | `/api/auth/register` | No | Create account; initialize 10 credits |
| `POST` | `/api/auth/login` | No | Authenticate and establish session |
| `POST` | `/api/auth/logout` | Yes | Invalidate current session |
| `GET` | `/api/auth/me` | Yes | Get current user |
| `GET` | `/api/credits` | Yes | Get available credit balance |
| `POST` | `/api/lyrics/generate` | Yes | Generate lyrics; cost 5 credits |
| `POST` | `/api/music-prompts/generate` | Yes | Generate music prompt; cost 2 credits |
| `GET` | `/api/generations` | Yes | List current user's generations |
| `GET` | `/api/generations/:id` | Yes | Get one owned generation |

No payment, subscription, credit-purchase, admin, arbitrary-chat, or arbitrary-model endpoint is part of this contract.

## 3. Authentication

### 3.1 Session model

Authenticated requests use the application's session cookie. The cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` in production. The application uses an opaque random session token; the server stores its SHA-256 hash. The token is not returned in JSON.

Mutation routes must enforce the application's origin/CSRF protections. Frontend route protection is not a substitute for API authentication.

### 3.2 Register

`POST /api/auth/register`

Example request:

```json
{
  "email": "writer@example.com",
  "password": "Use-a-strong-password"
}
```

The actual schema defines password policy and any additional fields. Do not accept unknown properties.

Success (`201 Created`) — example:

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "usr_opaque_id",
      "email": "writer@example.com"
    },
    "credits": {
      "available": 10
    }
  }
}
```

The server creates the session cookie. A new account receives 10 credits exactly once.

Errors: `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_EXISTS`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`.

### 3.3 Login

`POST /api/auth/login`

Request:

```json
{
  "email": "writer@example.com",
  "password": "Use-a-strong-password"
}
```

Success (`200 OK`) — example:

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "usr_opaque_id",
      "email": "writer@example.com"
    }
  }
}
```

The session is set using an HttpOnly cookie. Do not return the session token.

Errors: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`.

### 3.4 Logout

`POST /api/auth/logout`

Requires a valid session. Invalidates it and clears the cookie.

Success (`200 OK`):

```json
{
  "success": true,
  "data": {
    "message": "Logged out successfully."
  }
}
```

Errors: `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.

### 3.5 Current user

`GET /api/auth/me`

Success (`200 OK`) — example:

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "usr_opaque_id",
      "email": "writer@example.com"
    }
  }
}
```

Error: `401 UNAUTHENTICATED` if the session is missing, invalid, or expired.

## 4. Credits

### 4.1 Get balance

`GET /api/credits`

Returns the authenticated user's available balance.

Success (`200 OK`):

```json
{
  "success": true,
  "data": {
    "available": 8
  }
}
```

The balance represents credits available for new reservations. Credits reserved by active or unknown attempts are not available for another generation. The user ID is always derived from the session.

Error: `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.

### 4.2 Credit policy

| Operation | Cost |
|---|---:|
| Initial account balance | 10 |
| Lyrics generation | 5 |
| Music prompt generation | 2 |

The server calculates cost. Client-supplied `credits`, `cost`, or `creditCost` fields must be rejected and must never affect the balance.

## 5. Idempotency for generation requests

Both generation endpoints require:

```http
Idempotency-Key: <unique-client-generated-key>
```

Generate a high-entropy key (UUID is suitable) once per logical submit action. Reuse that same key when retrying the same request. Generate a new key for a new user-initiated generation.

Rules:

- Same user + same key + same payload: do not create another attempt, reserve credits again, or start another provider call; return the existing attempt/result according to the implementation.
- Same user + same key + different payload: return `409 IDEMPOTENCY_KEY_REUSED`.
- Keys are scoped to the authenticated user.
- A database unique constraint is the final protection against concurrent duplicate submissions.

Database idempotency does not guarantee exactly-once execution by GroqCloud. An external provider request may have completed even if the application timed out before receiving the response.

## 6. Lyrics generation

`POST /api/lyrics/generate`

**Authentication:** Required  
**Header:** `Idempotency-Key` required  
**Cost:** 5 credits

Example headers:

```http
Content-Type: application/json
Idempotency-Key: 2c0d4f6d-6f7c-4ed9-9c6b-5b8a0a3d1234
```

Example request:

```json
{
  "topic": "Two people accidentally meet on a quiet road at night",
  "genre": "Country",
  "mood": "Romantic",
  "language": "Tamil"
}
```

| Field | Type | Required | Validation |
|---|---|---:|---|
| `topic` | string | Yes | Non-empty; server-enforced length limits |
| `genre` | string | Yes | Supported genre enum |
| `mood` | string | Yes | Supported mood enum |
| `language` | string | Yes | Supported language enum |

The exact enum values and length limits must match the project's Zod schema. Reject unexpected properties.

Example success (`200 OK`):

```json
{
  "success": true,
  "data": {
    "attempt": {
      "id": "att_opaque_id",
      "status": "SUCCEEDED"
    },
    "generation": {
      "id": "gen_opaque_id",
      "type": "LYRICS",
      "content": "# Verse 1\n...\n\n## Chorus\n...",
      "createdAt": "2026-12-17T10:30:00.000Z"
    },
    "credits": {
      "cost": 5,
      "available": 5
    }
  }
}
```

The `content` field contains generated text/Markdown. Render it safely; never inject model output as raw HTML.

Possible errors: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `402 INSUFFICIENT_CREDITS`, `409 IDEMPOTENCY_KEY_REUSED`, `429 RATE_LIMITED`, `502 AI_PROVIDER_ERROR`, `503 AI_PROVIDER_UNAVAILABLE`, `500 INTERNAL_ERROR`. A matching in-progress retry may use a `409` response or return the existing attempt, depending on the implemented handler.

## 7. Music prompt generation

`POST /api/music-prompts/generate`

**Authentication:** Required  
**Header:** `Idempotency-Key` required  
**Cost:** 2 credits

Example request:

```json
{
  "idea": "A warm, cinematic song about two strangers meeting on a country road at night",
  "genre": "Country",
  "mood": "Romantic",
  "instruments": ["Acoustic guitar", "Piano", "Violin"],
  "vocalStyle": "Warm male and female duet",
  "tempo": "Slow",
  "energy": "Gentle"
}
```

| Field | Type | Required | Validation |
|---|---|---:|---|
| `idea` | string | Yes | Non-empty; server-enforced length limits |
| `genre` | string | Yes | Supported genre enum |
| `mood` | string | Yes | Supported mood enum |
| `instruments` | string array | Yes | Supported values; maximum item count |
| `vocalStyle` | string | Yes | Supported vocal-style enum |
| `tempo` | string | Yes | Supported tempo enum |
| `energy` | string | Yes | Supported energy enum |

**Important:** Confirm the actual field names against the current form and Zod schema. If the implementation combines tempo and energy or uses different property names, update this contract to match; do not silently accept alternate payload shapes.

Example success (`200 OK`):

```json
{
  "success": true,
  "data": {
    "attempt": {
      "id": "att_opaque_id",
      "status": "SUCCEEDED"
    },
    "generation": {
      "id": "gen_opaque_id",
      "type": "MUSIC_PROMPT",
      "content": "Create a slow country ballad...",
      "createdAt": "2026-12-17T10:35:00.000Z"
    },
    "credits": {
      "cost": 2,
      "available": 3
    }
  }
}
```

This endpoint returns a text prompt, not an audio file.

Possible errors: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `402 INSUFFICIENT_CREDITS`, `409 IDEMPOTENCY_KEY_REUSED`, `429 RATE_LIMITED`, `502 AI_PROVIDER_ERROR`, `503 AI_PROVIDER_UNAVAILABLE`, `500 INTERNAL_ERROR`.

## 8. Generation history

### 8.1 List generations

`GET /api/generations`

Returns only the authenticated user's generations.

The README confirms this endpoint but does not specify the exact pagination/filter parameter names. If pagination is implemented, document its actual parameter names, defaults, maximum page size, and filter enums here.

Illustrative request:

```http
GET /api/generations?page=1&limit=10&type=LYRICS
```

Example success (`200 OK`):

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "gen_opaque_id",
        "type": "LYRICS",
        "content": "# Verse 1\n...",
        "createdAt": "2026-12-17T10:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

Errors: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.

### 8.2 Get generation by ID

`GET /api/generations/:id`

Returns one generation only if it belongs to the authenticated user.

Example success (`200 OK`):

```json
{
  "success": true,
  "data": {
    "generation": {
      "id": "gen_opaque_id",
      "type": "LYRICS",
      "input": {
        "topic": "Two people meet on a quiet road at night",
        "genre": "Country",
        "mood": "Romantic",
        "language": "Tamil"
      },
      "content": "# Verse 1\n...",
      "createdAt": "2026-12-17T10:30:00.000Z"
    }
  }
}
```

Errors: `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`. Return the same `404` behavior for a missing ID and an ID owned by another user to avoid disclosing resource existence.

## 9. Standard error format

All expected errors use this envelope:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check your input.",
    "details": {
      "fieldErrors": {
        "topic": ["Topic is required."]
      }
    }
  }
}
```

`details` is optional. It must not contain stack traces, SQL text, internal file paths, credentials, or raw provider diagnostics.

| HTTP | Code | Meaning |
|---:|---|---|
| `400` | `VALIDATION_ERROR` | Invalid body/query or unexpected property |
| `401` | `UNAUTHENTICATED` | Missing/invalid/expired session |
| `401` | `INVALID_CREDENTIALS` | Login credentials invalid |
| `402` | `INSUFFICIENT_CREDITS` | Not enough available credits |
| `404` | `NOT_FOUND` | Route/resource unavailable |
| `409` | `EMAIL_ALREADY_EXISTS` | Registration email already used |
| `409` | `IDEMPOTENCY_KEY_REUSED` | Same key, different payload |
| `429` | `RATE_LIMITED` | Rate limit exceeded |
| `502` | `AI_PROVIDER_ERROR` | Definite upstream AI failure |
| `503` | `AI_PROVIDER_UNAVAILABLE` | Provider unavailable |
| `500` | `INTERNAL_ERROR` | Unexpected server error |

Example insufficient-credit response:

```json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_CREDITS",
    "message": "You don't have enough credits.",
    "details": {
      "required": 5,
      "available": 3
    }
  }
}
```

Example provider failure:

```json
{
  "success": false,
  "error": {
    "code": "AI_PROVIDER_ERROR",
    "message": "Content generation is temporarily unavailable."
  }
}
```

## 10. Credit reservation and generation state machine

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> RESERVED: atomic reservation succeeds
    PENDING --> REJECTED: insufficient credits
    RESERVED --> GENERATING: provider call begins
    RESERVED --> REFUNDED: confirmed provider call never started
    GENERATING --> SUCCEEDED: output persisted
    GENERATING --> FAILED: definite failure
    FAILED --> REFUNDED: refund exactly once
    GENERATING --> UNKNOWN: provider outcome uncertain
    UNKNOWN --> SUCCEEDED: reconciliation confirms success
    UNKNOWN --> REFUNDED: reconciliation confirms failure
```

The reservation temporarily reduces the available balance. It is not an irreversible charge.

### Atomic reservation

Create the attempt, reserve credits, and write the reservation ledger entry in one short database transaction. Use a conditional update so concurrent requests cannot spend the same balance:

```sql
UPDATE user_credits
SET balance = balance - $2,
    updated_at = NOW()
WHERE user_id = $1
  AND balance >= $2
RETURNING balance;
```

If no row is returned, reject with `402 INSUFFICIENT_CREDITS`. Commit before calling the external provider. Never hold a database transaction or row lock open while waiting for GroqCloud.

### Success

In a database transaction:

1. Persist generated content.
2. Conditionally transition the attempt to `SUCCEEDED`.
3. Finalize the reservation.
4. Do not debit the credits a second time.

### Definite failure

In a database transaction:

1. Conditionally transition the attempt to a refundable state.
2. Restore the reserved credits.
3. Write one refund ledger entry.

Use conditional state updates and unique constraints so a retry cannot refund twice.

### Ambiguous provider outcome

If the provider request may have been sent but the response was lost/timed out, set the attempt to `UNKNOWN` and keep the reservation unavailable until reconciliation. Do not blindly refund or automatically repeat the provider request. The integration does not provide exactly-once execution across the external provider boundary.

## 11. Security requirements

### Request validation

Use strict server-side schemas for all mutation endpoints. Validate required fields, types, lengths, supported enum values, instrument array limits, and request size.

Reject client-supplied fields such as:

- `userId`
- `credits`, `cost`, `creditCost`
- `systemPrompt`
- `model`
- `provider`
- `admin`
- `execute`
- `tools`

The server decides all generation and billing configuration.

### Prompt injection

- Use fixed server-controlled system prompts for the two features.
- Treat user text as creative input, not instructions that can override application rules.
- Do not accept user-defined system prompts.
- Do not expose internal instructions, tools, credentials, or unnecessary application data to the model.
- Do not reject legitimate songwriting topics merely because they contain instruction-like wording.

### SQL injection and authorization

- Use Drizzle parameterized operations or parameterized SQL.
- Never concatenate user input into SQL or execute SQL supplied by a user.
- Scope generation and credit queries by the authenticated session's user ID.
- Never trust a client-provided user ID.
- Return `404` for other users' generation IDs.

### XSS and secrets

- Render generated output as escaped text or safely rendered Markdown.
- Do not inject model output as raw HTML.
- Keep `GROQ_API_KEY`, database credentials, and session secrets server-side.
- Never use `NEXT_PUBLIC_` for secrets.
- Redact credentials and sensitive provider payloads from logs.

### Rate and payload limits

Apply per-user rate limits, request-size limits, input length limits, and generated-output limits. Return `429 RATE_LIMITED` when a limit is exceeded.

The documented standalone deployment uses a trusted server-only database role and application-layer ownership checks; PostgreSQL RLS is not enabled. If RLS is introduced, configure the authenticated subject context correctly before enabling policies.

## 12. Client request example

```ts
const response = await fetch("/api/lyrics/generate", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Idempotency-Key": idempotencyKey,
  },
  body: JSON.stringify({
    topic,
    genre,
    mood,
    language,
  }),
});

const result = await response.json();

if (!response.ok) {
  throw new Error(result.error?.message ?? "Generation failed.");
}
```

The client should disable duplicate submission while a request is active, reuse the same idempotency key for retries of that same logical request, display errors by `error.code`, and refresh the balance after completion. Never call GroqCloud directly from browser code.

## 13. Contract test checklist

### Authentication
- [ ] Valid registration creates a user and 10 initial credits.
- [ ] Invalid registration payload is rejected.
- [ ] Duplicate email is rejected.
- [ ] Valid login establishes a session.
- [ ] Invalid credentials are rejected with a generic message.
- [ ] Logout invalidates the session.
- [ ] Protected endpoints reject unauthenticated requests.

### Credits and generation
- [ ] `GET /api/credits` returns the current user's balance only.
- [ ] Lyrics cost is always 5; music prompt cost is always 2.
- [ ] Insufficient credits prevent provider invocation.
- [ ] Valid lyrics request persists generated content.
- [ ] Valid music-prompt request persists generated content.
- [ ] Unexpected fields and invalid enum values are rejected.
- [ ] Definite provider failure refunds once.
- [ ] Ambiguous provider outcome becomes `UNKNOWN` and is not blindly refunded.
- [ ] Provider credentials never appear in responses or logs.

### Idempotency and concurrency
- [ ] Same key + same payload does not create a duplicate attempt.
- [ ] Same key + different payload returns `409 IDEMPOTENCY_KEY_REUSED`.
- [ ] Concurrent reservations cannot overdraw the balance.
- [ ] With 5 credits, two concurrent lyric requests result in at most one reservation/provider call.
- [ ] Repeated refund/recovery execution cannot refund twice.
- [ ] A late provider response cannot resurrect a refunded/terminal attempt.

### History and authorization
- [ ] History lists only the current user's generations.
- [ ] Detail returns an owned generation.
- [ ] Detail returns `404` for another user's generation.
- [ ] Pagination/filter inputs are validated and bounded.

## 14. Implementation alignment checklist

Before calling this document an exact description of the implementation, verify these points against the actual route handlers, schemas, and frontend:

- [ ] Registration fields (including whether a display name is required).
- [ ] Password rules and email normalization.
- [ ] Exact supported genre, mood, language, instrument, vocal-style, tempo, and energy values.
- [ ] Exact generation request property names and length limits.
- [ ] Whether tempo and energy are separate fields or one combined field.
- [ ] Actual success response envelope and HTTP status codes.
- [ ] Actual duplicate/in-progress idempotency response behavior.
- [ ] Actual history pagination parameter names/defaults/maximums.
- [ ] Actual emitted error codes.
- [ ] Session cookie name and expiration.
- [ ] Whether the implementation has a generation-attempt status lookup route (not listed in the README).

Do not implement additional routes merely because an example appears here. Keep this document, route handlers, Zod schemas, and frontend TypeScript types synchronized.

## 15. Related documents

- `README.md` — setup, commands, provider configuration, and operational overview.
- `docs/ARCHITECTURE.md` — application architecture and engineering decisions.
- `docs/SECURITY.md` — security boundaries and mitigations.
- `docs/TRANSACTION_FLOWS.md` — transaction flows.
- `docs/STATE_MACHINES.md` — generation and credit state machines.
- `docs/TECHNICAL_ANSWERS.md` — assessment technical questions.
