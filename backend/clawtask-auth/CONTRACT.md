# clawtask-auth Interface Contract

## Contract information

- Contract version: `1.0`
- Service name: `clawtask-auth`
- Last update: `2026-12-27`
- Corresponding task: `TASK-20261227-001`
- Browser prefix: `/api/auth/clawtask/*` (proxied by `backend/agent-runtime/clawtask-proxy.mjs`; `/internal/*` is strictly blocked from the browser with HTTP 403)

## Interface list

| ID | Method & Path | Auth | Purpose | Status |
| --- | --- | --- | --- | --- |
| CT-01 | `GET /health` | Local | Service liveness check | Enabled |
| CT-02 | `GET /status` | Same-origin proxy | Sanitized login/device/VPN status (no secrets) | Enabled |
| CT-03 | `POST /login` | Same-origin proxy | Email/password login + auto bootstrap (returns `requires2fa` if 2FA enabled) | Enabled |
| CT-04 | `POST /login/2fa` | Same-origin proxy | Complete 2FA login with 6-digit TOTP + auto bootstrap | Enabled |
| CT-05 | `POST /manual-key` | Same-origin proxy | Save manually copied API key (Mode 1) locally (`model` fixed to `auto`) | Enabled |
| CT-06 | `POST /bootstrap` | Same-origin proxy | Re-run `/client/bootstrap` (with single-flight token refresh) | Enabled |
| CT-07 | `POST /device/name` | Same-origin proxy | Update saved device display name | Enabled |
| CT-08 | `POST /device/regenerate-keys` | Same-origin proxy | Regenerate X25519 WireGuard keypair and re-bootstrap | Enabled |
| CT-09 | `GET /vpn/health` | Same-origin proxy | Live probe `GET <origin>/health` via built-in tunnel (200 = connected) | Enabled |
| CT-09a | `POST /vpn/connect` | Same-origin proxy | Start built-in userspace WireGuard tunnel and check health | Enabled |
| CT-09b | `POST /vpn/disconnect` | Same-origin proxy | Stop built-in userspace WireGuard tunnel | Enabled |
| CT-10 | `GET /vpn/config` | Same-origin proxy | Download split-tunnel `.conf` (`AllowedIPs = 10.88.0.1/32`, no DNS) | Enabled |
| CT-11 | `POST /vpn/open-wireguard` | Same-origin proxy | Open generated `.conf` in `/Applications/WireGuard.app` (macOS only) | Enabled |
| CT-12 | `POST /test-chat` | Same-origin proxy | Send test message to `POST <origin>/v1/chat/completions` (`model: "auto"`) | Enabled |
| CT-13 | `POST /logout` | Same-origin proxy | Release device slot, revoke refresh token, clear local data | Enabled |
| CT-14 | `POST /internal/ai-credentials` | Bearer `service-token` | Return `{ apiBaseUrl, apiKey, model: "auto", mode, tunnel }` to `agent-runtime` | Enabled |

## Security invariants

1. Never return passwords, `access_token`, `refresh_token`, `temp_token`, `apiKey`, or `wgPrivateKey` from any browser-accessible JSON endpoint.
2. `GET /vpn/config` serves the `.conf` strictly as an explicit `attachment` with `Cache-Control: no-store`.
3. `POST /internal/ai-credentials` requires constant-time verified `Authorization: Bearer <local-secrets/runtime/service-token>` and is rejected with `403` by `clawtask-proxy.mjs`.
4. All upstream login/bootstrap/refresh/logout calls require HTTPS with default TLS verification.
5. AI requests reject `clawtask.shop` domains (`VPN_REQUIRED`, 403) and always fix `model` to `"auto"`.
6. Token refresh is serialized by a single-flight lock; rotated `refresh_token` is atomically persisted before resolving.

## Error codes

`INVALID_EMAIL`, `PASSWORD_REQUIRED`, `INVALID_TOTP`, `TOTP_SESSION_EXPIRED`, `INVALID_API_KEY`, `INVALID_BASE_URL`, `INSECURE_TRANSPORT`, `CLAWTASK_UNREACHABLE`, `SESSION_EXPIRED`, `AUTH_REQUIRED`, `VPN_REQUIRED`, `VPN_UNREACHABLE`, `INSUFFICIENT_BALANCE`, `VPN_DEVICE_LIMIT`, `VPN_PUBLIC_KEY_IN_USE`, `NO_AVAILABLE_ACCOUNT`, `WG_CONFIG_MISSING`, `WIREGUARD_NOT_INSTALLED`, `PLATFORM_UNSUPPORTED`, `UNAUTHORIZED`, `FORBIDDEN`.
