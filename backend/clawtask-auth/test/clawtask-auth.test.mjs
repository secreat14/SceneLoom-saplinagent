import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createClawtaskAuthService } from '../server.mjs';
import {
  buildWireGuardConfig,
  generateDeviceId,
  generateWireGuardKeypair,
  DEVICE_ID_RE,
} from '../lib/wireguard.mjs';
import { normalizeAiOrigin } from '../lib/client.mjs';
import { ClawtaskProvider } from '../../agent-runtime/providers/clawtask.mjs';
import { validateEngineSelection } from '../../agent-runtime/providers/contract.mjs';

function makeTempRoot(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clawtask-test-'));
  fs.mkdirSync(path.join(dir, 'local-secrets/runtime'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(dir, 'local-secrets/runtime/service-token'), 'test-service-token-123456\n', { mode: 0o600 });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('device id and X25519 WireGuard keypair match spec', () => {
  const id = generateDeviceId('macos');
  assert.match(id, DEVICE_ID_RE);
  const pair = generateWireGuardKeypair();
  assert.equal(Buffer.from(pair.privateKey, 'base64').length, 32);
  assert.equal(Buffer.from(pair.publicKey, 'base64').length, 32);
  assert.notEqual(pair.privateKey, pair.publicKey);
});

test('split-tunnel WireGuard config omits DNS and uses dynamic node values', () => {
  const pair = generateWireGuardKeypair();
  const node = {
    device_id: 'dev-001',
    endpoint: 'vpn.example.test:51820',
    server_public_key: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    address: '10.88.0.42/32',
    mtu: 1420,
    persistent_keepalive: 25,
  };
  const conf = buildWireGuardConfig(pair.privateKey, node);
  assert.match(conf, /PrivateKey = /);
  assert.match(conf, /Address = 10\.88\.0\.42\/32/);
  assert.match(conf, /MTU = 1420/);
  assert.match(conf, /PublicKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=/);
  assert.match(conf, /Endpoint = vpn\.example\.test:51820/);
  assert.match(conf, /AllowedIPs = 10\.88\.0\.1\/32/);
  assert.match(conf, /PersistentKeepalive = 25/);
  assert.doesNotMatch(conf, /^DNS\s*=/m);
});

test('normalizeAiOrigin rejects website domain clawtask.shop', () => {
  assert.equal(normalizeAiOrigin('http://10.88.0.1'), 'http://10.88.0.1');
  assert.equal(normalizeAiOrigin('http://10.88.0.1/v1'), 'http://10.88.0.1');
  assert.throws(() => normalizeAiOrigin('https://clawtask.shop'), (e) => e.code === 'VPN_REQUIRED');
  assert.throws(() => normalizeAiOrigin('https://api.clawtask.shop/v1'), (e) => e.code === 'VPN_REQUIRED');
});

test('validateEngineSelection locks clawtask to model auto', () => {
  assert.deepEqual(validateEngineSelection({ engine: 'clawtask' }), {
    engine: 'clawtask',
    providerId: 'clawtask-relay',
    modelId: 'auto',
  });
  assert.throws(
    () => validateEngineSelection({ engine: 'clawtask', providerId: 'clawtask-relay', modelId: 'gpt-4' }),
    (e) => e.code === 'INVALID_ENGINE_SELECTION',
  );
});

test('full Mode 2 flow: 2FA login, bootstrap, single-flight refresh, VPN health, test chat, internal creds, logout', async (t) => {
  const root = makeTempRoot(t);
  const calls = [];
  let refreshCalls = 0;
  let accessTokenVersion = 1;
  let currentRefresh = 'rt-v1';
  let vpnHealthy = false;
  let lastChatBody = null;

  const mockFetch = async (urlStr, opts = {}) => {
    const u = new URL(urlStr);
    calls.push(`${opts.method || 'GET'} ${u.origin}${u.pathname}`);
    const body = opts.body ? JSON.parse(opts.body) : null;

    if (u.origin === 'https://clawtask.shop' && u.pathname === '/api/v1/auth/login') {
      assert.equal(body.email, 'user@example.com');
      return Response.json({ code: 0, message: 'success', data: { requires_2fa: true, temp_token: 'tmp-secret-123' } });
    }
    if (u.origin === 'https://clawtask.shop' && u.pathname === '/api/v1/auth/login/2fa') {
      assert.equal(body.temp_token, 'tmp-secret-123');
      assert.equal(body.totp_code, '654321');
      return Response.json({ code: 0, message: 'success', data: { access_token: 'at-v1', refresh_token: 'rt-v1', expires_in: 86400 } });
    }
    if (u.origin === 'https://clawtask.shop' && u.pathname === '/api/v1/auth/refresh') {
      refreshCalls++;
      await new Promise((r) => setTimeout(r, 40));
      if (body.refresh_token !== currentRefresh) {
        return Response.json({ code: 401, reason: 'INVALID_REFRESH_TOKEN', message: 'rotated' }, { status: 401 });
      }
      accessTokenVersion++;
      currentRefresh = `rt-v${accessTokenVersion}`;
      return Response.json({ code: 0, message: 'success', data: { access_token: `at-v${accessTokenVersion}`, refresh_token: currentRefresh, expires_in: 86400 } });
    }
    if (u.origin === 'https://clawtask.shop' && u.pathname === '/api/v1/client/bootstrap') {
      if (opts.headers?.Authorization === 'Bearer at-v1' && refreshCalls === 0 && calls.filter((c) => c.endsWith('/client/bootstrap')).length === 2) {
        return Response.json({ code: 401, reason: 'TOKEN_EXPIRED', message: 'expired' }, { status: 401 });
      }
      assert.ok(body.device_id && body.wg_public_key && body.platform);
      return Response.json({
        code: 0,
        message: 'success',
        data: {
          api: { base_url: 'http://10.88.0.1/v1', key: 'sk-relay-secret-key-xyz' },
          vpn: {
            status: 'active',
            max_devices: 5,
            nodes: [{
              device_id: 'wg-node-777',
              endpoint: '198.51.100.9:51820',
              server_public_key: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=',
              address: '10.88.0.17/32',
              mtu: 1420,
              persistent_keepalive: 25,
            }],
          },
        },
      });
    }
    if (u.origin === 'https://clawtask.shop' && u.pathname === '/api/v1/client/devices/wg-node-777' && opts.method === 'DELETE') {
      return Response.json({ code: 0, message: 'success', data: { deleted: true } });
    }
    if (u.origin === 'https://clawtask.shop' && u.pathname === '/api/v1/auth/logout') {
      assert.equal(body.refresh_token, currentRefresh);
      return Response.json({ code: 0, message: 'success', data: {} });
    }
    if (u.origin === 'http://10.88.0.1' && u.pathname === '/health') {
      return vpnHealthy ? new Response('ok', { status: 200 }) : new Response('down', { status: 503 });
    }
    if (u.origin === 'http://10.88.0.1' && u.pathname === '/v1/chat/completions') {
      assert.equal(opts.headers?.Authorization, 'Bearer sk-relay-secret-key-xyz');
      lastChatBody = body;
      return Response.json({ choices: [{ message: { content: '你好！已通过 auto 模型回复。' } }] });
    }
    return new Response('not found', { status: 404 });
  };

  const { EmbeddedTunnelManager } = await import('../lib/tunnel.mjs');
  const noTunnel = new EmbeddedTunnelManager({ binaryPath: '/nonexistent/clawtask-vpn' });
  const app = createClawtaskAuthService({ root, fetchImpl: mockFetch, skipStartupBootstrap: true, tunnel: noTunnel });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  t.after(() => app.server.close());
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = (p, b, headers = {}) => fetch(`${base}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) });

  // 1. Login -> requires 2FA (temp_token not returned)
  const loginRes = await post('/login', { email: 'user@example.com', password: 'super-secret-password', deviceName: 'Test Mac' });
  const loginJson = await loginRes.json();
  assert.equal(loginRes.status, 200);
  assert.equal(loginJson.requires2fa, true);
  assert.ok(loginJson.tempTokenId);
  assert.equal(JSON.stringify(loginJson).includes('tmp-secret-123'), false);

  // 2. Complete 2FA -> auto bootstrap
  const tfaRes = await post('/login/2fa', { tempTokenId: loginJson.tempTokenId, totpCode: '654321' });
  const tfaJson = await tfaRes.json();
  assert.equal(tfaRes.status, 200);
  assert.equal(tfaJson.status.loggedIn, true);
  assert.equal(tfaJson.status.model, 'auto');
  assert.equal(tfaJson.status.hasApiKey, true);
  assert.equal(tfaJson.status.hasWgConfig, true);
  assert.equal(tfaJson.status.vpn.connected, false);
  // Secrets must NEVER appear in public status
  const statusStr = JSON.stringify(tfaJson);
  assert.equal(statusStr.includes('sk-relay-secret-key-xyz'), false);
  assert.equal(statusStr.includes('at-v1'), false);
  assert.equal(statusStr.includes('rt-v1'), false);
  assert.equal(statusStr.includes('wgPrivateKey'), false);

  // 3. Test chat blocked when VPN offline
  const chatFail = await post('/test-chat', { message: 'hello' });
  assert.equal(chatFail.status, 403);
  assert.equal((await chatFail.json()).error.code, 'VPN_REQUIRED');

  // 4. Concurrent bootstrap triggering 401 -> single-flight refresh executes only ONCE
  const [b1, b2] = await Promise.all([post('/bootstrap', {}), post('/bootstrap', {})]);
  assert.equal(b1.status, 200);
  assert.equal(b2.status, 200);
  assert.equal(refreshCalls, 1);

  // 5. Turn VPN healthy -> test-chat succeeds with model: 'auto'
  vpnHealthy = true;
  const chatOk = await post('/test-chat', { message: 'hi' });
  const chatJson = await chatOk.json();
  assert.equal(chatOk.status, 200);
  assert.equal(chatJson.ok, true);
  assert.equal(lastChatBody.model, 'auto');

  // 6. Download .conf has split-tunnel AllowedIPs and no DNS
  const confRes = await fetch(`${base}/vpn/config`);
  assert.equal(confRes.status, 200);
  assert.match(confRes.headers.get('content-disposition'), /attachment/);
  const confText = await confRes.text();
  assert.match(confText, /AllowedIPs = 10\.88\.0\.1\/32/);
  assert.doesNotMatch(confText, /^DNS\s*=/m);

  // 7. Internal credentials require service-token
  const unauthCreds = await post('/internal/ai-credentials', {});
  assert.equal(unauthCreds.status, 401);
  const authCreds = await post('/internal/ai-credentials', {}, { Authorization: 'Bearer test-service-token-123456' });
  const credsJson = await authCreds.json();
  assert.equal(authCreds.status, 200);
  assert.equal(credsJson.apiKey, 'sk-relay-secret-key-xyz');
  assert.equal(credsJson.model, 'auto');

  // 8. Logout releases device slot, revokes refresh token, clears local files
  const outRes = await post('/logout', {});
  const outJson = await outRes.json();
  assert.equal(outRes.status, 200);
  assert.equal(outJson.deviceReleased, true);
  assert.equal(outJson.sessionRevoked, true);
  assert.equal(outJson.status.loggedIn, false);
  assert.equal(fs.existsSync(path.join(root, 'local-secrets/clawtask/session.json')), false);
  assert.equal(fs.existsSync(path.join(root, 'local-secrets/clawtask/wireguard.conf')), false);
  assert.equal(fs.existsSync(path.join(root, 'local-secrets/clawtask/device.json')), false);
});

test('ClawtaskProvider streams /v1/messages with Bearer auth and fixed model auto', async (t) => {
  const root = makeTempRoot(t);
  let capturedHeaders = null;
  let capturedBody = null;
  const mockServer = http.createServer((req, res) => {
    if (req.url === '/internal/ai-credentials') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ apiBaseUrl: 'http://10.88.0.1', apiKey: 'sk-provider-test', model: 'auto' }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => mockServer.listen(0, '127.0.0.1', r));
  t.after(() => mockServer.close());
  process.env.SEED_CLAWTASK_AUTH_PORT = String(mockServer.address().port);

  const mockFetch = async (urlStr, opts = {}) => {
    if (urlStr.startsWith('http://127.0.0.1:')) return fetch(urlStr, opts);
    if (urlStr === 'http://10.88.0.1/health') return new Response('ok', { status: 200 });
    if (urlStr === 'http://10.88.0.1/v1/messages') {
      capturedHeaders = opts.headers;
      capturedBody = JSON.parse(opts.body);
      const sse = [
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello from relay"}}\n\n',
        'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n',
      ].join('');
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return new Response('not found', { status: 404 });
  };

  const events = [];
  const provider = new ClawtaskProvider({
    root,
    mcpEnv: {},
    instructions: 'Test instructions',
    onEvent: (_run, ev) => events.push(ev),
    fetchImpl: mockFetch,
  });
  // Stub MCP connection for isolated unit test
  provider.mcp.connect = async () => [{ name: 'test_tool', description: 'desc', inputSchema: { type: 'object' } }];
  t.after(() => provider.close());

  const run = { session: { threadId: null }, cancelRequested: false, save: async () => {} };
  await provider.execute(run, 'ping');

  assert.equal(capturedHeaders.Authorization, 'Bearer sk-provider-test');
  assert.equal(capturedBody.model, 'auto');
  assert.equal(capturedBody.stream, true);
  assert.ok(events.some((e) => e.type === 'text' && e.delta === 'Hello from relay'));
  assert.ok(events.some((e) => e.type === 'done' && e.status === 'completed'));
});

test('embedded Go WireGuard tunnel helper starts in userspace, enforces token, and stops cleanly', async (t) => {
  const { EmbeddedTunnelManager } = await import('../lib/tunnel.mjs');
  const mgr = new EmbeddedTunnelManager();
  assert.equal(mgr.isBinaryAvailable(), true, 'clawtask-vpn binary should be built');
  const pair = generateWireGuardKeypair();
  const serverPair = generateWireGuardKeypair();
  const st = await mgr.start({
    privateKey: pair.privateKey,
    node: {
      endpoint: '127.0.0.1:51820',
      server_public_key: serverPair.publicKey,
      address: '10.88.0.99/32',
      mtu: 1420,
      persistent_keepalive: 25,
    },
    targetOrigin: 'http://10.88.0.1',
  });
  t.after(() => mgr.stop());
  assert.equal(st.running, true);
  assert.equal(st.state, 'running');
  const proxy = mgr.internalProxy();
  assert.ok(proxy?.proxyUrl && proxy?.proxyToken);
  const unauth = await fetch(`${proxy.proxyUrl}/__tunnel/status`);
  assert.equal(unauth.status, 401);
  const auth = await fetch(`${proxy.proxyUrl}/__tunnel/status`, {
    headers: { 'X-Clawtask-Tunnel-Token': proxy.proxyToken },
  });
  assert.equal(auth.status, 200);
  const info = await auth.json();
  assert.equal(info.running, true);
  assert.equal(info.target, 'http://10.88.0.1');
  const stopped = await mgr.stop();
  assert.equal(stopped.running, false);
  assert.equal(stopped.state, 'stopped');
});

test('ClawtaskProvider routes /health and /v1/messages through embedded tunnel proxy with token', async (t) => {
  const root = makeTempRoot(t);
  const seen = [];
  const mockServer = http.createServer((req, res) => {
    if (req.url === '/internal/ai-credentials') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        apiBaseUrl: 'http://10.88.0.1',
        apiKey: 'sk-tunnel-test',
        model: 'auto',
        tunnel: { running: true, proxyUrl: 'http://127.0.0.1:49999', proxyToken: 'tok-xyz-1234567890' },
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => mockServer.listen(0, '127.0.0.1', r));
  t.after(() => mockServer.close());
  process.env.SEED_CLAWTASK_AUTH_PORT = String(mockServer.address().port);

  const mockFetch = async (urlStr, opts = {}) => {
    if (urlStr.startsWith(`http://127.0.0.1:${mockServer.address().port}`)) return fetch(urlStr, opts);
    seen.push({ url: urlStr, headers: opts.headers });
    if (urlStr === 'http://127.0.0.1:49999/health') return new Response('ok', { status: 200 });
    if (urlStr === 'http://127.0.0.1:49999/v1/messages') {
      const sse = [
        'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Tunnel OK"}}\n\n',
        'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n',
      ].join('');
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return new Response('unexpected', { status: 500 });
  };

  const events = [];
  const provider = new ClawtaskProvider({
    root,
    mcpEnv: {},
    instructions: 'Test',
    onEvent: (_run, ev) => events.push(ev),
    fetchImpl: mockFetch,
  });
  provider.mcp.connect = async () => [];
  t.after(() => provider.close());
  await provider.execute({ session: { threadId: null }, cancelRequested: false, save: async () => {} }, 'hi');

  assert.equal(seen.length, 2);
  assert.equal(seen[0].url, 'http://127.0.0.1:49999/health');
  assert.equal(seen[0].headers['X-Clawtask-Tunnel-Token'], 'tok-xyz-1234567890');
  assert.equal(seen[1].url, 'http://127.0.0.1:49999/v1/messages');
  assert.equal(seen[1].headers['X-Clawtask-Tunnel-Token'], 'tok-xyz-1234567890');
  assert.equal(seen[1].headers.Authorization, 'Bearer sk-tunnel-test');
  assert.ok(events.some((e) => e.type === 'text' && e.delta === 'Tunnel OK'));
});
