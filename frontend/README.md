# AxumKit Console (frontend)

The web console for the AxumKit Rust API. It is one React + TypeScript application,
organized as a modular monolith. It uses the API's real contract: cookie sessions,
organizations with owner and member roles, posts and comments, presigned file
transfers, notifications, MFA, and organization API clients.

## Architecture

- `src/app`: startup, providers, router, and layouts.
- `src/modules/*`: business modules (auth, account, dashboard, organizations, users,
  posts, files, notifications, api-access). Each module exposes a public `index.ts`.
- `src/shared`: reusable UI components, hooks, utilities, and validators.
- `src/services`: the HTTP client, error normalization, endpoints, generated API
  types, and storage transfer.

Details: [architecture](docs/FRONTEND_ARCHITECTURE.md), [modules](docs/MODULE_STRUCTURE.md),
[backend integration](docs/FRONTEND_BACKEND_INTEGRATION.md), [API contract](docs/API_CONTRACT.md),
[authentication](docs/AUTHENTICATION_FLOW.md), [testing](docs/TESTING_STRATEGY.md),
[deployment](docs/DEPLOYMENT.md).

## Technology

React 19, TypeScript 6 (strict), Vite 8, Tailwind CSS 4, React Router 8, TanStack
Query 5, Zustand 5, React Hook Form 7, Zod 4, Vitest 5, Testing Library, Playwright,
ESLint 10, and Prettier 3.

## Requirements

- Node.js 24 and npm 11.
- The AxumKit API from this repository. Run its commands in the repository root;
  see `docs/development.md` there.
- For files and search: SeaweedFS and Meilisearch (`just infra-up-files`).
- For E2E on macOS 13: Google Chrome (`PW_CHANNEL=chrome`).

## Installation

```bash
cd frontend
npm ci
cp .env.example .env.local   # optional; the defaults suit local development
```

## Environment

| Variable           | Used by                     | Default                 | Meaning                                              |
| ------------------ | --------------------------- | ----------------------- | ---------------------------------------------------- |
| `VITE_API_URL`     | browser bundle              | empty                   | API origin. Empty means the same origin (`/api/v1`). |
| `API_PROXY_TARGET` | Vite dev and preview server | `http://127.0.0.1:8080` | Where `/api` is proxied.                             |

API settings that the frontend depends on, in `.envs/.local/app.env` in the repository root:

```env
PUBLIC_URL=http://localhost:5173/
ALLOWED_ORIGINS=http://localhost:5173
```

After you change them, restart the API and the worker, and run `just manage initialize-integrations`
(bucket CORS for browser uploads).

## Development

```bash
# repository root
just infra-up-files && just migrate && just manage initialize-integrations
just api        # terminal 1
just worker     # terminal 2
# frontend
npm run dev     # http://localhost:5173 (proxies /api to the API)
```

Mail (verification, password reset) is in Mailpit: http://localhost:8029.

## Tests

```bash
npm test                    # unit and component tests (mocked fetch)
npm run test:integration    # real API; needs the API, the worker, and the infrastructure
PW_CHANNEL=chrome npm run test:e2e   # real app + real API in Chrome
npm run lint && npm run format:check && npm run type-check
```

## Build and deployment

```bash
npm run build      # dist/
npm run preview    # serve dist/ on http://localhost:4173 with the /api proxy
```

Serve `dist/` and the API on one origin behind a reverse proxy. See [deployment](docs/DEPLOYMENT.md).

## Regenerate API types

After the API changes, run `just openapi` in the repository root. Then run:

```bash
npm run api:types
```
