# 02 — Phong cách kiến trúc

## 1. Kết luận

Kiến trúc thực tế là **Modular Monolith** với **Layered Architecture theo feature (vertical slices)**. Process API, worker và maintenance tách rời và scale độc lập. Hệ thống dùng **durable job queue trên PostgreSQL** cho tác vụ nền. Đó là một dạng xử lý bất đồng bộ, nhưng **không phải** Event-Driven Architecture đầy đủ.

| Mô hình | Kết luận | Bằng chứng và lý do |
| --- | --- | --- |
| Modular Monolith | **CÓ** | Một package `kit` lắp ráp mọi service trong `src/bootstrap.rs:56` `bootstrap`. Feature module tách theo thư mục trong `crates/application/src/<feature>/`. `docs/architecture.md`: "This is a modular monolith with separately scalable API and worker processes." |
| Layered Architecture | **CÓ** | HTTP adapter (`src/http/v1/<feature>/`) → service (`crates/application/src/<feature>/service.rs`) → repository (`.../repository.rs`) → SeaORM entity (`.../entities/`). |
| Vertical slice theo feature | **CÓ** | Mỗi feature giữ service, repository, entities, types, validation cùng thư mục. `docs/architecture.md`: "Keeping each feature's service, repository, entities, and internal types together makes a business change local." |
| Clean Architecture | **KHÔNG** | Application layer phụ thuộc trực tiếp vào SeaORM (`crates/application/Cargo.toml` có `sea-orm`). Không có port/trait cho repository. Entity là SeaORM model (`DeriveEntityModel`). |
| Hexagonal (Ports & Adapters) | **MỘT PHẦN** | Chỉ phía HTTP là adapter rõ ràng: crate `application` không phụ thuộc `axum` (kiểm tra bằng `xtask/src/checks.rs:50` `check_boundaries`). Phía persistence và integration không có port; service gọi SeaORM, `aws-sdk-s3`, `reqwest` trực tiếp. Có đúng một trait object ở integration: `dyn TokenProvider` (`notifications/fcm.rs:32`). |
| Onion Architecture | **KHÔNG** | Lý do như Clean Architecture: không có domain core độc lập framework. |
| Domain-Driven Design | **KHÔNG (chỉ mượn ý)** | Có ranh giới feature và quy tắc nghiệp vụ trong service. Không có aggregate root, value object chuyên biệt, domain event hay repository interface. Model persistence chính là model domain. |
| Microservices | **KHÔNG** | Một codebase, một image (`compose/production/app/Dockerfile`), một database. Các process là các binary của cùng ứng dụng (`docs/architecture.md`: "Separate process deployment does not require separate service crates"). |
| Event-Driven | **KHÔNG (có job queue)** | Hàng đợi `jobs` trên PostgreSQL (`crates/jobs/src/postgres.rs`). Job được ghi trong cùng transaction với thay đổi nghiệp vụ (transactional outbox nội bộ). Không có message broker, pub/sub hay event bus. |

## 2. Lựa chọn thiết kế có chủ đích

Repository ghi rõ việc **không** dùng trait cho mọi service:

> "Do not create a crate for every module or a trait for every concrete service. Introduce a boundary when it makes ownership, dependencies, or testing clearer." — `docs/architecture.md`

Hệ quả:

- Ưu điểm: ít abstraction, code trực tiếp, dễ trace. Transaction và lock order nằm rõ trong service.
- Nhược điểm: không thể mock persistence. Mọi test nghiệp vụ cần PostgreSQL thật (`crates/test-support/src/lib.rs` `TestDatabase::create`). Đổi ORM hoặc database sẽ chạm vào mọi service.

## 3. Ranh giới được enforce bằng công cụ

`xtask/src/checks.rs:50` `check_boundaries` chạy trong `just check`:

1. `application`, `jobs`, `mail`, `auth-core` **không được** phụ thuộc `axum`, `tower-http`, `kit`, `test-support`, `migration`.
2. `jobs`, `mail`, `auth-core` **không được** phụ thuộc `application`.
3. Mọi file trong `src/http/` **không được** chứa `sea_orm` hoặc `::entities`.

Đây là điểm mạnh. Ranh giới được kiểm tra bằng máy, không chỉ bằng tài liệu.

## 4. Sơ đồ thành phần ứng dụng

```mermaid
flowchart TB
    subgraph bins[src/bin]
        api[api.rs]
        worker[worker.rs]
        maint[maintenance.rs]
        manage[manage.rs]
        openapi[openapi.rs]
    end
    subgraph kit[crate kit - src/]
        bootstrap[bootstrap.rs<br/>Application struct]
        http[http/ - router, middleware, extract, error]
        v1[http/v1/feature - handlers + DTO]
        jobh[job_handler.rs]
        mnt[maintenance.rs]
        integ[integrations.rs]
        obs[observability.rs]
        cfg[config.rs]
    end
    subgraph appc[crate application]
        identity[identity]
        orgs[organizations]
        apiacc[api_access]
        files[files]
        posts[posts]
        profiles[profiles]
        notif[notifications]
        hv[human_verification]
        search[search]
        authz[authorization - Cedar]
        pag[pagination]
    end
    jobs[crate jobs]
    mail[crate mail]
    authcore[crate auth-core]

    api --> bootstrap
    api --> http
    worker --> jobh
    maint --> mnt
    manage --> integ
    http --> v1
    v1 --> appc
    jobh --> appc
    mnt --> appc
    bootstrap --> appc
    bootstrap --> jobs
    bootstrap --> mail
    orgs --> identity
    apiacc --> identity
    apiacc --> orgs
    files --> identity
    files --> orgs
    posts --> identity
    posts --> orgs
    posts --> files
    posts --> notif
    profiles --> identity
    profiles --> orgs
    notif --> identity
    identity --> authz
    identity --> authcore
    identity --> jobs
    identity --> mail
```

Nguồn quan hệ service: `src/bootstrap.rs:56-104` (thứ tự khởi tạo và tham số constructor).

## 5. Dependency Injection

DI là **thủ công qua constructor**, không có container:

- `bootstrap` tạo từng service với các service khác làm tham số (`src/bootstrap.rs:56`).
- `Application` là `#[derive(Clone)]` và giữ mọi service. Các service chia sẻ `DatabaseConnection` (pool) bên trong `IdentityService`.
- HTTP lấy service qua `State<HttpState>` (`src/http/mod.rs` `HttpState { app, settings, request_permits }`).
- Worker nhận `Application` qua closure (`src/bin/worker.rs`).

Không có generic hay trait injection. Thay implementation chỉ bằng cách sửa code.

## 6. Dependency Inversion Principle

| Câu hỏi | Trả lời |
| --- | --- |
| Domain có phụ thuộc framework không? | **Có** với SeaORM (entity là `DeriveEntityModel`, ActiveEnum). **Không** với Axum. |
| Application có phụ thuộc database implementation không? | **Có.** Service gọi `TransactionTrait::begin`, `ActiveModelTrait::insert`, `EntityTrait::find` (ví dụ `posts/service.rs:92`). |
| Infrastructure triển khai trait nào? | Không có repository trait. Repository là free function nhận `&DatabaseTransaction` hoặc `&impl ConnectionTrait` (ví dụ `identity/repository/accounts.rs:26` `lock_account`). |
| Có vi phạm DIP không? | Theo định nghĩa chặt: **có**, ở tầng persistence. Đây là quyết định có ghi chép, không phải lỗi vô tình. Nó chỉ thành rủi ro nếu dự án cần đổi storage hoặc cần unit test không có DB. |

## 7. Sai lệch so với quy ước của chính repository

`AGENTS.md`: "repositories own queries". Bằng chứng cho thấy quy tắc này chỉ được tuân thủ một phần. 16 file service hoặc maintenance gọi SeaORM query trực tiếp, ngoài `repository.rs`:

`posts/service.rs`, `posts/external.rs`, `posts/search.rs`, `identity/maintenance.rs`, `files/maintenance.rs`, `files/service.rs`, `profiles/service.rs`, `profiles/search.rs`, `notifications/{comment_notifications,preferences,maintenance,devices,push,inbox}.rs`, `api_access/{admission,management}.rs`.

Ví dụ: `crates/application/src/posts/service.rs:92` `row.into_active_model().insert(&transaction)`.

Mức độ: LOW. Xem [12-technical-debt-and-risks.md](12-technical-debt-and-risks.md).
