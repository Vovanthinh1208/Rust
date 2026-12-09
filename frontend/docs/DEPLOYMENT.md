# Deployment

The frontend is static files (`dist/`) from one build. Serve it as one application.

## Build

```bash
cd frontend
npm ci
npm run lint && npm run type-check && npm test
npm run build            # tsc -b && vite build → dist/
```

`VITE_API_URL` is read at build time. Build once for each environment, or keep it
empty and serve the app and the API on one origin (recommended).

## Recommended topology: same origin

```
https://app.example.com/            → static files from dist/ (SPA fallback to index.html)
https://app.example.com/api/        → Axum API (reverse proxy, keep the Host and Origin headers)
https://app.example.com/health/*    → optional
```

- Leave `VITE_API_URL` empty.
- API settings: `PUBLIC_URL=https://app.example.com/` and
  `ALLOWED_ORIGINS=https://app.example.com`.
- The production cookie is `__Host-session` (Secure, Path=/, no Domain), so the app
  must use HTTPS.
- After you change `ALLOWED_ORIGINS`, run `manage initialize-integrations`.
  It updates the bucket CORS rules for browser uploads.
- `S3_PUBLIC_ENDPOINT` must be a URL that browsers can reach, for example
  `https://files.example.com/`.

Example nginx server block:

```nginx
location /api/ {
    proxy_pass http://api-upstream;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location / {
    root /srv/axumkit-web/dist;
    try_files $uri /index.html;
    add_header Cache-Control "no-cache" always;
}
location /assets/ {
    root /srv/axumkit-web/dist;
    add_header Cache-Control "public, max-age=31536000, immutable";
}
```

Hashed files in `/assets/` can be cached for a long time. `index.html` must not be cached.

## Alternative: API on another origin

Set `VITE_API_URL=https://api.example.com` (an origin without a path), and add the app
origin to `ALLOWED_ORIGINS`. The cookie is SameSite=Lax, so the API and the app must
be on the same site (for example `app.example.com` and `api.example.com`). A different
registrable domain does not receive the cookie on cross-site requests.

## Checks before release

| Check                         | Command                                          |
| ----------------------------- | ------------------------------------------------ |
| Lint                          | `npm run lint`                                   |
| Format                        | `npm run format:check`                           |
| Types                         | `npm run type-check`                             |
| Unit and component tests      | `npm test`                                       |
| API integration (staging API) | `INTEGRATION_API_URL=… npm run test:integration` |
| E2E (staging)                 | `npm run test:e2e`                               |
| Build                         | `npm run build`                                  |

The integration and E2E tests create accounts and data. Run them only against local
or staging systems, never against production.
