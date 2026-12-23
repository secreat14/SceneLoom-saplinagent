// 力量版的 2D 画面工具：画布、配色、字体、缓动、大字砸入、背景、故障、全局震屏与闪光。
// 颜色全部来自风格库（PALETTE，风格 store-power）；这里不写颜色字面量。镜头文件从 k 里取用这些工具。
export function createKit({ ctx, octx, off, W, H, END, BEATS, PALETTE, FONT }) {
  const { B, bt, kicks, hits } = BEATS;
  const P = H > W;                         // 竖版
  const U = Math.min(W, H) / 1080;

  // 十六进制颜色加透明度（#RRGGBB → #RRGGBBAA）
  const withA = (hex, a) => hex.slice(0, 7) + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
  // 两种颜色按比例混合
  const mix = (x, y, p) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(x.slice(i, i + 2), 16) * (1 - p) + parseInt(y.slice(i, i + 2), 16) * p).toString(16).padStart(2, '0')).join('');

  // 风格 store-power 的颜色在这一集里的用途
  const C = {
    bg: PALETTE.bgTop, black: PALETTE.bgBottom, panel: PALETTE.floor, ink: PALETTE.ink, white: PALETTE.white,
    gray: PALETTE.shell, dim: PALETTE.shellShade, green: PALETTE.green, greenDeep: PALETTE.teal,
    violet: PALETTE.purple, blue: PALETTE.blue, red: PALETTE.red, lilac: PALETTE.pink, cyan: PALETTE.screenGlow,
    stage: PALETTE.screen, plum: PALETTE.skin, onGreen: PALETTE.hair, macRed: PALETTE.orange, macYellow: PALETTE.yellow
  };
  C.line = withA(C.green, 0.35);
  C.mint = mix(C.green, C.white, 0.35);
  const EN = '"Avenir Next Condensed", Impact, sans-serif';
  const CN = FONT.family;
  const MONO = 'Menlo, monospace';

  // ---------- 工具 ----------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const prog = (t, a, b) => clamp((t - a) / (b - a));
  const eOut = (p) => 1 - Math.pow(1 - p, 3);
  const eIn = (p) => p * p * p;
  const eBack = (p) => { const c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const b = (bar, beat = 1) => bt(bar, beat);

  function kickEnv(t) {
    let e = 0;
    for (const k of kicks) { if (k > t) break; e = Math.max(e, Math.exp(-(t - k) / 0.12)); }
    return e;
  }
  function lastHit(t) { let h = null; for (const x of hits) if (x.t <= t) h = x; return h; }

  function font(size, weight, fam) { return `${weight} ${Math.round(size)}px ${fam}`; }
  function fit(text, size, weight, fam, maxW) {
    ctx.font = font(size, weight, fam);
    const w = ctx.measureText(text).width;
    return w > maxW ? size * maxW / w : size;
  }
  function textAt(c, text, x, y, size, color, opts = {}) {
    const fam = opts.fam || EN, weight = opts.weight || (fam === EN ? 900 : 600);
    const s = opts.noFit ? size : fit(text, size, weight, fam, opts.maxW || W * 0.88);
    c.font = font(s, weight, fam);
    c.textAlign = opts.align || 'center'; c.textBaseline = 'middle';
    if (opts.letter) c.letterSpacing = opts.letter + 'px'; else c.letterSpacing = '0px';
    c.fillStyle = color;
    c.fillText(text, x, y);
    return s;
  }

  // 大字砸入：从放大、透明到落定；落定后有 RGB 分离和残影
  function slam(text, x, y, size, color, t, t0, opts = {}) {
    if (t < t0) return;
    const p = prog(t, t0, t0 + (opts.dur || 0.13));
    const sc = lerp(opts.from || 1.9, 1, eOut(p));
    const s = fit(text, size, 900, opts.fam || EN, opts.maxW || W * 0.88);
    ctx.save();
    ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.globalAlpha = clamp(p * 3) * (opts.alpha ?? 1);
    const since = t - t0;
    const split = since < 0.35 ? (1 - since / 0.35) * 14 * U : 0;
    if (split > 0.5) {
      ctx.globalCompositeOperation = 'lighter';
      textAt(ctx, text, -split, 0, s, withA(C.red, 0.75), { noFit: true, fam: opts.fam, weight: opts.weight });
      textAt(ctx, text, split, 0, s, withA(C.cyan, 0.75), { noFit: true, fam: opts.fam, weight: opts.weight });
      ctx.globalCompositeOperation = 'source-over';
    }
    if (opts.glow) { ctx.shadowColor = opts.glow; ctx.shadowBlur = 40 * U; }
    textAt(ctx, text, 0, 0, s, color, { noFit: true, fam: opts.fam, weight: opts.weight });
    ctx.restore();
    return s;
  }
  function sub(text, x, y, t, t0, opts = {}) {
    if (t < t0) return;
    const p = eOut(prog(t, t0, t0 + 0.25));
    ctx.save(); ctx.globalAlpha = p * (opts.alpha ?? 1);
    textAt(ctx, text, x, y + (1 - p) * 20 * U, opts.size || 44 * U, opts.color || C.dim, { fam: CN, weight: 500, maxW: W * 0.86 });
    ctx.restore();
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  // ---------- 背景 ----------
  function background(t, tint) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const k = kickEnv(t);
    const sp = 64 * U, oy = (t * 50 * U) % sp;
    ctx.fillStyle = tint || C.green;
    ctx.globalAlpha = 0.07 + 0.1 * k;
    for (let y = -sp + oy; y < H + sp; y += sp) for (let x = (W % sp) / 2; x < W; x += sp) ctx.fillRect(x - 1.5 * U, y - 1.5 * U, 3 * U, 3 * U);
    ctx.globalAlpha = 1;
  }
  function speedLines(t, t0, color) {
    const s = t - t0; if (s < 0 || s > 0.5) return;
    ctx.save(); ctx.strokeStyle = color; ctx.lineCap = 'round';
    const R = Math.hypot(W, H) / 2;
    for (let i = 0; i < 70; i++) {
      const a = hash(i + t0 * 13) * Math.PI * 2, sp = 0.6 + hash(i * 7.3) * 0.8;
      const r0 = R * (0.15 + s * 2.2 * sp), r1 = r0 + R * 0.25 * (1 - s * 2);
      ctx.globalAlpha = (1 - s / 0.5) * 0.7; ctx.lineWidth = (2 + hash(i * 3.1) * 4) * U;
      ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0);
      ctx.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1); ctx.stroke();
    }
    ctx.restore();
  }
  function vignette() {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, withA(C.black, 0)); g.addColorStop(1, withA(C.black, 0.65));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function cornerLabel(t, t0, t1) {
    if (t < t0 || t >= t1) return;
    ctx.save(); ctx.globalAlpha = 0.75;
    const x = W - 36 * U, y = 40 * U;
    ctx.font = font(22 * U, 600, CN); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.dim; ctx.fillText('示意画面 · ILLUSTRATION', x, y);
    ctx.restore();
  }

  // ---------- 场景元素 ----------
  function appWindow(c, cx, cy, w, h, t, alpha) {
    c.save(); c.globalAlpha = alpha;
    c.strokeStyle = withA(C.ink, 0.75); c.lineWidth = 3 * U;
    rr(c, cx - w / 2, cy - h / 2, w, h, 18 * U); c.stroke();
    c.beginPath(); c.moveTo(cx - w / 2, cy - h / 2 + 54 * U); c.lineTo(cx + w / 2, cy - h / 2 + 54 * U); c.stroke();
    [0, 1, 2].forEach((i) => { c.beginPath(); c.arc(cx - w / 2 + (30 + i * 28) * U, cy - h / 2 + 27 * U, 8 * U, 0, Math.PI * 2); c.fillStyle = withA(C.ink, 0.6); c.fill(); });
    const sx = cx - w / 2 + 24 * U, sy = cy - h / 2 + 80 * U, sw = w * 0.22;
    c.fillStyle = withA(C.ink, 0.12); rr(c, sx, sy, sw, h - 104 * U, 10 * U); c.fill();
    const gx = sx + sw + 24 * U, gw = (cx + w / 2 - 24 * U - gx), cw = (gw - 24 * U) / 2, ch = (h - 128 * U) / 2;
    for (let i = 0; i < 4; i++) {
      const x = gx + (i % 2) * (cw + 24 * U), y = sy + Math.floor(i / 2) * (ch + 24 * U);
      if (i === 3) {
        c.setLineDash([14 * U, 10 * U]); c.strokeStyle = C.red; c.lineWidth = 4 * U;
        rr(c, x, y, cw, ch, 12 * U); c.stroke(); c.setLineDash([]);
        c.font = font(ch * 0.6, 900, EN); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = C.red;
        c.fillText('?', x + cw / 2, y + ch / 2 + 4 * U);
      } else { c.fillStyle = withA(C.ink, 0.16); rr(c, x, y, cw, ch, 12 * U); c.fill(); }
    }
    c.restore();
  }
  // 把离屏画布切成横条错位画回来，做故障效果
  function glitchBlit(t, amount) {
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      const y0 = Math.floor(H * i / bands), hh = Math.ceil(H / bands);
      const r = hash(i * 9.7 + Math.floor(t * 20) * 3.3);
      const dx = r > 0.65 ? (r - 0.65) * 2.8 * amount * W * 0.08 * (hash(i + Math.floor(t * 20)) > 0.5 ? 1 : -1) : 0;
      ctx.drawImage(off, 0, y0, W, hh, dx, y0, W, hh);
    }
  }
  function sprout(cx, cy, s, color) {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(0, -10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.bezierCurveTo(-10, -50, -60, -60, -78, -34); ctx.bezierCurveTo(-56, -6, -16, -4, 0, -4); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.bezierCurveTo(10, -70, 66, -84, 84, -54); ctx.bezierCurveTo(60, -20, 18, -16, 0, -14); ctx.fill();
    ctx.restore();
  }
  // Concert 舞台示意：旋转圆环和频谱条；v=1 时是加完功能后的样子
  function stageFx(c, x, y, w, h, t, speed = 1) {
    c.save(); rr(c, x, y, w, h, 12 * U); c.clip();
    c.fillStyle = C.stage; c.fillRect(x, y, w, h);
    const cx = x + w / 2, cy = y + h * 0.46, R = Math.min(w, h) * 0.36;
    for (let i = 0; i < 5; i++) {
      c.strokeStyle = i % 2 ? C.violet : C.blue; c.lineWidth = (3 + i) * U * 0.9;
      c.globalAlpha = 0.85 - i * 0.12;
      const a0 = t * speed * (1.2 + i * 0.35) * (i % 2 ? -1 : 1);
      c.beginPath(); c.arc(cx, cy, R * (0.35 + i * 0.16), a0, a0 + Math.PI * (1.1 + 0.15 * i)); c.stroke();
    }
    c.globalAlpha = 1;
    const n = 24, bw = w / n;
    for (let i = 0; i < n; i++) {
      const v = 0.25 + 0.75 * Math.abs(Math.sin(t * 3.1 * speed + i * 0.7) * Math.cos(t * 1.7 + i * 0.31));
      c.fillStyle = i % 2 ? C.violet : C.blue; c.globalAlpha = 0.75;
      c.fillRect(x + i * bw + bw * 0.2, y + h - v * h * 0.28, bw * 0.6, v * h * 0.28);
    }
    c.restore();
  }


  function logo(cx, cy, size, t, t0, opts = {}) {
    const p = eOut(prog(t, t0, t0 + 0.13));
    ctx.save(); ctx.globalAlpha = clamp(p * 3);
    const sc = lerp(opts.from || 1.8, 1, p);
    ctx.translate(cx, cy); ctx.scale(sc, sc);
    sprout(0, -size * 1.25, size / 160, C.green);
    ctx.restore();
    slam('SAPLING', cx, cy, size, C.green, t, t0, { glow: withA(C.green, 0.5), from: opts.from });
    slam('STORE', cx, cy + size * 0.92, size, C.ink, t, t0, { from: opts.from });
  }

  function panel(x, y, w, h, title, border) {
    ctx.fillStyle = withA(C.panel, 0.94); rr(ctx, x, y, w, h, 16 * U); ctx.fill();
    ctx.strokeStyle = border; ctx.lineWidth = 3 * U; rr(ctx, x, y, w, h, 16 * U); ctx.stroke();
    ctx.fillStyle = withA(C.white, 0.06); ctx.fillRect(x + 2 * U, y + 2 * U, w - 4 * U, 44 * U);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + (26 + i * 24) * U, y + 24 * U, 7 * U, 0, Math.PI * 2); ctx.fillStyle = [C.macRed, C.macYellow, C.greenDeep][i]; ctx.fill(); });
    textAt(ctx, title, x + w / 2, y + 24 * U, 22 * U, C.dim, { fam: MONO, weight: 500, noFit: true });
  }

  // ---------- 全局：震屏、白闪、脉冲、暗角、片尾压黑 ----------
  function shake(t) {
    let x = 0, y = 0;
    hits.forEach((h, i) => {
      const s = t - h.t; if (s < 0 || s > 0.6) return;
      const a = (h.big ? 26 : 9) * U * Math.exp(-s / 0.14);
      x += a * Math.sin(s * 70 + i); y += a * Math.cos(s * 57 + i * 2);
    });
    return [x, y];
  }
  const TINT = { red: C.red, green: C.green, violet: C.violet };
  /** 画一帧：清屏 → 震屏与脉冲变换 → 镜头内容 drawShot(t) → 暗角 → 重拍闪光 → 片尾压黑 */
  function frame(t, drawShot) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
    const [sx, sy] = shake(t);
    const pulse = 1 + 0.018 * kickEnv(t);
    ctx.fillStyle = C.black; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -H / 2);
    drawShot(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
    vignette();
    const h = lastHit(t);
    if (h && h.big && t - h.t < 0.05) {
      ctx.fillStyle = withA(TINT[h.tint] || C.white, 0.85 * (1 - (t - h.t) / 0.05));
      ctx.fillRect(0, 0, W, H);
    }
    if (t > END - 0.6) { ctx.fillStyle = withA(C.black, prog(t, END - 0.6, END)); ctx.fillRect(0, 0, W, H); }
  }

  return {
    ctx, octx, off, W, H, P, U, B, END, C, EN, CN, MONO, withA, mix, b,
    clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv, lastHit, font, fit, textAt, slam, sub, rr,
    background, speedLines, vignette, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel, frame
  };
}
