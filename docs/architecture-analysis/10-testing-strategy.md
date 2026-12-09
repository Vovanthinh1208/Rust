# 10 — Chiến lược kiểm thử

## 1. Kết quả chạy lệnh trong audit này

| Lệnh | Exit code | Passed | Failed | Skipped | Kết quả |
| --- | --- | --- | --- | --- | --- |
| `cargo check --workspace` | 127 (`command not found: cargo`) | — | — | — | **BLOCKED** |
| `cargo test --workspace` | không chạy | — | — | — | **BLOCKED** |

Giới hạn môi trường:

- Máy audit (macOS, Darwin 22.6.0) không có `cargo`, `rustc`, `rustup` (không có `~/.cargo/bin`, `~/.rustup`) và không có `just`.
- Docker CLI 29.6.1 có, nhưng daemon không chạy (`/var/run/docker.sock` không tồn tại). Test DB cần PostgreSQL qua Docker.
- Audit không cài toolchain, vì phạm vi chỉ đọc.

**Audit này không xác nhận test PASS.** Mọi kết quả dưới đây là kết quả lịch sử do repository tự ghi, không phải do audit đo.

## 2. Kết quả lịch sử ghi trong `memory/` (chưa xác minh lại)

| Nguồn | Nội dung ghi nhận |
| --- | --- |
| `memory/2026-10-31-dependency-compatibility.md` | `just check` passed; 47 test workspace passed, 95 test hạ tầng bị `#[ignore]` theo thiết kế; suite DB/process/k8s **không chạy** |
| `memory/2026-10-30-postgres-job-load.md` | `test-db` passed (16 identity, 17 jobs, 3 schema-consistency); `test-job-load` smoke và extended passed |
| `memory/2026-10-20-kubernetes-e2e.md` | Một số CI run passed; một số run fail readiness check trên k3s, sau đó được điều tra |
| `memory/2026-11-02-axumkit-retirement.md` | "Application tests and remote CI were not rerun for this unchanged source snapshot" |

## 3. Kiến trúc test

| Loại | Có | Vị trí | Ghi chú |
| --- | --- | --- | --- |
| Unit test | Có | `auth-core/*`, `application/{authorization,pagination,config,files/presigned,notifications/fcm,api_access/types}`, `mail`, `src/http/{extract,client_address}`, `src/config/*`, `src/observability.rs`, `xtask/kubernetes*` | 36 `#[test]` + 4 `#[tokio::test]` |
| Integration (service + DB thật) | Có | `tests/identity.rs`, `oidc.rs`, `jobs.rs`, `files.rs`, `content.rs`, `api_access.rs`, `human_verification.rs` | Mỗi test tạo DB riêng `kit_test_<uuid>` và chạy migration (`crates/test-support/src/lib.rs` `TestDatabase::create`) |
| API test | Có | `tests/api.rs`, `tests/content/http.rs`, `tests/api_access/http_contracts.rs` | Dùng `axum-test` trên router production (`build_router`) |
| Process test | Có | `tests/process.rs` (+ `api_access`, `load`, `maintenance`) | Chạy binary thật |
| Database schema test | Có | `tests/schema_consistency/` | So entity với schema; drift case; enum; preflight migration |
| Load test | Có | `tests/job_load.rs`; k6 trong `tests/load/*.js` | k6 chạy trên cụm k3d trong CI |
| E2E deploy | Có | `xtask/src/kubernetes_test*.rs`, `deploy/k3s/verification/*.py` | Rolling update, HPA, network policy, edge limit |
| Production fixture | Có | `xtask/src/production.rs`, `compose/verification/` | TLS, STARTTLS, khôi phục backup |
| Mocking | Hạn chế | `crates/test-support/src/storage.rs`; OIDC dùng key test trong `tests/fixtures/` | Không mock DB (không có repository trait). Provider ngoài được thay bằng fixture local |
| Fixtures | Có | `crates/test-support`, `tests/content/fixture.rs`, `tests/job_load/fixture.rs` | |
| Coverage | **NOT IMPLEMENTED** | — | Không có `cargo-llvm-cov` hay `tarpaulin` trong CI/justfile |
| CI test execution | CONFIGURED | `.github/workflows/ci.yml` job `verify`, `container` | Actions của repository này đã tắt |

Bảo vệ an toàn: `TestDatabase::create` từ chối URL admin không phải `localhost`/`127.0.0.1`/`[::1]`. Vì vậy test không thể vô tình xóa DB từ xa.

## 4. Lệnh chuẩn (`justfile`)

`just check` (fmt, ranh giới kiến trúc, link tài liệu, Clippy `-D warnings`, unit/doc test, kiểm tra OpenAPI drift), `just test-db`, `test-job-load`, `test-api`, `test-process`, `test-files`, `test-content`, `test-deployment`, `test-production`, `test-data-services`, `test-k3s`, `load-test`, `template-check`.

## 5. Đánh giá

Điểm mạnh:

- Test chạy trên PostgreSQL thật. Chúng bắt được lỗi lock và lỗi transaction mà mock không bắt được. Bằng chứng: deadlock thật được phát hiện dưới mixed load (`memory/2026-10-15-security-and-verification.md`).
- Có danh mục regression (`docs/regressions.md`) gắn hành vi bảo mật với tên test.
- Có test deploy thật trên Kubernetes và test khôi phục backup.

Điểm yếu:

- Không đo coverage.
- Test nghiệp vụ không chạy được nếu không có Docker/PostgreSQL. Vòng phản hồi chậm hơn so với unit test có mock.
- Snapshot này chưa được chạy lại sau khi import.
