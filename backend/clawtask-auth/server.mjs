// clawtask-auth 服务：管理 Clawtask 账号登录、2FA、设备 ID、WireGuard 密钥对与分流配置、
// Token 单飞续期、VPN 连通检测、手动密钥模式与退出释放名额。
// 浏览器经 agent-runtime 的 /api/auth/clawtask/* 同源代理访问；/internal/* 仅限本机 Bearer 服务令牌。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createLogger } from './lib/redact.mjs';
import { ClawtaskStore } from './lib/store.mjs';
import { EmbeddedTunnelManager } from './lib/tunnel.mjs';
import {
  CLAWTASK_API_BASE,
  CLAWTASK_WEB_ACCESS,
  CLAWTASK_WEB_LOGIN,
  ClawtaskClient,
  ClawtaskError,
  DEFAULT_AI_ORIGIN,
  FIXED_MODEL,
  decodeJwtExpiry,
  normalizeAiOrigin,
} from './lib/client.mjs';
import {
  ALLOWED_AI_IPS,
  isWireGuardAppInstalled,
  openInWireGuardApp,
  sanitizeDeviceName,
} from './lib/wireguard.mjs';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP_2FA_TTL_MS = 5 * 60 * 1000;

function sendJson(res, status, body) {
  if (res.headersSent || res.destroyed) return;
  const bytes = Buffer.from(JSON.stringify(body));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': bytes.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(bytes);
}

async function readJson(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new ClawtaskError('BODY_TOO_LARGE', 'Request body is too large.', 413);
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ClawtaskError('INVALID_JSON', 'Request body must be valid JSON.', 400); }
}

function readServiceToken(root) {
  try {
    return fs.readFileSync(path.join(root, 'local-secrets/runtime/service-token'), 'utf8').trim();
  } catch {
    return '';
  }
}

export function createClawtaskAuthService({
  root = process.env.SEED_ROOT || DEFAULT_ROOT,
  apiBase = CLAWTASK_API_BASE,
  fetchImpl = fetch,
  skipStartupBootstrap = false,
  tunnel: customTunnel = null,
} = {}) {
  const logger = createLogger(root, 'clawtask-auth');
  const store = new ClawtaskStore(root);
  const client = new ClawtaskClient({ apiBase, fetchImpl });
  const tunnel = customTunnel || new EmbeddedTunnelManager({ logger });

  // 2FA 临时令牌只驻留内存 5 分钟，绝不下发浏览器
  const pending2fa = new Map();
  const cleanup2fa = () => {
    const now = Date.now();
    for (const [id, entry] of pending2fa) {
      if (entry.expiresAt <= now) pending2fa.delete(id);
    }
  };

  // 单飞续期锁：同一时间只能发一个 /auth/refresh 请求
  let refreshInFlight = null;
  let bootstrapInFlight = null;
  let lastVpnCheck = null;
  let lastError = null;

  function verifyInternalAuth(req) {
    const expected = readServiceToken(root);
    if (!expected) throw new ClawtaskError('INTERNAL_TOKEN_MISSING', 'Internal service token unavailable.', 503);
    const gotBuf = Buffer.from(req.headers.authorization || '');
    const expBuf = Buffer.from(`Bearer ${expected}`);
    if (gotBuf.length !== expBuf.length || !crypto.timingSafeEqual(gotBuf, expBuf)) {
      throw new ClawtaskError('UNAUTHORIZED', 'Internal authentication required.', 401);
    }
  }

  function sanitizeNode(node) {
    if (!node || typeof node !== 'object') return null;
    return {
      deviceId: typeof node.device_id === 'string' ? node.device_id : null,
      endpoint: typeof node.endpoint === 'string' ? node.endpoint : null,
      address: typeof node.address === 'string' ? node.address : null,
      mtu: node.mtu ?? null,
      persistentKeepalive: node.persistent_keepalive ?? null,
      allowedIps: ALLOWED_AI_IPS,
    };
  }

  function buildPublicStatus() {
    const device = store.getDevice();
    const session = store.getSession();
    const mode = session?.mode || null;
    const hasTokens = Boolean(session?.accessToken || session?.refreshToken);
    const hasApiKey = Boolean(session?.apiKey);
    const loggedIn = Boolean(hasTokens || (mode === 'manual-key' && hasApiKey));
    const apiBaseUrl = session?.apiBaseUrl || DEFAULT_AI_ORIGIN;
    const vpnNode = Array.isArray(session?.vpn?.nodes) && session.vpn.nodes[0] ? session.vpn.nodes[0] : null;
    return {
      loggedIn,
      mode,
      email: session?.email || null,
      model: FIXED_MODEL,
      apiBaseUrl,
      hasApiKey,
      deviceId: device?.deviceId || null,
      deviceName: device?.deviceName || null,
      platform: device?.platform || null,
      hasWgKeypair: Boolean(device?.wgPublicKey && device?.wgPrivateKey),
      wgPublicKey: device?.wgPublicKey || null,
      hasWgConfig: store.hasWireGuardConfig(),
      wireguardAppInstalled: isWireGuardAppInstalled(),
      tokenExpiresAt: session?.accessExpiresAt || null,
      refreshExpiresAt: session?.refreshExpiresAt || null,
      lastBootstrapAt: session?.lastBootstrapAt || null,
      links: {
        login: CLAWTASK_WEB_LOGIN,
        access: CLAWTASK_WEB_ACCESS,
        wireguardInstall: 'https://www.wireguard.com/install/',
      },
      vpn: {
        status: session?.vpn?.status || (mode === 'manual-key' ? 'manual' : 'none'),
        reason: session?.vpn?.reason || null,
        maxDevices: session?.vpn?.max_devices ?? null,
        node: sanitizeNode(vpnNode),
        connected: Boolean(lastVpnCheck?.connected),
        checkStatus: lastVpnCheck?.status ?? null,
        latencyMs: lastVpnCheck?.latencyMs ?? null,
        checkedAt: lastVpnCheck?.checkedAt || null,
        error: lastVpnCheck?.error || null,
        embedded: tunnel.status(),
      },
      lastError,
    };
  }

  async function ensureEmbeddedTunnel({ throwOnError = false } = {}) {
    const session = store.getSession();
    const device = store.getDevice();
    const node = Array.isArray(session?.vpn?.nodes) && session.vpn.nodes[0] ? session.vpn.nodes[0] : null;
    if (!device?.wgPrivateKey || !node || !['active', 'pending'].includes(session?.vpn?.status)) {
      return tunnel.status();
    }
    if (!tunnel.isBinaryAvailable()) return tunnel.status();
    try {
      return await tunnel.start({
        privateKey: device.wgPrivateKey,
        node,
        targetOrigin: normalizeAiOrigin(session?.apiBaseUrl || DEFAULT_AI_ORIGIN),
        allowedIps: ALLOWED_AI_IPS,
      });
    } catch (error) {
      logger.warn('Auto-start embedded VPN tunnel failed', { code: error.code });
      if (throwOnError) throw error;
      return tunnel.status();
    }
  }

  async function refreshVpnHealth() {
    const session = store.getSession();
    const base = session?.apiBaseUrl || DEFAULT_AI_ORIGIN;
    lastVpnCheck = await client.checkVpnHealth(base, 4000, tunnel.internalProxy());
    return lastVpnCheck;
  }

  async function ensureTokens(authData, email) {
    if (!authData?.access_token) {
      throw new ClawtaskError('INVALID_AUTH_RESPONSE', 'Login response did not include access_token.', 502);
    }
    const prev = store.getSession() || {};
    const now = Date.now();
    const accessExpiresAt = decodeJwtExpiry(authData.access_token) ||
      (Number.isFinite(Number(authData.expires_in)) ? new Date(now + Number(authData.expires_in) * 1000).toISOString() : new Date(now + 24 * 3600e3).toISOString());
    const refreshExpiresAt = authData.refresh_token
      ? (decodeJwtExpiry(authData.refresh_token) || new Date(now + 30 * 86400e3).toISOString())
      : (prev.refreshExpiresAt || null);
    return store.saveSession({
      ...prev,
      mode: 'account',
      email: email || authData?.user?.email || prev.email || null,
      accessToken: authData.access_token,
      refreshToken: authData.refresh_token || prev.refreshToken || null,
      accessExpiresAt,
      refreshExpiresAt,
    });
  }

  /**
   * 单飞续期：并发调用共享同一个 Promise，立即覆盖保存新的 refresh_token。
   */
  async function refreshAccessToken() {
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      const session = store.getSession();
      if (!session?.refreshToken) {
        throw new ClawtaskError('SESSION_EXPIRED', 'No refresh token saved. Please sign in again.', 401);
      }
      try {
        const data = await client.refresh(session.refreshToken);
        const updated = await ensureTokens(data, session.email);
        logger.info('Token refreshed successfully');
        lastError = null;
        return updated;
      } catch (error) {
        logger.warn('Token refresh failed', { code: error.code, status: error.status });
        if (error.status === 401 || error.status === 403) {
          // 旧 refresh_token 失效，清除登录态让用户重新登录
          const kept = { ...session, accessToken: null, refreshToken: null, accessExpiresAt: null, refreshExpiresAt: null };
          store.saveSession(kept);
          lastError = { code: 'SESSION_EXPIRED', message: 'Session expired. Please sign in again.' };
          throw new ClawtaskError('SESSION_EXPIRED', 'Session expired. Please sign in again.', 401);
        }
        throw error;
      } finally {
        refreshInFlight = null;
      }
    })();
    return refreshInFlight;
  }

  async function runBootstrap({ deviceName } = {}) {
    if (bootstrapInFlight) return bootstrapInFlight;
    bootstrapInFlight = (async () => {
      const device = deviceName ? store.setDeviceName(sanitizeDeviceName(deviceName)) : store.ensureDevice();
      let session = store.getSession();
      if (!session || session.mode === 'manual-key') {
        throw new ClawtaskError('AUTH_REQUIRED', 'Please sign in with your Clawtask account first.', 401);
      }
      if (!session.accessToken) {
        session = await refreshAccessToken();
      }
      const doCall = (token) => client.bootstrap(token, {
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        platform: device.platform,
        wgPublicKey: device.wgPublicKey,
      });
      let data;
      try {
        data = await doCall(session.accessToken);
      } catch (error) {
        if (error.status === 401 && session.refreshToken) {
          session = await refreshAccessToken();
          data = await doCall(session.accessToken);
        } else {
          throw error;
        }
      }
      const apiBaseUrl = normalizeAiOrigin(data?.api?.base_url || DEFAULT_AI_ORIGIN);
      const apiKey = typeof data?.api?.key === 'string' && data.api.key.trim() ? data.api.key.trim() : session.apiKey || null;
      const vpn = data?.vpn && typeof data.vpn === 'object' ? {
        status: data.vpn.status || 'unavailable',
        reason: data.vpn.reason || null,
        max_devices: data.vpn.max_devices ?? null,
        nodes: Array.isArray(data.vpn.nodes) ? data.vpn.nodes : [],
      } : { status: 'unavailable', reason: 'NO_VPN_DATA', max_devices: null, nodes: [] };

      let wgSaved = false;
      if (vpn.nodes.length > 0 && ['active', 'pending'].includes(vpn.status)) {
        try {
          store.saveWireGuardConfig(vpn.nodes[0]);
          wgSaved = true;
        } catch (err) {
          logger.warn('Failed to build WireGuard config from bootstrap node', { message: err.message });
        }
      }
      const saved = store.saveSession({
        ...session,
        apiBaseUrl,
        apiKey,
        vpn,
        lastBootstrapAt: new Date().toISOString(),
      });
      lastError = vpn.status === 'rejected'
        ? { code: vpn.reason || 'VPN_REJECTED', message: `VPN request rejected: ${vpn.reason || 'unknown'}` }
        : null;
      logger.info('Client bootstrap finished', { vpnStatus: vpn.status, wgSaved, hasApiKey: Boolean(apiKey) });
      if (vpn.status === 'active' && vpn.nodes.length > 0 && tunnel.isBinaryAvailable()) {
        await ensureEmbeddedTunnel().catch(() => {});
      }
      await refreshVpnHealth();
      return buildPublicStatus();
    })().finally(() => {
      bootstrapInFlight = null;
    });
    return bootstrapInFlight;
  }

  async function handleLogin(body) {
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ClawtaskError('INVALID_EMAIL', 'Enter a valid email address.', 400);
    }
    if (!password) {
      throw new ClawtaskError('PASSWORD_REQUIRED', 'Enter your password.', 400);
    }
    if (body?.deviceName) store.setDeviceName(sanitizeDeviceName(body.deviceName));
    else store.ensureDevice();

    const data = await client.login(email, password);
    if (data?.requires_2fa) {
      cleanup2fa();
      const tempTokenId = crypto.randomUUID();
      pending2fa.set(tempTokenId, {
        tempToken: data.temp_token,
        email,
        deviceName: body?.deviceName ? sanitizeDeviceName(body.deviceName) : null,
        expiresAt: Date.now() + TEMP_2FA_TTL_MS,
      });
      logger.info('Login requires 2FA verification');
      return { requires2fa: true, tempTokenId };
    }
    await ensureTokens(data, email);
    lastError = null;
    let bootstrapError = null;
    try {
      await runBootstrap({ deviceName: body?.deviceName });
    } catch (error) {
      bootstrapError = { code: error.code || 'BOOTSTRAP_FAILED', message: error.message };
      lastError = bootstrapError;
      logger.warn('Post-login bootstrap failed', { code: error.code });
    }
    return { requires2fa: false, status: buildPublicStatus(), ...(bootstrapError ? { bootstrapError } : {}) };
  }

  async function handleLogin2fa(body) {
    cleanup2fa();
    const tempTokenId = typeof body?.tempTokenId === 'string' ? body.tempTokenId : '';
    const totpCode = typeof body?.totpCode === 'string' ? body.totpCode.replace(/\s+/g, '') : '';
    if (!/^\d{6}$/.test(totpCode)) {
      throw new ClawtaskError('INVALID_TOTP', 'Enter the 6-digit verification code.', 400);
    }
    const entry = pending2fa.get(tempTokenId);
    if (!entry) {
      throw new ClawtaskError('TOTP_SESSION_EXPIRED', 'Two-factor session expired. Sign in again.', 401);
    }
    pending2fa.delete(tempTokenId);
    const data = await client.login2fa(entry.tempToken, totpCode);
    await ensureTokens(data, entry.email);
    lastError = null;
    const deviceName = body?.deviceName || entry.deviceName || undefined;
    let bootstrapError = null;
    try {
      await runBootstrap({ deviceName });
    } catch (error) {
      bootstrapError = { code: error.code || 'BOOTSTRAP_FAILED', message: error.message };
      lastError = bootstrapError;
    }
    return { requires2fa: false, status: buildPublicStatus(), ...(bootstrapError ? { bootstrapError } : {}) };
  }

  async function handleManualKey(body) {
    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!apiKey || apiKey.length > 8192 || /[\r\n\x00]/.test(apiKey)) {
      throw new ClawtaskError('INVALID_API_KEY', 'Enter a valid API key.', 400);
    }
    const apiBaseUrl = normalizeAiOrigin(body?.baseUrl || DEFAULT_AI_ORIGIN);
    store.saveSession({
      mode: 'manual-key',
      email: null,
      apiBaseUrl,
      apiKey,
      accessToken: null,
      refreshToken: null,
      vpn: { status: 'manual', reason: null, max_devices: null, nodes: [] },
      lastBootstrapAt: new Date().toISOString(),
    });
    lastError = null;
    logger.info('Saved manual relay API key');
    await refreshVpnHealth();
    return { status: buildPublicStatus() };
  }

  async function handleLogout() {
    const session = store.getSession();
    const warnings = [];
    let deviceReleased = false;
    let sessionRevoked = false;

    if (session?.mode === 'account') {
      const nodeDeviceId = session?.vpn?.nodes?.[0]?.device_id;
      if (nodeDeviceId) {
        let token = session.accessToken;
        try {
          if (!token && session.refreshToken) {
            const refreshed = await refreshAccessToken();
            token = refreshed.accessToken;
          }
          if (token) {
            await client.deleteDevice(token, nodeDeviceId);
            deviceReleased = true;
          }
        } catch (error) {
          warnings.push(`DEVICE_RELEASE_FAILED:${error.code || 'UNKNOWN'}`);
          logger.warn('Failed to release device slot during logout', { code: error.code });
        }
      }
      if (session.refreshToken) {
        try {
          await client.logout(session.refreshToken);
          sessionRevoked = true;
        } catch (error) {
          warnings.push(`SERVER_LOGOUT_FAILED:${error.code || 'UNKNOWN'}`);
          logger.warn('Failed to revoke refresh token during logout', { code: error.code });
        }
      }
    }

    await tunnel.stop();
    store.clearAll();
    lastVpnCheck = null;
    lastError = null;
    pending2fa.clear();
    logger.info('Local Clawtask credentials cleared', { deviceReleased, sessionRevoked });
    return { ok: true, deviceReleased, sessionRevoked, warnings, status: buildPublicStatus() };
  }

  async function getInternalCredentials() {
    let session = store.getSession();
    if (!session) throw new ClawtaskError('AUTH_REQUIRED', 'Sign in to Clawtask first.', 401);
    if (session.mode === 'account' && !session.apiKey && (session.accessToken || session.refreshToken)) {
      await runBootstrap();
      session = store.getSession();
    }
    if (!session?.apiKey) {
      throw new ClawtaskError('API_KEY_MISSING', 'No Clawtask API key is available. Sign in or re-bootstrap.', 401);
    }
    if (session.mode === 'account' && session?.vpn?.status === 'active' && !tunnel.internalProxy() && tunnel.isBinaryAvailable()) {
      await ensureEmbeddedTunnel().catch(() => {});
    }
    const apiBaseUrl = normalizeAiOrigin(session.apiBaseUrl || DEFAULT_AI_ORIGIN);
    const activeProxy = tunnel.internalProxy();
    return {
      apiBaseUrl,
      apiKey: session.apiKey,
      model: FIXED_MODEL,
      mode: session.mode,
      tunnel: activeProxy ? { running: true, ...activeProxy } : { running: false },
    };
  }

  const routes = [
    ['GET', '/health', () => ({ ready: true, service: 'clawtask-auth' })],
    ['GET', '/status', async () => {
      if (!lastVpnCheck || Date.now() - Date.parse(lastVpnCheck.checkedAt) > 10000) {
        await refreshVpnHealth().catch(() => {});
      }
      return buildPublicStatus();
    }],
    ['POST', '/login', async (req) => handleLogin(await readJson(req))],
    ['POST', '/login/2fa', async (req) => handleLogin2fa(await readJson(req))],
    ['POST', '/manual-key', async (req) => handleManualKey(await readJson(req))],
    ['POST', '/bootstrap', async (req) => {
      const body = await readJson(req);
      return { status: await runBootstrap({ deviceName: body?.deviceName }) };
    }],
    ['POST', '/device/name', async (req) => {
      const body = await readJson(req);
      store.setDeviceName(sanitizeDeviceName(body?.deviceName));
      return { status: buildPublicStatus() };
    }],
    ['POST', '/device/regenerate-keys', async () => {
      await tunnel.stop();
      store.regenerateKeypair();
      logger.info('WireGuard keypair regenerated locally');
      const session = store.getSession();
      if (session?.mode === 'account' && (session.accessToken || session.refreshToken)) {
        await runBootstrap();
      }
      return { status: buildPublicStatus() };
    }],
    ['POST', '/vpn/connect', async () => {
      const session = store.getSession();
      if (!session || session.mode !== 'account') {
        throw new ClawtaskError('AUTH_REQUIRED', 'Sign in with your Clawtask account to use the built-in VPN.', 401);
      }
      if (!session?.vpn?.nodes?.[0]) {
        await runBootstrap();
      }
      await ensureEmbeddedTunnel({ throwOnError: true });
      const vpn = await refreshVpnHealth();
      return { vpn, status: buildPublicStatus() };
    }],
    ['POST', '/vpn/disconnect', async () => {
      await tunnel.stop();
      lastVpnCheck = { connected: false, status: null, latencyMs: null, checkedAt: new Date().toISOString(), error: 'VPN_DISCONNECTED' };
      return { status: buildPublicStatus() };
    }],
    ['GET', '/vpn/health', async () => ({ vpn: await refreshVpnHealth(), status: buildPublicStatus() })],
    ['GET', '/vpn/config', (_req, res) => {
      const conf = store.readWireGuardConfig();
      if (!conf) throw new ClawtaskError('WG_CONFIG_MISSING', 'WireGuard configuration has not been generated yet.', 404);
      const buf = Buffer.from(conf, 'utf8');
      res.writeHead(200, {
        'content-type': 'text/plain; charset=utf-8',
        'content-length': buf.length,
        'content-disposition': 'attachment; filename="clawtask-ai.conf"',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(buf);
    }],
    ['POST', '/vpn/open-wireguard', async () => openInWireGuardApp(store.wgConfFile)],
    ['POST', '/test-chat', async (req) => {
      const body = await readJson(req);
      const creds = await getInternalCredentials();
      const vpn = await refreshVpnHealth();
      if (!vpn.connected) {
        throw new ClawtaskError('VPN_REQUIRED', 'Built-in VPN is not connected yet. Click Connect and wait for health check 200.', 403);
      }
      return client.testChat(creds.apiBaseUrl, creds.apiKey, body?.message, creds.tunnel?.running ? creds.tunnel : null);
    }],
    ['POST', '/logout', async () => handleLogout()],
    ['POST', '/internal/ai-credentials', async (req) => {
      verifyInternalAuth(req);
      return getInternalCredentials();
    }],
  ];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      for (const [method, pathname, handler] of routes) {
        if (req.method !== method || url.pathname !== pathname) continue;
        const result = await handler(req, res, url);
        if (result !== undefined) sendJson(res, 200, result);
        return;
      }
      throw new ClawtaskError('NOT_FOUND', `Route not found: ${req.method} ${url.pathname}`, 404);
    } catch (error) {
      const status = error instanceof ClawtaskError ? error.status : 500;
      const code = error instanceof ClawtaskError ? error.code : 'INTERNAL_ERROR';
      if (status >= 500) logger.error(`${req.method} ${url.pathname} failed`, { code, message: error.message });
      sendJson(res, status, { error: { service: 'clawtask-auth', code, message: error.message } });
    }
  });

  // 每次启动 App 自动重新领取一次（device_id 不变，不额外占用名额）
  const startupBootstrap = () => {
    if (skipStartupBootstrap) return;
    const session = store.getSession();
    if (session?.mode === 'account' && (session.accessToken || session.refreshToken)) {
      runBootstrap().catch((err) => {
        logger.warn('Startup bootstrap skipped', { code: err.code });
        ensureEmbeddedTunnel().catch(() => {});
      });
    } else if (session?.apiKey) {
      refreshVpnHealth().catch(() => {});
    }
  };

  return { server, startupBootstrap, store, client, tunnel, getStatus: buildPublicStatus };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || process.env.SEED_CLAWTASK_AUTH_PORT || 4510);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid PORT: ${port}`);
  const app = createClawtaskAuthService();
  app.server.listen(port, '127.0.0.1', () => {
    console.log(JSON.stringify({ t: new Date().toISOString(), level: 'info', service: 'clawtask-auth', msg: 'clawtask-auth listening', port }));
    app.startupBootstrap();
  });
  const stop = () => {
    app.tunnel.stop().finally(() => app.server.close(() => process.exit(0)));
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
