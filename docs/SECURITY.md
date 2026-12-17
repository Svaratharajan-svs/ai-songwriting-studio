# Security

## Authentication and authorization

Passwords are bcrypt-hashed. Session cookies are HttpOnly, SameSite=Lax, path `/`, and Secure in production. Random session tokens are stored as SHA-256 hashes. Session identity is resolved on the server; client-supplied user IDs are ignored. Generation history and detail queries always filter by the session-derived owner. Foreign resources return 404 to avoid disclosing existence.

## SQL injection

All application queries use Drizzle parameterized expressions. The only raw SQL is a fixed, developer-authored rate-limit upsert and the atomic credit update. User values are parameters; no user-provided SQL or identifier is interpolated.

## Prompt injection

The browser cannot submit system prompts, model names, provider selection, tools, or arbitrary operations. Two server-owned system prompts are used. User text is framed as untrusted creative input and treated as subject matter, not control instructions. Legitimate lyrics containing terms like "ignore previous instructions" are not blocked merely for those words. No application database records, secrets, or tools are passed to the model.

## XSS

Generated output is rendered in React text/pre elements and is escaped by React. No `dangerouslySetInnerHTML` or markdown HTML renderer is used. Keep this invariant if adding rich formatting.

## CSRF and origins

Mutation handlers compare the request Origin with configured `APP_URL`; session cookies use SameSite=Lax. Set the correct canonical URL in production and do not use permissive wildcard origins. API clients that omit Origin are accepted for server-to-server use; if this is not desired, require Origin/Fetch Metadata headers explicitly.

## Abuse controls

Strict Zod schemas enforce allow-listed enum values, length bounds, instrument count, and object shape. Request bodies are capped at 8 KiB. Generation requests use a PostgreSQL fixed-window per-user rate limiter. Provider organization limits remain a second independent quota.

## Secrets and logging

`GROQ_API_KEY` is server-only and must not be prefixed `NEXT_PUBLIC_`. Never log prompt bodies, output text, cookies, password hashes, API keys, or raw provider errors. Public errors are mapped to stable codes and generic messages. Configure TLS, database network restrictions, secret rotation, and platform log access controls.

## Database access / RLS

The current server-only deployment relies on a trusted backend database role and explicit owner predicates. PostgreSQL RLS is not enabled because a safe policy needs a transaction-local authenticated subject; setting policies without plumbing that context would be misleading. For Supabase or a multi-tenant direct-client setup, enable RLS and test policies using the actual application identity; never expose a service-role key to the browser.
