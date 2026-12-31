// local-secrets/clawtask/ 本地安全存储与 project-secrets.json 总账同步。
// 目录 0700，敏感文件 0600；原子写入；总账只记录路径与状态，绝不写入密钥值。
import fs from 'node:fs';
import path from 'node:path';
import {
  buildWireGuardConfig,
  currentPlatform,
  defaultDeviceName,
  generateDeviceId,
  generateWireGuardKeypair,
} from './wireguard.mjs';

function ensurePrivateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || st.isSymbolicLink()) {
    throw Object.assign(new Error(`Unsafe secret directory: ${path.basename(dir)}`), { code: 'STORAGE_UNSAFE', status: 500 });
  }
  try { fs.chmodSync(dir, 0o700); } catch { /* ignore on non-POSIX */ }
}

function writePrivateAtomic(filePath, content) {
  const dir = path.dirname(filePath);
  ensurePrivateDir(dir);
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  try { fs.chmodSync(tmp, 0o600); } catch { /* ignore */ }
  fs.renameSync(tmp, filePath);
  try { fs.chmodSync(filePath, 0o600); } catch { /* ignore */ }
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export class ClawtaskStore {
  constructor(root) {
    this.root = root;
    this.dir = path.join(root, 'local-secrets', 'clawtask');
    this.deviceFile = path.join(this.dir, 'device.json');
    this.sessionFile = path.join(this.dir, 'session.json');
    this.wgConfFile = path.join(this.dir, 'wireguard.conf');
    this.ledgerFile = path.join(root, 'local-secrets', 'notes', 'project-secrets.json');
  }

  ensureDevice() {
    ensurePrivateDir(this.dir);
    let device = readJsonSafe(this.deviceFile);
    if (!device || !device.deviceId || !device.wgPrivateKey || !device.wgPublicKey) {
      const pair = generateWireGuardKeypair();
      device = {
        schemaVersion: 1,
        deviceId: device?.deviceId || generateDeviceId(currentPlatform()),
        deviceName: device?.deviceName || defaultDeviceName(),
        platform: currentPlatform(),
        wgPrivateKey: pair.privateKey,
        wgPublicKey: pair.publicKey,
        keyCreatedAt: pair.createdAt,
        createdAt: device?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      writePrivateAtomic(this.deviceFile, JSON.stringify(device, null, 2) + '\n');
    }
    return device;
  }

  getDevice() {
    return readJsonSafe(this.deviceFile);
  }

  setDeviceName(name) {
    const device = this.ensureDevice();
    device.deviceName = name;
    device.updatedAt = new Date().toISOString();
    writePrivateAtomic(this.deviceFile, JSON.stringify(device, null, 2) + '\n');
    return device;
  }

  regenerateKeypair() {
    const device = this.ensureDevice();
    const pair = generateWireGuardKeypair();
    device.wgPrivateKey = pair.privateKey;
    device.wgPublicKey = pair.publicKey;
    device.keyCreatedAt = pair.createdAt;
    device.updatedAt = new Date().toISOString();
    writePrivateAtomic(this.deviceFile, JSON.stringify(device, null, 2) + '\n');
    // 旧的 .conf 使用旧私钥，必须删除避免误导
    try { fs.rmSync(this.wgConfFile, { force: true }); } catch { /* ignore */ }
    return device;
  }

  getSession() {
    return readJsonSafe(this.sessionFile);
  }

  saveSession(session) {
    ensurePrivateDir(this.dir);
    const next = {
      schemaVersion: 1,
      ...session,
      updatedAt: new Date().toISOString(),
    };
    writePrivateAtomic(this.sessionFile, JSON.stringify(next, null, 2) + '\n');
    this.syncLedger(next);
    return next;
  }

  saveWireGuardConfig(vpnNode) {
    const device = this.ensureDevice();
    const confText = buildWireGuardConfig(device.wgPrivateKey, vpnNode);
    writePrivateAtomic(this.wgConfFile, confText);
    return this.wgConfFile;
  }

  hasWireGuardConfig() {
    return fs.existsSync(this.wgConfFile);
  }

  readWireGuardConfig() {
    if (!fs.existsSync(this.wgConfFile)) return null;
    return fs.readFileSync(this.wgConfFile, 'utf8');
  }

  clearAll() {
    for (const file of [this.sessionFile, this.wgConfFile, this.deviceFile]) {
      try { fs.rmSync(file, { force: true }); } catch { /* ignore */ }
    }
    this.syncLedger(null);
  }

  /**
   * 仅更新总账元数据（路径与状态），绝不写入任何密钥、密码、令牌或私钥值。
   */
  syncLedger(session) {
    try {
      const notesDir = path.dirname(this.ledgerFile);
      ensurePrivateDir(notesDir);
      let ledger = readJsonSafe(this.ledgerFile);
      if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger)) {
        ledger = {
          schema_version: 1,
          project: { name: path.basename(this.root), root: this.root },
          credentials: [],
        };
      }
      if (!Array.isArray(ledger.credentials)) ledger.credentials = [];
      const today = new Date().toISOString().slice(0, 10);
      const entries = [
        {
          id: 'clawtask-relay-session',
          category: 'account-login',
          service: 'clawtask-auth',
          environment: 'local',
          purpose: 'Clawtask relay login session and API key (model fixed to auto)',
          credential_file: '../clawtask/session.json',
          official_reference: 'backend/clawtask-auth/REFERENCES.md',
          status: session?.apiKey || session?.refreshToken ? 'configured' : 'cleared',
          updated_at: new Date().toISOString(),
        },
        {
          id: 'clawtask-wireguard-device',
          category: 'vpn-keypair',
          service: 'clawtask-auth',
          environment: 'local',
          purpose: 'Device-local WireGuard X25519 keypair and split-tunnel config (AllowedIPs=10.88.0.1/32)',
          credential_file: '../clawtask/device.json',
          official_reference: 'backend/clawtask-auth/REFERENCES.md',
          status: fs.existsSync(this.wgConfFile) ? 'configured' : session ? 'pending' : 'cleared',
          updated_at: new Date().toISOString(),
        },
      ];
      for (const entry of entries) {
        const idx = ledger.credentials.findIndex((item) => item?.id === entry.id);
        if (idx < 0) ledger.credentials.push(entry);
        else ledger.credentials[idx] = { ...ledger.credentials[idx], ...entry };
      }
      if (!ledger.project || typeof ledger.project !== 'object') {
        ledger.project = { name: path.basename(this.root), root: this.root };
      }
      ledger.project.last_updated = today;
      writePrivateAtomic(this.ledgerFile, JSON.stringify(ledger, null, 2) + '\n');
    } catch { /* 总账同步失败不应阻断安全退出或登录状态保存 */ }
  }
}
