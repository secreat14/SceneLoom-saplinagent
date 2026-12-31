// Clawtask 账号登录、2FA、WireGuard VPN 分流配置与连通测试组件。
// 挂载在 PageHeader.tsx；弹窗也可由聊天栏通过 openClawtaskLogin() 打开。
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useLanguage } from '../../localization/LanguageProvider';
import {
  CLAWTASK_OPEN_LOGIN_EVENT,
  ClawtaskApiError,
  clawtaskApi,
  emitClawtaskChanged,
  type ClawtaskStatus,
} from './api';
import { CLAWTASK_DICTS } from './i18n';
import './clawtask-auth.css';

function errorMessage(err: unknown, dict: (typeof CLAWTASK_DICTS)['zh']) {
  if (err instanceof ClawtaskApiError) {
    return dict.errorHints[err.code] || `${err.message} (${err.code})`;
  }
  return err instanceof Error ? err.message : String(err);
}

export function ClawtaskAccountButton() {
  const { language } = useLanguage();
  const D = CLAWTASK_DICTS[language === 'zh' ? 'zh' : 'en'];
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ClawtaskStatus | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await clawtaskApi.status();
      setStatus(next);
    } catch {
      /* 后端未启动或重启中时保持静默 */
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { void load(); }, 20000);
    const onOpen = () => { setOpen(true); void load(); };
    window.addEventListener(CLAWTASK_OPEN_LOGIN_EVENT, onOpen);
    return () => { clearInterval(timer); window.removeEventListener(CLAWTASK_OPEN_LOGIN_EVENT, onOpen); };
  }, [load]);

  const loggedIn = Boolean(status?.loggedIn);
  const connected = Boolean(status?.vpn.connected);
  const dotClass = loggedIn ? (connected ? 'is-ok' : 'is-warn') : '';
  const label = loggedIn
    ? (status?.mode === 'manual-key' ? D.manualBadge : (status?.email?.split('@')[0] || D.accountSection))
    : D.signInBtn;
  const tag = loggedIn ? (connected ? D.vpnOn : D.vpnOff) : '';

  return (
    <>
      <button
        type="button"
        className="ct-trigger"
        onClick={() => { setOpen(true); void load(); }}
        title={D.modalTitle}
      >
        <span className={`ct-dot ${dotClass}`} aria-hidden="true" />
        <User size={13} aria-hidden="true" />
        <span className="ct-trigger-label">{label}</span>
        {tag ? <span className="ct-trigger-tag">· {tag}</span> : null}
      </button>
      {open ? (
        <ClawtaskLoginModal
          initialStatus={status}
          onStatus={(next) => {
            setStatus(next);
            emitClawtaskChanged({ loggedIn: next.loggedIn, connected: next.vpn.connected });
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function ClawtaskLoginModal({
  initialStatus,
  onStatus,
  onClose,
}: {
  initialStatus: ClawtaskStatus | null;
  onStatus: (next: ClawtaskStatus) => void;
  onClose: () => void;
}) {
  const { language } = useLanguage();
  const D = CLAWTASK_DICTS[language === 'zh' ? 'zh' : 'en'];

  const [status, setStatus] = useState<ClawtaskStatus | null>(initialStatus);
  const [busy, setBusy] = useState<string>('');
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  // 登录表单
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState(initialStatus?.deviceName || '');
  const [tempTokenId, setTempTokenId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');

  // 手动密钥表单（方式一）
  const [manualKey, setManualKey] = useState('');
  const [manualBase, setManualBase] = useState('http://10.88.0.1');

  // 连通测试结果
  const [testResult, setTestResult] = useState<{ latencyMs: number; replyPreview: string } | null>(null);

  const applyStatus = useCallback((next: ClawtaskStatus) => {
    setStatus(next);
    if (next.deviceName && !deviceName) setDeviceName(next.deviceName);
    onStatus(next);
  }, [deviceName, onStatus]);

  useEffect(() => {
    let active = true;
    clawtaskApi.status().then((next) => { if (active) applyStatus(next); }).catch((e) => { if (active) setErr(errorMessage(e, D)); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // VPN 处于 pending 时每 5 秒自动刷新一次（规范：约 30 秒后可连接）
  useEffect(() => {
    if (!status?.loggedIn || status.mode !== 'account' || status.vpn.status !== 'pending') return;
    const timer = setInterval(() => {
      clawtaskApi.bootstrap().then((r) => applyStatus(r.status)).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [status?.loggedIn, status?.mode, status?.vpn.status, applyStatus]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function onLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setErr(''); setNotice(''); setBusy('login');
    try {
      const res = await clawtaskApi.login(email.trim(), password, deviceName.trim() || undefined);
      setPassword(''); // 立即清除内存里的密码
      if (res.requires2fa && res.tempTokenId) {
        setTempTokenId(res.tempTokenId);
        setTotpCode('');
        return;
      }
      if (res.status) applyStatus(res.status);
      if (res.bootstrapError) {
        setErr(D.errorHints[res.bootstrapError.code] || `${res.bootstrapError.message} (${res.bootstrapError.code})`);
      }
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function on2faSubmit(e: FormEvent) {
    e.preventDefault();
    if (!tempTokenId) return;
    setErr(''); setNotice(''); setBusy('2fa');
    try {
      const res = await clawtaskApi.login2fa(tempTokenId, totpCode.trim(), deviceName.trim() || undefined);
      setTempTokenId(null);
      setTotpCode('');
      applyStatus(res.status);
      if (res.bootstrapError) {
        setErr(D.errorHints[res.bootstrapError.code] || `${res.bootstrapError.message} (${res.bootstrapError.code})`);
      }
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onManualSave(e: FormEvent) {
    e.preventDefault();
    setErr(''); setNotice(''); setBusy('manual');
    try {
      const res = await clawtaskApi.manualKey(manualKey.trim(), manualBase.trim() || undefined);
      setManualKey('');
      applyStatus(res.status);
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onConnectVpn() {
    setErr(''); setNotice(''); setBusy('connect');
    try {
      const res = await clawtaskApi.connectVpn();
      applyStatus(res.status);
      if (!res.vpn.connected) {
        setErr(D.errorHints[res.vpn.error || 'VPN_UNREACHABLE'] || D.errorHints.VPN_UNREACHABLE);
      }
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onDisconnectVpn() {
    setErr(''); setNotice(''); setBusy('disconnect');
    try {
      const res = await clawtaskApi.disconnectVpn();
      applyStatus(res.status);
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onCheckVpn() {
    setErr(''); setNotice(''); setBusy('vpn');
    try {
      const res = await clawtaskApi.checkVpn();
      applyStatus(res.status);
      if (!res.vpn.connected) {
        setErr(D.errorHints[res.vpn.error || 'VPN_UNREACHABLE'] || D.errorHints.VPN_UNREACHABLE);
      }
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onBootstrap() {
    setErr(''); setNotice(''); setBusy('bootstrap');
    try {
      const res = await clawtaskApi.bootstrap(deviceName.trim() || undefined);
      applyStatus(res.status);
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onSaveName() {
    if (!deviceName.trim()) return;
    setErr(''); setNotice(''); setBusy('name');
    try {
      const res = await clawtaskApi.updateDeviceName(deviceName.trim());
      applyStatus(res.status);
      setNotice(D.nameSaved);
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onRegenKeys() {
    if (!window.confirm(D.regenConfirm)) return;
    setErr(''); setNotice(''); setBusy('regen');
    try {
      const res = await clawtaskApi.regenerateKeys();
      applyStatus(res.status);
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onOpenWireGuard() {
    setErr(''); setNotice(''); setBusy('openwg');
    try {
      await clawtaskApi.openWireGuard();
      setNotice(D.wireguardOpened);
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onTestChat() {
    setErr(''); setNotice(''); setTestResult(null); setBusy('test');
    try {
      const res = await clawtaskApi.testChat('你好');
      setTestResult({ latencyMs: res.latencyMs, replyPreview: res.replyPreview });
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  async function onLogout() {
    if (!window.confirm(D.logoutConfirm)) return;
    setErr(''); setNotice(''); setTestResult(null); setBusy('logout');
    try {
      const res = await clawtaskApi.logout();
      applyStatus(res.status);
      setEmail('');
      setPassword('');
      if (res.warnings.length) {
        setNotice(`${D.logoutWarnings}${res.warnings.join(', ')}`);
      }
    } catch (error) {
      setErr(errorMessage(error, D));
    } finally {
      setBusy('');
    }
  }

  const vpn = status?.vpn;
  const vpnBadgeClass = vpn?.status === 'active' ? 'is-ok' : vpn?.status === 'rejected' ? 'is-bad' : 'is-warn';
  const consoleLinks = status?.links || {
    login: 'https://clawtask.shop/login',
    access: 'https://clawtask.shop/access',
    wireguardInstall: 'https://www.wireguard.com/install/',
  };

  return (
    <div className="ct-backdrop" role="dialog" aria-modal="true" aria-label={D.modalTitle} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ct-dialog">
        <div className="ct-head">
          <div>
            <h2>{D.modalTitle}</h2>
            <p>{D.modalSubtitle}</p>
          </div>
          <button type="button" className="ct-close" onClick={onClose} aria-label={D.close}>
            <X size={16} />
          </button>
        </div>

        <div className={`ct-banner ${vpn?.connected ? 'is-ok' : ''}`}>
          {vpn?.connected ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
          <span>{vpn?.connected ? `${D.vpnConnectedBanner} (${vpn.latencyMs ?? 0} ms)` : D.vpnBanner}</span>
        </div>

        <div className="ct-model-pill" title={D.modelFixedHint}>
          <span>{D.modelFixedLabel}:</span>
          <code>auto</code>
          <small>· {D.modelFixedHint}</small>
        </div>

        {err ? <div className="ct-error" role="alert">{err}</div> : null}
        {notice ? <div className="ct-notice" role="status">{notice}</div> : null}

        {!status?.loggedIn ? (
          <>
            {tempTokenId ? (
              <form className="ct-form" onSubmit={on2faSubmit}>
                <h3 style={{ margin: '2px 0 0' }}>{D.totpTitle}</h3>
                <p className="ct-hint" style={{ margin: 0 }}>{D.totpHint}</p>
                <label>
                  {D.totpLabel}
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    autoFocus
                    placeholder="123456"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </label>
                <div className="ct-actions">
                  <button type="submit" className="ct-btn is-primary" disabled={!!busy || totpCode.length !== 6}>
                    {busy === '2fa' ? <LoaderCircle size={14} className="ct-spin" /> : null}
                    {D.totpSubmit}
                  </button>
                  <button type="button" className="ct-btn" onClick={() => { setTempTokenId(null); setTotpCode(''); }}>
                    {D.backToLogin}
                  </button>
                </div>
              </form>
            ) : (
              <form className="ct-form" onSubmit={onLoginSubmit}>
                <label>
                  {D.email}
                  <input type="email" required autoComplete="username" placeholder={D.emailPlaceholder} value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                <label>
                  {D.password}
                  <input type="password" required autoComplete="current-password" placeholder={D.passwordPlaceholder} value={password} onChange={(e) => setPassword(e.target.value)} />
                </label>
                <label>
                  {D.deviceName}
                  <input type="text" maxLength={64} placeholder={D.deviceNamePlaceholder} value={deviceName} onChange={(e) => setDeviceName(e.target.value)} />
                </label>
                <div className="ct-actions">
                  <button type="submit" className="ct-btn is-primary" disabled={!!busy}>
                    {busy === 'login' ? <LoaderCircle size={14} className="ct-spin" /> : null}
                    {busy === 'login' ? D.loggingIn : D.loginSubmit}
                  </button>
                </div>
                <p className="ct-hint">{D.noDeviceHint}</p>
              </form>
            )}

            <details className="ct-manual">
              <summary><KeyRound size={12} style={{ verticalAlign: '-1px', marginRight: 5 }} />{D.manualToggle}</summary>
              <p>{D.manualHint}</p>
              <form className="ct-form" onSubmit={onManualSave}>
                <label>
                  {D.manualKeyLabel}
                  <input type="password" required autoComplete="off" placeholder={D.manualKeyPlaceholder} value={manualKey} onChange={(e) => setManualKey(e.target.value)} />
                </label>
                <label>
                  {D.manualBaseLabel}
                  <input type="url" value={manualBase} onChange={(e) => setManualBase(e.target.value)} />
                </label>
                <div className="ct-actions">
                  <button type="submit" className="ct-btn" disabled={!!busy || !manualKey.trim()}>{D.manualSave}</button>
                </div>
              </form>
            </details>
          </>
        ) : (
          <>
            <div className="ct-card">
              <h3>
                <span>{D.accountSection}</span>
                <span className="ct-badge is-ok">{status.mode === 'manual-key' ? D.modeManual : D.modeAccount}</span>
              </h3>
              <dl className="ct-kv">
                {status.email ? (<><dt>{D.email}</dt><dd>{status.email}</dd></>) : null}
                <dt>{D.keyStatus}</dt>
                <dd>{status.hasApiKey ? <span style={{ color: '#22663d' }}>{D.keySaved}</span> : D.keyMissing}</dd>
                <dt>AI Base URL</dt>
                <dd><code>{status.apiBaseUrl}</code></dd>
                {status.deviceId ? (<><dt>{D.deviceId}</dt><dd><code>{status.deviceId}</code></dd></>) : null}
                {status.platform ? (<><dt>{D.platform}</dt><dd>{status.platform}</dd></>) : null}
                {status.tokenExpiresAt ? (<><dt>{D.tokenExpiry}</dt><dd>{new Date(status.tokenExpiresAt).toLocaleString()}</dd></>) : null}
                {vpn?.maxDevices ? (<><dt>{D.deviceQuota}</dt><dd>{vpn.maxDevices}</dd></>) : null}
              </dl>
              {status.mode === 'account' ? (
                <div className="ct-name-row">
                  <input type="text" maxLength={64} placeholder={D.deviceNamePlaceholder} value={deviceName} onChange={(e) => setDeviceName(e.target.value)} />
                  <button type="button" className="ct-btn" disabled={!!busy} onClick={onSaveName}>{D.saveNameBtn}</button>
                </div>
              ) : null}
            </div>

            <div className="ct-card">
              <h3>
                <span>{D.vpnSection}</span>
                <span className={`ct-badge ${vpn?.embedded?.running ? 'is-ok' : vpnBadgeClass}`}>
                  {vpn?.embedded?.running ? D.embeddedRunning : (D.vpnStatusMap[vpn?.status || 'none'] || vpn?.status)}
                </span>
              </h3>
              {vpn?.reason ? <p className="ct-hint" style={{ color: '#a6322e', marginTop: 0 }}>{D.errorHints[vpn.reason] || vpn.reason}</p> : null}
              {vpn?.embedded?.error ? <p className="ct-hint" style={{ color: '#a6322e', marginTop: 0 }}>{vpn.embedded.error.message} ({vpn.embedded.error.code})</p> : null}
              {vpn?.node ? (
                <dl className="ct-kv" style={{ marginBottom: 10 }}>
                  <dt>{D.endpoint}</dt><dd><code>{vpn.node.endpoint}</code></dd>
                  <dt>{D.address}</dt><dd><code>{vpn.node.address}</code></dd>
                  {vpn.node.mtu ? (<><dt>{D.mtu}</dt><dd><code>{vpn.node.mtu}</code></dd></>) : null}
                  <dt>AllowedIPs</dt><dd><code>{vpn.node.allowedIps}</code></dd>
                </dl>
              ) : null}
              <div className="ct-actions">
                {status.mode === 'account' ? (
                  vpn?.embedded?.running ? (
                    <button type="button" className="ct-btn" disabled={!!busy} onClick={onDisconnectVpn}>
                      {D.disconnectVpn}
                    </button>
                  ) : (
                    <button type="button" className="ct-btn is-teal" disabled={!!busy || vpn?.status === 'rejected'} onClick={onConnectVpn}>
                      {busy === 'connect' ? <LoaderCircle size={13} className="ct-spin" /> : <ShieldCheck size={13} />}
                      {busy === 'connect' ? D.connectingVpn : D.connectVpn}
                    </button>
                  )
                ) : null}
                <button type="button" className="ct-btn" disabled={!!busy} onClick={onCheckVpn}>
                  {busy === 'vpn' ? <LoaderCircle size={13} className="ct-spin" /> : <CheckCircle2 size={13} />}
                  {busy === 'vpn' ? D.checking : D.checkVpn}
                </button>
              </div>
              {status.mode === 'account' ? (
                <div className="ct-actions" style={{ marginTop: 8 }}>
                  <button type="button" className="ct-btn" disabled={!!busy} onClick={onBootstrap}>
                    <RefreshCw size={13} className={busy === 'bootstrap' ? 'ct-spin' : ''} />
                    {busy === 'bootstrap' ? D.rebootstrapping : D.rebootstrap}
                  </button>
                  <button type="button" className="ct-btn" disabled={!!busy} onClick={onRegenKeys}>
                    {D.regenKeys}
                  </button>
                </div>
              ) : null}
              {status.hasWgConfig ? (
                <details className="ct-manual" style={{ marginTop: 10, paddingTop: 8 }}>
                  <summary>{D.advancedExport}</summary>
                  <p>{D.splitHint}</p>
                  <div className="ct-actions">
                    <a className="ct-btn" href={clawtaskApi.configDownloadUrl} download="clawtask-ai.conf">
                      <Download size={13} />{D.downloadConf}
                    </a>
                    {status.wireguardAppInstalled ? (
                      <button type="button" className="ct-btn" disabled={!!busy} onClick={onOpenWireGuard}>
                        <ExternalLink size={13} />{D.openWireGuard}
                      </button>
                    ) : null}
                  </div>
                </details>
              ) : null}
            </div>

            <div className="ct-card">
              <h3><span>{D.testSection}</span></h3>
              <div className="ct-actions" style={{ marginTop: 0 }}>
                <button type="button" className="ct-btn" disabled={!!busy || !status.hasApiKey} onClick={onTestChat}>
                  {busy === 'test' ? <LoaderCircle size={13} className="ct-spin" /> : null}
                  {busy === 'test' ? D.testing : D.testBtn}
                </button>
              </div>
              {testResult ? (
                <div className="ct-reply">
                  <strong>{D.testOk} · model=auto · {testResult.latencyMs} ms</strong>
                  {testResult.replyPreview ? <div>{testResult.replyPreview}</div> : null}
                </div>
              ) : null}
            </div>

            <div className="ct-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="ct-btn is-danger" disabled={!!busy} onClick={onLogout}>
                <LogOut size={13} />
                {busy === 'logout' ? D.loggingOut : D.logoutBtn}
              </button>
            </div>
          </>
        )}

        <div className="ct-footer">
          <div className="ct-footer-links">
            <a href={consoleLinks.login} target="_blank" rel="noopener noreferrer">{D.openConsole}<ExternalLink size={11} /></a>
            <a href={consoleLinks.access} target="_blank" rel="noopener noreferrer">{D.manageDevices}<ExternalLink size={11} /></a>
            <a href={consoleLinks.wireguardInstall} target="_blank" rel="noopener noreferrer">{D.installWg}<ExternalLink size={11} /></a>
          </div>
          <span style={{ color: '#8d95a5' }}>HTTPS · model=auto</span>
        </div>
      </div>
    </div>
  );
}
