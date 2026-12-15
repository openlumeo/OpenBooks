# Two-VPS OCR deployment (2026-12-08)

The engines were subsequently upgraded to Rust ONNX and native schema validation;
see [the release and current rollback instructions](RUST_RELEASE_2026-12-08.md).

The original VPS continues to serve the public upload ingress. Its Caddy upstream now
points at `127.0.0.1:8768`, a persistent SSH tunnel to a new OCR VPS. The new VPS
runs `openbooks-ocr-upload` on its own loopback port `8765`; that port is not open in
the firewall. The original `openbooks-upload-engine` container is stopped and retained
for rollback. The original private inference container is also stopped and retained.
Its callers still use `127.0.0.1:8765` on the original VPS; the tunnel forwards that
port to the new `openbooks-private-inference` container on loopback port `8766`.

The tunnel uses a dedicated `openbooks-tunnel` account on the new VPS. Its authorized
key allows forwarding only to the new VPS's loopback ports `8765` and `8766` and
forces `/bin/false` for command requests. The original VPS pins the new host's SSH
key. `openbooks-ocr-tunnel.service` restarts the
connection if it drops. Both VPSs now accept key-based SSH and disable SSH password
and keyboard-interactive authentication; fresh operator-key logins passed on both.
The new engine restarts with Docker. Its environment file is root-owned, mode `0600`.
The supplied root password was not stored in deployment files; rotate it through a
separate secure channel because it appeared in chat.
The operator private key is `~/.ssh/openbooks_deploy`; the servers enforce key-only
SSH with `/etc/ssh/sshd_config.d/00-openbooks-key-only.conf`. The original VPS has one
preexisting root authorized key in addition to the operator key; identify its owner
before removing it. The new VPS root account has only the operator key.

The new image `openbooks-engine:ocria-retention-20261208` extends the previously
released `ocria-words-20261207` image with the existing retention Python dependencies.
The same engine key, storage and database settings were transferred over SSH. It runs
OCRia Nano-1 and the calibrated statement model with a 16 GiB container memory limit
and four CPU threads. This is a separate VPS with 12 vCPUs and about 118 GiB RAM.
The old engine image and Caddyfile backup remain available.

## Verification

- Before cutover, the new engine and the tunnel each passed a model-backed PDF smoke
  with 10 transactions and a scanned oracle with 14 exact transactions and positioned
  evidence. A tampered scan refused with `BALANCE_MISMATCH`.
- After the old upload engine stopped and the tunnel was restricted to its dedicated
  account, the same checks passed through the tunnel again.
- After the private inference cutover, its tunneled route passed the model-backed PDF,
  scanned oracle, positioned evidence, and tamper refusal checks. The original
  private inference container is stopped.
- Both VPSs report only `publickey` as an allowed root SSH authentication method.
  The new VPS firewall allows only SSH and both new engine ports bind to loopback.
- The tunnel key rejected a shell command. After restarting the tunnel, both routes
  again passed the PDF, scanned oracle, positioned evidence, and tamper checks.
- Caddy validated and reloaded its updated config. An unauthenticated public upload
  request was rejected (`403` after upload cutover; `401` on a later GET). The
  authenticated browser upload path and original retention have not yet been tested
  end to end.

## Rollback

On the original VPS, restore
`/opt/openbooks-upload-ingress/Caddyfile.before-two-vps-20261208` over the live
`Caddyfile`, validate it with
`docker exec openbooks-upload-ingress caddy validate --config /etc/caddy/Caddyfile`,
start `openbooks-upload-engine`, then run
`docker exec openbooks-upload-ingress caddy reload --config /etc/caddy/Caddyfile`.
Verify the public route and a known statement before stopping the new engine.

To restore private inference separately, stop `openbooks-ocr-tunnel.service`, replace
the `127.0.0.1:8765:127.0.0.1:8766` forward in its unit with the staged
`127.0.0.1:8769:127.0.0.1:8766` forward, reload systemd, restart the tunnel service,
and start `openbooks-inference-engine-1`. Recheck a known PDF and scan through
`127.0.0.1:8765`.

## Open limits

The original upload container had `OPENBOOKS_RETENTION_ENABLED=1` but no
`OPENBOOKS_RETENTION_ENCRYPTION_KEY`; the new container inherited that gap.
Retained-original uploads need a configured 32-byte encryption key and a separate
end-to-end storage check before they can be considered working. No key was invented
during migration. The public ingress remains on the original 2-vCPU VPS, so large
upload streaming and forward authentication still consume resources there. A bounded
synthetic production-host benchmark is in [the measurement report](TWO_VPS_BENCHMARK_2026-12-08.md);
authenticated website latency and representative real-document load remain unmeasured.
