// 教学视频工作台的同源代理：浏览器 /api/video/* → video-studio（去掉 /api/video 前缀）。
// 网关只把 /api/* 交给 Agent，所以业务服务经这里暴露给前端。原样转发方法、Range、请求体与响应流（视频可拖动播放）。
import http from 'node:http';

const PASS_REQ = ['content-type', 'content-length', 'range', 'accept', 'if-none-match', 'if-modified-since'];
const PASS_RES = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'content-disposition', 'x-content-type-options', 'etag', 'last-modified'];

export function isVideoRoute(pathname) {
  return pathname === '/api/video' || pathname.startsWith('/api/video/');
}

export function proxyVideo(req, res, url) {
  const port = Number(process.env.SEED_VIDEO_STUDIO_PORT);
  const fail = (status, code, message) => {
    if (res.headersSent) { res.destroy(); return; }
    const body = Buffer.from(JSON.stringify({ error: { service: 'agent-runtime', code, message } }));
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length });
    res.end(body);
  };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return fail(503, 'VIDEO_STUDIO_UNAVAILABLE', '教学视频服务未启动（缺少 SEED_VIDEO_STUDIO_PORT），请在设置里重启应用');
  const headers = {};
  for (const k of PASS_REQ) if (req.headers[k]) headers[k] = req.headers[k];
  const upstream = http.request({ host: '127.0.0.1', port, method: req.method, path: (url.pathname.slice('/api/video'.length) || '/') + url.search, headers, timeout: 120000 }, (up) => {
    const out = {};
    for (const k of PASS_RES) if (up.headers[k]) out[k] = up.headers[k];
    res.writeHead(up.statusCode || 502, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
  upstream.on('error', (e) => fail(502, 'VIDEO_STUDIO_FAILED', '教学视频服务无响应：' + e.message));
  res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
  req.pipe(upstream);
}
