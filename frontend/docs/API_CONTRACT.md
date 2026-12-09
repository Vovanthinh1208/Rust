# API contract used by the frontend

All paths start with `/api/v1`. The schema names are the OpenAPI component names.
The generated file `src/services/api/schema.d.ts` holds them
(regenerate it with `npm run api:types`). "Cookie" means: this route needs a session.
The route accepts the session cookie or a bearer session; the browser uses the cookie.
Query parameters come from the Rust structs, because the OpenAPI file lists them
incorrectly (see [integration, section 5](FRONTEND_BACKEND_INTEGRATION.md#5-contract-issues-found)).

The frontend function for each route is `<module>Api.<function>` in
`src/modules/<module>/api/*.api.ts`.

## Authentication and sessions (`auth`)

| Method and path                     | Auth   | Request                                                     | Success                                | Frontend function              |
| ----------------------------------- | ------ | ----------------------------------------------------------- | -------------------------------------- | ------------------------------ |
| POST `/auth/signup`                 | —      | `RegisterInput` `{email, password}`                         | 202 `AcceptedOutput`                   | `authApi.signup`               |
| POST `/auth/verification`           | —      | `EmailInput`                                                | 202                                    | `authApi.requestVerification`  |
| POST `/auth/verification/confirm`   | —      | `TokenInput`                                                | 204                                    | `authApi.confirmVerification`  |
| POST `/auth/login`                  | Origin | `LoginInput` + `transport: "cookie"`                        | 200 `LoginOutput`                      | `authApi.login`                |
| POST `/auth/mfa`                    | Origin | `MfaLoginInput` `{challenge, proof:{kind,code}, transport}` | 200 `LoginOutput`                      | `authApi.completeMfa`          |
| POST `/auth/password/reset`         | —      | `EmailInput`                                                | 202                                    | `authApi.requestPasswordReset` |
| POST `/auth/password/reset/confirm` | —      | `ResetPasswordInput`                                        | 204, clears cookie                     | `authApi.confirmPasswordReset` |
| GET `/account`                      | Cookie | —                                                           | 200 `AccountOutput` (401 = signed out) | `authApi.getCurrentAccount`    |
| GET `/sessions`                     | Cookie | `limit`, `cursor`                                           | 200 `SessionPageOutput`                | `authApi.listSessions`         |
| DELETE `/sessions/{session_id}`     | Cookie | —                                                           | 204 (clears cookie if current)         | `authApi.revokeSession`        |
| DELETE `/sessions`                  | Cookie | —                                                           | 204, clears cookie                     | `authApi.revokeAllSessions`    |

`LoginOutput` is either `{status:"authenticated", session_id, expires_at, token:null}`
or `{status:"mfa_required", challenge}`.

## Account (`account`, `notifications`)

| Method and path                             | Request                                                | Success                                                     | Notes                                          |
| ------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------- | ---------------------------------------------- |
| GET `/account/profile`                      | —                                                      | 200 `ProfileOutput`, 404 if none                            | `accountApi.getProfile` returns `null` for 404 |
| PUT `/account/profile`                      | `ProfileInput` `{display_name, bio, expected_version}` | 200                                                         | Version 0 creates                              |
| PUT `/account/password`                     | `ChangePasswordInput`                                  | 204, clears cookie                                          | Recent sign-in                                 |
| POST `/account/password/initial`            | `SetInitialPasswordInput`                              | 204, clears cookie                                          | OIDC-only accounts                             |
| POST `/account/totp`                        | —                                                      | 200 `TotpEnrollmentOutput` `{challenge, authenticator_url}` | Recent sign-in                                 |
| POST `/account/totp/confirm`                | `TotpConfirmationInput`                                | 200 `RecoveryCodesOutput`, clears cookie                    |                                                |
| DELETE `/account/totp`                      | `MfaProofInput`                                        | 204, clears cookie                                          |                                                |
| POST `/account/recovery-codes`              | `MfaProofInput`                                        | 200 `RecoveryCodesOutput`, clears cookie                    |                                                |
| GET `/account/identities`                   | —                                                      | 200 `ExternalIdentityOutput[]`                              |                                                |
| DELETE `/account/identities/{identity_id}`  | —                                                      | 204                                                         |                                                |
| DELETE `/account`                           | —                                                      | 204, clears cookie                                          | Deactivates                                    |
| GET/PUT `/account/notification-preferences` | `{post_comments, push_enabled}`                        | 200                                                         | `notificationsApi`                             |

## Organizations and members (`organizations`)

| Method and path                                   | Request                                              | Success                      | Role                  |
| ------------------------------------------------- | ---------------------------------------------------- | ---------------------------- | --------------------- |
| GET `/organizations`                              | `limit`, `cursor`                                    | 200 `OrganizationPageOutput` | member                |
| POST `/organizations`                             | `OrganizationInput` `{name}`                         | 201 `OrganizationOutput`     | any account           |
| GET `/organizations/{id}`                         | —                                                    | 200, 404 for non-members     | member                |
| PUT `/organizations/{id}`                         | `RenameOrganizationInput` `{name, expected_version}` | 200                          | owner                 |
| PUT `/organizations/{id}/members/{account_id}`    | —                                                    | 204                          | owner, recent sign-in |
| DELETE `/organizations/{id}/members/{account_id}` | —                                                    | 204                          | owner, recent sign-in |

## Member directory (`users`)

| Method and path                              | Request                 | Success                                  |
| -------------------------------------------- | ----------------------- | ---------------------------------------- |
| GET `/organizations/{id}/users`              | `limit`, `cursor`       | 200 `ProfilePageOutput`                  |
| GET `/organizations/{id}/users/search`       | `q`, `page`, `per_page` | 200 `ProfileSearchOutput`                |
| GET `/organizations/{id}/users/{account_id}` | —                       | 200 `ProfileOutput`, 404 without profile |

## Posts and comments (`posts`)

| Method and path                                     | Request                                                                 | Success                 |
| --------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------- |
| GET `/organizations/{id}/posts`                     | `state` (`published` default, `draft`), `limit`, `cursor`               | 200 `PostPageOutput`    |
| GET `/organizations/{id}/posts/search`              | `q`, `page`, `per_page`                                                 | 200 `PostSearchOutput`  |
| POST `/organizations/{id}/posts`                    | `PostInput` `{title, body, state, attachment_ids, expected_version: 0}` | 201 `PostOutput`        |
| GET `/organizations/{id}/posts/{post_id}`           | —                                                                       | 200                     |
| PUT `/organizations/{id}/posts/{post_id}`           | `PostInput` with current version                                        | 200, 409 if stale       |
| DELETE `/organizations/{id}/posts/{post_id}`        | `expected_version` (query)                                              | 204                     |
| GET `/organizations/{id}/posts/{post_id}/comments`  | `limit`, `cursor`                                                       | 200 `CommentPageOutput` |
| POST `/organizations/{id}/posts/{post_id}/comments` | `CommentInput` `{body}`                                                 | 201 `CommentOutput`     |
| DELETE `…/comments/{comment_id}`                    | `expected_version` (query)                                              | 204                     |

Limits: title 1–200 characters; body 1–8,000 characters and ≤ 12,000 UTF-8 bytes;
comment 1–2,000 characters and ≤ 8,000 bytes; at most 10 ready attachments.

## Files (`files`)

| Method and path                          | Request                                                | Success                           |
| ---------------------------------------- | ------------------------------------------------------ | --------------------------------- |
| GET `/organizations/{id}/files`          | `limit`, `cursor`                                      | 200 `FilePageOutput`              |
| GET `/organizations/{id}/files/search`   | `q` (1–200)                                            | 200 `FileSearchOutput` (one page) |
| POST `/organizations/{id}/files`         | `ReserveFileInput` `{filename, byte_size, media_type}` | 201 `FileOutput` (`uploading`)    |
| POST `…/files/{file_id}/upload-url`      | —                                                      | 200 `PresignedTransferOutput`     |
| PUT `<presigned url>`                    | file bytes, returned headers                           | 200 from storage                  |
| POST `…/files/{file_id}/complete-upload` | —                                                      | 200 `FileOutput` (`ready`)        |
| POST `…/files/{file_id}/download-url`    | `{method:"GET"}`                                       | 200 `PresignedTransferOutput`     |
| GET `…/files/{file_id}`                  | —                                                      | 200                               |
| DELETE `…/files/{file_id}`               | —                                                      | 204                               |

The browser sends the bytes to storage, not to the API. The storage bucket allows
the origins in `ALLOWED_ORIGINS` through `just manage initialize-integrations`.

## Notifications (`notifications`)

| Method and path                          | Success                         |
| ---------------------------------------- | ------------------------------- |
| GET `/notifications` (`limit`, `cursor`) | 200 `NotificationPageOutput`    |
| GET `/notifications/unread-count`        | 200 `UnreadOutput`              |
| PUT `/notifications/{id}/read`           | 204                             |
| POST `/notifications/read-batch`         | 200 `ReadBatchOutput` (≤ 1,000) |

## API clients and keys (`api-access`, owner only)

| Method and path                            | Request                                      | Success                                          |
| ------------------------------------------ | -------------------------------------------- | ------------------------------------------------ |
| GET `/organizations/{id}/api-clients`      | `limit`, `cursor`                            | 200 `ApiClientPageOutput`                        |
| POST `/organizations/{id}/api-clients`     | `ApiClientInput` `{name, scopes}`            | 201                                              |
| GET/PUT/DELETE `…/api-clients/{client_id}` | `ApiClientInput` for PUT                     | 200 / 200 / 204                                  |
| GET `…/api-clients/{client_id}/keys`       | `limit`, `cursor`                            | 200 `ApiKeyPageOutput`                           |
| POST `…/api-clients/{client_id}/keys`      | `IssueApiKeyInput` `{name, expires_in_days}` | 201 `IssuedApiKeyOutput` (credential shown once) |
| DELETE `…/keys/{key_id}`                   | —                                            | 204                                              |

Scopes: `organizations:read`, `posts:read`. Quotas start at zero; operators set them.

## Error codes handled

`invalid_input` (400), `unauthenticated` (401 → sign-in), `forbidden` and
`csrf_rejected` (403), `not_found` (404), `conflict` (409), `rate_limited` (429, with
`Retry-After`), `file_too_large`, `file_quota_exceeded`, `integration_unavailable`,
`storage_unavailable`, `provider_unavailable`, `maintenance` (503), `internal_error` (500).
The client adds `network_error`, `unexpected_response`, `storage_rejected`, and
`storage_unreachable`.
