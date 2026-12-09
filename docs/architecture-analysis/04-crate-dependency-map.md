# 04 — Bản đồ phụ thuộc giữa các crate

Nguồn: `Cargo.toml` và `crates/*/Cargo.toml`, `xtask/Cargo.toml`. Chỉ tính dependency thường, trừ khi ghi chú.

## 1. Sơ đồ

```mermaid
flowchart TD
    kit["hirune-axum-kit (lib kit)"] --> application
    kit --> jobs
    kit --> mail
    kit --> migration
    kit --> authcore[auth-core]
    application --> authcore
    application --> jobs
    application --> mail
    testsupport[test-support] --> application
    testsupport --> migration
    testsupport --> authcore
    testsupport --> jobs
    xtask --> authcore
    kit -. dev .-> testsupport
```

File nguồn: [dependency-graph.mmd](dependency-graph.mmd).

## 2. Dependency matrix (nội bộ)

Hàng phụ thuộc vào cột. `●` = dependency thường, `○` = dev-dependency.

| crate \ phụ thuộc | kit | application | jobs | mail | auth-core | migration | test-support |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **kit** | — | ● | ● | ● | ● | ● | ○ |
| **application** | | — | ● | ● | ● | | |
| **jobs** | | | — | | | | |
| **mail** | | | | — | | | |
| **auth-core** | | | | | — | | |
| **migration** | | | | | | — | |
| **test-support** | | ● | ● | | ● | ● | — |
| **xtask** | | | | | ● | | |

## 3. Dependency bên ngoài theo crate

| Crate | Framework/infra quan trọng |
| --- | --- |
| kit | axum, tower, tower-http, sea-orm, tokio, tokio-util, sentry, tracing-subscriber, utoipa, cookie, validator |
| application | sea-orm, tokio, cedar-policy, openidconnect, totp-rs, aws-sdk-s3, reqwest, gcp_auth, anyhow, thiserror |
| jobs | sea-orm, tokio, tokio-util, serde_json, tracing |
| mail | lettre, mrml, minijinja |
| auth-core | argon2, aes-gcm, blake3, subtle, rand, base64 |
| migration | sea-orm-migration, sea-orm, tokio |
| test-support | sea-orm, reqwest, url |
| xtask | dotenvy, serde_yaml_ng, tempfile |

## 4. Phân tích

| Câu hỏi | Kết luận | Bằng chứng |
| --- | --- | --- |
| Có circular dependency? | **Không.** Cargo cấm vòng giữa crate. Đồ thị trên là DAG. | Manifest |
| `application` có phụ thuộc HTTP? | **Không.** Enforce bằng tool. | `xtask/src/checks.rs:50` |
| `jobs`/`mail`/`auth-core` có phụ thuộc `application`? | **Không.** Enforce bằng tool. | `xtask/src/checks.rs` |
| Domain có phụ thuộc framework? | **Có**: `application` phụ thuộc `sea-orm`, `aws-sdk-s3`, `reqwest`, `cedar-policy`. | `crates/application/Cargo.toml` |
| `auth-core` có thuần không? | **Có.** Không DB, không async runtime. | `crates/auth-core/Cargo.toml` |
| `jobs` có độc lập nghiệp vụ không? | **Có.** Payload thuộc caller. `crates/jobs/src/lib.rs` dòng 1: "Business payloads belong to their callers." | |
| Migration có bị process runtime dùng không? | Chỉ để **đọc** trạng thái schema: `src/bootstrap.rs:58` gọi `migration::require_current_schema`. Process runtime không chạy migration. | `crates/migration/src/lib.rs:65` |

## 5. Quan hệ phụ thuộc giữa module trong `application`

Thứ tự khởi tạo trong `src/bootstrap.rs:56-104` cho thấy:

| Service | Phụ thuộc service khác |
| --- | --- |
| `IdentityService` | `Authorization` (Cedar), DB |
| `OidcService` | `IdentityService` |
| `HumanVerificationService` | settings |
| `OrganizationService` | `IdentityService` |
| `ApiAccessService` | `IdentityService`, `OrganizationService` |
| `FileService` | `IdentityService`, `OrganizationService` |
| `ProfileService` | `IdentityService`, `OrganizationService` |
| `NotificationService` | `IdentityService` |
| `PostService` | `IdentityService`, `OrganizationService`, `FileService`, `NotificationService` |

`IdentityService` là trung tâm. Nó giữ `DatabaseConnection` và `Arc<Authorization>`. Service khác truy cập DB qua `self.identity.database` (ví dụ `organizations/service.rs` `self.identity.database.begin()`). Đây là coupling có chủ đích: mọi thao tác đều phải đi qua kiểm tra account/session của identity.
