# 2026-12-10 — k3s system image pull

## Changes

- `xtask/src/kubernetes_test.rs`: the k3s system images (coredns, metrics-server)
  are no longer pulled by the host Docker and imported with `docker image save`.
  `pull_image_in_nodes` runs `ctr images pull --snapshotter=native` in each k3d node.
  `qualified_image_reference` expands short references, because `ctr` needs them in
  full.
- The node image and the fixture images keep the host pull and import.

## Decisions and constraints

- On `ubuntu-latest` (now ubuntu-26.04) runners with the containerd image store,
  `docker image save --platform=linux rancher/mirrored-coredns-coredns:1.14.7` failed
  with "does not provide the specified platform (linux/amd64)". The amd64 manifest
  exists.
- First attempt (commit fef3bd8): pull the amd64 manifest by digest and retag it.
  CI still failed with the same error. The pull downloaded only 2 of the 12 layers.
  The other layers already existed as snapshots from another image on the runner.
- Probable cause: Docker reports an image as present for a platform only when it
  holds every blob. A pull that reuses an existing snapshot does not store that
  layer's blob, so the export finds no complete platform. This cause was inferred
  from the CI log and was not confirmed in Docker source.
- Pulling in the node needs registry access from the k3d nodes. The CI runner gives
  this access.

## Validation

- `cargo test -p xtask kubernetes_test`: 1 unit test passes.
- `cargo fmt` and `cargo clippy -p xtask --all-targets -D warnings`: pass.
- The full k3s fixture was not run locally. Remote CI decides.

## Remaining work

- Confirm the `container` job passes in CI.
