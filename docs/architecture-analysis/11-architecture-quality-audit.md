# 11 — Đánh giá chất lượng kiến trúc

Thang điểm 0–10. Điểm dựa trên code và cấu hình đã đọc. Hành vi runtime chưa được audit này chạy lại (xem [10](10-testing-strategy.md)). Vì vậy điểm Reliability, Performance và Testing có độ chắc chắn thấp hơn.

## 1. Bảng điểm

| Hạng mục | Điểm | Bằng chứng chính |
| --- | --- | --- |
| Architecture (tách biệt trách nhiệm) | **8** | Handler mỏng, service sở hữu transaction và authorization, HTTP không chạm persistence (`xtask/src/checks.rs:50`). Trừ điểm: application phụ thuộc trực tiếp SeaORM; 16 file query ngoài repository ([02](02-architecture-style.md) §7) |
| Modularity (độc lập module) | **7** | Feature theo thư mục; crate hạ tầng không phụ thuộc nghiệp vụ. Trừ điểm: mọi service phụ thuộc `IdentityService` và truy cập DB qua `self.identity.database`; `PostService` phụ thuộc 4 service |
| Maintainability | **8** | Một thao tác HTTP một file; DTO tách theo phiên bản; enum cho tập đóng; tài liệu behavior. Trừ điểm: 75 chỗ `map_err(\|_\| …)` làm mất nguyên nhân lỗi |
| Scalability (ngang) | **6** | API và worker stateless; mọi trạng thái ở PostgreSQL; HPA cho API. Trừ điểm: PostgreSQL là điểm nghẽn duy nhất; khóa dòng account/organization trên mọi request có xác thực, kể cả đọc ([06](06-request-lifecycle.md) §2); worker 1 replica, không HPA |
| Security | **8** | Argon2id, opaque session hash, revocation theo `security_version`, MFA, OIDC PKCE, CSRF Origin, Cedar fail-closed, DB least privilege, lọc PII cho Sentry. Trừ điểm: không scan dependency; RBAC tối thiểu; snapshot không nhận bản vá |
| Database | **8** | UUIDv7, constraint và check đầy đủ, index cho đường truy vấn chính, thứ tự khóa có tài liệu, outbox nội bộ, schema gate khi khởi động, kiểm tra schema drift. Trừ điểm: không HA/replica trong repository; không RLS |
| Performance | **6** | Pool có giới hạn, semaphore cho Argon2 và request, `SKIP LOCKED` cho queue, body limit. Trừ điểm: ≥ 2 transaction và ≥ 8 câu lệnh cho một GET có xác thực; Cedar dựng entity JSON mỗi lần gọi; chưa có số liệu throughput API dưới tải đồng thời cao (k6 local ghi 148 request, p95 403,81 ms, `memory/2026-10-20-kubernetes-e2e.md`) |
| Reliability | **7** | Graceful shutdown, readiness ping DB, job lease/heartbeat/fencing/deadline, retry có giới hạn, at-least-once có tài liệu, backup pgBackRest. Trừ điểm: không HA DB; nguyên nhân lỗi bị bỏ nên khó khôi phục sự cố |
| Testing | **7** | ~142 test, test trên PostgreSQL thật, test process, k8s, khôi phục backup. Trừ điểm: không đo coverage; audit không chạy được test; snapshot chưa chạy lại |
| DevOps | **8** | CI nhiều tầng, publish đúng image đã test, k3s + Kustomize, migration Job, NetworkPolicy, PDB, Dependabot. Trừ điểm: không scan bảo mật; Actions repository này đã tắt; deploy thủ công |
| Observability | **5** | Log JSON, span có request id và job id, Sentry. Trừ điểm: không metrics; không OTLP; `Internal(_)` không log nguồn lỗi (`src/http/error.rs:142`); không có chỗ nào log `%error` hay `?error` |
| Documentation | **9** | Kiến trúc, behavior contract, transaction boundaries, security, runtime, regression, OpenAPI tự sinh với kiểm tra drift, nhật ký milestone có kết quả kiểm chứng thật |

**Trung bình: 7,25 / 10.**

## 2. Phát hiện theo mức độ

Tách **rủi ro kiến trúc** (AR) và **tính năng còn thiếu** (MF).

### CRITICAL

Không có phát hiện CRITICAL trong phạm vi code đã đọc.

### HIGH

| ID | Loại | Phát hiện | Bằng chứng |
| --- | --- | --- | --- |
| H-1 | AR (vận hành) | Repository đã retired; Actions tắt; không có bản vá trong tương lai. Dùng làm nền tảng sẽ kế thừa code không được bảo trì | `README.md`; `memory/2026-11-02-axumkit-retirement.md` |
| H-2 | AR (khả năng mở rộng) | Mọi request có xác thực khóa dòng account (`FOR NO KEY UPDATE`) hai lần, ở extractor `Session` và lại trong service. Request theo organization còn khóa dòng organization, **kể cả request chỉ đọc**. Request đồng thời của cùng user hoặc cùng organization bị tuần tự hóa. Mức ảnh hưởng thực tế: UNVERIFIED (chưa có test tải "hot organization") | `identity/sessions.rs:19-61`; `identity/service.rs:197`; `organizations/service.rs:81`; `organizations/repository.rs:94` |

### MEDIUM

| ID | Loại | Phát hiện | Bằng chứng |
| --- | --- | --- | --- |
| M-1 | AR (observability) | Nguyên nhân lỗi bị bỏ: `ApplicationError::Internal(_)` và `Storage(_)` chỉ log mã lỗi; 75 chỗ `map_err(\|_\| …)` trong `application` và `src` | `src/http/error.rs:136-148`; `src/maintenance.rs` `execute_job` |
| M-2 | MF | Không có metrics (RED/USE), không có `/metrics`, không OTLP. HPA chỉ dùng CPU | `Cargo.toml`; `deploy/k3s/autoscaling.yaml` |
| M-3 | MF (security) | Không scan dependency/image | `.github/workflows/ci.yml` |
| M-4 | AR | PostgreSQL vừa là DB nghiệp vụ, vừa là session store, rate-limit store, job queue và audit log. Không có HA trong repository | `docs/architecture.md`; `compose/data-services/compose.yaml`; `deploy/data-services/README.md` |
| M-5 | AR (testability) | Không có seam cho persistence. Test nghiệp vụ bắt buộc cần Docker và PostgreSQL | `crates/test-support/src/lib.rs` |

### LOW

| ID | Loại | Phát hiện | Bằng chứng |
| --- | --- | --- | --- |
| L-1 | AR | Query nằm ngoài `repository.rs` trong 16 file, trái quy ước "repositories own queries" | [02](02-architecture-style.md) §7 |
| L-2 | MF | RBAC tối thiểu: owner/member + admin toàn cục; không role tùy biến | `authorization/policies.cedar` |
| L-3 | MF | Không có admin HTTP API; chỉ CLI `manage` | `src/bin/manage.rs` |
| L-4 | MF | Tenant isolation chỉ ở tầng ứng dụng, không có RLS | Migrations |
| L-5 | AR | Worker 1 replica, không HPA. Hàng đợi lớn chỉ tăng được concurrency bằng cấu hình | `deploy/k3s/base/workloads.yaml` |
| L-6 | AR | `job_handler::execute` gửi mọi job kind lạ tới identity (nhánh `_`). Identity trả `unknown_job_kind` không retry, nên đúng, nhưng phụ thuộc ngầm | `src/job_handler.rs:12`; `identity/delivery.rs:142` |

### INFORMATIONAL

| ID | Phát hiện | Bằng chứng |
| --- | --- | --- |
| I-1 | Không JWT/refresh token: chọn opaque session có chủ đích, đổi lấy revocation tức thì | `docs/security.md` |
| I-2 | Image build Rust 1.99.1 khác toolchain pin 1.98.1 | `compose/production/app/Dockerfile:1`; `rust-toolchain.toml` |
| I-3 | Không có payment/billing | Không tìm thấy code |
| I-4 | Code legacy (permission macro, JetStream) có trong lịch sử git nhưng không có trong snapshot. Tránh nhầm khi đọc `git log` | `git log` `3aaee57`, `6893313` |
