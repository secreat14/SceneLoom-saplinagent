# clawtask-auth Service Description

## Basic information

- Service name: `clawtask-auth`
- Service directory: `backend/clawtask-auth/`
- Service Manager: Saplingagent / User
- Current status: Implemented, pending manual verification

## Service responsibilities

- Manage Clawtask relay account login (`POST /auth/login`), 2FA TOTP (`POST /auth/login/2fa`), single-flight token refresh (`POST /auth/refresh`), and logout with device slot release (`DELETE /client/devices/<device_id>` + `POST /auth/logout`).
- Generate and persist per-device `device_id` and X25519 WireGuard keypair locally in `local-secrets/clawtask/` (`0700` dir / `0600` files); private key never leaves the device.
- Provision API key and split-tunnel WireGuard config (`AllowedIPs = 10.88.0.1/32`, no `DNS`, dynamic server node fields) via `POST /client/bootstrap`, including automatic startup re-bootstrap when a session exists.
- Support Mode 1 manual API key local storage without asking users to paste keys into chat.
- Probe VPN tunnel health (`GET http://10.88.0.1/health`) and run quick relay chat checks (`POST /v1/chat/completions`, `model` fixed to `auto`).
- Expose strictly internal Bearer-authenticated credential endpoint (`POST /internal/ai-credentials`) for `backend/agent-runtime/providers/clawtask.mjs`.

## Unresponsible content

- Does not run inference loops or manage MCP tools (owned by `backend/agent-runtime/`).
- Does not install WireGuard or elevate to root.
- Does not expose model selection (`model` is always `auto`).
- Does not skip TLS certificate verification for `https://clawtask.shop`.

## Directory structure

- `server.mjs` — HTTP service entrypoint (auto-discovered by `runtime-manager`)
- `lib/redact.mjs` — Secret redactor and daily rotating logger
- `lib/wireguard.mjs` — Device ID, X25519 keypair, split-tunnel `.conf` generator, macOS `WireGuard.app` open helper
- `lib/store.mjs` — Atomic `0700`/`0600` persistence under `local-secrets/clawtask/` and non-secret ledger sync
- `lib/client.mjs` — Strict HTTPS API client, VPN health probe, and `/v1/chat/completions` test client
- `lib/tunnel.mjs` — Manages the owned built-in userspace WireGuard child process (`vpn-tunnel/bin/clawtask-vpn`)
- `vpn-tunnel/` — Go userspace WireGuard helper (`golang.zx2c4.com/wireguard` + `tun/netstack`), compiled to `vpn-tunnel/bin/clawtask-vpn` (no root, no WireGuard.app, no system routing/DNS changes)
- `test/clawtask-auth.test.mjs` — Unit & integration tests with mock HTTPS/VPN servers and live Go tunnel helper smoke test

## Start-up method

- Running environment: Node.js (project-local runtime, zero external npm dependencies)
- Auto-discovered by `kernel/services/runtime-manager` via `backend/clawtask-auth/server.mjs`
- Manual start: `PORT=4510 node backend/clawtask-auth/server.mjs`
- Health check: `GET http://127.0.0.1:<PORT>/health`

## Logs

- Log directory: `logs/clawtask-auth/`
- File format: `clawtask-auth-YYYY-MM-DD.log` (`0600`)
- Retention time: 30 days (automatic cleanup on write)
- Redaction: passwords, access/refresh tokens, API keys, and WireGuard private keys are stripped before writing.

## In-project environment

- Service: `clawtask-auth`
- Technical stack: Node.js (zero external npm deps) + Go userspace WireGuard helper (`golang.zx2c4.com/wireguard` + `tun/netstack`)
- Runtime version: Node 24.x (project `.runtime/node-*`), Go 1.27.2 (shared `.runtime/tools/go`)
- Dependency list: `vpn-tunnel/go.mod` / `vpn-tunnel/go.sum`
- Configuration entrance: `local-secrets/clawtask/`
- Temporary data catalog: in-memory 2FA `tempTokenId` map (5 min TTL); Go build caches in `.cache/go-mod/` and `.cache/go-build/`
- Python virtual environment: not applicable
- Node dependent directory: not applicable
- Docker: not applicable

## Dependencies

| Service | Method | Purpose | When unavailable |
| --- | --- | --- | --- |
| `https://clawtask.shop/api/v1` | HTTPS REST | Login, 2FA, bootstrap, refresh, logout, device release | Returns `CLAWTASK_UNREACHABLE` (502) without clearing local data |
| `http://10.88.0.1` (VPN) | HTTP | Health probe (`/health`) and chat test (`/v1/chat/completions`) | Reports `connected: false` / `VPN_REQUIRED` |

## Documentation

- Interface contract: `CONTRACT.md`
- Deployment & rollback: `DEPLOY.md`
- Official sources: `REFERENCES.md`
