// 本机设备 ID、WireGuard X25519 密钥对与分流配置生成。
// 私钥只保存在本机 local-secrets/clawtask/（0600），绝不离开设备，绝不进入日志。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const ALLOWED_AI_IPS = '10.88.0.1/32';
export const DEVICE_ID_RE = /^[A-Za-z0-9._-]{8,128}$/;

export function currentPlatform() {
  if (process.platform === 'darwin') return 'macos';
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'linux') return 'linux';
  return 'web';
}

export function defaultDeviceName() {
  const plat = currentPlatform();
  const label = plat === 'macos' ? 'macOS' : plat === 'windows' ? 'Windows' : plat === 'linux' ? 'Linux' : 'Desktop';
  return `ai视频工作台 (${label})`;
}

export function sanitizeDeviceName(input) {
  const cleaned = String(input ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 64);
  return cleaned || defaultDeviceName();
}

export function generateDeviceId(platform = currentPlatform()) {
  const id = `sapling-${platform}-${crypto.randomBytes(12).toString('hex')}`;
  if (!DEVICE_ID_RE.test(id)) throw new Error('Generated invalid device_id');
  return id;
}

/**
 * 使用 Node 内置 X25519 生成 WireGuard 兼容的 32 字节原始公钥/私钥（标准 Base64）。
 * DER PKCS8 (48 字节) 和 SPKI (44 字节) 的最后 32 字节分别为原始私钥和原始公钥。
 */
export function generateWireGuardKeypair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const privDer = privateKey.export({ format: 'der', type: 'pkcs8' });
  const pubDer = publicKey.export({ format: 'der', type: 'spki' });
  const privRaw = privDer.subarray(privDer.length - 32);
  const pubRaw = pubDer.subarray(pubDer.length - 32);
  if (privRaw.length !== 32 || pubRaw.length !== 32) {
    throw new Error('Failed to export 32-byte X25519 WireGuard keypair');
  }
  return {
    privateKey: privRaw.toString('base64'),
    publicKey: pubRaw.toString('base64'),
    createdAt: new Date().toISOString(),
  };
}

/**
 * 根据服务端返回的 vpn.nodes[0] 生成分流 WireGuard 配置（不写死服务器字段）。
 * 按规范：不设 DNS，AllowedIPs 仅放行 10.88.0.1/32，Address 原样使用。
 */
export function buildWireGuardConfig(privateKey, node, allowedIps = ALLOWED_AI_IPS) {
  if (!privateKey || typeof privateKey !== 'string') throw new Error('Missing local WireGuard private key');
  if (!node || typeof node !== 'object') throw new Error('Missing VPN node configuration');
  const required = ['endpoint', 'server_public_key', 'address'];
  for (const field of required) {
    const val = node[field];
    if (typeof val !== 'string' || !val.trim() || /[\r\n\x00]/.test(val)) {
      throw new Error(`Invalid VPN node field: ${field}`);
    }
  }
  const lines = [
    '[Interface]',
    `PrivateKey = ${privateKey.trim()}`,
    `Address = ${node.address.trim()}`,
  ];
  if (node.mtu !== undefined && node.mtu !== null && Number.isInteger(Number(node.mtu)) && Number(node.mtu) > 0) {
    lines.push(`MTU = ${Number(node.mtu)}`);
  }
  lines.push('');
  lines.push('[Peer]');
  lines.push(`PublicKey = ${node.server_public_key.trim()}`);
  lines.push(`Endpoint = ${node.endpoint.trim()}`);
  lines.push(`AllowedIPs = ${allowedIps}`);
  if (
    node.persistent_keepalive !== undefined &&
    node.persistent_keepalive !== null &&
    Number.isInteger(Number(node.persistent_keepalive)) &&
    Number(node.persistent_keepalive) > 0
  ) {
    lines.push(`PersistentKeepalive = ${Number(node.persistent_keepalive)}`);
  }
  return lines.join('\n') + '\n';
}

export function isWireGuardAppInstalled() {
  if (process.platform !== 'darwin') return false;
  return fs.existsSync('/Applications/WireGuard.app');
}

/**
 * 在 macOS 上用系统 WireGuard.app 打开生成的配置文件以便一键导入。
 * 使用 execFile，不经过 shell，绝无命令注入风险。
 */
export function openInWireGuardApp(confPath) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'darwin') {
      return reject(Object.assign(new Error('Auto-open is only supported on macOS. Download the .conf file and import it into WireGuard.'), { code: 'PLATFORM_UNSUPPORTED', status: 400 }));
    }
    if (!fs.existsSync('/Applications/WireGuard.app')) {
      return reject(Object.assign(new Error('WireGuard.app is not installed in /Applications. Download it from https://www.wireguard.com/install/'), { code: 'WIREGUARD_NOT_INSTALLED', status: 404 }));
    }
    if (!fs.existsSync(confPath)) {
      return reject(Object.assign(new Error('WireGuard configuration file has not been generated yet.'), { code: 'WG_CONFIG_MISSING', status: 404 }));
    }
    const resolved = path.resolve(confPath);
    execFile('open', ['-a', 'WireGuard', resolved], { timeout: 10000 }, (error) => {
      if (error) return reject(Object.assign(new Error('Failed to open WireGuard.app with the configuration file.'), { code: 'WIREGUARD_OPEN_FAILED', status: 500 }));
      resolve({ opened: true });
    });
  });
}
