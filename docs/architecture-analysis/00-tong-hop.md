# 00 — Tổng hợp: hệ thống backend AxumKit trong một tài liệu

Đọc tài liệu này trước tiên. Nó tóm tắt toàn bộ hệ thống trong một chỗ: hệ thống là gì, chia thành những phần nào, một yêu cầu chạy qua đâu, cách chạy và kết nối frontend, trạng thái hiện tại và việc cần làm tiếp. Mỗi mục có link tới tài liệu chi tiết.

Trạng thái: repository `Vovanthinh1208/Rust`, nhánh `main`, ngày 2026-12-09.

---

## 1. Hệ thống là gì

AxumKit là một **backend mẫu viết bằng Rust** cho ứng dụng B2B nhiều tổ chức (multi-tenant). Nó đã có sẵn các tính năng mà phần lớn sản phẩm cần:

| Nhóm | Tính năng |
| --- | --- |
| Tài khoản | Đăng ký, xác minh email, đăng nhập mật khẩu, quên mật khẩu, TOTP + recovery code, đăng nhập Google/OIDC (web và mobile), quản lý session |
| Tổ chức | Tạo tổ chức, owner/member, thêm/xóa thành viên |
| Nội dung | Bài viết (draft/published), comment, profile người dùng, tìm kiếm |
| File | Upload/download thẳng lên S3 bằng URL presigned, quota theo tổ chức |
| Thông báo | Hộp thư trong ứng dụng, push notification qua FCM |
| API bên ngoài | API key cho hệ thống đối tác, giới hạn theo phút và theo tháng |
| Vận hành | Hàng đợi job, dọn dữ liệu định kỳ, gửi mail, audit log, triển khai k3s |

Công nghệ: Rust 1.98.1 · Axum 0.8 · SeaORM 2 · PostgreSQL 18 · Tokio · Cedar (phân quyền) · Meilisearch (tìm kiếm, tùy chọn) · S3/SeaweedFS (file, tùy chọn) · SMTP · FCM (tùy chọn).

Nguồn gốc: snapshot một lần của Hirune Axum Kit. Upstream không cập nhật snapshot này. Từ ngày 2026-12-09, code được phát triển tiếp trong repository này.

---

## 2. Kiến trúc trong một hình

```
                         Frontend (web / mobile / hệ thống đối tác)
                                         │  HTTPS
                                         ▼
                   Cloudflare Tunnel ──► APISIX gateway (production)
                                         │
 ┌──────────────────────────────── crate gốc `kit` ─────────────────────────────────┐
 │  API process            Worker process          Maintenance process     CLI       │
 │  src/http/ (Axum)       src/job_handler.rs      src/maintenance.rs      manage    │
 │        └───────────────────────┴────────── bootstrap.rs ─┴─────────────────┘      │
 └────────────────────────────────────────┬──────────────────────────────────────────┘
                                          ▼
 ┌──────────────────────── crate `application` (nghiệp vụ, không có HTTP) ───────────┐
 │  identity · organizations · api_access · files · posts · profiles · notifications │
 │  mỗi feature:  service + use case  →  repository  →  entities                      │
 │  dùng chung:   authorization (Cedar) · error · diagnostics · job_kind · pagination │
 └──────────┬───────────────┬───────────────┬───────────────┬────────────────────────┘
            ▼               ▼               ▼               ▼
        auth-core         jobs            mail          PostgreSQL ◄── migration
        (mật mã)    (hàng đợi trên PG)  (SMTP+MJML)     (nguồn sự thật duy nhất)
                                                         S3 · Meilisearch · FCM
```

**Kiểu kiến trúc:** modular monolith. Một codebase, chia theo feature. Ba process tách rời và không giữ trạng thái: API, worker, maintenance. Mọi trạng thái nằm trong PostgreSQL, kể cả session, rate limit và hàng đợi job. Vì vậy có thể chạy nhiều bản sao của mỗi process.

**Đây không phải Clean Architecture đầy đủ.** Tầng nghiệp vụ dùng SeaORM trực tiếp, và repository không có interface (trait). Đây là quyết định có chủ ý: đơn giản hơn, ít lớp trung gian. Sau các thay đổi ngày 2026-12-08/09, ranh giới giữa các tầng được kiểm tra tự động (mục 6).

Chi tiết: [02 — Phong cách kiến trúc](02-architecture-style.md), [04 — Phụ thuộc giữa crate](04-crate-dependency-map.md).

---

## 3. Năm luật của kiến trúc

| # | Luật | Ai kiểm tra |
| --- | --- | --- |
| 1 | Phụ thuộc đi một chiều: HTTP → application → auth-core / jobs / mail. `application` không biết HTTP. | `just check` |
| 2 | Chỉ `repository` và `entities` được viết truy vấn database. Service không import query trait, không glob import `sea_orm::*`. | `just check` |
| 3 | Service sở hữu transaction và thứ tự khóa: **account → organization → tài nguyên**. Khóa dòng của feature khác phải gọi hàm khóa chuẩn của feature đó. | Review + test |
| 4 | Handler HTTP mỏng: đọc input → gọi một method service → trả JSON. Không có luật nghiệp vụ. | Review |
| 5 | Việc phụ (gửi mail, đồng bộ search, push) được ghi thành job **trong cùng transaction** với thay đổi chính. Commit thì cả hai cùng còn, rollback thì cả hai cùng mất. | Test |

---

## 4. Cấu trúc thư mục

```
AxumKit/
├── src/                      crate `kit`: executable, HTTP, cấu hình, lắp ráp
│   ├── bin/                  api · worker · maintenance · manage · openapi
│   ├── http/                 middleware, extractor, error, CORS
│   │   └── v1/<feature>/     routes.rs + contracts.rs + một file cho mỗi endpoint
│   ├── bootstrap.rs          tạo pool DB và mọi service
│   ├── config.rs             đọc biến môi trường
│   ├── job_handler.rs        chọn handler cho từng loại job
│   └── maintenance.rs        dọn dữ liệu định kỳ
├── crates/
│   ├── application/          nghiệp vụ (7 feature + phân quyền + tiện ích chung)
│   ├── auth-core/            băm mật khẩu, token, mã hóa
│   ├── jobs/                 hàng đợi job trên PostgreSQL
│   ├── mail/                 render và gửi mail
│   ├── migration/            31 migration, kiểm tra schema, phân quyền DB
│   └── test-support/         công cụ cho test
├── xtask/                    lệnh phát triển: check, test hạ tầng, deploy k3s
├── tests/                    test tích hợp trên PostgreSQL thật
├── compose/                  Docker Compose local, Dockerfile production
├── deploy/                   manifest k3s, script kiểm tra
├── .envs/.example/           mẫu biến môi trường (secret thật: .envs/.<env>/, bị ignore)
└── docs/                     tài liệu chính thức + docs/architecture-analysis/ (bộ này)
```

Một feature trong `application` luôn có cùng các file:

| File | Vai trò |
| --- | --- |
| `mod.rs` | Cửa ngõ: chọn cái gì công khai |
| `service.rs` | Struct service và hàm khởi tạo |
| File use case (`comments.rs`, `inbox.rs`…) | Luật nghiệp vụ, transaction, phân quyền |
| `repository.rs` | Mọi truy vấn database của feature |
| `entities/` | Model SeaORM, mỗi file một bảng |
| `types.rs` | Kiểu dữ liệu trả ra ngoài |
| `validation.rs` | Luật kiểm tra input, dùng chung cho API, worker và CLI |

Chi tiết từng file: [15 — Tham chiếu từng file](15-file-reference.md). Ví dụ một module: [14 — Giải phẫu notifications](14-notifications-module-anatomy.md).

---

## 5. Các module

| Module | Làm gì | Bảng chính |
| --- | --- | --- |
| `identity` | Tài khoản, mật khẩu, session, MFA, OIDC, mail xác thực, audit | `accounts`, `sessions`, `challenges`, `recovery_codes`, `external_identities`, `oauth_flows`, `oauth_native_flows`, `rate_limits`, `mail_deliveries`, `audit_events` |
| `organizations` | Tổ chức và thành viên; cổng kiểm tra membership cho mọi feature khác | `organizations`, `memberships` |
| `authorization` | Chính sách Cedar: owner/member, quản trị viên, tài khoản bị khóa | — |
| `api_access` | Client và API key của đối tác, quota, lịch sử sử dụng | `api_clients`, `api_keys`, `api_usage` |
| `files` | Đặt chỗ, URL presigned, xác nhận upload, xóa, tìm theo tên | `files` |
| `posts` | Bài viết, comment, file đính kèm, tìm kiếm | `posts`, `comments`, `post_attachments` |
| `profiles` | Profile người dùng, danh sách và tìm người trong tổ chức | `profiles` |
| `notifications` | Hộp thư, tùy chọn, thiết bị push, gửi FCM | `notifications`, `notification_preferences`, `push_devices`, `push_deliveries` |
| `jobs` (crate) | Hàng đợi bền vững, retry, lịch định kỳ | `jobs`, `job_attempts` |

Tổng: 26 bảng nghiệp vụ (cộng bảng `seaql_migrations` của SeaORM), 31 migration, khóa chính UUIDv7.

Chi tiết: [05 — Danh mục module](05-module-catalog.md), [07 — Database](07-database-architecture.md), [database-er-diagram.mmd](database-er-diagram.mmd).

---

## 6. Một yêu cầu chạy như thế nào

Ví dụ: người dùng tạo comment.

```
 1. Middleware       tạo request ID, kiểm tra Origin (chống CSRF), giới hạn đồng thời, timeout
 2. Extractor        đọc cookie hoặc Bearer → xác thực session
 3. Handler          create_comment.rs: đọc JSON, gọi PostService
 4. Service          mở transaction
                     khóa account → organization → post (theo thứ tự cố định)
                     kiểm tra quyền bằng Cedar dưới khóa
                     repository: chèn comment
                     tạo thông báo + ghi job "gửi push" vào bảng jobs
                     commit (comment, thông báo, job cùng lưu)
 5. Response         JSON; nếu lỗi → mã lỗi ổn định + request_id; log nguyên nhân an toàn một lần
 6. Worker           lấy job (FOR UPDATE SKIP LOCKED) → JobKind::FcmDelivery
                     kiểm tra lại quyền và session → gửi FCM → ghi kết quả
                     lỗi tạm thời → retry có giới hạn
```

Chi tiết: [06 — Vòng đời request](06-request-lifecycle.md), [request-flow.mmd](request-flow.mmd).

---

## 7. Bảo mật

| Chủ đề | Cách làm |
| --- | --- |
| Session | Token ngẫu nhiên 256-bit, DB chỉ lưu hash. Có hạn idle và hạn tuyệt đối. Thu hồi tức thời bằng `security_version`. Không dùng JWT (cố ý). |
| Web | Cookie HttpOnly, SameSite=Lax; production thêm `Secure` và tiền tố `__Host-`. Request ghi phải có `Origin` hợp lệ. |
| Mobile | Bearer token, cùng loại session. |
| Mật khẩu | Argon2id, ≥ 15 ký tự, giới hạn số lần băm đồng thời, thời gian phản hồi đều. |
| MFA | TOTP + recovery code; đăng nhập mật khẩu và OIDC dùng chung cổng MFA. |
| OIDC | Authorization code + PKCE; kiểm tra chữ ký, issuer, audience, nonce. |
| Phân quyền | Cedar; kiểm tra lại dưới khóa dòng. Không có quyền thì trả 404 (không lộ sự tồn tại). |
| Giới hạn | Rate limit cho xác thực; quota cho API key. Bộ đếm nằm trong PostgreSQL, dùng chung giữa các bản sao. |
| File | Bucket private; URL presigned ngắn hạn; API không chuyển byte file. |
| Log | Không ghi token, cookie, mật khẩu, URL presigned, nội dung mail. Lỗi chỉ được log bằng phân loại an toàn (`ErrorCause`). |
| Database | Ba role tách biệt: migration, runtime, maintenance. Process runtime không có quyền đổi schema. |

Chi tiết: [08 — Xác thực và bảo mật](08-authentication-security.md).

---

## 8. Chạy và kết nối frontend

```bash
just init               # tạo .envs/.local/app.env với secret ngẫu nhiên
just infra-up           # PostgreSQL + Mailpit (thêm file/search: just infra-up-files)
just migrate            # tạo schema
just api                # terminal 1
just worker             # terminal 2 (bắt buộc: gửi mail xác minh)
```

Kết nối frontend, tóm tắt:

- Frontend và API **cùng origin**. Local: dev server proxy `/api` sang API. Production: gateway làm việc này.
- Đặt `PUBLIC_URL` = URL frontend. Đặt `ALLOWED_ORIGINS` = origin frontend.
- Frontend có hai trang `/verify-email` và `/reset-password`, đọc token từ `#token=`.
- `fetch` luôn có `credentials: 'include'`. Xử lý lỗi theo `error.code`.
- Sinh kiểu TypeScript từ `/openapi.json`.

Chi tiết từng bước, mẫu code và bảng xử lý sự cố: [16 — Cài đặt và kết nối frontend](16-setup-and-frontend-integration.md). Hạ tầng production: [09 — Hạ tầng và triển khai](09-infrastructure-deployment.md).

---

## 9. Thêm một tính năng

| Bước | Làm gì | Ở đâu |
| --- | --- | --- |
| 1 | Bảng mới: tạo migration mới (không sửa migration cũ) và entity | `crates/migration/src/`, `<feature>/entities/` |
| 2 | Truy vấn | `<feature>/repository.rs` |
| 3 | Luật nghiệp vụ, transaction, phân quyền | File use case trong `<feature>/` |
| 4 | Endpoint | `src/http/v1/<feature>/<operation>.rs` + `routes.rs` |
| 5 | Việc chạy nền: thêm biến thể `JobKind`, `execute_job`, nhánh trong `job_handler.rs` (thiếu nhánh thì không compile) | `job_kind.rs`, `<feature>/`, `src/job_handler.rs` |
| 6 | Cập nhật OpenAPI | `just openapi` |
| 7 | Kiểm tra | `just check`; `just test-db` nếu đổi schema hoặc enum |

---

## 10. Trạng thái hiện tại

### 10.1 Đã cải thiện ngày 2026-12-08/09

| # | Thay đổi | Lợi ích |
| --- | --- | --- |
| 1 | Toàn bộ truy vấn chuyển vào `repository`; `just check` chặn truy vấn ở chỗ khác, kể cả glob import | Tầng rõ ràng, có kiểm tra tự động |
| 2 | Service nhận `DatabaseConnection` trực tiếp | Bớt phụ thuộc ngầm vào `IdentityService` |
| 3 | Lỗi giữ nguyên nguyên nhân; log một lần ở biên HTTP và job, chỉ với phân loại an toàn | Dễ chẩn đoán sự cố, không lộ secret |
| 4 | Tách "tích hợp chưa cấu hình" (`IntegrationDisabled`) khỏi "tích hợp đang lỗi" | Không còn cảnh báo giả |
| 5 | Turnstile giữ nguyên nhân lỗi, không log hai lần | Log gọn và đủ thông tin |
| 6 | Enum `JobKind`; dispatch job vét hết mọi trường hợp; loại job lạ thất bại, không retry | Thêm job mà quên handler thì không compile |
| 7 | Dockerfile dùng đúng Rust 1.98.1 | Build khớp với CI |

### 10.2 Kiểm tra đã chạy

Trên code hiện tại, ngày 2026-12-09:

| Lệnh | Kết quả |
| --- | --- |
| `cargo xtask check` (fmt, ranh giới, link tài liệu, Clippy `-D warnings`, unit test, OpenAPI) | Đạt |
| `just test-db` | Đạt (16 + 17 + 3) |
| `just test-content` | Đạt (15). Lần chạy đầu có 1 lỗi `job lease lost` do máy quá tải; chạy lại riêng thì đạt. |
| `just test-files` | Đạt (9) |
| `just test-api` | Đạt (7 + 9 + 3 + 12) |
| `test-process`, `test-k3s`, k6, `test-production` | **Chưa chạy** |

### 10.3 Rủi ro còn lại

| Mức | Rủi ro | Hướng xử lý |
| --- | --- | --- |
| Cao | Mọi request có xác thực khóa dòng account và organization, kể cả request chỉ đọc. Một tổ chức có nhiều truy cập đồng thời có thể bị nghẽn. **Chưa đo.** | Viết test tải "hot organization" và đo thời gian chờ khóa. Nếu đáng kể: tách kiểm tra quyền đọc khỏi khóa ghi, gộp hai lần khóa account (Session extractor và service) vào một transaction. |
| Cao | Không có bản vá từ upstream cho snapshot này. | Tự theo dõi bảo mật của dependency. |
| Trung bình | Không có metrics và alert. | Thêm metrics (độ trễ, lỗi, độ dài hàng đợi, pool DB). |
| Trung bình | Không scan lỗ hổng dependency. | Thêm `cargo audit` / `cargo deny` vào CI. |
| Trung bình | PostgreSQL gánh mọi vai trò, không có HA trong repository. | PostgreSQL HA và diễn tập failover. |
| Thấp | Lỗi S3 chỉ được log là `unclassified`; lỗi SMTP chưa giữ nguyên nhân. | Thêm bộ phân loại an toàn cho lỗi AWS SDK và SMTP. |
| Thấp | API, worker và maintenance dùng chung `max_connections`. Nhiều bản sao có thể vượt giới hạn của PostgreSQL. | Cấu hình pool riêng cho từng process. |

### 10.4 Chưa có trong sản phẩm

Thanh toán, role tùy biến, giao diện/API quản trị, đổi email, passkey, xóa hoặc tạm khóa tổ chức, metrics, HA database, Row-Level Security.

---

## 11. Kết luận

| Câu hỏi | Trả lời |
| --- | --- |
| Kiến trúc có tốt không? | Tốt. Rõ ràng, nhất quán, ranh giới được kiểm tra tự động; chú trọng tính đúng đắn và bảo mật. |
| Dùng để phát triển tiếp được không? | **Được.** |
| Đưa lên production ngay được không? | **Chưa.** Cần: metrics, scan dependency, HA database, đo tranh chấp khóa, chạy test triển khai thật (k3s, k6) và thử với provider thật (SMTP, OIDC, FCM, S3). |

---

## 12. Đọc tài liệu nào khi nào

| Khi bạn muốn… | Đọc |
| --- | --- |
| Hiểu hệ thống trong 10 phút | Tài liệu này |
| Chạy backend và nối frontend | [16](16-setup-and-frontend-integration.md) |
| Tìm file cần sửa | [15](15-file-reference.md), [03](03-repository-structure.md) |
| Hiểu một feature module từ trong ra ngoài | [14](14-notifications-module-anatomy.md) |
| Xem từng module và endpoint | [05](05-module-catalog.md) |
| Hiểu luồng request, xác thực, worker | [06](06-request-lifecycle.md) |
| Làm việc với database | [07](07-database-architecture.md) |
| Review bảo mật | [08](08-authentication-security.md) |
| Triển khai | [09](09-infrastructure-deployment.md) |
| Viết hoặc chạy test | [10](10-testing-strategy.md) |
| Đánh giá chất lượng, rủi ro, lộ trình | [11](11-architecture-quality-audit.md), [12](12-technical-debt-and-risks.md), [13](13-improvement-roadmap.md) |
| Quy ước code chính thức | `docs/architecture.md`, `docs/conventions.md`, `docs/api.md` |
