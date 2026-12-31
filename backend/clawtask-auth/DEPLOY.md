# clawtask-auth Deployment & Rollback

## Deployment

- Automatically discovered by `kernel/services/runtime-manager` when `backend/clawtask-auth/server.mjs` exists.
- Restart the app via **Settings → Restart app** so `runtime-manager` starts `clawtask-auth` and injects `SEED_CLAWTASK_AUTH_PORT` into `agent-runtime`.
- First login creates `local-secrets/clawtask/` (`0700`) with `device.json`, `session.json`, and `wireguard.conf` (`0600`), and updates `local-secrets/notes/project-secrets.json` (non-secret references only).

## Build the built-in VPN helper

The compiled helper is not stored in the source repository. The macOS installer package already includes it. When running from source, build it once with Go 1.24 or later (without it the service still starts, and connecting the built-in VPN reports `TUNNEL_BINARY_MISSING`):

```bash
cd backend/clawtask-auth/vpn-tunnel && go build -trimpath -o bin/clawtask-vpn .
```

## Rollback

1. If you only want to sign out cleanly and release the device slot: use the in-app **Sign out & release device slot** button.
2. To disable the service without deleting files: add `{"name":"clawtask-auth","enabled":false}` to `config/services.json` and restart the app.
3. No `kernel/` files are modified by this service.
