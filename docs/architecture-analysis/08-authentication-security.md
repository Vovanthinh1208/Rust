# 08 — Xác thực và bảo mật

Trạng thái phản ánh code. Audit không gửi request tới production hoặc dịch vụ bên ngoài, và không chạy test (xem [10-testing-strategy.md](10-testing-strategy.md)).

## 1. Bảng kiểm tra

| Hạng mục | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Password hashing | IMPLEMENTED | `crates/auth-core/src/password.rs:11` `hash`: Argon2id, m = 19 MiB, t = 2, p = 1, salt 16 byte ngẫu nhiên, tối đa 1024 byte. Chạy trên `spawn_blocking` với semaphore (`identity/password_operations.rs`). Dummy hash chống dò thời gian (`password_operations.rs:39`) |
| Chính sách mật khẩu | IMPLEMENTED | Tối thiểu 15 ký tự, không quy tắc thành phần (`docs/security.md`; `identity/validation.rs` `validate_new_password`) |
| JWT access token | **NOT IMPLEMENTED (có chủ đích)** | Không có dependency JWT. Dùng **opaque session token** 256-bit (`auth_core::token::generate_secure_token`), DB chỉ lưu `blake3` hash (`identity/repository/sessions.rs:32`) |
| Refresh token | **NOT IMPLEMENTED (có chủ đích)** | Thay bằng idle expiry, absolute expiry và `POST /sessions/current/rotate` (`identity/sessions.rs` `rotate_session`) |
| Token revocation | IMPLEMENTED | Revoke từng session, revoke tất cả; `security_version` tăng khi đổi credential, làm mọi session cũ mất hiệu lực (`identity/service.rs` `revoke_account_credentials`; `sessions.rs:19` so sánh `security_version`) |
| Session storage | IMPLEMENTED | PostgreSQL là nguồn sự thật. Mỗi request đọc lại DB; không cache quyết định (`docs/security.md`, mục Proxy and cache trust) |
| Cookie | IMPLEMENTED | `src/http/cookies.rs`: `HttpOnly`, `SameSite=Lax`, `Secure` theo `secure_cookies`, `Path=/` |
| MFA | IMPLEMENTED | TOTP (`identity/mfa.rs`), secret mã hóa AES-GCM, chống replay bằng `totp_last_step`, 10 recovery code hash dùng một lần. Bắt buộc với administrator |
| OAuth2 / OIDC | IMPLEMENTED; CONFIGURED theo provider | `identity/oidc.rs`, `oidc_native.rs`: authorization code + PKCE S256, state, browser binding, nonce, kiểm tra issuer/audience/chữ ký. Liên kết tài khoản chỉ khi người dùng chủ động. Hoạt động với provider thật: UNVERIFIED |
| RBAC | PARTIALLY IMPLEMENTED | Cedar policy (`authorization/policies.cedar`), vai trò `owner`/`member`, cờ `administrator` toàn cục. Không có role/permission tùy biến |
| Permission checks | IMPLEMENTED | Kiểm tra cuối cùng trong service, dưới lock (`organizations/service.rs:81`, `posts/service.rs:56`). Cedar fail closed khi có diagnostics lỗi (`authorization/mod.rs:74`) |
| CORS | IMPLEMENTED | `src/http/mod.rs:30`: origin chính xác từ cấu hình, `allow_credentials(true)`, method và header liệt kê rõ |
| CSRF | IMPLEMENTED | `src/http/middleware.rs:160` `validate_origin`: method không an toàn phải có Origin hợp lệ; có cookie hoặc `sec-fetch-site` mà thiếu Origin thì 403. Kèm `SameSite=Lax` |
| Rate limiting (app) | IMPLEMENTED | Theo client IP cho `/api/v1/auth/*` (mặc định 60/phút) và theo danh tính cho từng thao tác (10/phút). Lưu keyed hash trong `rate_limits` (`identity/service.rs:231-268`) |
| Rate limiting (edge) | CONFIGURED | APISIX + Valkey (`deploy/k3s/base/apisix/hirune_edge.lua`, `edge-valkey.yaml`) |
| API quota | IMPLEMENTED | Quota phút/tháng dùng chung, kiểm tra dưới lock (`api_access/admission.rs:49`) |
| Concurrency/timeout | IMPLEMENTED | Semaphore `HTTP_MAX_CONCURRENT_REQUESTS`, timeout `HTTP_TIMEOUT_SECONDS` (`middleware.rs:19`) |
| Human verification | IMPLEMENTED; CONFIGURED tùy chọn | Turnstile, fail closed, retry một lần với cùng idempotency key (`docs/security.md`, `human_verification/turnstile.rs`) |
| Input validation | IMPLEMENTED | `ApiJson`/`ApiQuery` deserialize kiểu chặt rồi `validate()`; lỗi trả `invalid_input` chung, không log tham số (`src/http/extract.rs`); `deny_unknown_fields` (ví dụ `login.rs`); body tối đa 16 KiB |
| SQL injection | Rủi ro thấp | Chỉ SeaQuery có tham số trong code ứng dụng. Raw SQL chỉ ở migration/test với identifier do code sinh |
| Secrets management | IMPLEMENTED (cơ bản) | `SecretString` che giá trị khi `Debug` (`crates/application/src/config.rs:8`). Secret qua biến môi trường / Kubernetes Secret (`deploy/k3s/base/*.yaml` `secretKeyRef`). Secret thật nằm ngoài git (`.envs/.<env>/`). Không tích hợp Vault/KMS. Xoay khóa mã hóa theo key ID (`SECRET_KEYS`, `ACTIVE_SECRET_KEY`) |
| Error information leakage | Rủi ro thấp | `src/http/error.rs:43`: lỗi storage/internal trả thông điệp chung; body lỗi luôn là envelope `{error, request_id}` |
| Logging dữ liệu nhạy cảm | Được kiểm soát | Sentry `send_default_pii(false)`, xóa `request`/`user` (`src/observability.rs:18`); Sentry chỉ nhận span/event từ target của ứng dụng; có unit test kiểm tra lọc. Link mail dùng fragment. Lỗi validate không được log |
| Security headers | IMPLEMENTED | CSP `default-src 'none'`, `nosniff`, `no-referrer`, `no-store`, HSTS khi bật secure cookie |
| Database least privilege | IMPLEMENTED | Role migration, runtime, maintenance tách riêng; runtime chỉ append audit/usage (`crates/migration/src/runtime_grants.sql`) |
| Container hardening | CONFIGURED | User 10001 (`compose/production/app/Dockerfile`); `runAsNonRoot`, `readOnlyRootFilesystem` (`deploy/k3s/base/workloads.yaml`); NetworkPolicy (`network-policies.yaml`) |
| Dependency vulnerabilities | **NOT IMPLEMENTED (scan)** | Không có `cargo audit`, `cargo deny` hay image scanner trong `.github/workflows/ci.yml`, `justfile`, `xtask`. Dependabot chỉ cập nhật version (`.github/dependabot.yml`). Audit này không chạy được `cargo audit` (không có toolchain) → UNVERIFIED |

## 2. Mô hình xác thực

```mermaid
flowchart LR
    subgraph credentials[Credential]
        pw[Password Argon2id]
        totp[TOTP + recovery code]
        oidc[OIDC web / native ID token]
        apikey[External API key]
    end
    pw --> gate{Account gate<br/>active, verified,<br/>admin requires TOTP}
    oidc --> gate
    gate -->|TOTP set| mfa[MFA challenge 5 min]
    mfa --> totp --> session
    gate -->|no TOTP| session[Opaque session token<br/>hash in sessions]
    session --> req[Every request:<br/>hash lookup + account lock<br/>+ security_version check]
    apikey --> admission[Admission:<br/>hash compare, lock client/key,<br/>quota counters + api_usage]
```

Đăng nhập password và OIDC dùng chung `complete_primary_authentication` (`identity/service.rs`). Vì vậy cả hai qua cùng cổng account và MFA, đúng yêu cầu trong `AGENTS.md`.

## 3. Phát hiện bảo mật

| ID | Mức | Phát hiện | Bằng chứng |
| --- | --- | --- | --- |
| S-1 | HIGH (vận hành) | Repository đã retired và GitHub Actions bị tắt. Snapshot sẽ không nhận bản vá dependency hoặc bản vá bảo mật | `README.md`; `memory/2026-11-02-axumkit-retirement.md` |
| S-2 | MEDIUM | Không quét lỗ hổng dependency hoặc image trong CI | `.github/workflows/ci.yml` |
| S-3 | LOW | Mô hình quyền tối thiểu (owner/member/admin). Ứng dụng enterprise cần role tùy biến và quản trị quyền | `authorization/policies.cedar` |
| S-4 | LOW | Tin `CF-Connecting-IP` vô điều kiện. Đúng chỉ khi API không bao giờ lộ ra ngoài Tunnel. Repository ghi rõ ràng buộc này | `docs/security.md` mục Proxy and cache trust; `src/http/client_address.rs` |
| S-5 | INFORMATIONAL | Không có chặn mật khẩu phổ biến/bị lộ (đã loại theo quyết định chủ sở hữu) | `docs/security.md` |
| S-6 | INFORMATIONAL | Không có tamper evidence cho `audit_events` ngoài phân quyền DB | `runtime_grants.sql` |

Không tìm thấy lỗ hổng CRITICAL trong code đã đọc. Kết luận này dựa trên đọc code có chọn lọc, không phải pentest.
