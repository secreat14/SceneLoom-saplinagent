// 脱敏与日志工具：所有密钥、密码、令牌、WireGuard 私钥绝不进入日志或错误文案。
import fs from 'node:fs';
import path from 'node:path';

export function createRedactor(secrets = []) {
  const list = secrets.filter((s) => typeof s === 'string' && s.length >= 4);
  return (input) => {
    let out = String(input ?? '');
    for (const s of list) out = out.split(s).join('[redacted]');
    out = out
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
      .replace(/PrivateKey\s*=\s*\S+/gi, 'PrivateKey = [redacted]')
      .replace(/(?:sk-|eyJ)[A-Za-z0-9._-]{12,}/g, '[redacted]');
    return out.slice(0, 1200);
  };
}

export function createLogger(root, service = 'clawtask-auth') {
  const dir = path.join(root, 'logs', service);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const day = () => new Date().toISOString().slice(0, 10);
  let lastCleaned = '';
  const clean = () => {
    const today = day();
    if (lastCleaned === today) return;
    lastCleaned = today;
    const cutoff = Date.now() - 30 * 86400e3;
    try {
      for (const entry of fs.readdirSync(dir)) {
        const m = entry.match(/-(\d{4}-\d{2}-\d{2})\.log$/);
        if (m && Date.parse(m[1]) < cutoff) fs.rmSync(path.join(dir, entry), { force: true });
      }
    } catch { /* ignore retention failures */ }
  };
  const redact = createRedactor();
  const sanitize = (obj) => {
    if (!obj || typeof obj !== 'object') return undefined;
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (/pass|token|secret|key|auth|priv|conf/i.test(k) && !/hasKey|hasWgKeypair|hasWgConfig|hasApiKey|tokenExpiresAt|refreshExpiresAt|keyType/i.test(k)) {
        out[k] = '[redacted]';
      } else if (typeof v === 'string') {
        out[k] = redact(v);
      } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
        out[k] = v;
      }
    }
    return out;
  };
  const write = (level, msg, extra) => {
    clean();
    const record = { t: new Date().toISOString(), level, service, msg: redact(msg), ...(extra ? { extra: sanitize(extra) } : {}) };
    const line = JSON.stringify(record);
    fs.appendFile(path.join(dir, `${service}-${day()}.log`), line + '\n', { mode: 0o600 }, () => {});
    if (level === 'error') console.error(line);
    else console.log(line);
  };
  return {
    info: (m, e) => write('info', m, e),
    warn: (m, e) => write('warn', m, e),
    error: (m, e) => write('error', m, e),
  };
}
