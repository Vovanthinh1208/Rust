# Module structure

## Directory layout

```
frontend/
├── docs/                         # This documentation
├── public/                       # Static files (favicon)
├── src/
│   ├── app/
│   │   ├── App.tsx               # Providers + router
│   │   ├── layouts/              # AppShell, Sidebar, AuthLayout, BrandMark
│   │   ├── pages/                # NotFoundPage, RouteErrorPage
│   │   ├── providers/            # AppProviders (query client, toasts, 401 rule)
│   │   └── router/router.tsx     # Route table with lazy module pages
│   ├── modules/
│   │   ├── auth/                 # Sign-in, MFA step, signup, verify email, reset, guards
│   │   ├── account/              # Profile, password, TOTP, sessions, identities, deactivate
│   │   ├── dashboard/            # Overview page
│   │   ├── organizations/        # List, create, rename, members, role permissions, layout
│   │   ├── users/                # Member directory and search, UserName
│   │   ├── posts/                # Posts, drafts, search, editor, comments
│   │   ├── files/                # Upload (presigned), download, search, delete, attachments
│   │   ├── notifications/        # Inbox, unread badge, preferences
│   │   └── api-access/           # API clients, keys (owner only)
│   ├── services/
│   │   ├── api/                  # client.ts, api-error.ts, endpoints.ts, query-string.ts, types.ts, schema.d.ts
│   │   ├── auth/current-session.ts
│   │   ├── query/query-client.ts
│   │   └── storage/presigned-transfer.ts
│   ├── shared/
│   │   ├── components/           # Button, ButtonLink, form fields, Dialog, ConfirmDialog, FormDialog,
│   │   │                         # DataTable, PageHeader, Breadcrumb, SearchInput, FilterBar,
│   │   │                         # SegmentedControl, LoadMore, PageNavigator, Toast, Badge, Card,
│   │   │                         # LoadingSkeleton, EmptyState, ErrorState, AccessDenied
│   │   ├── config/env.ts         # VITE_API_URL validation
│   │   ├── hooks/                # useCursorList, useDebouncedValue
│   │   ├── utils/                # cn, format
│   │   └── validators/           # password, email, UUID rules
│   ├── store/ui-store.ts         # Zustand UI state
│   ├── styles/index.css          # Tailwind + design tokens (@theme)
│   └── main.tsx
├── tests/
│   ├── helpers/                  # render helpers, fetch route stub
│   ├── unit/                     # Component and UI-integration tests (mocked fetch)
│   ├── integration/              # Real API tests (Node)
│   └── e2e/                      # Playwright tests (real app + real API)
├── .env.example
├── eslint.config.js, .prettierrc.json, tsconfig*.json
├── vite.config.ts, vitest.integration.config.ts, playwright.config.ts
└── package.json
```

## Inside a module

```
modules/<name>/
├── api/<name>.api.ts       # One typed function for each endpoint; types alias OpenAPI schemas
├── hooks/use<Name>.ts      # Query keys, queries, mutations, cache invalidation
├── schemas/*.schemas.ts    # Zod form schemas that mirror API limits
├── components/*.tsx        # Module-specific UI
├── pages/*.tsx             # Route components
├── permissions/ | services/ | guards/ | utils/   # Only when the module needs them
└── index.ts                # Public interface; other code imports only this file
```

A module has only the folders it needs. Folders without code are not created.

## Public interfaces

| Module        | Exports used elsewhere                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| auth          | `RequireAuth`, `RequireGuest`, `useSignedInAccount`, `useCurrentAccount`, `useSignOut`, `useClearLocalSession`, `resetToSignedOut`, `authApi`, auth pages                                                                |
| organizations | `useCurrentOrganization`, `useOrganizationList`, `organizationPermissions`, `organizationRole`, `OrganizationLayout`, `RequireOrganizationOwner`, `OrganizationSwitcher`, `AddMemberDialog`, `RemoveMemberButton`, pages |
| users         | `UserName`, `MembersPage`, `usersApi`                                                                                                                                                                                    |
| files         | `AttachmentPicker`, `AttachmentList`, `FileDownloadButton`, `FilesPage`, `uploadFile`                                                                                                                                    |
| posts         | pages, `postsApi`                                                                                                                                                                                                        |
| notifications | `NotificationBell`, `NotificationPreferencesCard`, `useUnreadCount`, `NotificationsPage`                                                                                                                                 |
| account       | `AccountPage`, `useOwnProfile`, `accountApi`                                                                                                                                                                             |
| api-access    | pages, `apiAccessApi`                                                                                                                                                                                                    |
| dashboard     | `DashboardPage`                                                                                                                                                                                                          |

## Add a module

1. Check the endpoints in `docs/openapi.json` and the Rust handler. Do not invent endpoints.
2. Create `api/`, then `hooks/`, then `components/` and `pages/`.
3. Export only what other code needs from `index.ts`.
4. Add lazy routes in `src/app/router/router.tsx`, and navigation in `Sidebar` or `OrganizationLayout`.
5. Add unit tests next to the code, and add integration and E2E cases for the real API.
