# 2026-12-09 — Web console frontend

## Changes

- Added `frontend/`: one React 19 + TypeScript 6 + Vite 8 application (modular
  monolith) for the API. Modules: auth, account, dashboard, organizations, users,
  posts, files, notifications, api-access. Shared UI in `src/shared`, HTTP client and
  generated OpenAPI schema types in `src/services`.
- Documentation in `frontend/docs/` (architecture, modules, backend integration,
  API contract, authentication, testing, deployment) and `frontend/README.md`.
- Root README section "Web console". `xtask template` copy now skips `node_modules`.

## Decisions and constraints

- Browser uses the cookie transport only; no token in JavaScript. Same-origin `/api`
  (Vite proxy in development, reverse proxy in production). `VITE_API_URL` is an
  optional origin without a path.
- Sign-out revokes the stored `session_id` from the login response (not a credential);
  without it the UI revokes all sessions. The API has no "current session" route.
- Organization role in the UI is derived from `owner_id`; the API remains the authority.
- OpenAPI query parameters are emitted as path parameters (missing
  `parameter_in = Query`); the frontend hand-writes query types. The backend was not changed.
- Not integrated: OIDC browser sign-in (no provider configured), Turnstile widget,
  web push, real-time updates (none in the API).

## Validation

Local only, on 2026-12-09, against the local API with SeaweedFS and Meilisearch enabled:
- `npm run lint`, `npm run format:check`, `npm run type-check`, `npm run build`: pass.
- `npm test`: 17 files, 58 tests pass (unit and component; fetch mocked).
- `npm run test:integration`: 10 tests pass against the real API, worker, Mailpit, and SeaweedFS.
- `PW_CHANNEL=chrome npm run test:e2e`: 5 tests pass (system Chrome; Playwright has no
  Chromium for macOS 13).
- `madge --circular`: no cycles. `cargo fmt --check` and `cargo clippy -p xtask` pass.
- Search results were not verified end to end. The running worker had started before
  the Meilisearch settings were enabled, so it did not index. No remote CI ran.

## Remaining work

- Restart the worker with the search settings and verify post, profile, and filename search in the UI.
- Fix the OpenAPI query-parameter location in the backend, then regenerate the types.
- Add a frontend job to CI.
