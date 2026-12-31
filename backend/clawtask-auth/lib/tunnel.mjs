// 内置用户态 WireGuard 隧道管理器：
// 启停 backend/clawtask-auth/vpn-tunnel/bin/clawtask-vpn 子进程，通过 STDIN 传入私钥配置（不进 argv/env/日志）。
// 对外仅暴露带随机令牌的本机 loopback 代理地址，供 clawtask-auth 与 agent-runtime 内部调用。
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_AI_IPS } from './wireguard.mjs';

const DEFAULT_BINARY = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../vpn-tunnel/bin/clawtask-vpn',
);

export class EmbeddedTunnelManager {
  constructor({ binaryPath = DEFAULT_BINARY, logger = null } = {}) {
    this.binaryPath = binaryPath;
    this.logger = logger;
    this.child = null;
    this.proxyUrl = null;
    this.proxyToken = null;
    this.state = 'stopped'; // 'stopped' | 'starting' | 'running' | 'error'
    this.endpoint = null;
    this.startedAt = null;
    this.lastError = null;
    this.startPromise = null;
    this.configSignature = null;
  }

  isBinaryAvailable() {
    try {
      fs.accessSync(this.binaryPath, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }

  status() {
    return {
      binaryAvailable: this.isBinaryAvailable(),
      state: this.state,
      running: this.state === 'running' && Boolean(this.proxyUrl),
      endpoint: this.endpoint,
      startedAt: this.startedAt,
      error: this.lastError,
    };
  }

  internalProxy() {
    if (this.state !== 'running' || !this.proxyUrl || !this.proxyToken) return null;
    return { proxyUrl: this.proxyUrl, proxyToken: this.proxyToken };
  }

  async start({ privateKey, node, targetOrigin, allowedIps = ALLOWED_AI_IPS }) {
    if (!this.isBinaryAvailable()) {
      const err = { code: 'TUNNEL_BINARY_MISSING', message: 'Built-in VPN helper binary is not built.' };
      this.state = 'error';
      this.lastError = err;
      throw Object.assign(new Error(err.message), { code: err.code, status: 503 });
    }
    if (!privateKey || !node?.server_public_key || !node?.endpoint || !node?.address) {
      throw Object.assign(new Error('Incomplete WireGuard node configuration.'), { code: 'WG_NODE_INCOMPLETE', status: 400 });
    }

    const sig = crypto.createHash('sha256')
      .update(`${privateKey}|${node.server_public_key}|${node.endpoint}|${node.address}|${node.mtu ?? ''}|${node.persistent_keepalive ?? ''}|${targetOrigin}`)
      .digest('hex');

    if (this.state === 'running' && this.configSignature === sig) {
      return this.status();
    }
    if (this.startPromise) {
      await this.startPromise.catch(() => {});
      if (this.state === 'running' && this.configSignature === sig) return this.status();
    }

    await this.stop();

    const token = crypto.randomBytes(24).toString('hex');
    const payload = JSON.stringify({
      privateKey,
      address: String(node.address),
      mtu: Number(node.mtu) > 0 ? Number(node.mtu) : 1420,
      serverPublicKey: String(node.server_public_key),
      endpoint: String(node.endpoint),
      allowedIps,
      persistentKeepalive: Number(node.persistent_keepalive) > 0 ? Number(node.persistent_keepalive) : 25,
      targetOrigin,
      proxyToken: token,
    });

    this.state = 'starting';
    this.lastError = null;
    this.configSignature = sig;

    this.startPromise = new Promise((resolve, reject) => {
      let settled = false;
      let buf = '';
      const child = spawn(this.binaryPath, [], {
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true,
      });
      this.child = child;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.state = 'error';
        this.lastError = { code: 'TUNNEL_START_TIMEOUT', message: 'Built-in VPN tunnel timed out while starting.' };
        try { child.kill('SIGTERM'); } catch { /* ignore */ }
        reject(Object.assign(new Error(this.lastError.message), { code: this.lastError.code, status: 504 }));
      }, 15000);

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        buf += chunk;
        const nl = buf.indexOf('\n');
        if (nl < 0 || settled) return;
        const line = buf.slice(0, nl).trim();
        let msg = null;
        try { msg = JSON.parse(line); } catch { msg = null; }
        clearTimeout(timer);
        settled = true;
        if (msg?.ready && typeof msg.proxyUrl === 'string') {
          this.proxyUrl = msg.proxyUrl;
          this.proxyToken = token;
          this.endpoint = msg.endpoint || node.endpoint;
          this.startedAt = new Date().toISOString();
          this.state = 'running';
          this.lastError = null;
          this.logger?.info('Embedded WireGuard tunnel started', { endpoint: this.endpoint });
          resolve(this.status());
        } else {
          const errCode = msg?.error?.code || 'TUNNEL_START_FAILED';
          const errMsg = msg?.error?.message || 'Built-in VPN tunnel failed to start.';
          this.state = 'error';
          this.lastError = { code: errCode, message: errMsg };
          this.logger?.warn('Embedded WireGuard tunnel failed to start', { code: errCode });
          reject(Object.assign(new Error(errMsg), { code: errCode, status: 502 }));
        }
      });

      child.on('error', (err) => {
        if (settled) return;
        clearTimeout(timer);
        settled = true;
        this.state = 'error';
        this.lastError = { code: 'TUNNEL_SPAWN_ERROR', message: err.message };
        reject(Object.assign(new Error(err.message), { code: 'TUNNEL_SPAWN_ERROR', status: 500 }));
      });

      child.on('exit', (code, signal) => {
        if (this.child === child) {
          this.child = null;
          this.proxyUrl = null;
          this.proxyToken = null;
          this.startedAt = null;
          this.configSignature = null;
          if (this.state === 'running') {
            this.state = 'stopped';
            this.logger?.warn('Embedded WireGuard tunnel exited', { code, signal });
          } else if (!settled) {
            clearTimeout(timer);
            settled = true;
            this.state = 'error';
            this.lastError = { code: 'TUNNEL_EXITED', message: `Tunnel exited unexpectedly (${signal || code})` };
            reject(Object.assign(new Error(this.lastError.message), { code: 'TUNNEL_EXITED', status: 502 }));
          }
        }
      });

      // Write newline-delimited config over STDIN and keep STDIN open; EOF or "quit\n" stops the helper.
      child.stdin.write(payload + '\n');
    }).finally(() => {
      this.startPromise = null;
    });

    return this.startPromise;
  }

  async stop() {
    const child = this.child;
    this.child = null;
    this.proxyUrl = null;
    this.proxyToken = null;
    this.startedAt = null;
    this.endpoint = null;
    this.configSignature = null;
    this.state = 'stopped';
    if (!child || child.killed || child.exitCode !== null) return this.status();
    await new Promise((resolve) => {
      const done = () => { clearTimeout(killTimer); resolve(); };
      const killTimer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        done();
      }, 2500);
      child.once('exit', done);
      try { child.stdin.end('quit\n'); } catch { /* ignore */ }
      try { child.kill('SIGTERM'); } catch { done(); }
    });
    this.logger?.info('Embedded WireGuard tunnel stopped');
    return this.status();
  }
}
