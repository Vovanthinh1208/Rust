# Frontend and backend integration

This document records what the frontend found in the Axum backend and how it uses it.
The sources are `docs/openapi.json`, `src/http/v1/**`, `docs/api.md`, and
`docs/behavior/*.md` in the repository root. Endpoint details are in
[API_CONTRACT.md](API_CONTRACT.md). The sign-in flow is in
[AUTHENTICATION_FLOW.md](AUTHENTICATION_FLOW.md).

## 1. Backend overview

- Rust modular monolith: Axum 0.8 (HTTP), SeaORM 2 (PostgreSQL 18), Tokio.
- Processes: `api` (HTTP), `worker` (PostgreSQL job queue: mail, search indexing,
  file cleanup, push), `maintenance`, and `manage` (operator commands).
- Integrations: SMTP (Mailpit locally), SeaweedFS S3 (file originals),
  Meilisearch (file, post, and profile search), optional FCM, OIDC, and Turnstile.
- Authorization: Cedar policies in the application services. Repositories add the
  membership scope to every query.
- The backend does not use Redis. PostgreSQL holds sessions, rate limits, and jobs.

## 2. Backend modules used by the frontend

| Backend module                                     | HTTP prefix                                                         | Frontend module    |
| -------------------------------------------------- | ------------------------------------------------------------------- | ------------------ |
| identity (signup, login, MFA, sessions, account)   | `/api/v1/auth`, `/api/v1/account`, `/api/v1/sessions`               | `auth`, `account`  |
| organizations (organizations, membership)          | `/api/v1/organizations`                                             | `organizations`    |
| posts (posts, comments, post search)               | `/organizations/{id}/posts`                                         | `posts`            |
| profiles (own profile, member directory, search)   | `/api/v1/account/profile`, `/organizations/{id}/users`              | `account`, `users` |
| files (presigned upload/download, filename search) | `/organizations/{id}/files`                                         | `files`            |
| notifications (inbox, preferences)                 | `/api/v1/notifications`, `/api/v1/account/notification-preferences` | `notifications`    |
| api_access (API clients and keys, owners only)     | `/organizations/{id}/api-clients`                                   | `api-access`       |

The frontend does not use these routes:

- `/api/v1/external/*`. Server applications call these routes with API keys.
  A browser must not hold such keys.
- The native OIDC routes. They are for mobile SDKs.
- `/api/v1/account/push-devices`. The web app does not register push devices.

## 3. Transport rules

- **Base URL.** `VITE_API_URL`, empty by default. When it is empty, the browser
  calls `/api/v1/...` on its own origin. In development, Vite proxies `/api` to the API.
- **Credentials.** The API sets an HttpOnly session cookie: `session` in
  development, `__Host-session` in production. Every request uses
  `credentials: 'include'`. JavaScript never reads a token.
- **CSRF.** For a cookie-authenticated POST, PUT, or DELETE, the browser `Origin`
  must be in `ALLOWED_ORIGINS`. Otherwise the API returns `403`. Add the frontend
  origin to `ALLOWED_ORIGINS`.
- **CORS.** The API allows credentials for explicit origins only. With the same-origin
  proxy, CORS does not apply.
- **Errors.** Every error has the shape
  `{"error":{"code":"…","message":"…"},"request_id":"…"}`.
  `services/api/api-error.ts` converts it to `ApiError` (status, code, message,
  requestId, retryAfterSeconds).
- **Pagination.** Lists accept `limit` (1–100, default 25) and an opaque `cursor`,
  and return `{ items, next_cursor }`. Post and profile search accept `q`, `page`,
  and `per_page`, and return `has_next_page` and `total_in_window` (bounded to 1,000).
  Filename search returns one bounded page.
- **Optimistic concurrency.** Organization rename, post update and delete, comment
  delete, and profile save send `expected_version`. A stale version returns `409 conflict`.
- **Recent authentication.** Some operations need a sign-in within the last
  5 minutes. The API returns a generic `403 forbidden` for an older sign-in. These
  operations are: password change, MFA changes, membership changes, and API-client
  writes. The UI tells the user to sign in again.
- **Mail links.** `PUBLIC_URL/verify-email#token=…` and
  `PUBLIC_URL/reset-password#token=…`. Set `PUBLIC_URL` to the frontend origin.
  The token is in the URL fragment, so servers and logs never receive it.

## 4. Authorization model as seen by the UI

The API has two organization roles. The organization's `owner_id` defines the owner.
Every other member is a member.

| Action                                         | Owner    | Member                             |
| ---------------------------------------------- | -------- | ---------------------------------- |
| Read the organization and published posts      | yes      | yes                                |
| Create posts and comments, upload files        | yes      | yes                                |
| Read drafts, edit or delete a post             | any post | own posts                          |
| Delete a comment                               | any      | own comment or comment on own post |
| Delete a file                                  | any      | own upload                         |
| Rename the organization, add or remove members | yes      | no                                 |
| Manage API clients and keys                    | yes      | no                                 |

`modules/organizations/permissions/organization-permissions.ts` encodes this table.
The UI uses it only to hide controls and guard routes. The API enforces each rule again.
For non-members, the API returns `404`, not `403`. The UI shows "Organization not found".

## 5. Contract issues found

1. **The OpenAPI document lists query parameters as path parameters.** The affected
   query structs (`PaginationQuery`, `PostListQuery`, `SearchQuery`, `FileSearchQuery`,
   `VersionQuery`) lack `#[into_params(parameter_in = Query)]`. Generated clients
   therefore put `limit`, `cursor`, `state`, `q`, `page`, `per_page`, and
   `expected_version` in the path. The frontend uses the generated types only for
   schemas (`components['schemas']`). It defines the query types by hand from the
   Rust structs, in `services/api/types.ts` and the module API files. The backend
   was not changed, because the task does not allow backend changes.
2. **No "current session" route.** Sign-out must revoke one session with
   `DELETE /api/v1/sessions/{session_id}`. The UI keeps the `session_id` from the
   login response in `localStorage`. This ID is not a credential. If the ID is
   missing, the UI revokes all sessions (`DELETE /api/v1/sessions`).
3. **`SessionOutput` does not mark the current session.** The UI marks the current
   session with the stored ID.
4. **Add member needs an account UUID.** The API has no email lookup and no
   invitation flow. The owner enters the account ID. The new member can copy it
   from the Account page.
5. **The member directory lists only members with a profile.** A member without a
   profile does not appear, so the owner cannot remove that member from the list.
   The member must first create a profile.
6. **The 403 for an old sign-in is generic.** The API does not return a distinct
   error code for it, so the UI shows one message that explains both causes.

## 6. Not integrated, and why

| Capability                                | Status         | Reason                                                                                                                                                                                                                                                              |
| ----------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OIDC browser sign-in and identity linking | Pending        | No provider is configured locally. The callback contract (JSON from `GET /auth/oidc/{provider}/callback`) needs a frontend callback route and a provider callback URL. This needs a configured provider to verify. Listing and unlinking identities is implemented. |
| Turnstile human verification              | Pending        | Disabled locally. If the server enables it, login, signup, verification resend, and reset requests fail with `403 human_verification_failed`. Fix: add the Turnstile widget and send `human_verification_token`.                                                    |
| Web push (`platform: web`)                | Not planned    | Needs an FCM web SDK and a VAPID key. Neither exists in the project.                                                                                                                                                                                                |
| Real-time updates                         | Not available  | The API has no WebSocket or SSE. The UI polls the unread count every 60 s.                                                                                                                                                                                          |
| External API (`/api/v1/external/*`)       | Not applicable | For server-to-server callers with API keys.                                                                                                                                                                                                                         |
| Operator quota allocation                 | Not applicable | Only `just manage set-api-client-quota`. There is no HTTP API for it.                                                                                                                                                                                               |
