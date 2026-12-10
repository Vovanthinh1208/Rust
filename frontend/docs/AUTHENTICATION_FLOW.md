# Authentication and authorization flow

## Model

- The API issues **opaque sessions**, not JWTs. A browser session is an HttpOnly,
  SameSite=Lax cookie (`session` in development, `__Host-session` with Secure in production).
- There is **no refresh token**. A session lasts until it expires, or until a security
  event revokes it: password, MFA, or recovery-code changes, sign-out, or deactivation.
  When the session ends, the API returns `401`, and the UI shows sign-in.
- The frontend never reads, stores, or sends a credential itself. It sends
  `credentials: 'include'` and `transport: "cookie"`.

## Sign-in

```
LoginPage ── POST /auth/login {email, password, transport:"cookie"} ──► API
   │ 200 {status:"authenticated", session_id}   → store session_id, GET /account, go to returnTo
   │ 200 {status:"mfa_required", challenge}      → MfaForm
   │      POST /auth/mfa {challenge, proof:{kind:"totp"|"recovery_code", code}, transport}
   │      200 authenticated                      → same as above
   │ 401 unauthenticated (wrong password or unverified account) → inline error
   │ 429 rate_limited (Retry-After)              → "wait N seconds"
```

`returnTo` comes from the redirect of `RequireAuth`. `safeReturnPath` accepts only
paths that start with `/` and not with `//`.

## Session state in the app

1. `useCurrentAccount()` queries `GET /api/v1/account`. A `401` returns `null`
   (signed out). Other errors show an error state with Retry.
2. `RequireAuth` shows a spinner, an error, a redirect to `/login?returnTo=…`, or the
   child routes. It provides the account through a React context, so
   `useSignedInAccount()` never sees a missing account.
3. `AppProviders` registers a listener for any `401` from any request. The listener
   calls `resetToSignedOut`. That function sets the account to `null` first (the guards
   redirect), then removes all other cached server data.

## Sign-up and email verification

1. `SignupPage` → `POST /auth/signup` → `202` whether or not the email exists.
2. The worker sends a mail with `PUBLIC_URL/verify-email#token=…`.
3. `VerifyEmailPage` reads the token from the fragment. The user selects
   "Verify email" → `POST /auth/verification/confirm`. A button, not an automatic
   effect, so the single-use token is sent only once.
4. Without a token, the page offers "Resend verification email" (`POST /auth/verification`).

## Password reset

`ForgotPasswordPage` → `POST /auth/password/reset` (202) → mail link
`PUBLIC_URL/reset-password#token=…` → `ResetPasswordPage` →
`POST /auth/password/reset/confirm` → every session ends → sign in again.

## Sign-out

- **This browser:** `DELETE /sessions/{stored session_id}`. The API clears the cookie.
- **Everywhere:** `DELETE /sessions`. This is also the fallback when no session ID is stored.
- Then `resetToSignedOut` runs. A failed request still clears the local state.

## Operations that end every session

The API revokes all sessions and clears the cookie after these operations: password
change, initial password, TOTP confirmation, TOTP removal, recovery-code
regeneration, password reset, and deactivation. The UI first shows the result (for
example, the new recovery codes). Then "Sign in again" calls `useClearLocalSession`.

## Recent authentication

These operations need a sign-in within the last 5 minutes: password change, initial
password, MFA changes, recovery codes, member add and remove, and API-client writes.
For an older sign-in the API returns a generic `403 forbidden`. The UI message tells
the user to sign in again and retry.

## Authorization in the UI

- **Route guards:** `RequireAuth` (signed in), `RequireGuest` (sign-in pages),
  `RequireOrganizationOwner` (API clients; renders `AccessDenied`).
- **Navigation:** `OrganizationLayout` shows the "API clients" tab only to the owner.
- **Controls:** `organizationPermissions(organization, accountId)` decides whether
  Rename, Add member, Remove, Edit, Delete, and Delete comment appear.
- **Not found:** the API answers `404` for organizations the account cannot access.
  The UI shows "Organization not found" and does not reveal whether it exists.
- The API enforces every rule. The UI checks only reduce failed requests.

## Security notes

| Topic         | Decision                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------ |
| Token storage | None. The cookie is HttpOnly. `localStorage` keeps only the session ID (not a credential). |
| CSRF          | The API requires an allowed `Origin` on cookie-authenticated writes; browsers send it.     |
| XSS impact    | No credential is readable by scripts. User text is rendered as text only.                  |
| Secrets       | None in the bundle. API keys and recovery codes are shown once and kept in memory only.    |
| Mail tokens   | In URL fragments, so they are not sent to servers or logged by proxies.                    |
