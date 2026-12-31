// Clawtask 中转站 HTTPS API 客户端与 VPN 连通检测。
// 严格要求 HTTPS 且不跳过 TLS 校验；AI 流量仅走 VPN 地址（如 http://10.88.0.1），model 固定为 auto。
import { createRedactor } from './redact.mjs';

export const CLAWTASK_API_BASE = 'https://clawtask.shop/api/v1';
export const CLAWTASK_WEB_LOGIN = 'https://clawtask.shop/login';
export const CLAWTASK_WEB_ACCESS = 'https://clawtask.shop/access';
export const DEFAULT_AI_ORIGIN = 'http://10.88.0.1';
export const FIXED_MODEL = 'auto';

export class ClawtaskError extends Error {
  constructor(code, message, status = 400, detail = undefined) {
    super(message);
    this.name = 'ClawtaskError';
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

export function normalizeAiOrigin(baseUrl) {
  const raw = typeof baseUrl === 'string' && baseUrl.trim() ? baseUrl.trim() : DEFAULT_AI_ORIGIN;
  let parsed;
  try { parsed = new URL(raw); } catch {
    throw new ClawtaskError('INVALID_BASE_URL', 'AI relay base URL is invalid.', 400);
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new ClawtaskError('INVALID_BASE_URL', 'AI relay base URL must be a valid HTTP(S) URL without credentials.', 400);
  }
  // 规范要求 AI 地址只有在 VPN 内访问，不可误用网站域名 https://clawtask.shop
  if (parsed.hostname === 'clawtask.shop' || parsed.hostname.endsWith('.clawtask.shop')) {
    throw new ClawtaskError('VPN_REQUIRED', 'Do not use clawtask.shop as the AI address; use the VPN address (e.g. http://10.88.0.1).', 403);
  }
  return parsed.origin;
}

export function decodeJwtExpiry(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
      return new Date(payload.exp * 1000).toISOString();
    }
  } catch { /* ignore */ }
  return null;
}

function assertHttpsUrl(urlStr) {
  const u = new URL(urlStr);
  if (u.protocol !== 'https:') {
    throw new ClawtaskError('INSECURE_TRANSPORT', 'Login and bootstrap requests must use HTTPS.', 400);
  }
  return u;
}

export class ClawtaskClient {
  constructor({ apiBase = CLAWTASK_API_BASE, fetchImpl = fetch, timeoutMs = 15000 } = {}) {
    assertHttpsUrl(apiBase);
    this.apiBase = apiBase.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  async request(method, pathname, { body, accessToken, secrets = [] } = {}) {
    const url = `${this.apiBase}${pathname.startsWith('/') ? pathname : '/' + pathname}`;
    assertHttpsUrl(url);
    const redact = createRedactor([...secrets, accessToken].filter(Boolean));
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    let res;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const msg = error?.name === 'TimeoutError'
        ? 'Request to Clawtask server timed out.'
        : 'Unable to reach Clawtask HTTPS server. Check network and TLS certificates.';
      throw new ClawtaskError('CLAWTASK_UNREACHABLE', redact(msg), 502);
    }

    let json = null;
    const text = await res.text().catch(() => '');
    try { json = text ? JSON.parse(text) : {}; } catch { json = null; }

    if (!res.ok || (json && typeof json.code === 'number' && json.code !== 0)) {
      const reason = String(
        json?.reason ||
        json?.data?.reason ||
        json?.error?.code ||
        json?.error ||
        (res.status === 401 ? 'UNAUTHORIZED' : res.status === 403 ? 'FORBIDDEN' : res.status === 503 ? 'SERVICE_UNAVAILABLE' : 'CLAWTASK_API_ERROR'),
      ).slice(0, 80);
      const message = redact(json?.message || json?.error?.message || `Clawtask API failed (HTTP ${res.status})`);
      throw new ClawtaskError(reason, message, res.status >= 400 && res.status < 600 ? res.status : 502);
    }

    if (!json || typeof json !== 'object') {
      throw new ClawtaskError('INVALID_RESPONSE', 'Clawtask server returned a non-JSON response.', 502);
    }
    return json.data !== undefined ? json.data : json;
  }

  login(email, password) {
    return this.request('POST', '/auth/login', {
      body: { email, password },
      secrets: [password],
    });
  }

  login2fa(tempToken, totpCode) {
    return this.request('POST', '/auth/login/2fa', {
      body: { temp_token: tempToken, totp_code: totpCode },
      secrets: [tempToken, totpCode],
    });
  }

  refresh(refreshToken) {
    return this.request('POST', '/auth/refresh', {
      body: { refresh_token: refreshToken },
      secrets: [refreshToken],
    });
  }

  logout(refreshToken) {
    return this.request('POST', '/auth/logout', {
      body: { refresh_token: refreshToken },
      secrets: [refreshToken],
    });
  }

  bootstrap(accessToken, { deviceId, deviceName, platform, wgPublicKey }) {
    return this.request('POST', '/client/bootstrap', {
      accessToken,
      body: {
        device_id: deviceId,
        device_name: deviceName,
        platform,
        wg_public_key: wgPublicKey,
      },
    });
  }

  deleteDevice(accessToken, deviceId) {
    return this.request('DELETE', `/client/devices/${encodeURIComponent(deviceId)}`, {
      accessToken,
    });
  }

  /**
   * 检测 VPN 隧道连通性：优先经内置用户态 WireGuard 隧道访问 /health（返回 200 才算已连通）。
   */
  async checkVpnHealth(apiBaseUrl = DEFAULT_AI_ORIGIN, timeoutMs = 4000, tunnel = null) {
    const checkedAt = new Date().toISOString();
    let origin;
    try {
      origin = normalizeAiOrigin(apiBaseUrl);
    } catch (error) {
      return { connected: false, status: null, latencyMs: null, checkedAt, error: error.code || 'INVALID_BASE_URL' };
    }
    const useTunnel = Boolean(tunnel?.proxyUrl && tunnel?.proxyToken);
    const url = useTunnel ? `${tunnel.proxyUrl}/health` : `${origin}/health`;
    const headers = useTunnel ? { 'X-Clawtask-Tunnel-Token': tunnel.proxyToken } : undefined;
    const started = Date.now();
    try {
      const res = await this.fetchImpl(url, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
      await res.body?.cancel().catch(() => {});
      const latencyMs = Date.now() - started;
      if (res.status === 200) {
        return { connected: true, status: 200, latencyMs, checkedAt, error: null };
      }
      return { connected: false, status: res.status, latencyMs, checkedAt, error: `HTTP_${res.status}` };
    } catch {
      return { connected: false, status: null, latencyMs: null, checkedAt, error: 'VPN_UNREACHABLE' };
    }
  }

  /**
   * 通过 VPN 隧道发送普通测试对话：POST <origin>/v1/chat/completions，model 固定 auto。
   */
  async testChat(apiBaseUrl, apiKey, userMessage = '你好', tunnel = null) {
    const origin = normalizeAiOrigin(apiBaseUrl);
    const useTunnel = Boolean(tunnel?.proxyUrl && tunnel?.proxyToken);
    const url = useTunnel ? `${tunnel.proxyUrl}/v1/chat/completions` : `${origin}/v1/chat/completions`;
    const redact = createRedactor([apiKey, tunnel?.proxyToken].filter(Boolean));
    const started = Date.now();
    let res;
    try {
      res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(useTunnel ? { 'X-Clawtask-Tunnel-Token': tunnel.proxyToken } : {}),
        },
        body: JSON.stringify({
          model: FIXED_MODEL,
          messages: [{ role: 'user', content: String(userMessage || '你好').slice(0, 500) }],
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new ClawtaskError('VPN_UNREACHABLE', 'Cannot reach AI relay over VPN. Connect the built-in VPN and check http://10.88.0.1/health.', 502);
    }
    const latencyMs = Date.now() - started;
    const text = await res.text().catch(() => '');
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) {
      const code = String(
        data?.error?.code || data?.reason || data?.code ||
        (res.status === 401 ? 'INVALID_API_KEY' : res.status === 403 ? 'VPN_REQUIRED' : res.status === 503 ? 'NO_AVAILABLE_ACCOUNT' : `HTTP_${res.status}`),
      ).slice(0, 80);
      const message = redact(data?.error?.message || data?.message || `Relay test failed (HTTP ${res.status})`);
      throw new ClawtaskError(code, message, res.status);
    }
    const reply = data?.choices?.[0]?.message?.content ?? '';
    return {
      ok: true,
      model: FIXED_MODEL,
      status: res.status,
      latencyMs,
      replyPreview: redact(typeof reply === 'string' ? reply : JSON.stringify(reply)).slice(0, 400),
    };
  }
}
