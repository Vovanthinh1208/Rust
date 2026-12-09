# 12 — Nợ kỹ thuật và rủi ro

## 1. Sổ rủi ro

| ID | Rủi ro | Loại | Khả năng | Ảnh hưởng | Mức | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- |
| R-01 | Snapshot retired không nhận bản vá bảo mật hay dependency | Vận hành / bảo mật | Chắc chắn | Cao | HIGH | `README.md`; `memory/2026-11-02-axumkit-retirement.md` |
| R-02 | Tranh chấp khóa dòng trên account và organization dưới tải đồng thời | Khả năng mở rộng | Trung bình–cao khi có organization "nóng" | Cao | HIGH | Xem §2 |
| R-03 | PostgreSQL là SPOF và điểm nghẽn chung | Kiến trúc | Trung bình | Cao | MEDIUM | `docs/architecture.md`; data profile một instance |
| R-04 | Mất nguyên nhân lỗi khi chẩn đoán sự cố | Observability | Cao | Trung bình | MEDIUM | `src/http/error.rs:142`; 75 `map_err(\|_\|` |
| R-05 | Không có metrics để phát hiện suy giảm sớm | Observability | Cao | Trung bình | MEDIUM | Không có crate metrics |
| R-06 | Lỗ hổng dependency không bị phát hiện | Bảo mật | Trung bình | Cao | MEDIUM | CI không scan |
| R-07 | Đổi ORM/DB hoặc thêm storage khác tốn kém | Kiến trúc | Thấp | Trung bình | LOW | Service phụ thuộc SeaORM trực tiếp |
| R-08 | Quy ước repository bị xói mòn khi team mở rộng | Bảo trì | Trung bình | Thấp | LOW | 16 file query ngoài repository |
| R-09 | Lỗi cách ly tenant do thiếu filter trong query mới | Bảo mật | Thấp–trung bình | Cao | MEDIUM | Không RLS; cách ly dựa vào code |
| R-10 | Bloat bảng ghi nhiều (`rate_limits`, `jobs`, `api_usage`, `sessions` do `touch_session`) | Hiệu năng | Trung bình | Trung bình | LOW | Không có cấu hình autovacuum (UNVERIFIED) |

## 2. Chi tiết R-02: khóa trên đường đọc

Một `GET /api/v1/organizations/{id}/posts` thực thi theo thứ tự:

1. Extractor `Session` → `authenticate_session` (`identity/sessions.rs:19`):
   - `find_by_hash` trên pool.
   - `BEGIN`; `SELECT account … FOR NO KEY UPDATE`; đọc lại session; `clock_timestamp()`; có thể `UPDATE sessions`; `COMMIT`.
2. Service → `require_member_in_transaction` (`organizations/service.rs:81`):
   - `BEGIN`; `lock_authenticated_account` (khóa account lần nữa, đọc session theo id); `SELECT organization … FOR NO KEY UPDATE`; `SELECT membership`; Cedar.
   - Query nghiệp vụ; `COMMIT`.

Hệ quả:

- Hai request đồng thời của **cùng account** chạy tuần tự trên dòng account.
- Mọi request đồng thời vào **cùng organization** chạy tuần tự trên dòng organization trong suốt transaction nghiệp vụ, kể cả request chỉ đọc.
- `FOR NO KEY UPDATE` xung đột với chính nó. Nó chỉ cho phép `FOR KEY SHARE` của kiểm tra FK chạy song song.

Lý do thiết kế: kiểm tra lại quyền dưới lock để chống race với revoke/đổi quyền (`docs/transaction-boundaries.md`, mục Lock order). Đây là đánh đổi có chủ đích: tính đúng đắn tuyệt đối đổi lấy throughput.

Chưa xác minh: chưa có test tải nhiều user vào cùng một organization. Số liệu k6 local trong `memory/2026-10-20-kubernetes-e2e.md` (148 request) quá nhỏ để kết luận.

## 3. Nợ kỹ thuật

| ID | Nợ | Vị trí | Gợi ý |
| --- | --- | --- | --- |
| TD-1 | Query ngoài repository | `posts/service.rs:92` và 15 file khác | Chuyển vào `repository.rs` của feature |
| TD-2 | Lỗi bị nuốt | `map_err(\|_\| …)` (75 chỗ) | Log nguồn lỗi đã lọc secret tại điểm chuyển đổi |
| TD-3 | Nhánh mặc định trong dispatch job | `src/job_handler.rs:12` | So khớp kind tường minh; nhánh `_` trả `unknown_job_kind` |
| TD-4 | Phiên bản Rust trong Dockerfile khác toolchain pin | `compose/production/app/Dockerfile:1` | Đồng bộ phiên bản |
| TD-5 | Cedar dựng `Entities` từ JSON mỗi lần gọi | `authorization/mod.rs:74` | Đo trước; chỉ tối ưu khi profiling cho thấy cần |

## 4. Tính năng còn thiếu (không phải lỗi kiến trúc)

| Tính năng | Trạng thái | Ghi chú |
| --- | --- | --- |
| Payment / billing | NOT IMPLEMENTED | |
| Role/permission tùy biến | NOT IMPLEMENTED | Cedar hỗ trợ được, nhưng schema hiện tại tối thiểu |
| Admin API/UI | NOT IMPLEMENTED | Chỉ CLI |
| Đổi email | NOT IMPLEMENTED | `docs/security.md` |
| Passkey/WebAuthn | NOT IMPLEMENTED | `docs/security.md` |
| Xóa/tạm khóa organization, chuyển owner | NOT IMPLEMENTED | Cần review lock order (`docs/transaction-boundaries.md`) |
| Metrics | NOT IMPLEMENTED | |
| Đọc audit log qua API | NOT IMPLEMENTED | |
| Frontend | NOT IMPLEMENTED (ngoài phạm vi) | `README.md`: "This template has no frontend" |
