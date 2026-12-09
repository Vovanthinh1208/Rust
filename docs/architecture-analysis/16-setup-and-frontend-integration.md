# 16 — Cài đặt backend và kết nối với frontend

Tài liệu này dành cho người dựng backend trên máy local và người viết frontend (web SPA, SSR hoặc app mobile). Nó trả lời ba câu hỏi:

1. Chạy backend trên máy như thế nào?
2. Cấu hình gì để frontend gọi được API?
3. Frontend phải gọi API theo quy tắc nào: cookie, CSRF, lỗi, phân trang, upload file, đăng nhập OIDC?

Nguồn: `docs/development.md`, `docs/api.md`, `docs/runtime.md`, `.envs/.example/local/app.env`, `src/http/`. Mọi tên header, cookie và field trong tài liệu lấy từ code.

> Tài liệu này chưa được thử với một frontend thật. Các bước cài đặt và hợp đồng API lấy từ code và test hiện có. Mục 6.4 (OIDC qua trang frontend) là khuyến nghị; thử với nhà cung cấp thật trước khi dùng.

---

## 1. Bức tranh kết nối

```
 Trình duyệt ──► Frontend (http://localhost:5173)
                   │  fetch('/api/v1/...', { credentials: 'include' })
                   │  dev proxy chuyển /api và /openapi.json
                   ▼
                 API  (http://127.0.0.1:8080)  ──► PostgreSQL (Docker, cổng 54329)
                   │                           ──► Meilisearch / SeaweedFS (tùy chọn)
                   │  ghi job vào PostgreSQL
                   ▼
                 Worker ──► SMTP Mailpit (Docker; xem mail tại http://localhost:8029)
                        ──► FCM (tùy chọn)

 Upload/download file: trình duyệt gọi thẳng S3 bằng URL presigned (API không chuyển byte file).
```

Nguyên tắc quan trọng nhất: **frontend và API nên chạy trên cùng một origin**. Ở local, dev server của frontend proxy `/api` sang API. Ở production, gateway (APISIX) chuyển `/api` sang API. Khi đó:

- cookie session hoạt động mà không cần cấu hình cross-site;
- URL callback OIDC có dạng `https://app.example.com/api/v1/auth/oidc/<provider>/callback`, giống ví dụ trong `docs/runtime.md`.

---

## 2. Cài đặt backend trên máy local

### 2.1 Yêu cầu

| Công cụ | Phiên bản | Ghi chú |
| --- | --- | --- |
| Rust | 1.98.1 | `rust-toolchain.toml` tự chọn đúng bản khi dùng rustup. |
| just | 1.52 trở lên | Chạy các lệnh trong `justfile`. |
| Docker + Docker Compose | — | Chạy PostgreSQL, Mailpit, SeaweedFS, Meilisearch. |

> Nếu dùng Colima trên macOS: Docker VM chỉ thấy thư mục trong `/Users`. Đặt repository trong thư mục home. Nếu repository nằm ngoài home (ví dụ `/tmp`), file cấu hình mount vào container sẽ rỗng, và SeaweedFS sẽ dừng với mã 255.

### 2.2 Các bước

Chạy từ thư mục gốc của repository:

```bash
# 1. Tạo file cấu hình local với secret ngẫu nhiên.
#    Lệnh tạo .envs/.local/app.env. Lệnh thất bại nếu file đã có.
just init

# 2. Khởi động hạ tầng.
just infra-up            # PostgreSQL + Mailpit
# hoặc, nếu cần file và tìm kiếm:
just infra-up-files      # + SeaweedFS (S3) + Meilisearch

# 3. Tạo schema database.
just migrate

# 4. (Chỉ khi dùng infra-up-files) Bật S3 và Meilisearch trong .envs/.local/app.env
#    (bỏ comment các dòng S3_* và MEILISEARCH_*), rồi tạo bucket và index:
just manage initialize-integrations

# 5. Chạy các process, mỗi process một terminal.
just api                 # HTTP API
just worker              # gửi mail, đồng bộ search, gửi push
just maintenance         # (tùy chọn) dọn dữ liệu định kỳ
```

Phải chạy `just worker`. Không có worker thì mail xác minh không được gửi, và người dùng mới không đăng nhập được.

### 2.3 Kiểm tra

| Kiểm tra | Lệnh / địa chỉ | Kết quả đúng |
| --- | --- | --- |
| API sống | `curl -i http://127.0.0.1:8080/health/live` | `204` |
| API sẵn sàng (có DB) | `curl -i http://127.0.0.1:8080/health/ready` | `204`; `503` khi chưa sẵn sàng hoặc đang tắt |
| Tài liệu API | `http://127.0.0.1:8080/openapi.json` | JSON OpenAPI |
| Hộp thư local | `http://localhost:8029` | Giao diện Mailpit |

Cổng `8080` là cổng sau khi sửa cấu hình ở mục 3. Mặc định, API nghe ở `127.0.0.1:3000`.

---

## 3. Cấu hình để frontend kết nối

### 3.1 Sửa `.envs/.local/app.env`

Cấu hình mặc định cho API dùng cổng `3000`. Phần lớn dev server frontend cũng dùng `3000` (Next.js) hoặc `5173` (Vite). Đổi API sang cổng khác và khai báo origin của frontend:

```dotenv
# API nghe ở cổng riêng.
BIND_ADDRESS=127.0.0.1:8080

# URL gốc của FRONTEND. Mail tạo link từ URL này:
#   <PUBLIC_URL>verify-email#token=...
#   <PUBLIC_URL>reset-password#token=...
PUBLIC_URL=http://localhost:5173/

# Origin chính xác của frontend (scheme + host + port, không có path).
# Nhiều origin: phân cách bằng dấu phẩy.
ALLOWED_ORIGINS=http://localhost:5173
```

Khởi động lại `just api` và `just worker` sau khi sửa.

| Biến | Ý nghĩa với frontend |
| --- | --- |
| `PUBLIC_URL` | Gốc của link trong mail. Frontend **phải có** hai trang `/verify-email` và `/reset-password`. |
| `ALLOWED_ORIGINS` | Danh sách origin được phép: CORS có credential, và kiểm tra CSRF. Phải khớp chính xác `window.location.origin`. |
| `APP_ENV` | `development`: cookie tên `session`, không có cờ `Secure`. `production`: cookie `__Host-session`, có `Secure`, bắt buộc HTTPS. |
| `OIDC_PROVIDERS` | Danh sách nhà cung cấp đăng nhập ngoài (Google…). `[]` = tắt. |
| `TURNSTILE_SECRET_KEY` | Có giá trị = bật Cloudflare Turnstile cho đăng ký, đăng nhập, gửi lại mail, quên mật khẩu. |
| `S3_PUBLIC_ENDPOINT` | Origin S3 mà trình duyệt thấy, nếu khác `S3_ENDPOINT`. |

### 3.2 Dev proxy của frontend

**Vite** (`vite.config.ts`):

```ts
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8080' },
      '/openapi.json': { target: 'http://127.0.0.1:8080' },
    },
  },
});
```

**Next.js** (`next.config.js`):

```js
module.exports = {
  async rewrites() {
    return [{ source: '/api/:path*', destination: 'http://127.0.0.1:8080/api/:path*' }];
  },
};
```

Không xóa hoặc sửa header `Origin` trong proxy. API dùng header này để chống CSRF.

Không dùng proxy cũng được: gọi thẳng `http://127.0.0.1:8080` từ `http://localhost:5173`. API đã bật CORS có credential cho các origin trong `ALLOWED_ORIGINS`. Proxy vẫn được khuyến nghị vì nó giống production (cùng origin).

---

## 4. Quy tắc chung khi gọi API

### 4.1 Request

| Quy tắc | Chi tiết |
| --- | --- |
| Gốc URL | `/api/v1/...` |
| Credential | Web dùng cookie: luôn đặt `credentials: 'include'` (hoặc `'same-origin'` khi cùng origin). |
| Body | JSON, `Content-Type: application/json`, tối đa 16 KiB. Field lạ bị từ chối (`400 invalid_input`). |
| CSRF | Request ghi (POST/PUT/DELETE) có cookie phải mang header `Origin` nằm trong `ALLOWED_ORIGINS`. Trình duyệt tự gửi header này với `fetch`. Sai origin: `403 csrf_rejected`. |
| Không đặt credential trong query string | Token chỉ đi qua cookie hoặc header `Authorization`. |
| Không trộn cookie và Bearer | Gửi cả hai thì API từ chối. |

Một client tối thiểu:

```ts
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  if (response.status === 204) return undefined as T;
  const body = await response.json();
  if (!response.ok) {
    // body = { error: { code, message }, request_id }
    throw new ApiError(response.status, body.error.code, body.error.message, body.request_id,
                       response.headers.get('Retry-After'));
  }
  return body as T;
}
```

### 4.2 Lỗi

Mọi lỗi có cùng dạng:

```json
{"error":{"code":"unauthenticated","message":"Authentication is required."},"request_id":"019..."}
```

Dựa vào `error.code` để xử lý, không dựa vào `message`. Khi báo lỗi cho backend, gửi kèm `request_id` (cũng có trong header `X-Request-Id`).

| Status | `code` thường gặp | Frontend nên làm gì |
| --- | --- | --- |
| 400 | `invalid_input` | Báo dữ liệu nhập không hợp lệ. API không trả chi tiết từng field; frontend tự kiểm tra trước (ví dụ mật khẩu ≥ 15 ký tự). |
| 401 | `unauthenticated` | Chuyển tới trang đăng nhập. |
| 403 | `forbidden`, `csrf_rejected`, `human_verification_failed` | Không có quyền; origin sai; Turnstile thất bại (làm lại widget). |
| 404 | `not_found` | Tài nguyên không có, **hoặc** người dùng không có quyền xem (API cố ý không phân biệt). |
| 409 | `conflict`, `file_quota_exceeded` | Dữ liệu đã đổi (sai `expected_version`): tải lại rồi thử lại. |
| 413 | `file_too_large` hoặc body quá lớn | Báo file/body quá lớn. |
| 429 | `rate_limited` | Đọc header `Retry-After` (giây), chờ rồi thử lại. |
| 503 | `unavailable`, `integration_unavailable`, `provider_unavailable`, `human_verification_unavailable`, `maintenance` | Dịch vụ tạm lỗi hoặc tính năng chưa cấu hình. Với `maintenance`, chờ theo `Retry-After`. |

Header frontend đọc được (CORS expose): `X-Request-Id`, `Retry-After`, `Content-Range`, `Accept-Ranges`, `Content-Disposition`, `ETag`.

### 4.3 Phân trang

Danh sách thường:

```
GET /api/v1/organizations?limit=25&cursor=<next_cursor>
→ { "items": [...], "next_cursor": "..." | null }
```

- `limit` 1–100, mặc định 25.
- `cursor` là chuỗi mờ. Lấy nguyên giá trị `next_cursor` của trang trước; không tự tạo hay sửa.
- `next_cursor = null` nghĩa là hết dữ liệu.

Tìm kiếm (posts, users):

```
GET /api/v1/organizations/{id}/posts/search?q=...&page=1&per_page=20
→ { items, total_in_window, search_window_limit, has_next_page }
```

Tổng chỉ tính trong cửa sổ tối đa 1.000 kết quả. Hiển thị "nhiều hơn N" thay vì một tổng tuyệt đối.

### 4.4 Cập nhật có version

Sửa organization, post, profile và xóa comment cần `expected_version`. Lấy `version` từ lần đọc gần nhất và gửi lại. Bài viết hoặc profile mới dùng version `0`. Nếu nhận `409 conflict`: tải lại dữ liệu, cho người dùng xem thay đổi, rồi gửi lại.

---

## 5. Đăng ký và đăng nhập bằng mật khẩu (web)

### 5.1 Đăng ký và xác minh email

```
1. POST /api/v1/auth/signup
   { "email": "...", "password": "...(≥ 15 ký tự)", "human_verification_token": "...?" }
   → tài khoản chưa xác minh; worker gửi mail.

2. Người dùng mở mail (local: Mailpit http://localhost:8029) và bấm link:
   <PUBLIC_URL>verify-email#token=<token>

3. Trang /verify-email của frontend đọc token từ phần hash (#token=...):
   const token = new URLSearchParams(location.hash.slice(1)).get('token');
   POST /api/v1/auth/verification/confirm   { "token": token }

4. Gửi lại mail: POST /api/v1/auth/verification   { "email": "..." }
```

Token nằm trong phần `#` của URL. Trình duyệt không gửi phần này tới server, nên token không vào log của server.

Tài khoản chưa xác minh **không đăng nhập được**.

### 5.2 Đăng nhập

```
POST /api/v1/auth/login
{ "email": "...", "password": "...", "human_verification_token": "...?" }
```

Hai kết quả có thể có (field `status`):

```json
{ "status": "authenticated", "session_id": "…", "expires_at": "…" }
```

API đặt cookie `session` (HttpOnly). JavaScript không đọc được cookie này; đó là chủ ý. Lưu `session_id` nếu cần đăng xuất session hiện tại.

```json
{ "status": "mfa_required", "challenge": "…" }
```

Người dùng đã bật TOTP. Hiện ô nhập mã, rồi gọi:

```
POST /api/v1/auth/mfa
{ "challenge": "…", "proof": { "kind": "totp", "code": "123456" } }
// hoặc { "kind": "recovery_code", "code": "…" }
```

### 5.3 Kiểm tra trạng thái đăng nhập và đăng xuất

| Việc | API |
| --- | --- |
| Đã đăng nhập chưa? | `GET /api/v1/account` → `200` (thông tin account) hoặc `401`. |
| Đăng xuất | `DELETE /api/v1/sessions/{session_id}` với `session_id` hiện tại. API xóa cookie. |
| Đăng xuất mọi thiết bị | `DELETE /api/v1/sessions` |
| Đổi token định kỳ | `POST /api/v1/sessions/current/rotate` |

### 5.4 Quên mật khẩu

```
1. POST /api/v1/auth/password/reset   { "email": "..." }   → 202
2. Link trong mail: <PUBLIC_URL>reset-password#token=<token>
3. Trang /reset-password: POST /api/v1/auth/password/reset/confirm
   { "token": token, "new_password": "..." }
```

### 5.5 Cloudflare Turnstile (khi backend bật)

Khi `TURNSTILE_SECRET_KEY` có giá trị, bốn request sau cần `human_verification_token` lấy từ widget Turnstile:

| Request | `action` của widget |
| --- | --- |
| Đăng ký | `signup` |
| Đăng nhập | `login` |
| Gửi lại mail xác minh | `email_verification` |
| Quên mật khẩu | `password_reset` |

Frontend chỉ giữ **sitekey**. Secret key chỉ nằm ở backend. Khi backend tắt Turnstile, field này được bỏ qua.

---

## 6. Đăng nhập bằng nhà cung cấp ngoài (OIDC)

### 6.1 Cấu hình backend

Thêm vào `.envs/.local/app.env` (một dòng, trong dấu nháy đơn):

```dotenv
OIDC_PROVIDERS='[{"name":"google","issuer":"https://accounts.google.com","client_id":"…","client_secret":"…","redirect_url":"http://localhost:5173/api/v1/auth/oidc/google/callback"}]'
```

Khai báo cùng `redirect_url` đó trong console của nhà cung cấp.

### 6.2 Luồng trên web

```
1. POST /api/v1/auth/oidc/google            (fetch, credentials: 'include')
   → { "authorization_url": "https://accounts.google.com/…" }
   API đặt cookie ràng buộc `oidc` (sống 5 phút).

2. window.location.href = authorization_url

3. Nhà cung cấp chuyển trình duyệt về redirect_url kèm ?code=…&state=…

4. GET /api/v1/auth/oidc/google/callback?code=…&state=…
   → 200 { "status": "authenticated" | "mfa_required", … }  (đăng nhập)
   → 204                                                      (liên kết tài khoản)
```

### 6.3 Điều frontend cần biết

- Endpoint callback trả **JSON**, không redirect về trang nào. Nếu `redirect_url` trỏ thẳng vào API, trình duyệt sẽ hiển thị JSON đó.
- Cookie `oidc` chỉ được gửi khi bước 1 và bước 4 cùng origin. Vì vậy, chạy frontend và API cùng origin (mục 1).
- Luồng bị gián đoạn: bắt đầu lại từ bước 1, không gửi lại `code` cũ.

### 6.4 Cách làm khuyến nghị: trang callback của frontend

Chưa thử với nhà cung cấp thật.

1. Đặt `redirect_url` là một trang của frontend, ví dụ `http://localhost:5173/auth/callback/google`.
2. Trang đó chuyển nguyên query string sang API:

```ts
const provider = 'google';
const result = await api(`/auth/oidc/${provider}/callback${location.search}`);
// result.status === 'authenticated'  → vào ứng dụng
// result.status === 'mfa_required'   → hiện ô nhập TOTP, gọi /auth/mfa
```

Cách này chạy được vì API đổi `code` bằng `redirect_url` đã cấu hình, và cookie `oidc` đi kèm khi cùng origin.

### 6.5 Liên kết thêm nhà cung cấp cho tài khoản đang đăng nhập

```
POST   /api/v1/account/identities/providers/{provider}   → authorization_url (luồng như 6.2, callback trả 204)
GET    /api/v1/account/identities                        → danh sách liên kết
DELETE /api/v1/account/identities/{identity_id}          → gỡ (không gỡ được phương thức đăng nhập cuối cùng)
```

---

## 7. App mobile (native)

App native dùng **Bearer token** thay cho cookie.

```
POST /api/v1/auth/login        { "email", "password", "transport": "bearer" }
POST /api/v1/auth/mfa          { "challenge", "proof", "transport": "bearer" }
→ { "status": "authenticated", "session_id", "expires_at", "token": "…" }

Mọi request sau:   Authorization: Bearer <token>
```

- `token` là chuỗi mờ, không phải JWT. Lưu trong secure storage (Keychain/Keystore).
- Request không có header `Origin` và không có cookie thì không bị kiểm tra CSRF.

Đăng nhập OIDC bằng SDK của nhà cung cấp (Google, Apple):

```
1. POST /api/v1/auth/oidc/{provider}/native            → { flow, nonce }
2. Đưa nonce vào SDK; SDK trả id_token.
3. POST /api/v1/auth/oidc/{provider}/native/complete   { flow, id_token }
   → luôn trả bearer token hoặc yêu cầu MFA; không đặt cookie.
```

Backend phải khai báo client ID của app trong `native_client_ids` của nhà cung cấp.

Push notification: `POST /api/v1/account/push-devices` đăng ký FCM token của thiết bị (tối đa 20 thiết bị mỗi tài khoản). Backend chưa cấu hình FCM thì trả `503 integration_unavailable`.

---

## 8. Upload và download file

Byte của file đi thẳng giữa trình duyệt và S3. API chỉ cấp URL và kiểm tra kết quả.

Cần `just infra-up-files`, cấu hình `S3_*`, rồi `just manage initialize-integrations`. Lệnh này cũng cấu hình CORS của bucket theo `ALLOWED_ORIGINS`.

```
1. Đặt chỗ:
   POST /api/v1/organizations/{org}/files
   { "filename": "report.pdf", "media_type": "application/pdf", "byte_size": file.size }
   → { id, state: "uploading", … }

2. Xin URL upload:
   POST /api/v1/organizations/{org}/files/{file_id}/upload-url
   → { url, method: "PUT", headers: [{name, value}], expires_at }

3. Upload thẳng lên S3:
   await fetch(url, {
     method: 'PUT',
     headers: Object.fromEntries(headers.map(h => [h.name, h.value])),
     body: file,              // File/Blob: trình duyệt tự đặt Content-Length
   });
   KHÔNG gửi cookie hay Authorization tới S3 (không dùng credentials: 'include').

4. Xác nhận:
   POST /api/v1/organizations/{org}/files/{file_id}/complete-upload
   → file ở trạng thái "ready"

5. Tải xuống:
   POST /api/v1/organizations/{org}/files/{file_id}/download-url   { "method": "GET" }
   → { url, … }   mở url hoặc fetch(url)
```

| Lưu ý | Lý do |
| --- | --- |
| Gửi `headers` đúng nguyên văn | Chữ ký S3 gắn với các header đó. |
| Không log, không lưu `url` | URL presigned là quyền truy cập tạm thời. |
| URL upload sống 5 phút, download 1 phút (mặc định) | Xin URL ngay trước khi dùng. |
| `byte_size` phải bằng kích thước thật | S3 từ chối nếu khác. |

Gắn file vào bài viết: dùng `file_id` ở trạng thái `ready` khi tạo hoặc sửa post.

---

## 9. Sinh kiểu TypeScript từ OpenAPI

Backend sinh OpenAPI từ chính contract trong code. `just check` chặn khi file lệch với code, nên file luôn khớp với API.

```bash
# Lấy từ API đang chạy:
npx openapi-typescript http://127.0.0.1:8080/openapi.json -o src/api/schema.d.ts
# hoặc từ file đã commit trong repository backend:
npx openapi-typescript docs/openapi.json -o src/api/schema.d.ts
```

Sinh lại kiểu mỗi khi backend đổi API.

---

## 10. Production

| Hạng mục | Yêu cầu |
| --- | --- |
| Origin | Frontend và API cùng domain (`https://app.example.com`, gateway chuyển `/api` sang API). |
| HTTPS | Bắt buộc. `APP_ENV=production` tạo cookie `__Host-session`, `Secure`, `Path=/`. |
| `PUBLIC_URL` | URL HTTPS của frontend. |
| `ALLOWED_ORIGINS` | Đúng origin production, không có dấu `/` cuối, không có path. |
| OIDC | `redirect_url` dùng HTTPS. |
| S3 | URL presigned dùng HTTPS. Đặt `S3_PUBLIC_ENDPOINT` nếu trình duyệt dùng domain khác với API. |
| Frontend SSR (Next.js server gọi API) | Chuyển tiếp cookie và header `Origin` của người dùng. Để giữ IP thật cho rate limit: gửi `X-Real-Client-IP` cùng `X-Internal-Secret` = `INTERNAL_PROXY_SECRET` (≥ 32 ký tự, cấu hình giống nhau ở API và server SSR). |
| Bảo trì | Gateway trả `503 maintenance` + `Retry-After: 30`. Frontend hiện thông báo và thử lại. |

---

## 11. Xử lý sự cố

| Hiện tượng | Nguyên nhân thường gặp | Cách sửa |
| --- | --- | --- |
| `403 csrf_rejected` | Origin của frontend không nằm trong `ALLOWED_ORIGINS`, hoặc proxy xóa header `Origin`. | Thêm đúng origin (`http://localhost:5173`, không có `/`). Kiểm tra proxy. |
| Lỗi CORS trong console | Gọi thẳng API từ origin chưa khai báo. | Thêm origin vào `ALLOWED_ORIGINS`, hoặc dùng dev proxy. |
| Đăng nhập xong nhưng `GET /account` trả `401` | Thiếu `credentials: 'include'`, hoặc cookie bị chặn vì khác site. | Thêm `credentials`; chạy cùng origin qua proxy. |
| Đăng ký xong không nhận được mail | Worker không chạy. | Chạy `just worker`; xem mail ở `http://localhost:8029`. |
| Đăng nhập trả `401` dù đúng mật khẩu | Tài khoản chưa xác minh email. | Mở link xác minh trong mail. |
| Link trong mail trỏ sai trang | `PUBLIC_URL` sai. | Đặt `PUBLIC_URL` = URL frontend, có `/` ở cuối. |
| `503 integration_unavailable` khi search hoặc upload | Chưa cấu hình S3/Meilisearch, hoặc dịch vụ đang lỗi. | Bật `infra-up-files`, cấu hình `S3_*` / `MEILISEARCH_*`, chạy `initialize-integrations`. |
| Upload lên S3 bị lỗi CORS | Bucket chưa có CORS cho origin của frontend. | Chạy lại `just manage initialize-integrations` sau khi sửa `ALLOWED_ORIGINS`. |
| Upload lên S3 trả `403` | Sửa hoặc thiếu header ký; URL hết hạn; sai `byte_size`. | Gửi nguyên `headers`; xin URL mới; dùng `file.size`. |
| Callback OIDC hiện JSON trên màn hình | `redirect_url` trỏ thẳng vào API. | Dùng trang callback của frontend (mục 6.4). |
| `409 conflict` khi lưu | `expected_version` cũ. | Tải lại dữ liệu rồi lưu lại. |
| `429 rate_limited` khi đăng nhập | Thử quá nhiều lần. | Chờ theo `Retry-After`. |
| SeaweedFS dừng với mã 255 khi khởi động | Repository nằm ngoài thư mục Colima chia sẻ (macOS). | Đặt repository trong `/Users/...`. |
