# Testing strategy

| Layer                        | Tool                             | Location                            | Backend                                                   | Command                    |
| ---------------------------- | -------------------------------- | ----------------------------------- | --------------------------------------------------------- | -------------------------- |
| Unit                         | Vitest                           | `src/**/*.test.ts`                  | none                                                      | `npm test`                 |
| Component and UI integration | Vitest + Testing Library + jsdom | `tests/unit/*.test.tsx`             | **mocked** `fetch` (`stubApi`)                            | `npm test`                 |
| API integration              | Vitest (Node)                    | `tests/integration/*.integ.test.ts` | **real** Axum API, PostgreSQL, worker, Mailpit, SeaweedFS | `npm run test:integration` |
| End to end                   | Playwright                       | `tests/e2e/*.e2e.ts`                | **real** app (Vite) + real API                            | `npm run test:e2e`         |

Mocked UI tests and real-backend tests are separate. A mocked test never counts as backend integration.

## What each layer covers

- **Unit:** error envelope parsing and messages; the HTTP client (cookie credentials,
  query strings, 204, 401 listeners, network and abort errors); endpoint encoding;
  `VITE_API_URL` validation; password, post, comment, and signup schemas; fragment
  tokens and `safeReturnPath`; role permissions; formatting; the TOTP secret parser;
  retry policy; the presigned upload sequence.
- **Components and UI integration:** `ConfirmDialog`; `LoginPage` (validation,
  cookie transport, MFA step, API error); `RequireAuth` redirect; member role guards
  (hidden tab, Access denied, 404); `PostsPage` (cursor "Load more", draft filter,
  error state).
- **API integration (real):** signup → mail token from Mailpit → verification →
  login with cookie; login from a foreign Origin (403); organization create, rename,
  and stale rename (409); profile create and member list; post cursor paging and the
  draft filter; comments, stale post update (409), and versioned deletes; write
  without Origin (CSRF 403); `invalid_input` envelope; presigned upload to SeaweedFS,
  complete, download, and delete; revoke all sessions → 401.
- **E2E (real):** anonymous redirect and wrong password; profile; organization create
  and rename with validation; file upload through the browser (bucket CORS); post
  create with attachment, comment, delete comment, edit, and delete; cursor paging
  over 27 posts and the draft filter; owner adds a member (UUID validation), creates
  an API client, and issues a one-time key; the member does not see owner controls
  and gets Access denied; unknown organization, 404 page, and sign-out.

## Prerequisites for real-backend tests

From the repository root:

```bash
just infra-up-files                 # PostgreSQL, Mailpit, SeaweedFS, Meilisearch
just migrate
just manage initialize-integrations # bucket CORS from ALLOWED_ORIGINS, search indexes
just api                            # terminal 1
just worker                         # terminal 2 (mail and search jobs)
```

`.envs/.local/app.env` must have `ALLOWED_ORIGINS` containing `http://localhost:5173`,
`PUBLIC_URL=http://localhost:5173/`, and the `S3_*` and `MEILISEARCH_*` values.
Restart the API and the worker after you change the file.

Environment variables for the tests: `INTEGRATION_API_URL` (default
`http://127.0.0.1:8080`), `INTEGRATION_APP_ORIGIN` (`http://localhost:5173`),
`INTEGRATION_MAILPIT_URL` (`http://127.0.0.1:8029`). For Playwright, `PW_CHANNEL=chrome`
uses an installed Google Chrome (Playwright ships no Chromium for macOS 13).

## Status vocabulary

Reports use **PASS** (ran and succeeded), **FAIL** (ran and failed), **BLOCKED**
(could not run because a condition is missing), and **NOT RUN**. Do not report a
test as PASS unless it ran.
