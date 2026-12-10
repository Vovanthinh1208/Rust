# 2026-12-10 — Kubernetes fixture image platforms

## Changes

- The k3s fixture reads the Docker daemon's OS and architecture.
- It uses that platform for fixture and system-image pulls and exports.

## Decisions and constraints

- k3d nodes run on the Docker daemon's platform. Pull and export that same
  platform to avoid mismatches with default platform selection.
- CI run `48452551936` failed while exporting
  `rancher/mirrored-coredns-coredns:1.14.7`. Docker could not select
  `linux/amd64` from the default export, and the node import received no image
  archive.

## Validation

- `cargo fmt --all -- --check`: passed.
- `cargo check -p xtask`: passed.
- `cargo test -p xtask`: 5 tests passed.
- Explicit `linux/amd64` CoreDNS pull, inspect, and image export passed locally.
- No full `cargo xtask test-k3s` run or remote CI rerun was performed.

## Remaining work

- Confirm the fix in a subsequent CI run of the full k3s fixture.
