// Clawtask 登录与 VPN 管理同源代理：浏览器 /api/auth/clawtask/* → clawtask-auth（去掉前缀）。
// 严格禁止浏览器访问 /internal/* 内部凭据接口。
import http from 'node:http';

const PASS_REQ = ['content-type', 'content-length', 'accept'];
const PASS_RES = ['content-type', 'content-length', 'cache-control', 'content-disposition', 'x-content-type-options'];

export function isClawtaskRoute(pathname) {
  return pathname === '/api/auth/clawtask' || pathname.startsWith('/api/auth/clawtask/');
}

export function proxyClawtask(req, res, url) {
  const port = Number(process.env.SEED_CLAWTASK_AUTH_PORT);
  const fail = (status, code, message) => {
    if (res.headersSent) { res.destroy(); return; }
    const body = Buffer.from(JSON.stringify({ error: { service: 'agent-runtime', code, message } }));
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store' });
    res.end(body);
  };
  const subpath = url.pathname.slice('/api/auth/clawtask'.length) || '/';
  if (subpath === '/internal' || subpath.startsWith('/internal/')) {
    return fail(403, 'FORBIDDEN', 'Internal credential endpoints are not accessible from the browser.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return fail(503, 'CLAWTASK_AUTH_UNAVAILABLE', 'Clawtask auth service is not running (missing SEED_CLAWTASK_AUTH_PORT). Restart the app in Settings.');
  }
  const headers = {};
  for (const k of PASS_REQ) if (req.headers[k]) headers[k] = req.headers[k];
  const upstream = http.request({
    host: '127.0.0.1',
    port,
    method: req.method,
    path: subpath + url.search,
    headers,
    timeout: 45000,
  }, (up) => {
    const out = {};
    for (const k of PASS_RES) if (up.headers[k]) out[k] = up.headers[k];
    res.writeHead(up.statusCode || 502, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
  upstream.on('error', (e) => fail(502, 'CLAWTASK_AUTH_FAILED', `Clawtask auth service unreachable: ${e.message}`));
  res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
  req.pipe(upstream);
}
