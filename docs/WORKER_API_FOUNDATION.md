# Worker API foundation

## Scope

This stage introduces only a minimal Cloudflare Workers module and two operational
routes. It deliberately does not implement registration, login, cookies, candidate
data access, CV upload, CORS, or deployment.

- `GET /health`: process liveness; does not touch storage.
- `GET /ready`: checks the configured D1 binding with `SELECT 1`.
- Missing or failing D1 returns the same generic 503 response; internal errors are not
  returned to callers.
- Unknown routes return 404. Unsupported methods return 405.
- Responses are JSON, non-cacheable, and set `X-Content-Type-Options: nosniff`.

## Why this is a separate stage

The previous authentication primitives have not yet been benchmarked inside the
Cloudflare Workers runtime. Do not connect password hashing or PDF parsing to HTTP
requests until CPU use is measured under the actual Free-plan limit. This foundation
does not claim that the 310,000-iteration PBKDF2 operation or PDF extraction fits that
limit.

## Next verification gate

Before adding account endpoints:

1. Configure a non-production Worker with a test D1 database only after explicit
   deployment approval.
2. Measure PBKDF2 registration and password verification CPU time in the Workers
   runtime, including repeated requests and failure paths.
3. Measure PDF extraction separately with representative text PDFs and large PDFs.
4. If either operation exceeds the applicable CPU budget, move PDF parsing to the
   browser or a separately approved execution environment; do not weaken password
   hashing merely to fit a limit.
5. Add integration tests for D1 migrations, session persistence, cookie attributes,
   origin validation, rate limiting, ownership checks, and deletion before exposing
   candidate endpoints.

No production bindings, secrets, real candidate data, or paid services are configured
by this change.
