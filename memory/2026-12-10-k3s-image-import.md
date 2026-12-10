# 2026-12-10 — k3s test image import

## Changes

- `xtask/src/kubernetes_test.rs`: `pull_native_platform` replaces the plain `docker pull`
  for the node image, the fixture images, and the k3s system images (coredns,
  metrics-server). It reads the daemon architecture, selects the `linux/<arch>`
  manifest with `docker manifest inspect`, pulls it by digest, and retags it.

## Decisions and constraints

- On `ubuntu-latest` (now ubuntu-26.04) runners with the containerd image store,
  `docker image save --platform=linux rancher/mirrored-coredns-coredns:1.14.7` failed
  with "does not provide the specified platform (linux/amd64)", although the
  manifest list has linux/amd64 and the image config is linux/amd64. The cause in
  Docker was not isolated; Docker 29.5.2 on a local machine does not reproduce it.
  A single-platform tag removes the platform selection from the export.
- The fix also affected every pull request since the runner image changed
  (container job, step `cargo xtask test-k3s`).

## Validation

- `cargo test -p xtask kubernetes_test`: 2 new unit tests pass.
- `cargo fmt` and `cargo clippy -p xtask --all-targets -D warnings`: pass.
- Local Docker 29.5.2: manifest inspect → pull by digest → tag → `docker image save
  --platform=linux` exports coredns 1.14.7 (amd64).
- The full k3s fixture was not run locally. Remote CI decides.

## Remaining work

- Confirm the `container` job passes in CI.
