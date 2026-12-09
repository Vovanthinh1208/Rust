# 09 — Hạ tầng và triển khai

Chỉ ghi nhận thành phần có thật trong repository.

## 1. Runtime trong process

| Thành phần | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Tokio runtime | IMPLEMENTED | `#[tokio::main]` trong mọi binary (`src/bin/*.rs`); feature `rt-multi-thread` |
| Axum server | IMPLEMENTED | `src/runtime.rs:6` `serve`: `axum::serve` với `into_make_service_with_connect_info::<SocketAddr>()` |
| Graceful shutdown | IMPLEMENTED | `shutdown_signal` bắt SIGTERM và Ctrl-C. API gọi `app.begin_shutdown()`: readiness trả 503, ngừng nhận request mới, chờ tối đa 30 giây (`src/runtime.rs:21`), rồi đóng pool (`Application::close`). Worker và maintenance dùng `CancellationToken` và `drain_seconds` |
| Health checks | IMPLEMENTED | `/health/live` → 204. `/health/ready` → 204 khi đang nhận request **và** `database.ping()` thành công (`src/http/mod.rs:85`; `bootstrap.rs` `is_ready`) |
| DB connection | IMPLEMENTED | `src/bootstrap.rs:41` (xem [07](07-database-architecture.md)) |
| Redis/Valkey | CONFIGURED **chỉ ở edge** | Ứng dụng không kết nối Valkey. APISIX dùng nó cho bộ đếm IP (`docs/architecture.md`) |
| Message broker | **NOT IMPLEMENTED** | Không có Kafka/NATS/RabbitMQ. Queue nằm trong PostgreSQL. Lịch sử git (`6893313`, "JetStream") thuộc code legacy, không có trong snapshot |
| Background worker | IMPLEMENTED | `src/bin/worker.rs` → `jobs::run` (mặc định concurrency 4, lease 30s, execution 120s, poll 250ms; `crates/jobs/src/runtime.rs`) |
| Scheduler | IMPLEMENTED | `src/maintenance.rs` `schedule`: đăng ký job `system.maintenance` theo bucket `schedule_key` duy nhất. Không cần cron của hệ điều hành |
| Object storage | IMPLEMENTED; CONFIGURED tùy chọn | `aws-sdk-s3`; SeaweedFS cho local (`compose/seaweedfs/s3.local.json`) |
| SMTP | IMPLEMENTED | `lettre` pool + STARTTLS (`crates/mail/src/lib.rs`); Mailpit cho local |
| External APIs | IMPLEMENTED | OIDC, Turnstile, FCM, Meilisearch qua `reqwest`/SDK |
| Logging | IMPLEMENTED | `tracing-subscriber` JSON + `EnvFilter` (`src/observability.rs:5`) |
| Tracing | IMPLEMENTED | Span `http_request` (request id, route, status, duration); span `job` (job id, attempt id, kind, request id); `#[tracing::instrument]` trên service. Gửi span tới Sentry theo `SENTRY_SAMPLE_RATE` (mặc định 0.05, `src/config.rs`). **Không có OpenTelemetry/OTLP** |
| Error tracking | CONFIGURED | Sentry (`SENTRY_DSN` tùy chọn) |
| Metrics | **NOT IMPLEMENTED** | Không có Prometheus/OTel metrics. Không có endpoint `/metrics`. HPA chỉ dựa trên CPU. `cloudflared` expose port metrics riêng của nó (`deploy/k3s/base/tunnel.yaml`) |

## 2. Container

`compose/production/app/Dockerfile`:

- Build stage `rust:1.99.1-bookworm`, `cargo build --locked --release --workspace --bins`.
- Runtime stage `debian:bookworm-slim` + `ca-certificates`, user UID 10001.
- Một image chứa `api`, `worker`, `maintenance`, `manage`, `migration`. `ENTRYPOINT ["api"]`; Kubernetes override command cho các process khác.

Quan sát: image build dùng Rust 1.99.1, còn `rust-toolchain.toml` pin 1.98.1. Vì file toolchain được `COPY` vào, rustup trong image có thể tải 1.98.1 khi build. Điều này chưa được xác minh (UNVERIFIED). Mức INFORMATIONAL.

## 3. Docker Compose

| File | Vai trò |
| --- | --- |
| `compose/compose.local.yml` | Hạ tầng local: PostgreSQL, Mailpit, SeaweedFS, Meilisearch |
| `compose/data-services/compose.yaml` | Data profile single-host: một `postgres`, `meilisearch`, `backup-scheduler` (pgBackRest), `restore`, `recovery-check` |
| `compose/verification/compose.yml` | Fixture kiểm chứng production: Caddy TLS, STARTTLS, khôi phục DB |

## 4. Kubernetes (k3s)

`deploy/k3s/base/kustomization.yaml` gồm: namespace, workloads, gateway, edge-valkey, tunnel, migration, migration-check, maintenance, network-policies, disruption-budgets. Overlay `deploy/k3s/autoscaling.yaml`.

| Workload | Replicas | Ghi chú |
| --- | --- | --- |
| `hirune-api` | 2, HPA 2–4 theo CPU 70% | Probe live/ready; `runAsNonRoot`; `readOnlyRootFilesystem`; có resource request/limit |
| `worker` | 1 | Không có HPA |
| `maintenance` | 1 | Queue riêng, credential DB riêng |
| `hirune-apisix` | Deployment | APISIX 3.19.0, plugin Lua `hirune_edge.lua` |
| Edge Valkey | Deployment | `valkey/valkey:9.1.2-alpine` |
| `hirune-cloudflared` | Deployment | Tunnel token từ Secret |
| `hirune-migration` | Job | Credential migration riêng |
| PodDisruptionBudget, NetworkPolicy | Có | `disruption-budgets.yaml`, `network-policies.yaml` |

PostgreSQL và Meilisearch **không** chạy trong k3s. Chúng chạy trong data profile Compose hoặc dịch vụ ngoài (`docs/architecture.md`).

## 5. Sơ đồ triển khai

```mermaid
flowchart TB
    internet((Internet)) --> cfedge[Cloudflare edge]
    cfedge --> tunnel
    subgraph k3s[k3s namespace]
        tunnel[cloudflared replicas]
        apisix[APISIX gateway]
        valkey[(Edge Valkey)]
        api1[api pod]
        api2[api pod]
        worker[worker pod]
        maint[maintenance pod]
        mig[migration Job]
        tunnel --> apisix
        apisix <--> valkey
        apisix --> api1
        apisix --> api2
    end
    subgraph host[Data services - Docker Compose, same or other host]
        pg[(PostgreSQL + pgBackRest)]
        meili[(Meilisearch)]
        backup[backup-scheduler]
    end
    api1 --> pg
    api2 --> pg
    worker --> pg
    maint --> pg
    mig --> pg
    backup --> offsite[(Off-host encrypted backup repo)]
    api1 --> meili
    worker --> meili
    api1 -.-> s3[(S3)]
    worker -.-> smtp[SMTP]
    worker -.-> fcm[FCM]
```

## 6. CI/CD

`.github/workflows/ci.yml`:

| Job | Nội dung |
| --- | --- |
| `metadata` | Tính version và image từ tag (`scripts/release_metadata.py`) |
| `verify` | Rust 1.98.1: `just check`, `test-db`, `test-job-load` (lưu report), `test-api`, `test-process`, `test-files`, `test-content`, `test-deployment`, `template-check` |
| `container` | Build image một lần; `cargo xtask test-production` (TLS, STARTTLS, restore), `test-data-services`, `test-k3s` (cụm k3d thật + k6) |
| `publish` | Chỉ với tag `v*`: load đúng image đã test, kiểm tra image ID, push GHCR |

Điểm mạnh: image được publish chính là image đã test (so sánh image ID). Tool tải về được kiểm tra SHA-256.

Hạn chế:

- Actions của repository này **đã tắt** (`memory/2026-11-02-axumkit-retirement.md`). Pipeline chỉ chạy ở repository upstream.
- Không có bước deploy tự động. Deploy dùng `deploy/justfile` và `xtask`.
- Không có scan bảo mật (xem [08](08-authentication-security.md) S-2).
