# 03 — Cấu trúc repository

## 1. Cây thư mục cấp cao

| Đường dẫn | Vai trò | Ghi chú |
| --- | --- | --- |
| `Cargo.toml` | Root package `hirune-axum-kit` (lib `kit`) + workspace | `resolver = "3"`, edition 2024, `rust-version = 1.98` |
| `Cargo.lock` | Lockfile | CI dùng `--locked` (`compose/production/app/Dockerfile`) |
| `rust-toolchain.toml` | Pin toolchain 1.98.1 + rustfmt, clippy | |
| `.cargo/config.toml` | Alias `cargo xtask`; linker Windows | |
| `src/` | Crate `kit`: binaries, bootstrap, HTTP adapter, job dispatch, maintenance | |
| `crates/application/` | Business services, repositories, SeaORM entities, Cedar policies | Không phụ thuộc Axum |
| `crates/auth-core/` | Wrapper mật mã: Argon2id, token, AEAD, keyed hash, constant-time | Không async, không DB |
| `crates/jobs/` | Job queue PostgreSQL: enqueue, claim, lease, retry, attempt history | |
| `crates/mail/` | Render MJML/Minijinja và gửi SMTP | Template trong `crates/mail/templates/` |
| `crates/migration/` | 31 migration SeaORM, grant role runtime/maintenance, binary `migration` | |
| `crates/test-support/` | Tạo DB test tạm, fixture identity, storage test | Chỉ dùng cho dev/test |
| `xtask/` | Lệnh phát triển và kiểm chứng: check, test DB, k3s, production | |
| `tests/` | Integration test (11 test target + module con), k6 load script | |
| `docs/` | Kiến trúc, behavior contract, security, runtime, API, OpenAPI | |
| `memory/` | Ghi chép milestone và kết quả kiểm chứng thực tế | 30 entry |
| `.envs/.example/` | Mẫu biến môi trường cho local, dev, prod | Secret thật nằm ở `.envs/.<env>/` (ignored) |
| `compose/` | Docker Compose local, data services, image production | |
| `deploy/` | Kustomize k3s, data services, justfile deploy | |
| `scripts/release_metadata.py` | Tính version/image cho CI | |
| `justfile` | Lệnh chuẩn: `check`, `test-db`, `test-api`, … | 25 recipe |
| `.github/` | `ci.yml`, `postgres-image.yml`, `dependabot.yml` | |

## 2. Entry points

| Binary | File | Vai trò |
| --- | --- | --- |
| `api` | `src/bin/api.rs` | Đọc settings → telemetry → `bootstrap` → `TcpListener` → `runtime::serve` với graceful shutdown |
| `worker` | `src/bin/worker.rs` | `jobs::run` trên queue mặc định; dispatch qua `kit::job_handler::execute` |
| `maintenance` | `src/bin/maintenance.rs` | `maintenance::schedule` (đăng ký job định kỳ) + `jobs::run` với `concurrency: 1` trên queue `maintenance` |
| `manage` | `src/bin/manage.rs` | CLI vận hành: `cleanup`, `initialize-integrations`, `repair-search`, `retry-job`, `set-administrator`, `set-api-client-quota` |
| `openapi` | `src/bin/openapi.rs` | In OpenAPI JSON |
| `migration` | `crates/migration/src/main.rs` | Chạy migration và grant role |

Library entry: `src/lib.rs` (`kit`), `crates/application/src/lib.rs`, `crates/jobs/src/lib.rs`, `crates/auth-core/src/lib.rs`, `crates/mail/src/lib.rs`, `crates/migration/src/lib.rs`.

## 3. Bố cục HTTP adapter

```
src/http/
  mod.rs            build_router, HttpState, health, CORS, body limit
  middleware.rs     request_context: request id, CSRF origin, concurrency, timeout, error envelope, security headers, auth rate limit
  extract.rs        ApiJson, ApiQuery, ApiPath, Session, ApiKeyCredential, ClientAddress
  error.rs          ApiError, From<ApplicationError>
  client_address.rs Client IP theo hợp đồng Cloudflare / SSR proxy
  cookies.rs        Session cookie (HttpOnly, SameSite=Lax, Secure theo cấu hình)
  validation.rs     Validator dùng chung
  v1/
    mod.rs          Ghép router các feature
    openapi.rs      Tài liệu OpenAPI v1
    pagination.rs   DTO phân trang
    <feature>/routes.rs, contracts.rs, <operation>.rs
```

Feature HTTP: `identity` (gồm `oidc/`), `organizations`, `api_access`, `files`, `posts` (gồm `comments/`), `profiles`, `notifications`.

## 4. Bố cục một feature trong `application`

Ví dụ `crates/application/src/posts/`:

```
mod.rs         khai báo module, re-export
service.rs     PostService: transaction, authorization, nghiệp vụ
repository.rs  query SeaORM
entities/      post.rs, comment.rs, post_attachment.rs (SeaORM model)
comments.rs    nghiệp vụ comment
search.rs      projection Meilisearch
external.rs    đọc cho external API client
state.rs       enum PostState
types.rs       kiểu nội bộ, facts cho Cedar
validation.rs  quy tắc giá trị
```

## 5. Configuration

| Nguồn | Bằng chứng |
| --- | --- |
| Biến môi trường | `src/config.rs:87` `Settings::from_environment` |
| Bắt buộc | `DATABASE_URL`, `SECRET_KEYS`, `ACTIVE_SECRET_KEY`, `RATE_LIMIT_KEY` và các biến SMTP/HTTP (`src/config.rs`) |
| Giới hạn được kiểm tra | `DATABASE_MAX_CONNECTIONS` 1..=100 (mặc định 10); `HTTP_TIMEOUT_SECONDS` 1..=60 (15); `HTTP_MAX_CONCURRENT_REQUESTS` 1..=4096 (128) |
| Secret wrapper | `crates/application/src/config.rs:8` `SecretString`: `Debug` in `[REDACTED]` |
| Mẫu | `.envs/.example/local/app.env`, `.envs/.example/{dev,prod}/k3s/*.env` |

## 6. Tài liệu có sẵn

Repository có bộ tài liệu dày và nhất quán: `docs/architecture.md`, `docs/transaction-boundaries.md`, `docs/security.md`, `docs/runtime.md`, `docs/api.md`, `docs/requirements.md`, `docs/conventions.md`, `docs/schema-verification.md`, `docs/regressions.md`, `docs/behavior/*.md` (7 behavior contract), `docs/openapi.json`. Ngoài ra còn 30 ghi chép milestone trong `memory/`.
