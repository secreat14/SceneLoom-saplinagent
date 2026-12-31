// Clawtask 登录、2FA、设备 bootstrap 与 VPN 连通管理前端接口。
// 通过同源代理 /api/auth/clawtask/* 访问后端，绝不直连内部接口。

export type ClawtaskVpnNode = {
  deviceId: string | null;
  endpoint: string | null;
  address: string | null;
  mtu: number | null;
  persistentKeepalive: number | null;
  allowedIps: string;
};

export type ClawtaskEmbeddedTunnel = {
  binaryAvailable: boolean;
  state: 'stopped' | 'starting' | 'running' | 'error';
  running: boolean;
  endpoint: string | null;
  startedAt: string | null;
  error: { code: string; message: string } | null;
};

export type ClawtaskVpnState = {
  status: 'active' | 'pending' | 'unavailable' | 'rejected' | 'manual' | 'none';
  reason: string | null;
  maxDevices: number | null;
  node: ClawtaskVpnNode | null;
  connected: boolean;
  checkStatus: number | null;
  latencyMs: number | null;
  checkedAt: string | null;
  error: string | null;
  embedded?: ClawtaskEmbeddedTunnel;
};

export type ClawtaskStatus = {
  loggedIn: boolean;
  mode: 'account' | 'manual-key' | null;
  email: string | null;
  model: 'auto';
  apiBaseUrl: string;
  hasApiKey: boolean;
  deviceId: string | null;
  deviceName: string | null;
  platform: string | null;
  hasWgKeypair: boolean;
  wgPublicKey: string | null;
  hasWgConfig: boolean;
  wireguardAppInstalled: boolean;
  tokenExpiresAt: string | null;
  refreshExpiresAt: string | null;
  lastBootstrapAt: string | null;
  links: { login: string; access: string; wireguardInstall: string };
  vpn: ClawtaskVpnState;
  lastError: { code: string; message: string } | null;
};

export class ClawtaskApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ClawtaskApiError';
    this.code = code;
    this.status = status;
  }
}

export const CLAWTASK_AUTH_CHANGED_EVENT = 'clawtask-auth:changed';
export const CLAWTASK_OPEN_LOGIN_EVENT = 'clawtask-auth:open';

export function emitClawtaskChanged(detail?: { loggedIn?: boolean; connected?: boolean }) {
  window.dispatchEvent(new CustomEvent(CLAWTASK_AUTH_CHANGED_EVENT, { detail }));
}

export function openClawtaskLogin() {
  window.dispatchEvent(new CustomEvent(CLAWTASK_OPEN_LOGIN_EVENT));
}

async function req<T>(route: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/auth/clawtask${route}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ClawtaskApiError(
      data?.error?.code || 'REQUEST_FAILED',
      data?.error?.message || `HTTP ${res.status}`,
      res.status,
    );
  }
  return data as T;
}

export const clawtaskApi = {
  status: () => req<ClawtaskStatus>('/status'),
  login: (email: string, password: string, deviceName?: string) =>
    req<{ requires2fa: boolean; tempTokenId?: string; status?: ClawtaskStatus; bootstrapError?: { code: string; message: string } }>(
      '/login',
      'POST',
      { email, password, ...(deviceName ? { deviceName } : {}) },
    ),
  login2fa: (tempTokenId: string, totpCode: string, deviceName?: string) =>
    req<{ requires2fa: boolean; status: ClawtaskStatus; bootstrapError?: { code: string; message: string } }>(
      '/login/2fa',
      'POST',
      { tempTokenId, totpCode, ...(deviceName ? { deviceName } : {}) },
    ),
  manualKey: (apiKey: string, baseUrl?: string) =>
    req<{ status: ClawtaskStatus }>('/manual-key', 'POST', { apiKey, ...(baseUrl ? { baseUrl } : {}) }),
  bootstrap: (deviceName?: string) =>
    req<{ status: ClawtaskStatus }>('/bootstrap', 'POST', deviceName ? { deviceName } : {}),
  updateDeviceName: (deviceName: string) =>
    req<{ status: ClawtaskStatus }>('/device/name', 'POST', { deviceName }),
  regenerateKeys: () =>
    req<{ status: ClawtaskStatus }>('/device/regenerate-keys', 'POST', {}),
  checkVpn: () =>
    req<{ vpn: { connected: boolean; status: number | null; latencyMs: number | null; checkedAt: string; error: string | null }; status: ClawtaskStatus }>('/vpn/health'),
  connectVpn: () =>
    req<{ vpn: { connected: boolean; status: number | null; latencyMs: number | null; checkedAt: string; error: string | null }; status: ClawtaskStatus }>('/vpn/connect', 'POST', {}),
  disconnectVpn: () =>
    req<{ status: ClawtaskStatus }>('/vpn/disconnect', 'POST', {}),
  openWireGuard: () =>
    req<{ opened: boolean }>('/vpn/open-wireguard', 'POST', {}),
  testChat: (message?: string) =>
    req<{ ok: boolean; model: 'auto'; status: number; latencyMs: number; replyPreview: string }>('/test-chat', 'POST', { message }),
  logout: () =>
    req<{ ok: boolean; deviceReleased: boolean; sessionRevoked: boolean; warnings: string[]; status: ClawtaskStatus }>('/logout', 'POST', {}),
  configDownloadUrl: '/api/auth/clawtask/vpn/config',
};
