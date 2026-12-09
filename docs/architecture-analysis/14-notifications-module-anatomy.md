# Giải phẫu một module backend: `notifications`

Tài liệu này dùng module `notifications` làm ví dụ mẫu. Nó giải thích từng file trong một feature module có vai trò gì, dữ liệu đi qua các tầng ra sao, và vì sao code được chia như vậy. Các module `posts`, `files`, `profiles`, `api_access` dùng cùng khuôn này.

Nguồn: [docs/architecture.md](../architecture.md), `crates/application/src/notifications/`, `src/http/v1/notifications/`.

## 1. Hai tầng của một feature

Mỗi feature có hai thư mục, thuộc hai crate khác nhau:

```
src/http/v1/notifications/               Tầng HTTP (crate gốc, có Axum)
  │  - Nhận request, trích xuất session, parse JSON.
  │  - Gọi một method của NotificationService.
  │  - Chuyển kết quả thành JSON, chuyển lỗi thành ApiError.
  │  - Chỉ thấy những gì mod.rs của application export.
  ▼
crates/application/src/notifications/    Tầng nghiệp vụ (crate application, KHÔNG có Axum)
     - Luật nghiệp vụ, phân quyền, transaction, thứ tự lock.
     - Truy vấn database qua SeaORM.
     - Được dùng chung bởi API, worker và maintenance.
```

Quy tắc phụ thuộc chỉ đi **một chiều**: HTTP → application. Crate `application` không biết HTTP tồn tại. Vì vậy, worker và lệnh maintenance gọi lại đúng các service mà API dùng.

## 2. Tầng nghiệp vụ: `crates/application/src/notifications/`

```
notifications/
├── mod.rs                    Cửa ngõ của module: khai báo và export
├── service.rs                Struct NotificationService và hàm khởi tạo
│
├── inbox.rs                  Use case: hộp thư thông báo
├── preferences.rs            Use case: tùy chọn thông báo
├── devices.rs                Use case: thiết bị nhận push
├── comment_notifications.rs  Use case: tạo thông báo khi có comment mới
├── push.rs                   Use case: job worker gửi một push
├── maintenance.rs            Use case: dọn dữ liệu cũ định kỳ
│
├── repository.rs             Truy vấn database (không có luật nghiệp vụ)
├── entities/                 Model SeaORM, ánh xạ 1-1 với bảng
│   ├── notification.rs
│   ├── notification_preference.rs
│   ├── push_device.rs
│   └── push_delivery.rs
│
├── types.rs                  Kiểu dữ liệu trả ra ngoài module
├── platform.rs               Enum PushPlatform
├── delivery_state.rs         Enum PushDeliveryState
├── validation.rs             Kiểm tra input
└── fcm.rs                    Client gọi Firebase Cloud Messaging
```

### 2.1 Cửa ngõ và lắp ráp

| File | Vai trò | Ghi chú |
| --- | --- | --- |
| `mod.rs` | Khai báo submodule. Quyết định cái gì là `pub`. | Chỉ khai báo và re-export, không chứa logic. `repository`, `inbox`, `devices`… là private. Bên ngoài chỉ thấy `NotificationService`, `types`, các enum, `entities`, `fcm`, `validation` và `FCM_DELIVERY_JOB`. |
| `service.rs` | Định nghĩa `NotificationService` và `new()`. | Struct giữ `identity: IdentityService` (để truy cập database, settings, khóa account) và `fcm: Option<Arc<FcmClient>>`. `fcm` là `None` khi không cấu hình FCM. Khi đó tính năng push bị tắt. |

`NotificationService` là **một** struct, nhưng các method của nó nằm rải trong nhiều file. Mỗi file có một khối `impl NotificationService { ... }` riêng. Rust cho phép làm vậy. Nhờ đó, mỗi file chỉ chứa một nhóm use case.

### 2.2 Use case (luật nghiệp vụ)

| File | Method public | Việc làm |
| --- | --- | --- |
| `inbox.rs` | `list_notifications`, `get_notification`, `unread_count`, `mark_read`, `mark_read_batch` | Đọc và đánh dấu đã đọc thông báo của người dùng hiện tại. Phân trang theo cursor. Mỗi lần đánh dấu hàng loạt tối đa 1000 bản ghi. |
| `preferences.rs` | `get_preferences`, `save_preferences` | Đọc và lưu hai cờ: `post_comments` và `push_enabled`. |
| `devices.rs` | `register_device`, `list_devices`, `remove_device` | Đăng ký token push của thiết bị. Token được kiểm tra, hash để tìm kiếm, mã hóa để lưu. Thiết bị gắn với session, hết hạn sau 30 ngày. Tối đa 20 thiết bị mỗi account. Trả lỗi `IntegrationUnavailable` nếu FCM tắt. |
| `comment_notifications.rs` | `notify_comment_in_transaction` (`pub(crate)`) | Được module `posts` gọi **bên trong transaction tạo comment**. Bỏ qua nếu người comment là tác giả post, tác giả không còn là thành viên, hoặc tác giả tắt `post_comments`. Nếu bật push, nó tạo bản ghi `push_delivery` và đưa job vào hàng đợi trong cùng transaction. |
| `push.rs` | `execute_job`, hằng `FCM_DELIVERY_JOB = "notifications.fcm"` | Worker gọi hàm này cho mỗi job. Nó đọc delivery, giải mã token, gọi FCM, rồi ghi trạng thái `sent` hoặc `skipped`. Lỗi trả về `HandlerFailure` kèm cờ `retryable`. |
| `maintenance.rs` | `cleanup(retention_days)` | Xóa thông báo quá hạn lưu, theo lô 1000 bản ghi. Process maintenance gọi hàm này. |

Các use case **sở hữu transaction**. Chúng mở transaction, khóa account qua `IdentityService`, kiểm tra quyền, rồi mới gọi repository.

### 2.3 Truy cập dữ liệu

| File | Vai trò | Ghi chú |
| --- | --- | --- |
| `repository.rs` | Các hàm truy vấn SeaORM: đọc, ghi, khóa hàng. | Là hàm tự do, không phải trait. Mọi hàm nhận transaction của bên gọi. Không mở transaction, không kiểm tra quyền. Ví dụ: hàm `visible(recipient_id)` lọc thông báo mà người nhận được phép thấy. |
| `entities/*.rs` | Struct `Model` của SeaORM cho từng bảng: `notifications`, `notification_preferences`, `push_devices`, `push_deliveries`. | Đây là **hình dạng của database**. Ví dụ `push_device::Model` có `token_hash`, `encrypted_token`, `session_id`. Các cột này không được lộ ra API. |

### 2.4 Kiểu dữ liệu và kiểm tra

| File | Vai trò | Ghi chú |
| --- | --- | --- |
| `types.rs` | Kiểu output của module: `NotificationSummary`, `NotificationPreferences`, `PushDeviceSummary`. | Đây là **hình dạng của nghiệp vụ**: thứ mà service hứa trả ra. Mỗi kiểu có `impl From<entity::Model>` để chuyển từ hàng database. `NotificationPreferences::default()` cho giá trị mặc định: bật `post_comments`, tắt `push_enabled`. |
| `platform.rs` | Enum `PushPlatform`: `android`, `ios`, `web`. | Dùng `DeriveActiveEnum` để lưu thành chuỗi trong database. Dùng `serde` để đọc/ghi JSON. Giá trị lạ bị từ chối. |
| `delivery_state.rs` | Enum `PushDeliveryState`: `pending`, `sent`, `skipped`. | Trạng thái của một lần gửi push. |
| `validation.rs` | `device_token(value)` | Token phải dài 20–4096 byte và chỉ chứa ký tự ASCII nhìn thấy được. |
| `fcm.rs` | `FcmSettings`, `FcmClient` | Gọi HTTP tới Firebase. Phân biệt lỗi payload, token không hợp lệ và lỗi cần thử lại (`Retry-After`). |

## 3. Tầng HTTP: `src/http/v1/notifications/`

```
src/http/v1/notifications/
├── mod.rs                 Khai báo submodule
├── routes.rs              Ghép URL + method HTTP → handler
├── contracts.rs           DTO dùng chung (output JSON + OpenAPI schema)
├── list_notifications.rs  GET    /notifications
├── unread_count.rs        GET    /notifications/unread-count
├── mark_read_batch.rs     POST   /notifications/read-batch
├── get_notification.rs    GET    /notifications/{notification_id}
├── mark_read.rs           PUT    /notifications/{notification_id}/read
├── get_preferences.rs     GET    /account/notification-preferences
├── save_preferences.rs    PUT    /account/notification-preferences
├── list_devices.rs        GET    /account/push-devices
├── register_device.rs     POST   /account/push-devices
└── remove_device.rs       DELETE /account/push-devices/{device_id}
```

Quy tắc:

- **Một thao tác = một file.** File chứa handler và các DTO chỉ thao tác đó dùng. Ví dụ `save_preferences.rs` chứa `NotificationPreferencesInput`.
- **DTO dùng chung nằm trong `contracts.rs`.** Ví dụ `NotificationOutput`, `NotificationPreferencesOutput`, `PushDeviceOutput`.
- **`routes.rs` chỉ ghép URL.** Không có logic.
- **Handler mỏng.** Handler trích xuất session và input, gọi một method service, rồi chuyển kết quả. Handler không kiểm tra quyền và không truy vấn database.
- Thư mục có phiên bản (`v1`). Service thì không. Nếu sau này có `v2`, nó dùng lại cùng service.

## 4. Ba hình dạng dữ liệu

Cùng một thông báo có ba hình dạng, mỗi hình dạng thuộc một tầng:

| Hình dạng | Ví dụ | File | Thay đổi khi |
| --- | --- | --- | --- |
| Database | `entities::notification::Model` | `entities/notification.rs` | Schema thay đổi (migration) |
| Nghiệp vụ | `NotificationSummary` | `types.rs` | Use case cần dữ liệu khác |
| API công khai | `NotificationOutput` | `src/http/v1/notifications/contracts.rs` | Hợp đồng HTTP thay đổi |

Mỗi lần chuyển giữa hai tầng là một `impl From<...>` tường minh:

```
PostgreSQL row
  → notification::Model       repository.rs đọc ra
  → NotificationSummary       types.rs: impl From<notification::Model>
  → NotificationOutput        contracts.rs: impl From<NotificationSummary>
  → JSON
```

Chiều ghi đi ngược lại: `NotificationPreferencesInput` → `NotificationPreferences` (trong `save_preferences.rs`) → repository ghi xuống bảng.

Vì sao cần ba hình dạng:

1. **Che cột nhạy cảm.** `push_device::Model` có `encrypted_token` và `token_hash`. `PushDeviceSummary` chỉ có `id`, `platform`, `created_at`, `expires_at`.
2. **Cô lập thay đổi.** Đổi một cột chỉ làm sửa một `From`. Handler và JSON giữ nguyên.
3. **Tầng HTTP không phụ thuộc SeaORM.** Tầng HTTP không dùng entity, nên không bị ràng buộc vào schema.

## 5. Ví dụ luồng xử lý

### 5.1 Đọc danh sách thông báo (API)

```
GET /api/v1/notifications?limit=20
  → routes.rs                     chọn list_notifications::list_notifications
  → handler                       lấy AuthenticatedSession, limit, cursor
  → NotificationService::list_notifications      (inbox.rs)
      → repository::visible(...) + phân trang     (repository.rs)
      → Vec<notification::Model> → Page<NotificationSummary>   (types.rs)
  → Page<NotificationOutput>      (contracts.rs)
  → 200 JSON
```

### 5.2 Comment mới tạo ra push (API → worker)

```
POST comment (module posts)
  → posts/comments.rs mở transaction, ghi comment
  → NotificationService::notify_comment_in_transaction   (comment_notifications.rs)
      → kiểm tra: khác tác giả? còn là thành viên? bật post_comments?
      → ghi bản ghi notification
      → nếu bật push và có FCM: khóa thiết bị còn hạn (tối đa 20)
          → ghi push_delivery (pending) + jobs::enqueue("notifications.fcm")
  → commit: comment, notification và job cùng thành công hoặc cùng thất bại

Process worker
  → src/job_handler.rs: kind == FCM_DELIVERY_JOB
  → NotificationService::execute_job       (push.rs)
      → đọc delivery, giải mã token, gọi FcmClient   (fcm.rs)
      → ghi trạng thái sent / skipped        (delivery_state.rs)
```

Job được ghi **trong cùng transaction** với comment. Nếu transaction rollback, không có push "ma". Nếu worker chết, job vẫn nằm trong PostgreSQL và được chạy lại.

### 5.3 Dọn dẹp định kỳ (maintenance)

```
Process maintenance → src/maintenance.rs
  → NotificationService::cleanup(retention.notification_days)   (maintenance.rs)
```

## 6. Nơi module được lắp vào ứng dụng

| File | Việc làm |
| --- | --- |
| `src/bootstrap.rs` | Tạo `NotificationService::new(identity, settings.fcm)` và đưa vào `App`. |
| `src/http/v1/` (router version) | Nest `notifications::routes()`. |
| `src/job_handler.rs` | Chuyển job `notifications.fcm` tới `execute_job`. |
| `src/maintenance.rs` | Gọi `cleanup`. |
| `crates/application/src/posts/comments.rs` | Gọi `notify_comment_in_transaction`. |

## 7. Checklist khi thêm một feature module mới

1. Tạo `crates/application/src/<feature>/` có `mod.rs`, `service.rs`, `repository.rs`, `entities/`, `types.rs`.
2. Chia use case theo nhóm vào các file riêng, mỗi file một khối `impl <Feature>Service`.
3. Repository nhận transaction của bên gọi. Service mở transaction, khóa và kiểm tra quyền.
4. Dùng enum cho các tập giá trị đóng, với `DeriveActiveEnum` nếu lưu vào database.
5. Chỉ export service, `types` và enum trong `mod.rs`. Giữ `repository` private.
6. Thêm migration mới trong `crates/migration/`. Chạy `just test-db`.
7. Tạo `src/http/v1/<feature>/`: một file cho mỗi thao tác, `contracts.rs`, `routes.rs`.
8. Lắp service trong `src/bootstrap.rs`. Nếu có job, đăng ký trong `src/job_handler.rs`.
9. Cập nhật OpenAPI, behavior contract trong `docs/behavior/` và test.
