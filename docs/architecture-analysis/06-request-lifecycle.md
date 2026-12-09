# 06 — Vòng đời request

Tài liệu này trace ba request thực tế, từ client đến response. Mọi bước dẫn chứng file và function.

## 0. Pipeline chung

Thứ tự layer trong `src/http/mod.rs:30` `build_router`. Layer thêm sau sẽ chạy trước:

1. `sentry::integrations::tower::NewSentryLayer` — tạo Sentry hub cho mỗi request.
2. `middleware::request_context` (`src/http/middleware.rs:19`):
   1. Tạo `request_id = Uuid::now_v7()` và chèn `TraceContext` vào extensions.
   2. Mở span `http_request` với method, route, status, duration.
   3. `validate_origin` (`:160`): với method không an toàn, nếu có header `Origin` thì Origin phải nằm trong `allowed_origins`. Nếu không có `Origin` nhưng có session cookie hoặc `sec-fetch-site` thì trả 403 `csrf_rejected`.
   4. `request_permits.try_acquire_owned()`: hết permit thì trả 503 `busy` (giới hạn `HTTP_MAX_CONCURRENT_REQUESTS`).
   5. `tokio::time::timeout(HTTP_TIMEOUT_SECONDS)`: quá hạn thì trả 408.
   6. `run_validated_request` (`:129`): với route `/api/v1/auth/*`, tính client IP (`client_address.rs`) và gọi `IdentityService::limit_client_authentication` (`identity/service.rs:255`): một transaction riêng, upsert bộ đếm `rate_limits`.
   7. Sau handler: mọi 4xx/5xx được viết lại thành `{ "error": {code, message}, "request_id" }`. Thêm `x-request-id`, `Cache-Control: no-store`, `nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'`, HSTS (khi `secure_cookies`).
3. `CorsLayer`: danh sách origin chính xác, `allow_credentials(true)`.
4. `DefaultBodyLimit::max(16_384)` (`src/http/mod.rs:73`): body JSON tối đa 16 KiB.
5. Router: `/health/live`, `/health/ready`, `/openapi.json`, `/api/v1/*`.

Lỗi ứng dụng: `ApplicationError` → `ApiError` (`src/http/error.rs:43`). `Storage`, `Job`, `Internal` đều trả thông điệp chung, không lộ chi tiết.

---

## 1. `POST /api/v1/auth/login`

| # | Thành phần | File / function | Hành động |
| --- | --- | --- | --- |
| 1 | Client | — | Gửi `{email, password, transport, human_verification_token?}` |
| 2 | Middleware | `middleware.rs:19` `request_context` | request id, CSRF origin, permit, timeout |
| 3 | Auth rate limit (client IP) | `middleware.rs:129` → `identity/service.rs:255` | Transaction riêng: `consume_rate_limit` (`identity/repository/security.rs:10`, `INSERT … ON CONFLICT` với keyed hash của IP). Vượt `AUTH_CLIENT_LIMIT_PER_MINUTE` (mặc định 60) thì 429 |
| 4 | Router | `src/http/v1/identity/routes.rs` | `.route("/auth/login", post(login::login))` |
| 5 | Extractor | `extract.rs` `ClientAddress`, `ApiJson<LoginInput>` | Deserialize với `deny_unknown_fields`, validate email và độ dài token |
| 6 | Handler | `src/http/v1/identity/login.rs` `login` | `validate_transport` (cookie hoặc bearer) |
| 7 | Human verification | `human_verification/service.rs` `verify` | Chỉ khi có `TURNSTILE_SECRET_KEY`: gọi siteverify, fail closed |
| 8 | Service | `identity/service.rs:99` `login_with_password` | `normalize_email` → `limit_authentication_attempts` (transaction riêng, bộ đếm theo email, mặc định 10/phút) |
| 9 | Repository (pool) | `accounts::find_by_email` | Đọc snapshot account, chưa khóa |
| 10 | Password verify | `password_operations.rs:39` `verify` | Semaphore giới hạn đồng thời, `spawn_blocking` Argon2id. Account không tồn tại thì verify với dummy hash để cân bằng thời gian |
| 11 | Transaction | `service.rs:121` | `BEGIN`; `accounts::lock_account` (`accounts.rs:26`, `FOR NO KEY UPDATE`); so sánh lại `security_version` và `password_hash` với snapshot |
| 12 | Domain logic | `complete_primary_authentication` | `require_authenticatable_account`; có TOTP thì tạo challenge MFA (5 phút) → `LoginOutcome::MfaRequired`; không thì `issue_session` |
| 13 | Session | `issue_session` → `sessions::insert_session` (`sessions.rs:32`) | Token 256-bit (`auth_core::token::generate_secure_token`), lưu `blake3` hash; absolute/idle expiry; `append_audit("session_issued")` |
| 14 | Commit | `transaction.commit()` | |
| 15 | Response mapper | `session_responses.rs:10` `login_response` | Cookie `HttpOnly; SameSite=Lax; Secure?; Path=/` (`cookies.rs`) hoặc token bearer trong body |
| 16 | HTTP response | middleware | 200 + header bảo mật |

Số round trip DB ước tính: 2 transaction rate limit + 1 đọc snapshot + 1 transaction chính (≥ 5 câu lệnh). Số liệu này đếm từ code, chưa đo.

---

## 2. `GET /api/v1/organizations/{organization_id}`

| # | Thành phần | File / function | Hành động |
| --- | --- | --- | --- |
| 1 | Middleware | `request_context` | GET bỏ qua kiểm tra Origin |
| 2 | Router | `organizations/routes.rs` | `get(get_organization::get_organization)` |
| 3 | Extractor `Session` | `extract.rs:74` → `identity/sessions.rs:19` `authenticate_session` | Token phải dài 43 ký tự. `find_by_hash` trên pool (`sessions.rs:11`, lọc `expires_at` và `idle_expires_at > clock_timestamp()`). **Transaction 1**: khóa account, đọc lại session, kiểm tra `active`, `verified`, `security_version`; `touch_session` nếu lần thấy cuối ≥ 1 phút; `COMMIT` |
| 4 | Extractor `ApiPath<Uuid>` | `extract.rs` | Path sai trả 400 `invalid_input` |
| 5 | Handler | `src/http/v1/organizations/get_organization.rs` | Gọi `organizations.get_organization` |
| 6 | Service | `organizations/service.rs:68` `get_organization` | **Transaction 2** `BEGIN` |
| 7 | Authority recheck | `service.rs:81` `require_member_in_transaction` → `identity/service.rs:197` `lock_authenticated_account` | Khóa lại account, đọc session theo id, so sánh `token_hash` và `security_version`; Cedar `ManageAccount` |
| 8 | Repository | `organizations/repository.rs:94` `lock_organization` | `SELECT … FOR NO KEY UPDATE` trên dòng organization |
| 9 | Repository | `repository.rs:114` `is_member` | Không phải member → `NotFound` (không lộ sự tồn tại) |
| 10 | Domain policy | `authorization/mod.rs:74` `require(ReadOrganization)` | Cedar |
| 11 | Commit | | |
| 12 | Response | `OrganizationOutput::from(OrganizationSummary)` | 200 JSON |

Quan sát quan trọng: một request **đọc** vẫn lấy row lock trên account **và** organization. Các request đồng thời của cùng organization sẽ xếp hàng trên dòng organization. Xem [12-technical-debt-and-risks.md](12-technical-debt-and-risks.md) R-02.

---

## 3. `POST /api/v1/organizations/{organization_id}/posts`

| # | Thành phần | File / function | Hành động |
| --- | --- | --- | --- |
| 1 | Middleware | `request_context` | POST: bắt buộc Origin hợp lệ nếu là browser |
| 2 | Router | `posts/routes.rs` | `.post(create_post::create_post)` |
| 3 | Extractor | `Session`, `ApiPath<Uuid>`, `Extension<TraceContext>`, `ApiJson<PostInput>` | Như request 2, cộng validate body |
| 4 | Handler | `src/http/v1/posts/create_post.rs` | `input.into()` → `SavePost` |
| 5 | Service | `posts/service.rs:56` `create_post` | `validate_input`; `expected_version` phải bằng 0 |
| 6 | Transaction | `self.identity.database.begin()` | |
| 7 | Membership | `require_member_in_transaction` | Khóa account → khóa organization → membership → Cedar |
| 8 | Domain | Tạo `post::Model` với `Uuid::now_v7()`, `database_time` | |
| 9 | Policy | `authorization.require_post(CreatePost, facts(...))` | `authorization/content.rs` |
| 10 | Persistence | `posts/service.rs:92` `into_active_model().insert` | Insert trực tiếp từ service (không qua `repository.rs`) |
| 11 | Attachments | `replace_attachments` | Khóa file theo thứ tự đã sắp xếp |
| 12 | Search job | `enqueue_search` → `jobs::enqueue` | Ghi job trong cùng transaction |
| 13 | Audit | `record_resource_security_event("post_created")` | |
| 14 | Commit | | Thay đổi nghiệp vụ, job, audit commit nguyên tử |
| 15 | Response | `(StatusCode::CREATED, Json(PostOutput))` | 201 |
| 16 | Sau commit | worker → `job_handler::execute` → `posts.execute_job` | Cập nhật Meilisearch |

Sơ đồ sequence: [request-flow.mmd](request-flow.mmd).

---

## 4. Luồng xác thực (authentication flow)

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as API
    participant DB as PostgreSQL
    participant W as Worker
    participant M as SMTP
    C->>A: POST /auth/signup
    A->>DB: rate limit (own tx)
    A->>A: Argon2id hash (blocking pool)
    A->>DB: tx: insert account, challenge hash, encrypted mail_delivery, job, audit
    A-->>C: 202 accepted (same response for existing email)
    W->>DB: claim job (SKIP LOCKED)
    W->>DB: decrypt delivery
    W->>M: send verify-email (link with token in fragment)
    C->>A: POST /auth/verification/confirm {token}
    A->>DB: tx: lock account, consume challenge, verified = true
    C->>A: POST /auth/login
    A->>DB: rate limits, snapshot, lock account, recheck
    alt TOTP enabled
        A-->>C: MfaRequired {challenge}
        C->>A: POST /auth/mfa {challenge, code}
        A->>DB: lock account, consume challenge, check TOTP step replay
    end
    A->>DB: insert session (token hash), audit
    A-->>C: Set-Cookie session (HttpOnly, SameSite=Lax) or bearer token
    C->>A: any request with cookie/bearer
    A->>DB: find by hash, lock account, recheck security_version, touch idle expiry
```

## 5. Luồng worker nền

```mermaid
sequenceDiagram
    autonumber
    participant S as Service (API)
    participant DB as PostgreSQL jobs
    participant W as jobs::run
    participant H as job_handler::execute
    S->>DB: enqueue in business transaction
    loop poll every poll_milliseconds when idle
        W->>DB: claim: SELECT ... FOR UPDATE SKIP LOCKED; expire stale lease; set claim_token, lease_until, deadline_at; insert job_attempt
    end
    W->>H: run_one with heartbeat every lease/3
    H-->>W: Ok / HandlerFailure{code, retryable}
    alt success
        W->>DB: finish: state = succeeded (fenced by claim_token)
    else retryable and attempts < max
        W->>DB: state = pending, available_at = backoff
    else
        W->>DB: state = failed, last_error = code
    end
```

Bằng chứng: `crates/jobs/src/postgres.rs:142` `claim`, `:175` `SkipLocked`, `:275` `heartbeat`, `:295` `finish`; `crates/jobs/src/runtime.rs:50` `run_one`.
