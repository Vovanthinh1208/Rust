# 01 — Tổng quan hệ thống

> Phạm vi: audit kiến trúc chỉ đọc (read-only) của repository `AxumKit` tại commit `32450b2`.
> Ngày audit: 2026-12-08. Mọi kết luận dẫn chứng file và symbol hoặc số dòng.

## 1. Hệ thống này thực chất là gì

Repository `AxumKit` **đã ngừng phát triển (retired)**. Bằng chứng:

- `README.md` dòng 1–12: "AxumKit has moved … This repository is retired … will receive no further updates."
- `memory/2026-11-02-axumkit-retirement.md`: source là snapshot một lần của Hirune Axum Kit commit `31ccac9`. GitHub Actions của repository này đã bị tắt.

Nội dung source là **Hirune Axum Kit**: một *source template* cho một dịch vụ backend Rust. Template này không phải thư viện. Người dùng copy repository và sở hữu code (`README.md`, mục "Own the source"; `docs/architecture.md` dòng 3–5).

Template có một ứng dụng mẫu hoàn chỉnh:

- Identity: đăng ký, xác minh email, đăng nhập mật khẩu, MFA TOTP, recovery codes, reset mật khẩu, session, OIDC (web và native).
- Organization và membership tối thiểu (owner/member).
- External developer API: API client, API key, quota theo phút và theo tháng.
- File đính kèm qua S3 presigned URL.
- Post và comment một cấp, có optimistic version.
- Profile và tìm kiếm user trong organization (Meilisearch).
- In-app notification và push FCM tùy chọn.
- Job queue bền vững trên PostgreSQL, worker và maintenance process riêng.

## 2. Số liệu chính

| Hạng mục | Giá trị | Bằng chứng |
| --- | --- | --- |
| Rust edition | 2024 | `Cargo.toml` `[workspace.package] edition = "2024"` |
| Toolchain | 1.98.1 | `rust-toolchain.toml` |
| Workspace members | 1 root package + 6 crate + `xtask` | `Cargo.toml` `members = ["crates/*", "xtask"]` |
| Tracked files | 535 | `git ls-files \| wc -l` |
| Rust LOC | ~36.400 | `wc -l` trên mọi file `*.rs` |
| HTTP operations (OpenAPI) | 74 `#[utoipa::path]` | `src/http/v1/**` |
| Migrations | 31 | `crates/migration/src/lib.rs` |
| Bảng nghiệp vụ | 27 | `crates/migration/src/m2026*.rs` |
| Test functions | ~142 (36 `#[test]` + 4 `#[tokio::test]` trong crate, 102 trong `tests/`) | `grep` |
| Binaries | `api`, `worker`, `maintenance`, `manage`, `openapi`, `migration` | `src/bin/*.rs`, `crates/migration/src/main.rs` |

## 3. Framework và dependency chính

| Mục đích | Dependency | Phiên bản (`Cargo.toml`) |
| --- | --- | --- |
| HTTP | `axum`, `tower`, `tower-http` | 0.8.9, 0.5.3, 0.7.1 |
| Async runtime | `tokio` (rt-multi-thread) | 1.54.1 |
| ORM / query | `sea-orm`, `sea-orm-migration` (sqlx-postgres, rustls) | 2.0.4 |
| Authorization | `cedar-policy` | 4.14.0 |
| Password | `argon2` (Argon2id) | 0.6.0 |
| MFA | `totp-rs` | 6.0.0 |
| OIDC | `openidconnect` | 4.0.1 |
| Crypto | `aes-gcm`, `blake3`, `subtle`, `rand` | — |
| Mail | `lettre`, `mrml` (MJML), `minijinja` | — |
| Object storage | `aws-sdk-s3` | 1.157.0 |
| HTTP client | `reqwest` | 0.13.5 |
| Observability | `tracing`, `tracing-subscriber` (JSON), `sentry` | — |
| OpenAPI | `utoipa` | 6.0.0 |
| Validation | `validator` | 0.21.0 |

## 4. External services

| Service | Bắt buộc | Vai trò | Bằng chứng |
| --- | --- | --- | --- |
| PostgreSQL | Có | Nguồn sự thật duy nhất: account, session, rate limit, job, audit, nội dung | `src/bootstrap.rs:41` `connect_database` |
| SMTP | Có (cấu hình) | Gửi mail xác minh, reset, cảnh báo | `crates/mail/src/lib.rs:211` `send` |
| S3-compatible | Tùy chọn | Lưu file gốc qua presigned URL | `crates/application/src/files/presigned.rs` |
| Meilisearch | Tùy chọn | Projection tìm kiếm file, post, user | `crates/application/src/search/mod.rs` |
| OIDC providers | Tùy chọn | Đăng nhập liên kết | `crates/application/src/identity/oidc.rs` |
| Cloudflare Turnstile | Tùy chọn | Human verification | `crates/application/src/human_verification/turnstile.rs` |
| FCM | Tùy chọn | Push notification | `crates/application/src/notifications/fcm.rs` |
| Sentry | Tùy chọn | Error và trace | `src/observability.rs:5` |
| Valkey | Chỉ ở edge | Bộ đếm IP của APISIX; app không kết nối | `docs/architecture.md`; `deploy/k3s/base/edge-valkey.yaml` |
| Cloudflare Tunnel + APISIX | Deployment | Ingress | `deploy/k3s/base/tunnel.yaml`, `gateway.yaml` |

## 5. Những gì audit này chưa xác minh

| Hạng mục | Trạng thái | Lý do |
| --- | --- | --- |
| `cargo check --workspace` | UNVERIFIED (BLOCKED) | Máy audit không có `cargo`/`rustc` |
| `cargo test --workspace` | UNVERIFIED (BLOCKED) | Như trên; test DB cần Docker daemon, daemon không chạy |
| Remote CI cho snapshot | UNVERIFIED | `memory/2026-11-02-axumkit-retirement.md`: "Application tests and remote CI were not rerun" |
| Hành vi với provider thật (S3, FCM, OIDC, Turnstile) | UNVERIFIED | Audit không gửi request ra ngoài |
| Deployment thật | UNVERIFIED | Chỉ đọc manifest |

Xem [10-testing-strategy.md](10-testing-strategy.md) để biết chi tiết lệnh và kết quả.
