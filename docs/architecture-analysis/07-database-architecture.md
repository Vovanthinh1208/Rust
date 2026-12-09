# 07 — Kiến trúc database

Nguồn: 31 migration trong `crates/migration/src/m2026*.rs`, entity trong `crates/application/src/*/entities/`, `crates/jobs/src/entities/`. ER diagram dựa trên migration, không dựa trên tên struct.

## 1. Tổng quan

| Hạng mục | Kết luận | Bằng chứng |
| --- | --- | --- |
| Engine | PostgreSQL | `sea-orm` feature `sqlx-postgres`; image `compose/production/postgres/Dockerfile` |
| ORM / query builder | SeaORM 2.0.4 + SeaQuery | `Cargo.toml` |
| Raw SQL | Rất ít, có lý do | `crates/migration/src/runtime_grants.sql` (grant role, DO block); `crates/migration/src/permissions.rs`; `crates/test-support/src/lib.rs` (`CREATE/DROP DATABASE`, SeaQuery không hỗ trợ). Không có raw SQL trong `application` |
| SQL injection | Thấp | Query dùng SeaQuery có tham số. Tên DB test do code sinh (`kit_test_<uuid>`). Tên role trong grant dùng `format('%I', …)` |
| Primary key | UUIDv7 do ứng dụng sinh | `columns.rs` `uuid_primary_key`; `Uuid::now_v7()` trong repository/service |
| Connection pool | sqlx pool qua SeaORM | `src/bootstrap.rs:41`: `max_connections` (mặc định 10, 1..=100), `min_connections(1)`, `connect_timeout` 5s, `acquire_timeout` 5s, tắt sqlx logging |
| Schema gate khi khởi động | Có | `bootstrap.rs:58` → `migration::require_current_schema`: còn migration pending thì từ chối khởi động |
| Đồng hồ | Giờ DB | `crates/application/src/database.rs` `database_time` dùng `clock_timestamp()`; expiry lọc bằng `clock_timestamp()` |

## 2. Danh sách bảng (27)

| Nhóm | Bảng | Migration |
| --- | --- | --- |
| Identity | `accounts`, `sessions`, `challenges`, `recovery_codes`, `external_identities`, `oauth_flows`, `oauth_native_flows`, `rate_limits`, `mail_deliveries`, `audit_events` | 001–007, 010, 013, 018, 022, 031 |
| Tenant | `organizations`, `memberships` | 008, 009 |
| Jobs | `jobs`, `job_attempts` | 011, 012, 016, 017 |
| Files | `files` | 014 |
| API access | `api_clients`, `api_keys`, `api_usage` | 019–021 |
| Content | `profiles`, `posts`, `comments`, `post_attachments` | 023–026 |
| Notifications | `notifications`, `notification_preferences`, `push_devices`, `push_deliveries` | 027–030 |

## 3. Ràng buộc

### 3.1 Unique

| Bảng | Cột | Cách khai báo |
| --- | --- | --- |
| `accounts` | `email` | `unique_key()` |
| `sessions` | `token_hash` | `unique_key()` |
| `challenges` | `token_hash` | `unique_key()` |
| `oauth_flows` | `state_hash` | `unique_key()` |
| `oauth_native_flows` | `flow_hash` | `unique_key()` |
| `rate_limits` | `key` | `unique_key()` |
| `files` | `object_key` | `unique_key()` |
| `recovery_codes` | `(account_id, code_hash)` | index `recovery_codes_unique` |
| `external_identities` | `(issuer, subject)` | index `external_identity_unique` |
| `memberships` | `(organization_id, account_id)` | index `membership_unique` |
| `job_attempts` | `(job_id, attempt)` | index `job_attempt_number` |
| `jobs` | `(queue, schedule_key)` | index `jobs_schedule_bucket` (m017) |
| `profiles` | `account_id` | index `profiles_account` |
| `post_attachments` | `(post_id, file_id)` | index `post_attachments_unique` |
| `notifications` | `(comment_id, recipient_id)` | index `notifications_comment_recipient` |
| `notification_preferences` | `account_id` | index `notification_preferences_account` |
| `push_devices` | `token_hash` | index `push_devices_token` |
| `push_deliveries` | `(notification_id, device_id, device_version)` | index `push_deliveries_notification_device` |

### 3.2 Foreign key và `ON DELETE`

Hầu hết FK dùng hành vi mặc định (NO ACTION). Chỉ có các `CASCADE` sau:

- `job_attempts.job_id → jobs.id`
- `post_attachments.file_id → files.id`
- `push_devices.session_id → sessions.id`
- `push_deliveries.notification_id → notifications.id`
- `push_deliveries.device_id → push_devices.id`

`oauth_flows.session_id` **không** có FK (chỉ `account_id` có FK).

### 3.3 Check constraint

Có check cho cột enum lưu dạng chuỗi và cho tính bất biến số: `accounts.email`, `challenges.purpose`, `rate_limits.attempts`, `memberships.role`, `mail_deliveries.state`, `jobs.state` và các tổ hợp state/claim/lease/finished, `job_attempts.outcome`, `files.byte_size/version/state`, `api_clients` limit/used ≥ 0, `profiles.version`, `posts.state/version`, `comments.version`, `push_devices.platform/version`, `push_deliveries.state/device_version`.

Enum Rust được ánh xạ bằng `DeriveActiveEnum` kiểu `String(StringLen::N(16))` (ví dụ `JobState` trong `crates/jobs/src/types.rs`, `MembershipRole`). `tests/schema_consistency/` so sánh entity metadata với schema thật, kể cả enum (`docs/schema-verification.md`).

## 4. Index

| Mục đích | Index |
| --- | --- |
| Tra cứu theo chủ sở hữu | `sessions_account`, `challenges_account`, `external_identities_account`, `memberships_account`, `audit_events_account`, `api_clients_organization_id`, `api_keys_client_id`, `push_devices_account` |
| Dọn dẹp hết hạn | `sessions_expiry`, `challenges_expiry`, `oauth_flows_expiry`, `oauth_native_flows_expiry`, `rate_limits_expiry`, `mail_deliveries_expiry`, `push_devices_expiry`, `files_state_upload_expires_at` |
| Retention | `audit_events_retention`, `jobs_retention`, `api_usage_retention` |
| Hàng đợi | `jobs_ready`, `jobs_expired`, `jobs_queue_ready`, `jobs_queue_expired` |
| Phân trang | `posts_organization_state_created`, `comments_post_created`, `notifications_recipient_created`, `files_organization_id_state_id`, `api_usage_client_time` |
| Đồng bộ search | `files_search_reconciled_at_id`, `posts_reconciliation`, `profiles_reconciliation` |

Không phát hiện FK nào thiếu index nghiêm trọng ở các đường truy vấn chính. Việc này chưa được kiểm chứng bằng `EXPLAIN` (UNVERIFIED).

## 5. Transaction và khóa

Quy ước: service mở và commit transaction; repository nhận `&DatabaseTransaction` (`docs/transaction-boundaries.md`).

| Cơ chế | Bằng chứng |
| --- | --- |
| Khóa account | `identity/repository/accounts.rs:26` `lock_account`: `LockType::NoKeyUpdate` |
| Khóa organization | `organizations/repository.rs:94` `lock_organization`: `NoKeyUpdate` |
| Thứ tự khóa | account → organization → post → comment/file theo thứ tự sắp xếp (`docs/transaction-boundaries.md`) |
| Lý do dùng `FOR NO KEY UPDATE` | Một deadlock thật đã xảy ra dưới mixed load khi dùng `FOR UPDATE` (`memory/2026-10-15-security-and-verification.md` dòng 38–42) |
| Rate limit | Transaction riêng để lần thử không bị hoàn lại khi transaction chính rollback (`identity/service.rs:239`) |
| Job claim | `FOR UPDATE SKIP LOCKED` (`crates/jobs/src/postgres.rs:175`), fencing bằng `claim_token` |
| Optimistic concurrency | Cột `version` trên `organizations`, `files`, `profiles`, `posts`, `comments`, `push_devices`; so khớp `expected_version` (`posts/service.rs` `update_post`) |
| Isolation | Mặc định READ COMMITTED. `pending_migration_count` dùng `REPEATABLE READ READ ONLY` (`crates/migration/src/lib.rs`) |

## 6. Migration strategy

- Mỗi migration giữ một trách nhiệm schema. Migration đã áp dụng được giữ nguyên; thay đổi mới là migration mới (`AGENTS.md`).
- Chạy bằng binary `migration` dưới role migration riêng. Sau đó `runtime_grants.sql` cấp quyền tối thiểu cho role runtime và role maintenance, và tự kiểm tra (ví dụ runtime không được `UPDATE/DELETE` `audit_events`, `api_usage`).
- Trong k3s: Job `hirune-migration` và Job `migration-check` (`deploy/k3s/base/migration.yaml`, `migration-check.yaml`). Process runtime không nhận credential migration.
- `pending_migration_count` báo lỗi nếu lịch sử có migration "applied" sau một migration "pending".

## 7. Soft delete và audit field

| Hạng mục | Kết luận |
| --- | --- |
| Soft delete | **Từng phần, theo trạng thái.** `posts.state = deleted`, `comments.deleted`, `accounts.active = false` (deactivate), `files.state` + `cleanup_*_at`. Không có cột `deleted_at` chung |
| `created_at` | Có ở hầu hết bảng (`columns.rs` `created_at`, mặc định `CURRENT_TIMESTAMP`) |
| `updated_at` | Chỉ ở `files`, `profiles`, `posts` |
| `created_by`/`updated_by` | Không có cột chung. Tác giả có ở `posts.author_id`, `comments.author_id`, `files.uploader_id`. Thay đổi bảo mật ghi vào `audit_events` |

## 8. Tính nhất quán dữ liệu

- Thay đổi nghiệp vụ, job, audit, notification ghi chung transaction (transactional outbox nội bộ).
- Search (Meilisearch) là projection có thể tái tạo. PostgreSQL quyết định quyền và số kết quả (`docs/architecture.md`). Có `repair-search` và cột `search_reconciled_at`.
- Mail và push là at-least-once: SMTP/FCM chấp nhận và DB commit không nguyên tử (`docs/transaction-boundaries.md`).

## 9. Rủi ro database

| ID | Mức | Mô tả |
| --- | --- | --- |
| D-1 | HIGH (khả năng mở rộng) | PostgreSQL gánh session, rate limit, job queue, audit và nghiệp vụ. Mỗi request có xác thực mở ≥ 2 transaction và khóa dòng account. Xem R-02 trong [12-technical-debt-and-risks.md](12-technical-debt-and-risks.md) |
| D-2 | MEDIUM | Không có HA/replica trong repository. Data profile chạy một container `postgres` (`compose/data-services/compose.yaml`); `deploy/data-services/README.md`: "One machine provides no host failover." |
| D-3 | LOW | Không có Row-Level Security. Cách ly tenant hoàn toàn dựa vào code |
| D-4 | LOW | Bảng `rate_limits`, `jobs`, `api_usage` có lượng ghi cao. Cần theo dõi bloat/autovacuum; repository không có cấu hình này (UNVERIFIED) |

## 10. ER diagram

Xem [database-er-diagram.mmd](database-er-diagram.mmd). Bản rút gọn:

```mermaid
erDiagram
    accounts ||--o{ sessions : has
    accounts ||--o{ challenges : has
    accounts ||--o{ recovery_codes : has
    accounts ||--o{ external_identities : links
    accounts ||--o{ mail_deliveries : receives
    accounts |o--o{ audit_events : actor
    accounts ||--o{ organizations : owns
    accounts ||--o{ memberships : member
    organizations ||--o{ memberships : has
    organizations ||--o{ api_clients : owns
    api_clients ||--o{ api_keys : has
    api_clients ||--o{ api_usage : charged
    api_keys ||--o{ api_usage : admitted
    organizations ||--o{ files : stores
    organizations ||--o{ posts : contains
    posts ||--o{ comments : has
    posts ||--o{ post_attachments : has
    files ||--o{ post_attachments : attached
    accounts ||--o| profiles : profile
    comments ||--o{ notifications : triggers
    accounts ||--o{ notifications : recipient
    accounts ||--o{ push_devices : registers
    sessions ||--o{ push_devices : binds
    notifications ||--o{ push_deliveries : fanout
    push_devices ||--o{ push_deliveries : target
    jobs ||--o{ job_attempts : history
```
