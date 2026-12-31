# clawtask-auth Official Information

| Name of information | Official website | Official domain | Purpose | Login or permission | Applicable version | Last check date | Task number |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Clawtask Login Page | `https://clawtask.shop/login` | `clawtask.shop` | Sign in with email and password | Email/password account | v1 | Unverified offline (2026-12-27) | `TASK-20261227-001` |
| Clawtask Access & Device Console | `https://clawtask.shop/access` | `clawtask.shop` | Copy API key, manage 5 WireGuard device slots, generate/delete configs | Account login required | v1 | Unverified offline (2026-12-27) | `TASK-20261227-001` |
| Clawtask Client API | `https://clawtask.shop/api/v1` | `clawtask.shop` | Auth login/2FA/refresh/logout, `/client/bootstrap`, `/client/devices/:id` | HTTPS Bearer token | v1 | Unverified offline (2026-12-27) | `TASK-20261227-001` |
| WireGuard Official Install | `https://www.wireguard.com/install/` | `wireguard.com` | Optional external WireGuard desktop/mobile client | None | Current | Unverified offline (2026-12-27) | `TASK-20261227-001` |
| wireguard-go `tun/netstack` | `https://pkg.go.dev/golang.zx2c4.com/wireguard/tun/netstack` | `pkg.go.dev` / `zx2c4.com` | Official userspace WireGuard TUN (`CreateNetTUN`) backed by gVisor netstack (embedded VPN without root or WireGuard.app) | None | `v0.0.0-20250521234502-f333402bd9cb` | Verified via docs search (2026-12-27) | `TASK-20261227-001` |

## Notes

- Private keys, API keys, passwords, and tokens are stored solely in `local-secrets/clawtask/` (`0600`) and are never recorded in this document.
- Network access to `clawtask.shop` and `wireguard.com` was not available inside the sandbox during implementation; live end-to-end verification is pending manual testing.
