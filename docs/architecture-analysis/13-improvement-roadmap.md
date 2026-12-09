# 13 — Lộ trình cải thiện

Đây là đề xuất. Audit không thực hiện thay đổi nào. Mức phức tạp: S (≤ 2 ngày), M (≤ 2 tuần), L (> 2 tuần). Ưu tiên: P0 (trước mọi việc khác), P1, P2, P3.

## Phase 1 — Vấn đề kiến trúc nghiêm trọng

### 1.1 Chuyển nền tảng sang repository upstream đang được bảo trì

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | Repository này là snapshot retired. Actions tắt |
| Vấn đề | Không có bản vá bảo mật hoặc dependency |
| Nguyên nhân gốc | Dự án chuyển sang `HiruneWorks/hirune-axum-kit` |
| Giải pháp | Fork hoặc copy từ upstream ở commit mới nhất. Không dùng snapshot này làm gốc. Ghi lại commit nguồn |
| Tác động | Nhận bản vá; CI chạy được |
| File | Toàn repository |
| Độ phức tạp | S |
| Ưu tiên | **P0** |
| Tiêu chí chấp nhận | Repository dự án có CI xanh trên GitHub Actions ở commit đã chọn; commit upstream được ghi lại trong tài liệu dự án |

### 1.2 Giảm tranh chấp khóa trên đường đọc

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | Mọi request có xác thực khóa account hai lần; request theo organization khóa organization, kể cả GET |
| Vấn đề | Tuần tự hóa request đồng thời của cùng user/organization |
| Nguyên nhân gốc | Một đường kiểm tra quyền duy nhất (`require_member_in_transaction`) dùng cho cả đọc và ghi |
| Giải pháp | (1) Viết test tải "hot organization" để đo trước. (2) Nếu xác nhận nghẽn: tách đường đọc dùng `FOR KEY SHARE` hoặc kiểm tra không khóa trong một snapshot nhất quán; giữ khóa `NO KEY UPDATE` cho ghi. (3) Gộp xác thực session và kiểm tra quyền vào một transaction để bỏ lần khóa account thứ hai. Phải review lại `docs/transaction-boundaries.md` và các regression test về revocation |
| Tác động | Tăng throughput đọc; giảm số round trip DB |
| File | `identity/sessions.rs`, `identity/service.rs`, `organizations/service.rs`, `organizations/repository.rs`, `src/http/extract.rs`, `docs/transaction-boundaries.md` |
| Độ phức tạp | M–L (rủi ro bảo mật cao, cần review kỹ) |
| Ưu tiên | P1 (đo trước, chỉ sửa khi số liệu yêu cầu) |
| Tiêu chí chấp nhận | Test tải có N client đồng thời đọc một organization: p95 trong ngưỡng mục tiêu; toàn bộ regression revocation/authorization vẫn pass |

## Phase 2 — Tách Domain và Application

### 2.1 Đưa toàn bộ query về repository

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | 16 file service/maintenance query SeaORM trực tiếp |
| Vấn đề | Quy ước bị xói mòn; khó review query |
| Nguyên nhân gốc | Không có kiểm tra tự động cho quy ước này |
| Giải pháp | Chuyển query vào `repository.rs`. Mở rộng `xtask/src/checks.rs` để cấm `Entity::find`, `insert`, `update_many`, `delete_many` ngoài `repository*` và `entities/` |
| Tác động | Ranh giới rõ; review dễ hơn |
| File | Danh sách trong [02](02-architecture-style.md) §7; `xtask/src/checks.rs` |
| Độ phức tạp | M |
| Ưu tiên | P2 |
| Tiêu chí chấp nhận | `just check` fail khi có query ngoài repository; mọi test DB pass |

### 2.2 Chỉ thêm seam trait khi có nhu cầu cụ thể

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | Không có repository trait |
| Vấn đề | Không unit test nghiệp vụ được nếu không có DB |
| Nguyên nhân gốc | Quyết định thiết kế có chủ đích (`docs/architecture.md`) |
| Giải pháp | Giữ thiết kế hiện tại. Chỉ thêm trait cho integration ngoài (S3, Meilisearch, SMTP, FCM) khi cần test lỗi provider hoặc cần đổi provider. Không trừu tượng hóa PostgreSQL |
| Tác động | Test lỗi provider nhanh hơn mà không tăng độ phức tạp chung |
| File | `files/storage.rs`, `search/mod.rs`, `crates/mail`, `notifications/fcm.rs` |
| Độ phức tạp | M |
| Ưu tiên | P3 |
| Tiêu chí chấp nhận | Có test lỗi provider không cần container; không đổi hành vi production |

## Phase 3 — Tăng cường bảo mật

### 3.1 Scan dependency và image trong CI

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | Chỉ có Dependabot |
| Vấn đề | Lỗ hổng đã biết không chặn được merge |
| Giải pháp | Thêm `cargo deny check advisories licenses bans` (hoặc `cargo audit`) vào `just check`; thêm image scan cho image release |
| File | `justfile`, `xtask/src/checks.rs`, `.github/workflows/ci.yml`, file `deny.toml` mới |
| Độ phức tạp | S |
| Ưu tiên | **P1** |
| Tiêu chí chấp nhận | CI fail khi có RustSec advisory chưa được miễn trừ có lý do |

### 3.2 Mở rộng mô hình quyền

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | owner/member + admin toàn cục |
| Vấn đề | Không đủ cho enterprise (vai trò theo phòng ban, quyền chi tiết) |
| Giải pháp | Mở rộng schema Cedar với role per-organization, enum `MembershipRole` mới, migration mới. Giữ kiểm tra cuối dưới lock |
| File | `authorization/schema.json`, `policies.cedar`, `organizations/membership_role.rs`, migration mới, `docs/behavior/authorization.md` |
| Độ phức tạp | M |
| Ưu tiên | P2 (theo yêu cầu sản phẩm) |
| Tiêu chí chấp nhận | Test policy cho từng role; test DB cho thay đổi role dưới lock |

### 3.3 Phòng thủ chiều sâu cho cách ly tenant

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | Cách ly chỉ bằng code |
| Giải pháp | Đánh giá PostgreSQL RLS cho bảng theo organization, hoặc thêm test bắt buộc truy cập chéo organization cho mọi endpoint mới |
| Độ phức tạp | M–L |
| Ưu tiên | P2 |
| Tiêu chí chấp nhận | Mọi endpoint theo organization có test "non-member nhận 404" |

## Phase 4 — Tối ưu database

### 4.1 HA và vận hành PostgreSQL

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | Một instance trong data profile; pgBackRest backup off-host |
| Giải pháp | Dùng PostgreSQL managed có HA, hoặc operator (ví dụ CloudNativePG) có replica và failover tự động. Thêm PgBouncer nếu số pod tăng |
| Độ phức tạp | M |
| Ưu tiên | P1 trước production |
| Tiêu chí chấp nhận | Diễn tập failover có RTO/RPO đo được và ghi lại |

### 4.2 Theo dõi bảng ghi nhiều

| Mục | Nội dung |
| --- | --- |
| Giải pháp | Đặt autovacuum riêng cho `rate_limits`, `jobs`, `sessions`, `api_usage`; cân nhắc partition `api_usage`/`audit_events` theo thời gian khi dữ liệu lớn |
| Độ phức tạp | S–M |
| Ưu tiên | P3 |
| Tiêu chí chấp nhận | Dashboard bloat; retention job chạy trong ngân sách thời gian |

## Phase 5 — Observability

### 5.1 Giữ nguyên nhân lỗi

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | `Internal(_)`/`Storage(_)` và 75 `map_err(\|_\|` bỏ nguồn lỗi |
| Giải pháp | Log nguồn lỗi tại `From<ApplicationError> for ApiError` và tại handler job, dùng `%error` hoặc chuỗi `source()`. Rà soát để nguồn lỗi không chứa secret (SQL tham số, token). Thêm regression test giống test lọc Sentry hiện có |
| File | `src/http/error.rs`, `src/maintenance.rs`, `src/job_handler.rs`, handler `execute_job` của từng feature |
| Độ phức tạp | S–M |
| Ưu tiên | **P1** |
| Tiêu chí chấp nhận | Một lỗi DB giả lập tạo log có nguồn lỗi và request id; test xác nhận không có secret trong log |

### 5.2 Metrics

| Mục | Nội dung |
| --- | --- |
| Giải pháp | Thêm metrics HTTP (rate, error, duration theo route), pool DB (in-use, wait), queue (pending, running, failed, độ trễ claim), rate-limit reject. Expose qua cổng nội bộ hoặc OTLP. Có thể thêm OTLP traces song song với Sentry |
| File | `src/observability.rs`, `src/http/middleware.rs`, `crates/jobs/src/runtime.rs`, `deploy/k3s/base/*` |
| Độ phức tạp | M |
| Ưu tiên | P1 |
| Tiêu chí chấp nhận | Dashboard và alert cho tỷ lệ 5xx, p95, độ sâu queue, pool saturation |

## Phase 6 — Cải thiện testing

| Mục | Nội dung |
| --- | --- |
| Hiện trạng | ~142 test; không coverage |
| Giải pháp | Thêm `cargo llvm-cov` cho suite DB và đặt ngưỡng tối thiểu cho `crates/application`. Thêm test tải "hot organization" (liên quan 1.2). Chạy lại toàn bộ suite trên commit đã chọn ở 1.1 |
| File | `justfile`, `.github/workflows/ci.yml`, `tests/process/load.rs`, `tests/load/` |
| Độ phức tạp | S–M |
| Ưu tiên | P2 |
| Tiêu chí chấp nhận | Báo cáo coverage trong CI; test tải có ngưỡng p95 |

## Phase 7 — Hiệu năng và khả năng mở rộng

| Mục | Nội dung |
| --- | --- |
| Giải pháp | (1) HPA cho worker theo độ sâu queue (cần metric từ 5.2). (2) Đo chi phí Cedar mỗi request; chỉ cache `Entities`/schema khi profiling cho thấy cần. (3) Xác định `DATABASE_MAX_CONNECTIONS` × số pod ≤ giới hạn PostgreSQL; thêm pooler. (4) Đánh giá tách read replica cho search/list sau khi 1.2 xong |
| Độ phức tạp | M |
| Ưu tiên | P2 |
| Tiêu chí chấp nhận | Test tải đạt mục tiêu throughput với số pod đã định |

## Phase 8 — Sẵn sàng production

| Mục | Nội dung |
| --- | --- |
| Việc cần làm | Chạy toàn bộ `just` suite và CI trên commit đã chọn. Chấp nhận provider thật (SMTP, S3, OIDC, FCM, Turnstile). Diễn tập backup/restore và failover. Runbook sự cố. Xác định SLO. Review bảo mật bên ngoài hoặc pentest. Chính sách retention và PII theo luật áp dụng. Đồng bộ phiên bản Rust trong Dockerfile |
| Độ phức tạp | L |
| Ưu tiên | P1 trước go-live |
| Tiêu chí chấp nhận | Checklist go-live ký duyệt; mọi bước có bằng chứng (run ID, báo cáo) |

## Thứ tự đề xuất

```mermaid
flowchart LR
    p0[1.1 Upstream base - P0] --> sec[3.1 Dependency scan - P1]
    p0 --> obs1[5.1 Error causes - P1]
    obs1 --> obs2[5.2 Metrics - P1]
    obs2 --> load[Hot-org load test]
    load --> lock[1.2 Lock contention fix - P1 if measured]
    p0 --> ha[4.1 PostgreSQL HA - P1]
    lock --> perf[Phase 7 scaling - P2]
    sec --> rbac[3.2 Roles - P2]
    obs2 --> prod[Phase 8 production readiness]
    ha --> prod
    perf --> prod
```
