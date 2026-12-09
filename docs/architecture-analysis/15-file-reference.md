# 15 — Tham chiếu từng file: kiến trúc và chức năng

Tài liệu này mô tả **từng file** trong backend: file thuộc tầng nào, làm gì, và được ai gọi. Dùng nó để tìm đúng chỗ khi đọc code, sửa lỗi hoặc thêm tính năng.

Trạng thái: working tree ngày 2026-12-09, nhánh `clean-architecture-boundaries`. Tài liệu đã gồm các thay đổi sau audit:

| Commit / thay đổi | Ảnh hưởng tới cấu trúc file |
| --- | --- |
| `8acc4d4` | Mọi truy vấn của `application` nằm trong `repository`. Service chỉ giữ transaction, lock và quyết định nghiệp vụ. |
| `dcfefa1` | Worker dispatch job rõ ràng; kind lạ thất bại, không retry. |
| `3f76a8e` | Service nhận `DatabaseConnection` trực tiếp, không đi qua `IdentityService`. |
| `b841987` | Thêm `diagnostics.rs`: lỗi giữ nguyên nguyên nhân; log chỉ ghi phân loại an toàn. |
| Chưa commit | `job_kind.rs` (enum `JobKind`), `ApplicationError::IntegrationDisabled`, `diagnostics::Fault`, luật chặn glob import SeaORM. |

> Tài liệu [14](14-notifications-module-anatomy.md) viết trước các thay đổi trên. Ở đó `NotificationService` còn lấy database qua `identity`, và job kind còn là hằng `FCM_DELIVERY_JOB`. Tài liệu này phản ánh code hiện tại.

---

## 1. Bản đồ kiến trúc

```
                    ┌──────────────────────── crate gốc `kit` (src/) ────────────────────────┐
 Process            │ bin/api.rs   bin/worker.rs   bin/maintenance.rs   bin/manage.rs        │
 (executable)       │      │             │               │                    │               │
                    │      ▼             ▼               ▼                    ▼               │
 Lắp ráp            │ config.rs ──► bootstrap.rs  (tạo pool DB + mọi service = Application)  │
                    │      │             │               │                    │               │
 Adapter            │ http/ (Axum)   job_handler.rs   maintenance.rs     integrations.rs      │
                    └──────┼─────────────┼───────────────┼────────────────────┼──────────────┘
                           ▼             ▼               ▼                    ▼
                    ┌─────────────── crate `application` (không có HTTP) ────────────────────┐
 Nghiệp vụ          │ <feature>/service.rs + use case files  (luật, phân quyền, transaction) │
 Truy vấn           │ <feature>/repository.rs                (SeaORM / SeaQuery)             │
 Schema             │ <feature>/entities/*.rs                (model SeaORM = bảng)            │
                    └──────┬───────────────┬───────────────┬──────────────────┬──────────────┘
                           ▼               ▼               ▼                  ▼
                       auth-core          jobs            mail           PostgreSQL
                    (mật mã thuần)  (hàng đợi job PG)  (SMTP + MJML)   (schema: migration)
```

Bốn luật giữ cho cấu trúc đúng. `cargo xtask check` kiểm tra luật 1 và 2 (`xtask/src/checks.rs`):

1. Phụ thuộc đi một chiều: `src/http` → `application` → `auth-core`, `jobs`, `mail`. `application` không import Axum.
2. Chỉ file `repository` và `entities` được build hoặc chạy query. File khác không được import query trait của SeaORM (`EntityTrait`, `QueryFilter`…) hay glob import `sea_orm::*`.
3. Service sở hữu transaction và thứ tự khóa: account → organization → resource. Khóa row của feature khác phải gọi hàm khóa chuẩn của feature đó, ví dụ `organizations::lock_organization`.
4. HTTP handler mỏng: trích xuất input, gọi đúng một method service, đổi kết quả thành JSON, đổi lỗi thành `ApiError`.

---

## 2. Workspace: các crate

| Crate | Thư mục | Vai trò | Phụ thuộc chính |
| --- | --- | --- | --- |
| `kit` | `src/` | Executable, HTTP adapter, cấu hình, lắp ráp | `application`, `jobs`, `mail`, `migration`, Axum |
| `application` | `crates/application/` | Toàn bộ nghiệp vụ, phân quyền, truy vấn | `auth-core`, `jobs`, `mail`, SeaORM, Cedar, reqwest |
| `auth-core` | `crates/auth-core/` | Hàm mật mã thuần, không I/O | argon2, AES-GCM, blake3 |
| `jobs` | `crates/jobs/` | Hàng đợi job trên PostgreSQL, worker runtime | SeaORM |
| `mail` | `crates/mail/` | Render MJML, gửi SMTP | lettre, mrml |
| `migration` | `crates/migration/` | Migration schema, kiểm tra schema hiện hành, GRANT | sea-orm-migration |
| `test-support` | `crates/test-support/` | Tạo database test, account test, client storage test | `application` |
| `xtask` | `xtask/` | Lệnh phát triển: check, test hạ tầng, deploy k3s | Docker Compose, kubectl |

---

## 3. Crate gốc `src/`

### 3.1 Executable — `src/bin/`

| File | Chức năng |
| --- | --- |
| `api.rs` | Process API. Đọc `Settings`, bật tracing, gọi `bootstrap`, mở TCP listener, chạy router `build_router`. Khi nhận SIGTERM: đánh dấu không nhận request (`begin_shutdown`), drain, rồi đóng pool. |
| `worker.rs` | Process worker. Gọi `jobs::run` trên hàng đợi mặc định. Mỗi job đi qua `job_handler::execute`. Mỗi job có Sentry hub riêng. |
| `maintenance.rs` | Process bảo trì. Dùng hàng đợi `MAINTENANCE_QUEUE` riêng, concurrency 1. Đăng ký job định kỳ (`maintenance::schedule`) và chạy nó. Không cần cron của hệ điều hành. |
| `manage.rs` | CLI cho operator: `cleanup`, `initialize-integrations`, `repair-search`, `set-administrator`, `retry-job`, `set-api-client-quota`. Gọi đúng service mà API dùng. |
| `openapi.rs` | In tài liệu OpenAPI v1 ra stdout. `just check` so sánh kết quả với file đã commit để phát hiện drift. |

### 3.2 Lắp ráp và vận hành

| File | Chức năng |
| --- | --- |
| `lib.rs` | Khai báo module của crate `kit`. |
| `bootstrap.rs` | `connect_database` tạo pool SeaORM. `bootstrap` kiểm tra schema hiện hành (`migration::require_current_schema`), rồi tạo mọi service theo thứ tự phụ thuộc. Mỗi service nhận `database.clone()` và đúng những service nó cần. Kết quả là struct `Application`. `is_ready`, `begin_shutdown`, `close` phục vụ readiness và shutdown. |
| `config.rs` | `Settings::from_environment` đọc biến môi trường thành struct có kiểu: `DatabaseSettings`, `HttpSettings`, `ObservabilitySettings`, `RetentionSettings`… Kiểm tra giá trị ngay khi khởi động; lỗi không chứa secret. |
| `config/environment.rs` | Enum môi trường chạy, parse từ chuỗi. |
| `config/oidc.rs` | Đọc cấu hình nhiều nhà cung cấp OIDC. Test bảo đảm lỗi cấu hình không lộ secret. |
| `config/proxy.rs` | Đọc secret của SSR proxy, dùng khi tin header IP client. |
| `config/turnstile.rs` | Đọc cấu hình Cloudflare Turnstile (tùy chọn). |
| `runtime.rs` | `serve` chạy Axum với graceful shutdown có hạn. `shutdown_signal` chờ SIGTERM hoặc Ctrl-C. |
| `observability.rs` | Bật tracing JSON và Sentry. Sentry chỉ nhận event `ERROR` từ target của ứng dụng, và xóa dữ liệu request/user. |
| `job_handler.rs` | Điểm dispatch duy nhất của worker. Đổi `claim.kind` thành `application::JobKind`, rồi `match` đầy đủ sang `execute_job` của feature. Kind lạ trả `UNKNOWN_JOB_KIND` (không retry). Thêm kind mới mà thiếu handler thì không compile. |
| `maintenance.rs` | `cleanup`: dọn dữ liệu hết hạn của mọi feature theo `RetentionSettings`. `execute_job`: job bảo trì gồm cleanup và sửa search. `schedule`: đăng ký job định kỳ. |
| `integrations.rs` | `initialize`: tạo bucket S3 và index search. `repair_search`: đồng bộ lại search của files, posts, profiles theo lô có giới hạn. |

### 3.3 Hạ tầng HTTP — `src/http/`

| File | Chức năng |
| --- | --- |
| `mod.rs` | `build_router`: ghép `/health/live`, `/health/ready`, `/api/v1` và middleware. `HttpState` giữ `Application` và `HttpSettings`. |
| `middleware.rs` | `request_context`: tạo request ID UUIDv7, span tracing, header bảo mật, `Cache-Control: no-store`, chuẩn hóa lỗi. `require_browser_origin` / `validate_origin`: chặn request ghi từ origin lạ (CSRF). |
| `extract.rs` | Extractor của Axum: `Session` (đọc cookie hoặc Bearer, xác thực session), `ApiKeyCredential` (API key bên ngoài), `ClientAddress`, `ApiJson` / `ApiPath` / `ApiQuery` (parse input, lỗi thành 400 chung). |
| `client_address.rs` | Xác định IP client thật sau Cloudflare Tunnel. Chỉ tin header override khi proxy secret khớp. |
| `cookies.rs` | `set_cookie`, `clear_session`: cookie session với cờ bảo mật. |
| `error.rs` | `ApiError` và `ErrorOutput` (dạng lỗi chung). `From<ApplicationError>` đổi mỗi lỗi nghiệp vụ thành status và code ổn định. Lỗi phía server được log **một lần** tại đây (`log_failure`), chỉ với `ErrorCause` an toàn. `IntegrationDisabled` không bị log. |
| `validation.rs` | Hàm kiểm tra input ở biên HTTP (email, mật khẩu, tên…). Mỗi hàm gọi lại luật kiểm tra của `application`, nên worker và CLI dùng cùng luật. |

### 3.4 API v1 — `src/http/v1/`

Khuôn chung của mỗi feature:

| File | Vai trò |
| --- | --- |
| `<feature>/mod.rs` | Khai báo các file operation. |
| `<feature>/routes.rs` | Ghép URL và method HTTP với handler. Không có logic. |
| `<feature>/contracts.rs` | DTO input/output dùng chung trong feature, có `ToSchema` cho OpenAPI. |
| `<feature>/<operation>.rs` | Một endpoint: handler + DTO riêng của nó. Tên file = tên hành động. |

File dùng chung:

| File | Chức năng |
| --- | --- |
| `v1/mod.rs` | Gộp router của 7 feature. Xuất `openapi_document`. |
| `v1/openapi.rs` | Lắp tài liệu OpenAPI từ contract của các feature. |
| `v1/pagination.rs` | Query chung: `PaginationQuery`, `SearchQuery`, `VersionQuery`. |

#### Identity — `v1/identity/`

| File | Endpoint | Chức năng |
| --- | --- | --- |
| `signup.rs` | `POST /auth/signup` | Đăng ký account bằng email + mật khẩu (có Turnstile nếu bật). |
| `request_verification.rs` | `POST /auth/verification` | Gửi lại mail xác minh email. |
| `verify_email.rs` | `POST /auth/verification/confirm` | Xác minh email bằng mã từ mail. |
| `login.rs` | `POST /auth/login` | Đăng nhập mật khẩu. Trả session hoặc yêu cầu MFA. |
| `complete_mfa.rs` | `POST /auth/mfa` | Hoàn tất đăng nhập bằng TOTP hoặc recovery code. |
| `request_reset.rs` | `POST /auth/password/reset` | Yêu cầu mail đặt lại mật khẩu. |
| `reset_password.rs` | `POST /auth/password/reset/confirm` | Đặt mật khẩu mới bằng mã từ mail. |
| `get_account.rs` | `GET /account` | Thông tin account hiện tại. |
| `deactivate_account.rs` | `DELETE /account` | Vô hiệu hóa account, thu hồi session. |
| `change_password.rs` | `PUT /account/password` | Đổi mật khẩu. |
| `set_initial_password.rs` | `POST /account/password/initial` | Đặt mật khẩu đầu tiên cho account chỉ có OIDC. |
| `begin_totp.rs` | `POST /account/totp` | Bắt đầu đăng ký TOTP. |
| `confirm_totp.rs` | `POST /account/totp/confirm` | Xác nhận TOTP, nhận recovery code. |
| `disable_totp.rs` | `DELETE /account/totp` | Tắt TOTP. |
| `regenerate_recovery_codes.rs` | `POST /account/recovery-codes` | Tạo lại recovery code. |
| `list_sessions.rs` | `GET /sessions` | Liệt kê session. |
| `revoke_all_sessions.rs` | `DELETE /sessions` | Thu hồi mọi session. |
| `revoke_session.rs` | `DELETE /sessions/{session_id}` | Thu hồi một session. |
| `rotate_session.rs` | `POST /sessions/current/rotate` | Đổi token của session hiện tại. |
| `session_responses.rs` | — | Dựng response có cookie session (dùng chung). |
| `contracts.rs` | — | DTO chung của identity. |
| `oidc/begin_login.rs` | `POST /auth/oidc/{provider}` | Bắt đầu đăng nhập OIDC trên browser. |
| `oidc/callback.rs` | `GET /auth/oidc/{provider}/callback` | Nhận code từ nhà cung cấp, hoàn tất đăng nhập hoặc liên kết. |
| `oidc/begin_native_login.rs` | `POST /auth/oidc/{provider}/native` | Bắt đầu đăng nhập OIDC cho app native. |
| `oidc/complete_native_login.rs` | `POST /auth/oidc/{provider}/native/complete` | Hoàn tất bằng ID token từ SDK native. |
| `oidc/list_identities.rs` | `GET /account/identities` | Liệt kê danh tính bên ngoài đã liên kết. |
| `oidc/begin_link.rs` | `POST /account/identities/providers/{provider}` | Bắt đầu liên kết thêm nhà cung cấp. |
| `oidc/unlink_identity.rs` | `DELETE /account/identities/{identity_id}` | Gỡ liên kết. |
| `oidc/responses.rs` | — | Response chung của OIDC. |

#### Organizations — `v1/organizations/`

| File | Endpoint | Chức năng |
| --- | --- | --- |
| `list_organizations.rs` | `GET /organizations` | Organization mà người dùng là thành viên. |
| `create_organization.rs` | `POST /organizations` | Tạo organization; người tạo là owner. |
| `get_organization.rs` | `GET /organizations/{id}` | Xem một organization. |
| `rename_organization.rs` | `PUT /organizations/{id}` | Đổi tên (kiểm tra version). |
| `add_member.rs` | `PUT /organizations/{id}/members/{account_id}` | Thêm thành viên. |
| `remove_member.rs` | `DELETE /organizations/{id}/members/{account_id}` | Xóa thành viên. |

#### API access — `v1/api_access/`

| File | Endpoint | Chức năng |
| --- | --- | --- |
| `list_clients.rs` / `create_client.rs` | `GET`/`POST /organizations/{id}/api-clients` | Liệt kê / tạo client API của organization. |
| `get_client.rs` / `update_client.rs` / `revoke_client.rs` | `GET`/`PUT`/`DELETE …/api-clients/{client_id}` | Xem / sửa / thu hồi client. |
| `list_keys.rs` / `issue_key.rs` | `GET`/`POST …/keys` | Liệt kê / cấp API key (key thô chỉ trả một lần). |
| `revoke_key.rs` | `DELETE …/keys/{key_id}` | Thu hồi key. |
| `external_organization.rs` | `GET /external/organization` | Endpoint cho client bên ngoài, xác thực bằng API key. |
| `external_posts.rs` | `GET /external/posts` | Bài viết đã publish, cho client bên ngoài. |
| `quota_headers.rs` | — | Thêm header quota còn lại vào response. |

#### Files — `v1/files/`

| File | Endpoint | Chức năng |
| --- | --- | --- |
| `list_files.rs` / `reserve_file.rs` | `GET`/`POST /organizations/{id}/files` | Liệt kê / đặt chỗ một file (chưa có dữ liệu). |
| `search_files.rs` | `GET …/files/search` | Tìm file qua Meilisearch. |
| `get_file.rs` / `delete_file.rs` | `GET`/`DELETE …/files/{file_id}` | Xem / xóa file. |
| `create_upload_url.rs` | `POST …/upload-url` | Cấp URL presigned để client upload thẳng lên S3. |
| `complete_upload.rs` | `POST …/complete-upload` | Xác nhận upload: kiểm tra object trên S3, chuyển trạng thái `ready`. |
| `create_download_url.rs` | `POST …/download-url` | Cấp URL presigned để tải file. API không proxy byte của file. |

#### Posts — `v1/posts/`

| File | Endpoint | Chức năng |
| --- | --- | --- |
| `list_posts.rs` / `create_post.rs` | `GET`/`POST /organizations/{id}/posts` | Liệt kê / tạo bài viết. |
| `search_posts.rs` | `GET …/posts/search` | Tìm bài viết. |
| `get_post.rs` / `update_post.rs` / `delete_post.rs` | `GET`/`PUT`/`DELETE …/posts/{post_id}` | Xem / sửa (kiểm tra version) / xóa. |
| `comments/list_comments.rs` / `create_comment.rs` | `GET`/`POST …/comments` | Liệt kê / tạo comment. Tạo comment sinh thông báo. |
| `comments/delete_comment.rs` | `DELETE …/comments/{comment_id}` | Xóa comment. |

#### Profiles — `v1/profiles/`

| File | Endpoint | Chức năng |
| --- | --- | --- |
| `get_own_profile.rs` / `save_profile.rs` | `GET`/`PUT /account/profile` | Xem / lưu profile của mình. |
| `list_users.rs` | `GET /organizations/{id}/users` | Danh sách người trong organization. |
| `search_users.rs` | `GET …/users/search` | Tìm người trong organization. |
| `get_user.rs` | `GET …/users/{account_id}` | Xem profile một người. |

#### Notifications — `v1/notifications/`

| File | Endpoint | Chức năng |
| --- | --- | --- |
| `list_notifications.rs` | `GET /notifications` | Hộp thư thông báo (phân trang). |
| `unread_count.rs` | `GET /notifications/unread-count` | Số thông báo chưa đọc. |
| `mark_read_batch.rs` | `POST /notifications/read-batch` | Đánh dấu đã đọc theo lô. |
| `get_notification.rs` | `GET /notifications/{notification_id}` | Xem một thông báo. |
| `mark_read.rs` | `PUT /notifications/{notification_id}/read` | Đánh dấu đã đọc một thông báo. |
| `get_preferences.rs` / `save_preferences.rs` | `GET`/`PUT /account/notification-preferences` | Tùy chọn thông báo. |
| `list_devices.rs` / `register_device.rs` | `GET`/`POST /account/push-devices` | Thiết bị nhận push. |
| `remove_device.rs` | `DELETE /account/push-devices/{device_id}` | Gỡ thiết bị. |

---

## 4. Crate `application` — `crates/application/src/`

### 4.1 File cấp crate (dùng chung mọi feature)

| File | Chức năng |
| --- | --- |
| `lib.rs` | Khai báo module. Export `ApplicationError`, `ApplicationResult`, `JobKind`. |
| `error.rs` | `ApplicationError`: lỗi nghiệp vụ chung. Các biến thể hạ tầng giữ nguyên nhân: `Storage(DbErr)`, `Job(JobError)`, `Internal`, `ExternalUnavailable`, `IntegrationUnavailable`, `HumanVerificationUnavailable`. `IntegrationDisabled` = deployment không cấu hình tích hợp đó. Hàm tạo: `internal`, `external_unavailable`, `integration_unavailable`, `human_verification_unavailable`. |
| `diagnostics.rs` | Log lỗi an toàn. `ErrorCause::of` đi theo chuỗi nguồn lỗi và chỉ ghi: loại lỗi, SQLSTATE, tên constraint, HTTP status, loại I/O. Không bao giờ ghi text của lỗi (có thể chứa URL presigned, mật khẩu). `Fault` = nguyên nhân tĩnh khi không có lỗi thư viện (ví dụ `search_task_timeout`). `job_failure` đổi lỗi thành kết quả job và log một lần. |
| `job_kind.rs` | Enum `JobKind`: 6 loại job của worker. `as_str` trả giá trị lưu trong bảng job; test khóa giá trị này. `from_wire` đổi chuỗi thành enum. |
| `config.rs` | `SecretString` (ẩn khi in), `SecretKeys` (mã hóa có xoay khóa), `IdentitySettings`. |
| `database.rs` | `database_time`: lấy `clock_timestamp()` của PostgreSQL. Mọi mốc thời gian nghiệp vụ dùng đồng hồ database, không dùng đồng hồ máy. |
| `pagination.rs` | Phân trang cursor: `PageRequest`, `Page<T>`. Cursor gắn với phạm vi truy vấn. |
| `pagination/chronological.rs` | Phân trang theo thời gian, cursor có tie-breaker theo ID. |
| `pagination/numbered.rs` | Phân trang có số trang cho search, giới hạn `SEARCH_WINDOW_LIMIT`. |
| `search/mod.rs` | Client Meilisearch dùng chung: gửi request, giới hạn response 1 MiB, chờ task, tạo/kiểm tra index. Lỗi mang `Fault` hoặc lỗi reqwest làm nguyên nhân. |

### 4.2 Phân quyền — `authorization/`

| File | Chức năng |
| --- | --- |
| `mod.rs` | `Authorization` (Cedar engine), `Principal`, `Action`, `require`. Kiểm tra owner/member/administrator và account bị khóa. |
| `content.rs` | Đánh giá quyền trên post và comment, gồm client API chỉ đọc bài đã publish trong organization của nó. |
| `policies.cedar` | Chính sách Cedar (permit/forbid). |
| `schema.json` | Schema Cedar cho entity và action. |

### 4.3 Human verification — `human_verification/`

| File | Chức năng |
| --- | --- |
| `service.rs` | `HumanVerificationService::verify`. Không cấu hình Turnstile thì bỏ qua. |
| `turnstile.rs` | Gọi Cloudflare siteverify, retry một lần khi lỗi tạm thời. Mỗi kết quả lỗi mang nguyên nhân (lỗi mạng, `siteverify_status`, JSON hỏng). Không tự log; biên HTTP log. |
| `settings.rs` | `TurnstileSettings` và kiểm tra cấu hình. |
| `action.rs` | Enum `HumanVerificationAction` (signup, login…), so với `action` trong token. |
| `mod.rs` | Khai báo và export. |

### 4.4 Khuôn của một feature

Mỗi feature trong `application` dùng cùng bộ file. Tên file cho biết vai trò:

| File | Vai trò | Được phép |
| --- | --- | --- |
| `mod.rs` | Cửa ngõ: khai báo, chọn cái gì là `pub`. | Chỉ khai báo, re-export. |
| `service.rs` | Struct service (`database`, service phụ thuộc, client tích hợp) và hàm `new`. | Không query. |
| File use case (`inbox.rs`, `comments.rs`…) | Một nhóm hành động nghiệp vụ. Mở transaction, khóa theo thứ tự, kiểm tra quyền, gọi repository, enqueue job trong cùng transaction. | Không query. |
| `repository.rs` / `repository/` | Mọi truy vấn: tìm, khóa (`FOR NO KEY UPDATE`), chèn, sửa, xóa. Nhận transaction của caller. | Không có luật nghiệp vụ. |
| `entities/` | Model SeaORM, ánh xạ 1-1 với bảng. | Chỉ khai báo schema. |
| `types.rs` | Kiểu trả ra ngoài (`*Summary`). Không lộ model persistence. | — |
| `validation.rs` | Luật kiểm tra giá trị, dùng chung cho HTTP, worker, CLI. | — |
| `state.rs`, `*_state.rs`, `platform.rs`, `scope.rs`… | Enum tập đóng, lưu bằng SeaORM `ActiveEnum`. | Chỉ derive. |
| `maintenance.rs` | Dọn dữ liệu hết hạn, job của feature. | Không query. |
| `search.rs` | Đồng bộ và tìm kiếm trên Meilisearch. | Không query. |

### 4.5 Identity — `identity/`

| File | Chức năng |
| --- | --- |
| `mod.rs` | Export `IdentityService`, `OidcService`, kiểu và enum. |
| `service.rs` | `IdentityService` (database, settings, Cedar, `PasswordOperations`). `register_account`, `login_with_password`, `change_password`, `limit_client_authentication`. Hàm khóa account dùng chung cho feature khác. |
| `sessions.rs` | `authenticate_session` (xác thực token, kiểm tra security version), `get_account`, `list_sessions`, `rotate_session`, `revoke_session`, `revoke_all_sessions`, `deactivate_account`. |
| `mfa.rs` | TOTP: `begin_totp_enrollment`, `confirm_totp_enrollment`, `disable_totp`, `complete_mfa_login`, `regenerate_recovery_codes`. Chặn dùng lại cùng bước TOTP. |
| `recovery.rs` | Luồng qua mail: `request_verification`, `verify_email`, `request_password_reset`, `reset_password`. |
| `initial_password.rs` | `set_initial_password` cho account chỉ có OIDC. |
| `administration.rs` | `set_administrator_by_operator` (chỉ gọi từ CLI). |
| `audit.rs` | Ghi audit event có resource (gọi `repository::security`). |
| `delivery.rs` | Job `AuthenticationMail`: chuẩn bị mail đã mã hóa, gửi SMTP, đánh dấu hoàn tất. Enqueue job trong transaction tạo challenge. |
| `maintenance.rs` | Xóa session, challenge, OAuth flow, mail delivery, rate limit hết hạn; xóa audit cũ theo lô 1000. |
| `oidc.rs` | `OidcService`: đăng nhập/liên kết OIDC trên browser (PKCE, nonce, state), kiểm tra ID token, liệt kê/gỡ danh tính. Dùng chung cổng MFA với đăng nhập mật khẩu. |
| `oidc_native.rs` | Đăng nhập OIDC từ app native bằng ID token của SDK. |
| `oidc_provider.rs` | Discovery và cache metadata nhà cung cấp, làm mới khi gặp khóa lạ, có thời gian chờ sau lỗi. |
| `password_operations.rs` | Băm/kiểm tra mật khẩu trên luồng blocking, giới hạn đồng thời bằng semaphore. Có hash giả để thời gian phản hồi bằng nhau khi email không tồn tại. |
| `authentication_operation.rs` | Enum thao tác bị giới hạn tốc độ (signup, login, mfa…). |
| `challenge_purpose.rs` | Enum mục đích challenge (`verify_email`, `reset_password`, `totp_setup`, `mfa`). |
| `delivery_state.rs` | Enum trạng thái mail (`pending`, `accepted`, `expired`). |
| `types.rs` | `AuthenticatedSession`, `SessionCredentials`, `AccountSummary`, `SessionSummary`, `LoginOutcome`. |
| `validation.rs` | `normalize_email`, `validate_new_password`. |
| `repository/accounts.rs` | Tìm, khóa, tạo account; đổi mật khẩu, TOTP, trạng thái, administrator; tăng security version. |
| `repository/sessions.rs` | Tạo, tìm, xoay, chạm, thu hồi session; `is_live_for_account`; xóa hết hạn. |
| `repository/challenges.rs` | Tạo, tìm, xóa challenge; xóa hết hạn. |
| `repository/oauth.rs` | OAuth flow (browser và native), danh tính bên ngoài; xóa flow hết hạn. |
| `repository/deliveries.rs` | Bản ghi mail chờ gửi. |
| `repository/security.rs` | Audit event, rate limit, recovery code; xóa theo hạn giữ. |
| `entities/` | `account`, `session`, `challenge`, `recovery_code`, `external_identity`, `oauth_flow`, `oauth_native_flow`, `rate_limit`, `mail_delivery`, `audit_event`. |

### 4.6 Organizations — `organizations/`

| File | Chức năng |
| --- | --- |
| `service.rs` | `OrganizationService`: tạo, xem, liệt kê, đổi tên; `require_member_in_transaction` cho feature khác. `OrganizationSummary`. |
| `members.rs` | `add_member`, `remove_member` (khóa account → organization). |
| `repository.rs` | Tìm, chèn, đổi tên, liệt kê; `lock_organization` (hàm khóa chuẩn, feature khác phải dùng); `is_member`. |
| `membership_role.rs` | Enum `owner` / `member`. |
| `validation.rs` | `normalize_name`. |
| `entities/` | `organization`, `membership`. |

### 4.7 API access — `api_access/`

| File | Chức năng |
| --- | --- |
| `mod.rs` | `ApiAccessService` (database, identity, organizations). |
| `management.rs` | Quản lý client và key: tạo, sửa, thu hồi, cấp key; `set_quota_by_operator` (chỉ operator). |
| `admission.rs` | Nhận request bên ngoài: xác thực key, kiểm tra scope và thu hồi dưới khóa, trừ quota, ghi lịch sử trong cùng transaction. `read_organization`, `admit_posts`, `cleanup_usage`. |
| `repository.rs` | Client, key, `record_admission` (cập nhật bộ đếm + chèn `api_usage` cùng lúc), dọn usage cũ. |
| `scope.rs` | Enum `ApiScope` (`organizations:read`, `posts:read`). |
| `types.rs` | `ApiAdmission`, `ApiClientSummary`, `ApiKeySummary`, `IssuedApiKey`, `QuotaStatus`; tính kỳ quota theo lịch UTC. |
| `validation.rs` | Tên, scope, quota, thời hạn key; giới hạn số client/key. |
| `entities/` | `api_client`, `api_key`, `api_usage`. |

### 4.8 Files — `files/`

| File | Chức năng |
| --- | --- |
| `service.rs` | `FileService` (database, organizations, storage, search, settings). `reserve_file`, `create_upload_url`, `complete_upload`, `create_download_url`, `get_file`, `list_files`, `delete_file`, `search_files`. Kiểm tra attachment cho post. |
| `maintenance.rs` | Job `FileDeleteOriginal` (xóa object S3) và `FileSynchronizeSearch`; `reconcile_files` (dọn upload bỏ dở); `repair_search`. |
| `storage.rs` | Client S3: tạo bucket, đọc metadata object, xóa object. `S3Settings`. |
| `presigned.rs` | Ký URL presigned upload/download, ràng buộc kích thước và kiểu nội dung. |
| `search.rs` | `FileSearch`: index Meilisearch của file. |
| `repository.rs` | Đặt chỗ, khóa, đếm quota, đánh dấu cleanup, xóa tombstone, ứng viên sửa search. |
| `state.rs` | Enum `uploading` → `transferring` → `ready` → `deleting` → `deleted`. |
| `types.rs` | `FileSettings`, `FileSummary`, `PresignedTransfer`, `ReserveFile`. |
| `validation.rs` | Tên file, media type. |
| `entities/file.rs` | Bảng `files`. |

### 4.9 Posts — `posts/`

| File | Chức năng |
| --- | --- |
| `service.rs` | `PostService`: `create_post`, `get_post`, `list_posts`, `update_post` (kiểm tra version), `delete_post`; thay attachment. |
| `comments.rs` | `create_comment` (đồng thời tạo thông báo), `list_comments`, `delete_comment`. |
| `external.rs` | `list_for_api_client`: bài đã publish cho client API. |
| `search.rs` | `search_posts`, job `PostSearch`, `repair_search`. Chỉ trả bản hiện hành mà người dùng được xem. |
| `repository.rs` | Chèn, lưu revision, phân trang, khóa, ghi đối soát search, ứng viên sửa search, thay attachment. |
| `state.rs` | Enum `draft` / `published` / `deleted`. |
| `types.rs` | `PostSummary`, `CommentSummary`, `SavePost`, `PostPublication`. |
| `validation.rs` | Tiêu đề, nội dung, comment, attachment. |
| `entities/` | `post`, `comment`, `post_attachment`. |

### 4.10 Profiles — `profiles/`

| File | Chức năng |
| --- | --- |
| `service.rs` | `ProfileService`: `get_own_profile`, `save_profile`, `get_user`, `list_users`. |
| `search.rs` | `search_users`, job `ProfileSearch`, `repair_search`. |
| `search_jobs.rs` | `enqueue_search`: enqueue job `ProfileSearch` trong transaction của caller. `membership_changed`: gọi khi thành viên organization thay đổi, để làm mới profile trên search. |
| `repository.rs` | Profile hiển thị trong organization, chèn, lưu, khóa, đối soát search. |
| `types.rs` | `ProfileSummary`, `SaveProfile`. |
| `validation.rs` | Tên hiển thị, bio. |
| `entities/profile.rs` | Bảng `profiles`. |

### 4.11 Notifications — `notifications/`

| File | Chức năng |
| --- | --- |
| `service.rs` | `NotificationService` (database, identity, FCM tùy chọn). |
| `inbox.rs` | `list_notifications`, `get_notification`, `unread_count`, `mark_read`, `mark_read_batch` (lô 1000). |
| `preferences.rs` | `get_preferences`, `save_preferences`. |
| `devices.rs` | `register_device` (tối đa 20 thiết bị), `list_devices`, `remove_device`. Không có FCM thì trả `IntegrationDisabled`. |
| `comment_notifications.rs` | Tạo thông báo khi có comment và enqueue job `FcmDelivery` cho tối đa 20 thiết bị. Chạy trong transaction của comment. |
| `push.rs` | Job `FcmDelivery`: kiểm tra lại quyền và session dưới khóa, gửi FCM, xử lý token hết hạn và retry. |
| `fcm.rs` | Client FCM HTTP v1: OAuth service account, phân biệt lỗi payload / token / retry-after. |
| `maintenance.rs` | Xóa thiết bị hết hạn và thông báo cũ. |
| `repository.rs` | Mọi truy vấn thông báo, tùy chọn, thiết bị, delivery. |
| `platform.rs` | Enum `android` / `ios` / `web`. |
| `delivery_state.rs` | Enum `pending` / `sent` / `skipped`. |
| `types.rs` | `NotificationSummary`, `NotificationPreferences`, `PushDeviceSummary`. |
| `validation.rs` | `device_token`. |
| `entities/` | `notification`, `notification_preference`, `push_device`, `push_delivery`. |

---

## 5. Các crate hỗ trợ

### 5.1 `crates/jobs/` — hàng đợi job

| File | Chức năng |
| --- | --- |
| `postgres.rs` | `enqueue` (trong transaction của caller), `PostgresQueue`: `claim` (`FOR UPDATE SKIP LOCKED`), `heartbeat`, `finish`, `defer_retry`, `retry_failed`, `schedule_periodic`, `cleanup_finished`, `for_queue`. `Claim`, `JobError`, `TraceContext`. |
| `runtime.rs` | `run`: vòng lặp worker có concurrency và shutdown. `run_one`: chạy một job, heartbeat giữ lease, deadline. `HandlerFailure { code, retryable }`, `WorkerSettings`. |
| `types.rs` | Enum `JobState`, `AttemptOutcome`. |
| `entities/` | `job`, `job_attempt`. |
| `lib.rs` | Export. |

### 5.2 `crates/auth-core/` — mật mã thuần

| File | Chức năng |
| --- | --- |
| `password.rs` | Băm/kiểm tra mật khẩu bằng Argon2id, giới hạn độ dài input. |
| `token.rs` | Sinh token ngẫu nhiên an toàn, `hash_token` (chỉ lưu hash). |
| `aead.rs` | Mã hóa có xác thực, gắn context (dùng cho payload mail, secret TOTP). |
| `keyed_hash.rs` | Hash có khóa (blake3), tách domain theo context. Không dùng cho mật khẩu. |
| `constant_time.rs` | So sánh chuỗi thời gian hằng. |

### 5.3 `crates/mail/` — mail

| File | Chức năng |
| --- | --- |
| `lib.rs` | `Mailer` (SMTP qua lettre), `AuthenticationMail`, `MailPurpose`, render template MJML, escape HTML, `MailError::is_retryable`. |

### 5.4 `crates/migration/` — schema

| File | Chức năng |
| --- | --- |
| `lib.rs` | `Migrator` (danh sách migration), `migrate`, `pending_migration_count`, `require_current_schema` (API từ chối chạy khi schema cũ). |
| `main.rs` | Executable migration; chạy bằng tài khoản migration riêng. |
| `permissions.rs` | GRANT cho role runtime và maintenance (SQL thô vì SeaQuery không hỗ trợ GRANT). |
| `columns.rs` | Hàm dựng cột chung (`created_at`, `uuid_primary_key`). |
| `m2026…_NNNNNN_*.rs` | 31 migration, mỗi file một trách nhiệm schema: bảng + index + constraint của nó. Không sửa migration đã áp dụng. |

### 5.5 `crates/test-support/`

| File | Chức năng |
| --- | --- |
| `lib.rs` | `TestDatabase`: tạo database cô lập, chạy migration, `identity_service`, `verified_account`, `insert_challenge`, `finish`. |
| `storage.rs` | Client HTTP cho S3 test: không theo redirect, kiểm tra origin, che URL bị từ chối. |

---

## 6. `xtask/` — lệnh phát triển và vận hành

| File | Chức năng |
| --- | --- |
| `main.rs` | Phân lệnh `cargo xtask <lệnh>`. |
| `checks.rs` | `check`: fmt, luật ranh giới (Axum trong application, query ngoài repository, glob import SeaORM), link tài liệu, Clippy `-D warnings`, test, drift OpenAPI. |
| `infrastructure.rs` | Dựng Docker Compose cô lập (cổng ngẫu nhiên) cho `test-db`, `test-content`, `test-files`, `test-api`…, rồi dọn sạch. |
| `template.rs` | `init`: tạo dự án mới từ template và kiểm tra. |
| `production.rs` | Kiểm tra cấu hình production cục bộ. |
| `deployment.rs` | Sinh secret, kiểm tra role database. |
| `data_services.rs` | PostgreSQL + pgBackRest: backup, restore, kiểm tra khôi phục. |
| `kubernetes*.rs` | Deploy k3s: môi trường, rollout, autoscaling, chế độ bảo trì, job migration. |
| `kubernetes_test*.rs` | Test triển khai thật trên fixture k3s hai node: edge, autoscaling, database, workflow. |

---

## 7. `tests/` — test tích hợp

| File gốc | Lệnh | Nội dung |
| --- | --- | --- |
| `identity.rs` (+ `identity/`) | `just test-db` | Đăng ký, đăng nhập, MFA, session, rollback transaction, hardening. |
| `jobs.rs` (+ `jobs/`) | `just test-db` | Dispatch, áp lực hàng đợi, retry, lịch định kỳ, dọn job, nhiều worker. |
| `schema_consistency.rs` (+ thư mục) | `just test-db` | Entity khớp schema thật; enum đã đăng ký; preflight migration. |
| `content.rs` (+ `content/`) | `just test-content` | Posts, comments, notifications, search, attachment, dispatch job lạ. |
| `files.rs` (+ `files/`) | `just test-files` | Upload/download presigned, khóa, quota. |
| `api.rs`, `api_access.rs`, `oidc.rs`, `human_verification.rs` | `just test-api` | Router production, API ngoài và quota, OIDC giả lập, Turnstile giả lập. |
| `process.rs` (+ `process/`) | `just test-process` | Chạy process thật: maintenance, API access, tải. |
| `job_load.rs` | `just test-job-load` | Chẩn đoán tải hàng đợi. |
| `load/*.js` | k6 | Kịch bản tải cho fixture k3s. |
| `support/mod.rs`, `fixtures/` | — | Hàm dùng chung, khóa OIDC test. |

---

## 8. Cấu hình, container, triển khai

| Đường dẫn | Chức năng |
| --- | --- |
| `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml` | Workspace, dependency khóa, toolchain 1.98.1. |
| `justfile` | Lệnh tắt: `just check`, `just test-db`… |
| `.envs/.example/` | Mẫu biến môi trường. Secret thật nằm ở `.envs/.<môi trường>/` (bị ignore). |
| `compose/compose.local.yml` | Hạ tầng local/test: PostgreSQL, Mailpit, SeaweedFS (S3), Meilisearch. |
| `compose/production/app/Dockerfile` | Image release (Rust 1.98.1). |
| `compose/production/postgres/` | Image PostgreSQL production. |
| `compose/data-services/` | Backup/restore pgBackRest. |
| `compose/verification/` | Môi trường kiểm tra production cục bộ (Caddy, kiểm tra HTTP và database). |
| `deploy/k3s/base/` | Manifest k3s: workload API/worker/maintenance, APISIX gateway, Valkey edge, migration job, network policy, tunnel. |
| `deploy/k3s/verification/` | Script kiểm tra sau deploy. |
| `.github/workflows/ci.yml` | CI. `postgres-image.yml`: build image PostgreSQL. `dependabot.yml`: cập nhật dependency. |
| `docs/` | Tài liệu chính thức (kiến trúc, behavior, bảo mật, runtime). |
| `memory/` | Nhật ký quyết định theo mốc. |

---

## 9. Một yêu cầu đi qua những file nào

### 9.1 Tạo comment (API → worker)

```
POST /api/v1/organizations/{org}/posts/{post}/comments
 1. src/http/middleware.rs            request ID, span, kiểm tra origin
 2. src/http/extract.rs               Session → application::identity::sessions::authenticate_session
 3. src/http/v1/posts/comments/create_comment.rs   parse body, gọi service
 4. application/posts/comments.rs     mở transaction; khóa account → organization → post
      ├─ organizations::lock_organization          (hàm khóa chuẩn)
      ├─ authorization/content.rs                  kiểm tra quyền dưới khóa
      ├─ posts/repository.rs                       chèn comment
      └─ notifications/comment_notifications.rs    tạo thông báo + jobs::enqueue(FcmDelivery)
    commit: comment, thông báo và job cùng lưu hoặc cùng hủy
 5. src/http/error.rs                 nếu lỗi: đổi thành ApiError, log ErrorCause một lần

 Worker:
 6. src/bin/worker.rs → jobs/runtime.rs::run → claim (SKIP LOCKED)
 7. src/job_handler.rs                JobKind::FcmDelivery → notifications.execute_job
 8. application/notifications/push.rs kiểm tra lại quyền/session, gửi qua fcm.rs
      lỗi bước nào → diagnostics::job_failure(code, retryable)
```

### 9.2 Lỗi đi qua những file nào

```
lỗi thư viện (reqwest, DbErr, serde_json…) hoặc diagnostics::Fault
   └─ giữ làm nguồn trong ApplicationError        (error.rs)
        ├─ request: src/http/error.rs::log_failure → ErrorCause → log JSON
        └─ job:     diagnostics::job_failure      → ErrorCause → log JSON
ErrorCause chỉ chứa: kind, sqlstate, constraint, http_status, io_kind
```

---

## 10. Cần sửa X thì mở file nào

| Việc cần làm | File |
| --- | --- |
| Thêm endpoint | `src/http/v1/<feature>/<operation>.rs` + `routes.rs` + method trong service của feature |
| Thêm luật nghiệp vụ | File use case trong `crates/application/src/<feature>/` |
| Thêm truy vấn | `crates/application/src/<feature>/repository.rs` |
| Thêm bảng hoặc cột | Migration mới trong `crates/migration/src/` + `entities/` + `just test-db` |
| Thêm loại job | Biến thể `JobKind` (`job_kind.rs`) + `execute_job` của feature + nhánh trong `src/job_handler.rs` (compiler báo nếu thiếu) |
| Đổi quyền | `authorization/policies.cedar` + `authorization/mod.rs` hoặc `content.rs` |
| Thêm cấu hình | `src/config.rs` (đọc env) + `.envs/.example/` + struct settings của feature |
| Thêm dọn dữ liệu định kỳ | `<feature>/maintenance.rs` + `src/maintenance.rs::cleanup` |
| Đổi cách đổi lỗi thành HTTP | `src/http/error.rs` |
| Đổi luật kiến trúc tự động | `xtask/src/checks.rs` |
