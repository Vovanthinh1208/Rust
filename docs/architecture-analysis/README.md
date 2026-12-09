# Phân tích kiến trúc — AxumKit (snapshot Hirune Axum Kit)

Audit kiến trúc chỉ đọc. Commit `32450b2`, ngày 2026-12-08. Audit không sửa source code, cấu hình, dependency hay database.

## Danh mục tài liệu

| File | Nội dung |
| --- | --- |
| [00-tong-hop.md](00-tong-hop.md) | **Đọc trước tiên.** Tổng hợp toàn bộ hệ thống, trạng thái hiện tại và tài liệu nên đọc tiếp |
| [01-system-overview.md](01-system-overview.md) | Hệ thống là gì, số liệu, dependency, external service, phần chưa xác minh |
| [02-architecture-style.md](02-architecture-style.md) | Phong cách kiến trúc, DI, DIP, sơ đồ thành phần |
| [03-repository-structure.md](03-repository-structure.md) | Cấu trúc thư mục, entry point, cấu hình |
| [04-crate-dependency-map.md](04-crate-dependency-map.md) | Dependency matrix và quan hệ service |
| [05-module-catalog.md](05-module-catalog.md) | Từng module: trách nhiệm, endpoint, bảng, test, phần thiếu |
| [06-request-lifecycle.md](06-request-lifecycle.md) | Trace 3 request; luồng xác thực; luồng worker |
| [07-database-architecture.md](07-database-architecture.md) | Schema, ràng buộc, index, transaction, migration |
| [08-authentication-security.md](08-authentication-security.md) | Kiểm tra bảo mật có trạng thái và bằng chứng |
| [09-infrastructure-deployment.md](09-infrastructure-deployment.md) | Runtime, container, k3s, CI/CD |
| [10-testing-strategy.md](10-testing-strategy.md) | Kiến trúc test; kết quả lệnh trong audit |
| [11-architecture-quality-audit.md](11-architecture-quality-audit.md) | Bảng điểm và phát hiện theo mức độ |
| [12-technical-debt-and-risks.md](12-technical-debt-and-risks.md) | Sổ rủi ro, nợ kỹ thuật, tính năng thiếu |
| [13-improvement-roadmap.md](13-improvement-roadmap.md) | Lộ trình 8 phase |
| [14-notifications-module-anatomy.md](14-notifications-module-anatomy.md) | Giải phẫu một feature module: vai trò từng file, luồng dữ liệu, checklist |
| [15-file-reference.md](15-file-reference.md) | Tham chiếu từng file của toàn bộ codebase: tầng, chức năng, endpoint, luồng qua file, cần sửa X thì mở file nào |
| [16-setup-and-frontend-integration.md](16-setup-and-frontend-integration.md) | Cài đặt backend local và kết nối frontend: cấu hình, proxy, cookie/CSRF, lỗi, đăng nhập, OIDC, mobile, upload file, xử lý sự cố |
| [architecture-overview.mmd](architecture-overview.mmd) | Sơ đồ hệ thống |
| [dependency-graph.mmd](dependency-graph.mmd) | Sơ đồ crate |
| [database-er-diagram.mmd](database-er-diagram.mmd) | ER diagram đầy đủ |
| [request-flow.mmd](request-flow.mmd) | Sequence của một request ghi theo organization |

---

# Báo cáo tổng kết

## 1. Hệ thống này thực chất là gì?

Một **source template** cho backend Rust (Axum + SeaORM + PostgreSQL), có ứng dụng mẫu đầy đủ: identity, organization, external API, file, post/comment, profile, notification, job queue. Repository `AxumKit` **đã retired**. Source là snapshot một lần của Hirune Axum Kit `31ccac9`. Repository này sẽ không nhận cập nhật (`README.md`).

## 2. Kiến trúc tổng thể?

**Modular monolith**, phân lớp theo feature: HTTP adapter mỏng → service sở hữu transaction và authorization → repository (SeaORM). Process API, worker và maintenance tách rời và stateless. PostgreSQL là nguồn sự thật duy nhất, kể cả cho session, rate limit và job queue. Đây **không** phải Clean/Hexagonal/DDD đầy đủ: application phụ thuộc trực tiếp SeaORM, và repository không có trait. Đây là quyết định có ghi chép.

## 3. Crate và module quan trọng?

- Crate: `kit` (binary, HTTP, bootstrap), `application` (nghiệp vụ), `jobs` (queue), `mail`, `auth-core` (mật mã), `migration`, `test-support`, `xtask`.
- Module trung tâm: `identity` (mọi service khác phụ thuộc), `organizations` (cổng membership), `authorization` (Cedar).

## 4. Luồng request?

Sentry → `request_context` (request id, CSRF Origin, semaphore, timeout, auth rate limit, error envelope, security headers) → CORS → body limit 16 KiB → router → extractor (`Session` mở transaction xác thực riêng) → handler → service (transaction, khóa account → organization → tài nguyên, Cedar) → repository → commit (cùng job và audit) → DTO → response. Chi tiết trong [06](06-request-lifecycle.md).

## 5. Database?

PostgreSQL, 27 bảng, 31 migration, PK UUIDv7, constraint và check đầy đủ, khóa `FOR NO KEY UPDATE` theo thứ tự cố định, outbox nội bộ, schema gate khi khởi động, role DB tách migration/runtime/maintenance. Không có HA trong repository, không có RLS.

## 6. Xác thực và phân quyền?

Opaque session 256-bit (chỉ lưu hash), idle và absolute expiry, rotation, revocation qua `security_version`; Argon2id; TOTP + recovery code; OIDC PKCE web và native; API key cho external client với quota. **Không** dùng JWT hay refresh token, và đây là lựa chọn có chủ đích. Phân quyền bằng Cedar với owner/member và admin toàn cục. Không có role tùy biến.

## 7. Hạ tầng?

Docker image đa binary, user non-root. k3s với Cloudflare Tunnel → APISIX (+ Valkey cho giới hạn IP) → API (2–4 pod, HPA theo CPU); worker và maintenance mỗi loại 1 pod; migration Job; NetworkPolicy; PDB. Data services (PostgreSQL + pgBackRest, Meilisearch) chạy bằng Compose. Logging JSON và Sentry; **không có metrics**.

## 8. Testing và CI/CD?

~142 test: unit, integration trên PostgreSQL thật, API, process, schema drift, job load, k6 trên k3d, test khôi phục backup. CI nhiều tầng và publish đúng image đã test. Không đo coverage, không scan dependency. **Audit không chạy được `cargo check`/`cargo test`**: máy không có Rust toolchain và Docker daemon không chạy. Actions của repository này đã tắt.

## 9. Những gì đã hoàn thành?

Identity đầy đủ, organization, external API có quota, file S3 presigned, post/comment, profile và search, notification và push, job queue bền vững, maintenance tự lập lịch, mail MJML, audit log append-only, k3s deploy, CI/CD có publish image. Mọi mục trên đều là **IMPLEMENTED trong code**. Hành vi runtime trong audit này là UNVERIFIED.

## 10. Những gì chưa hoàn thành?

Payment/billing, role tùy biến, admin API/UI, đổi email, passkey, xóa/tạm khóa organization, metrics, scan bảo mật, coverage, HA database, RLS.

## 11. Rủi ro kiến trúc?

1. **HIGH**: Snapshot retired, không có bản vá.
2. **HIGH**: Khóa dòng account và organization trên mọi request có xác thực, kể cả request đọc. Dễ nghẽn khi một organization có nhiều truy cập đồng thời. Mức độ chưa được đo.
3. **MEDIUM**: PostgreSQL gánh mọi vai trò và không có HA; mất nguyên nhân lỗi khi log; không có metrics; không scan dependency.

## 12. Có nên dùng làm nền tảng Enterprise Backend?

**Nên dùng thiết kế, không nên dùng snapshot này.** Thiết kế có chất lượng cao về tính đúng đắn, bảo mật và kỷ luật tài liệu. Nó phù hợp làm nền cho hệ thống B2B multi-tenant cỡ vừa. Điều kiện:

- Lấy code từ repository upstream đang được bảo trì, không lấy từ snapshot này.
- Chấp nhận mô hình "PostgreSQL là trung tâm". Nếu cần throughput rất cao trên một tenant, cần đo và xử lý rủi ro khóa trước.
- Bổ sung metrics, scan dependency, HA database và mô hình quyền theo yêu cầu enterprise.

## 13. Cần cải thiện gì trước production?

Theo thứ tự trong [13-improvement-roadmap.md](13-improvement-roadmap.md):

1. Chuyển sang upstream và chạy lại toàn bộ CI.
2. Scan dependency.
3. Log nguyên nhân lỗi.
4. Metrics và alert.
5. PostgreSQL HA và diễn tập failover.
6. Test tải "hot organization", rồi xử lý tranh chấp khóa nếu số liệu xác nhận.
7. Chấp nhận provider thật, runbook, SLO, review bảo mật.

## Kết luận

| Trạng thái | Chọn | Lý do |
| --- | --- | --- |
| READY FOR PROTOTYPE | — | Vượt mức này: đã có kiểm soát bảo mật, transaction và deploy |
| **READY FOR FURTHER DEVELOPMENT** | **✔** | Kiến trúc rõ, ranh giới được enforce bằng tool, test và tài liệu dày. Điều kiện: dùng upstream |
| NEEDS ARCHITECTURAL IMPROVEMENT | Một phần | Chỉ ở các điểm cụ thể (khóa trên đường đọc, observability), không cần thiết kế lại |
| **NOT PRODUCTION READY** | **✔** | Audit không chạy được test. Snapshot không được bảo trì. Thiếu metrics, scan bảo mật và HA DB. Chưa có bằng chứng chấp nhận provider thật cho snapshot này |

## Giới hạn của audit

- Không chạy `cargo check`/`cargo test`/`cargo audit`: không có toolchain, Docker daemon không chạy.
- Đọc code có chọn lọc. Các module identity, organizations, posts, jobs, authorization, HTTP pipeline, migration được đọc kỹ. `files`, `notifications`, `profiles`, `api_access/management`, `oidc*`, `xtask` được đọc qua cấu trúc, grep và tài liệu, không đọc từng dòng.
- Không gửi request tới provider ngoài hoặc môi trường deploy.
- Số liệu hiệu năng trích từ `memory/` là kết quả lịch sử, chưa xác minh lại.
