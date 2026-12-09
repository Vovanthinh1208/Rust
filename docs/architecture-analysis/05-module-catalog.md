# 05 — Danh mục module

Trạng thái: **IMPLEMENTED**, **PARTIALLY IMPLEMENTED**, **CONFIGURED**, **NOT IMPLEMENTED**, **UNVERIFIED**.
"IMPLEMENTED" nghĩa là có code. Nó không có nghĩa là audit này đã chạy và xác nhận code. Xem [10-testing-strategy.md](10-testing-strategy.md).

## 0. Bảng tổng hợp

| Module | Trạng thái | Thư mục |
| --- | --- | --- |
| Authentication (password, session, MFA, OIDC) | IMPLEMENTED | `crates/application/src/identity/` |
| Authorization (Cedar, owner/member, global admin) | IMPLEMENTED (mô hình vai trò tối thiểu) | `crates/application/src/authorization/` |
| User management (account, profile) | PARTIALLY IMPLEMENTED: không đổi email, không có admin API | `identity/`, `profiles/` |
| Organization / tenant | IMPLEMENTED (tối thiểu) | `organizations/` |
| External API access | IMPLEMENTED | `api_access/` |
| Business module mẫu: posts/comments | IMPLEMENTED | `posts/` |
| Notification (in-app, push FCM) | IMPLEMENTED; FCM CONFIGURED (tùy chọn) | `notifications/` |
| File storage (S3 presigned) | IMPLEMENTED; CONFIGURED (tùy chọn) | `files/` |
| Search (Meilisearch) | IMPLEMENTED; CONFIGURED (tùy chọn) | `search/`, `*/search.rs` |
| Human verification (Turnstile) | IMPLEMENTED; CONFIGURED (tùy chọn) | `human_verification/` |
| Background jobs | IMPLEMENTED | `crates/jobs/`, `src/job_handler.rs`, `src/maintenance.rs` |
| Mail | IMPLEMENTED | `crates/mail/`, `identity/delivery.rs` |
| Audit logs | IMPLEMENTED | `identity/audit.rs`, bảng `audit_events` |
| Administration | PARTIALLY IMPLEMENTED: chỉ CLI `manage` | `src/bin/manage.rs` |
| Payment / billing | **NOT IMPLEMENTED** | Không tìm thấy code. `docs/transaction-boundaries.md` nhắc "new billing semantics" là phần mở rộng tương lai |

---

## 1. Identity / Authentication

| Mục | Nội dung |
| --- | --- |
| Trách nhiệm | Account, credential, session, MFA, recovery, email verification, password reset, OIDC web và native, rate limit xác thực, audit |
| Thư mục | `crates/application/src/identity/`, HTTP `src/http/v1/identity/` |
| Struct/enum chính | `IdentityService` (`service.rs`), `AuthenticatedSession`, `SessionCredentials`, `LoginOutcome` (`types.rs`), `ChallengePurpose`, `AuthenticationOperation`, `OidcService` (`oidc.rs`), `PasswordOperations` (`password_operations.rs`) |
| Trait | Không có trait riêng |
| Endpoint | 26 route: `/auth/signup`, `/auth/verification`, `/auth/verification/confirm`, `/auth/login`, `/auth/mfa`, `/auth/password/reset`, `/auth/password/reset/confirm`, `/account` (GET, DELETE), `/account/password`, `/account/password/initial`, `/account/totp` (POST, DELETE), `/account/totp/confirm`, `/account/recovery-codes`, `/sessions` (GET, DELETE), `/sessions/{id}`, `/sessions/current/rotate`, `/auth/oidc/{provider}`, `/callback`, `/native`, `/native/complete`, `/account/identities`, `/account/identities/providers/{provider}`, `/account/identities/{id}` (`src/http/v1/identity/routes.rs`) |
| Service | `login_with_password` (`service.rs:99`), `register_account` (`service.rs:49`), `authenticate_session` (`sessions.rs:19`), `lock_authenticated_account` (`service.rs:197`), `change_password`, `rotate_session`, `revoke_session`, `revoke_all_sessions`; MFA trong `mfa.rs`; recovery trong `recovery.rs` |
| Repository | `repository/{accounts,sessions,challenges,deliveries,oauth,security}.rs` |
| Bảng | `accounts`, `sessions`, `challenges`, `recovery_codes`, `external_identities`, `oauth_flows`, `oauth_native_flows`, `rate_limits`, `mail_deliveries`, `audit_events` |
| External | SMTP (qua job), OIDC provider, Turnstile |
| Error | `ApplicationError::{Unauthenticated, Forbidden, RateLimited, ExternalUnavailable, …}` |
| Test | `tests/identity.rs` (+ `identity/hardening.rs`, `identity/notifications.rs`), `tests/oidc.rs` (+ `oidc/{initial_password,native,providers}.rs`), `tests/human_verification.rs`; unit test trong `auth-core` |
| Thiếu | Đổi email, passkey/WebAuthn, kiểm tra mật khẩu bị lộ (đã loại theo quyết định chủ sở hữu, `docs/security.md`), xác minh thiết bị mới (đã loại, `AGENTS.md`) |

## 2. Authorization / RBAC

| Mục | Nội dung |
| --- | --- |
| Trách nhiệm | Quyết định allow/deny bằng Cedar |
| Thư mục | `crates/application/src/authorization/` |
| Struct/enum | `Authorization` (schema + policy set), `Principal`, `Action` (11 action), `PostFacts` (`content.rs`) |
| Policy | `policies.cedar`: forbid user không active/không verified; permit theo `owner`, `organization_member`, `administrator`, `published`, `deleted` |
| Cơ chế | `Authorization::new` validate policy theo schema ở mức `Strict` khi khởi động. `require` (`mod.rs:74`) dựng entity và context mỗi lần gọi. Có diagnostics lỗi thì fail closed. |
| Vai trò | `MembershipRole::{Owner, Member}` (`organizations/membership_role.rs`) + cờ `accounts.administrator` toàn cục |
| Test | Unit test `authorization/mod.rs` và `authorization/content.rs` |
| Đánh giá | Là **ABAC dạng tối thiểu**, không phải RBAC đầy đủ. Không có role/permission tùy biến, không có nhóm, không có quản lý quyền qua API. Lịch sử git (`3aaee57`, `9106178`) nhắc tới `define_permissions!` và group permission: đó là code legacy, không có trong snapshot. |

## 3. Organizations (tenant)

| Mục | Nội dung |
| --- | --- |
| Trách nhiệm | Tạo, đổi tên organization; thêm/xóa member; kiểm tra membership cho mọi feature theo organization |
| Endpoint | `/organizations` (GET, POST), `/organizations/{id}` (GET, PUT), `/organizations/{id}/members/{account_id}` (PUT, DELETE) |
| Service | `OrganizationService::require_member_in_transaction` (`service.rs:81`): khóa account, khóa organization, kiểm tra membership, gọi Cedar |
| Repository | `lock_organization` (`repository.rs:94`, `FOR NO KEY UPDATE`), `is_member` (`:114`), `list_for_member`, `rename_organization` |
| Bảng | `organizations`, `memberships` (unique `(organization_id, account_id)`) |
| Tenant isolation | Ở tầng ứng dụng (lọc theo `organization_id` và membership). **Không có** PostgreSQL Row-Level Security. |
| Thiếu | Xóa/tạm khóa organization, chuyển quyền owner, lời mời member (`docs/transaction-boundaries.md` nói việc xóa/tạm khóa organization cần review lock order mới) |

## 4. API access (External developer API)

| Mục | Nội dung |
| --- | --- |
| Trách nhiệm | Client do organization sở hữu, API key có scope và hạn, quota phút/tháng dùng chung, lịch sử admission |
| Endpoint | Quản lý: `/organizations/{id}/api-clients[...]`, `/keys[...]`. External: `/external/organization`, `/external/posts` (GET, HEAD) |
| Service | `admission.rs:49` `admit_posts`: hash secret (`hash_token("external API key v1:…")`), so sánh constant-time, khóa client rồi key, kiểm tra lại dưới lock bằng giờ DB, ghi counter và `api_usage` trong cùng transaction |
| Bảng | `api_clients`, `api_keys`, `api_usage` |
| Quota | Chỉ operator cấp qua `manage set-api-client-quota` (`src/bin/manage.rs`) |
| Test | `tests/api_access.rs` (+ `http_contracts`, `management`, `quota`, `retention`), `tests/process/api_access.rs` |

## 5. Files

| Mục | Nội dung |
| --- | --- |
| Trách nhiệm | Metadata file gốc, quota organization, vòng đời upload/delete, presigned URL, tìm kiếm tên file |
| Endpoint | `/organizations/{id}/files` (GET, POST reserve), `/search`, `/{file_id}` (GET, DELETE), `/upload-url`, `/complete-upload`, `/download-url` |
| Service | `files/service.rs` (`FileService`), `presigned.rs`, `storage.rs`, `maintenance.rs` (`reconcile_files`) |
| Bảng | `files` (unique `object_key`) |
| External | S3 qua `aws-sdk-s3`; Meilisearch |
| Đặc điểm | API không proxy byte file. Client upload/download trực tiếp với S3 qua presigned URL (`docs/behavior/files-and-search.md`) |
| Test | `tests/files.rs` (+ `locking`, `presigned`), `tests/content/files.rs` |
| Thiếu | Quét virus, xử lý nội dung: cố ý loại (`AGENTS.md`) |

## 6. Posts và comments (business module mẫu)

| Mục | Nội dung |
| --- | --- |
| Endpoint | `/organizations/{id}/posts` (GET, POST), `/search`, `/{post_id}` (GET, PUT, DELETE), `/{post_id}/comments` (GET, POST), `/{comment_id}` (DELETE) |
| Service | `PostService::create_post` (`service.rs:56`), `update_post` (optimistic `expected_version`), `comments.rs` |
| Bảng | `posts`, `comments`, `post_attachments` |
| Soft delete | `posts.state` có giá trị `Deleted`; `comments.deleted` boolean |
| Side effect | Search job và notification job ghi cùng transaction |
| Test | `tests/content.rs` (+ `posts`, `http`, `search`, `notifications`, `files`, `fixture`) |

## 7. Profiles

| Mục | Nội dung |
| --- | --- |
| Endpoint | `/account/profile`, `/organizations/{id}/users`, `/users/search`, `/users/{account_id}` |
| Bảng | `profiles` (unique `account_id`) |
| Job | `PROFILE_SEARCH_JOB` (`src/job_handler.rs`) |

## 8. Notifications

| Mục | Nội dung |
| --- | --- |
| Endpoint | `/notifications` (list), `/unread-count`, `/read-batch`, `/{id}`, `/{id}/read`, `/account/notification-preferences`, `/account/push-devices`, `/account/push-devices/{device_id}` |
| Service | `NotificationService` chia thành `inbox.rs`, `preferences.rs`, `devices.rs`, `push.rs`, `comment_notifications.rs`, `fcm.rs` |
| Bảng | `notifications`, `notification_preferences`, `push_devices`, `push_deliveries` |
| External | FCM qua `gcp_auth` (Google ADC); tắt mặc định |
| Test | `tests/content/notifications.rs`, `tests/identity/notifications.rs` |

## 9. Background jobs

| Mục | Nội dung |
| --- | --- |
| Thư mục | `crates/jobs/`, `src/job_handler.rs`, `src/maintenance.rs` |
| Cơ chế | `enqueue` (`postgres.rs:54`) trong transaction của caller. `claim` (`:142`) dùng `FOR UPDATE SKIP LOCKED` (`:175`), lease, `claim_token` fencing, `deadline_at`. `run_one` (`runtime.rs:50`) có heartbeat mỗi `lease/3` và timeout cứng |
| Retry | `max_attempts = 5` (`postgres.rs:71`). Lỗi retryable quay về `Pending`; hết lượt thì `Failed`. Operator chạy lại bằng `manage retry-job` |
| Job kind | `files.delete`/`files.search`, `posts.search`, `profiles.search`, FCM delivery, mail xác thực (nhánh mặc định gửi tới identity, identity trả `unknown_job_kind` không retry nếu sai kind: `identity/delivery.rs:142`), `system.maintenance` |
| Bảng | `jobs`, `job_attempts` |
| Test | `tests/jobs.rs` (+ `dispatch`, `pressure`, `provider_retry`, `retention`, `scheduling`, `workers`), `tests/job_load.rs` |

## 10. Mail

| Mục | Nội dung |
| --- | --- |
| Thư mục | `crates/mail/` |
| Template | `verify-email`, `reset-password`, `password-changed`, `welcome` (MJML + text) |
| Delivery | `mail_deliveries` lưu payload mã hóa (AEAD). Job chỉ chứa delivery UUID. Gửi at-least-once (`docs/transaction-boundaries.md`) |

## 11. Audit logs

| Mục | Nội dung |
| --- | --- |
| Ghi | `security::append_audit` (`identity/repository/security.rs:46`) và `record_resource_security_event` |
| Bảng | `audit_events` (event, account, request_id, resource_type, resource_id) |
| Bảo vệ | Role runtime chỉ có `SELECT, INSERT`. Role maintenance có thêm `DELETE` cho retention (`crates/migration/src/runtime_grants.sql`) |
| Thiếu | Không có endpoint đọc audit; không có hash chain / tamper evidence |

## 12. Administration

| Mục | Nội dung |
| --- | --- |
| Hiện có | CLI `manage`: `set-administrator`, `set-api-client-quota`, `retry-job`, `cleanup`, `repair-search`, `initialize-integrations` |
| Không có | Admin HTTP API, admin UI (`docs/security.md`: "The baseline does not include … administrator UI") |
