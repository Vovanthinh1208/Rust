# Frontend architecture

## Summary

The frontend is one React single-page application, organized as a modular monolith.
It is a single Vite build with one deployment. Business features are modules with
public interfaces. The structure follows `remotesea-web`: feature folders that own
their API calls, data hooks, components, and pages, plus a shared UI layer and a
central HTTP client.

| Concern      | Choice                                                                   |
| ------------ | ------------------------------------------------------------------------ |
| UI           | React 19, TypeScript 6 (strict), Tailwind CSS 4                          |
| Build        | Vite 8 (Rolldown), route-level code splitting                            |
| Routing      | React Router 8 (`createBrowserRouter`, lazy routes)                      |
| Server state | TanStack Query 5                                                         |
| Client state | Zustand (mobile navigation only) and React local state                   |
| Forms        | React Hook Form + Zod 4                                                  |
| HTTP         | `fetch` behind `services/api/client.ts`                                  |
| Tests        | Vitest + Testing Library, Vitest (Node) against the real API, Playwright |

## Layers and dependency rule

```
app  ──►  modules  ──►  shared / services
          (each module ──► other modules only through their index.ts)
```

- **`src/app`**: startup, providers (query cache, toasts, global 401 handling),
  route table, layouts (`AppShell`, `AuthLayout`, `Sidebar`), and app pages (404, route error).
- **`src/modules/<name>`**: one business capability each. See [MODULE_STRUCTURE.md](MODULE_STRUCTURE.md).
- **`src/shared`**: UI components with no business knowledge, design tokens through
  Tailwind classes, generic hooks (`useCursorList`, `useDebouncedValue`), formatting,
  and validators that mirror API rules.
- **`src/services`**: the HTTP client, error normalization, endpoint paths, generated
  API types, the current-session ID store, presigned storage transfer, and the query client.
- **`src/store`**: the Zustand UI store.

Rules that the tooling enforces:

- ESLint `no-restricted-imports` rejects `@/modules/<name>/<internal>` imports.
  Modules use each other only through `@/modules/<name>`.
- `madge --circular` finds no cycles (128 files at the time of writing).
- `services` and `shared` never import from `modules` or `app`.

Module dependencies (one direction only):

```
dashboard ─► account, auth, notifications, organizations
account ─► auth, notifications
posts ─► files, organizations, users
users, files, api-access ─► organizations
organizations, notifications ─► auth
auth ─► (services, shared only)
```

## State

| Kind                              | Where                                                                   | Example                  |
| --------------------------------- | ----------------------------------------------------------------------- | ------------------------ |
| Server data                       | TanStack Query, keys per module (`postKeys`, `fileKeys`, …)             | posts, files, account    |
| Signed-in account                 | Query `['auth','current-account']`; a React context below `RequireAuth` | `useSignedInAccount()`   |
| UI state shared across the layout | Zustand `useUiStore`                                                    | mobile navigation drawer |
| Component state                   | `useState`, React Hook Form                                             | dialogs, filters, forms  |

No server data is copied into Zustand. Mutations update or invalidate the related query keys.

## Data access pattern

1. `services/api/client.ts` → `apiRequest<T>(path, {method, query, body, signal})`.
   It sends the cookie, parses JSON, throws `ApiError`, and reports 401 responses to listeners.
2. `modules/<m>/api/<m>.api.ts`: typed functions, one for each endpoint.
3. `modules/<m>/hooks/*.ts`: query and mutation hooks with cache rules.
4. Components and pages call hooks only. They never call `fetch`.

Cursor lists use `useCursorList` (infinite query and a "Load more" button).
Post and profile search use numbered pages (`PageNavigator`).

## Error, loading, and empty states

Every list and detail view renders `LoadingSkeleton` while it loads, `ErrorState`
(with Retry) on failure, and `EmptyState` when the list is empty. Forms show field
errors from Zod and the API error from `InlineError`. Mutations report success through
toasts. Destructive actions use `ConfirmDialog`. A failing route renders
`RouteErrorPage` instead of a blank screen.

## Accessibility

- Labeled form controls with `aria-invalid` and `aria-describedby` for errors and hints.
- Modal dialogs on `<dialog>`: Escape closes them, and they have `aria-labelledby`.
- A "Skip to content" link, landmarks (`nav`, `main`, `header`), and a breadcrumb with `aria-current`.
- Icons are `aria-hidden`; icon-only buttons have `aria-label`.
- Tables have captions and `scope="col"` headers; status changes use `role="status"` or `role="alert"`.

## Security

- No secret is in the bundle. `VITE_API_URL` is the only build variable, and it is public.
- The session credential is an HttpOnly cookie that JavaScript cannot read.
  `localStorage` holds only the current session ID, which is not a credential.
- API keys and recovery codes appear once, in component state, and are never stored.
- `returnTo` accepts only in-app paths (`safeReturnPath`), so it cannot open redirects.
- Post bodies and comments are rendered as text, never as HTML.
- Presigned URLs are opened or used once and never logged.
- The UI hides controls by role only for usability. The API authorizes every request.
