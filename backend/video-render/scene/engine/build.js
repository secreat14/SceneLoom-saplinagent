// 建模工具箱：材质、几何体、接触阴影、文字牌。
// 所有资产都由这些基本体拼出来（three.js 代码建模，不依赖外部模型文件）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PALETTE, FONT } from '../style/tokens.js';

// ---------- 材质：同一颜色全局只有一份 ----------
const lambertCache = new Map();
const basicCache = new Map();
export function M(color) {
  let m = lambertCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color }); lambertCache.set(color, m); }
  return m;
}
/** 独享材质：需要单独变色/变透明时用 */
export function MU(color) { return new THREE.MeshLambertMaterial({ color }); }
/** 不受光照的"发光"材质 */
export function G(color) {
  let m = basicCache.get(color);
  if (!m) { m = new THREE.MeshBasicMaterial({ color }); basicCache.set(color, m); }
  return m;
}
export function GU(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
}
/** 玻璃管 */
export function glass(color, opacity = 0.45) {
  return new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false });
}

// ---------- 几何体 ----------
export function rbox(w, h, d, r = 0.08, seg = 4) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
}
export function capsule(r, len, cap = 8, rad = 20) { return new THREE.CapsuleGeometry(r, len, cap, rad); }
export function cyl(rt, rb, h, seg = 32) { return new THREE.CylinderGeometry(rt, rb, h, seg); }
export function sphere(r, ws = 32, hs = 20) { return new THREE.SphereGeometry(r, ws, hs); }
export function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, typeof mat === 'string' ? M(mat) : mat);
  m.position.set(x, y, z);
  return m;
}
export function group(x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  return g;
}
export function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
/** 圆角厚板（立着，正面朝 +z） */
export function slab(w, h, depth = 0.16, r = 0.3, color = PALETTE.white) {
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(w, h, r), {
    depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3, curveSegments: 16
  });
  geo.translate(0, 0, -depth / 2);
  return new THREE.Mesh(geo, M(color));
}

// ---------- 缩放显隐 / HUD ----------
export function setScale(obj, s) {
  obj.visible = s > 0.002;
  obj.scale.setScalar(Math.max(s, 0.001));
}
export function hudify(obj) {
  obj.traverse((o) => {
    if (o.isMesh) { o.material.depthTest = false; o.material.depthWrite = false; o.renderOrder = 999; o.frustumCulled = false; }
  });
  return obj;
}

// ---------- 接触阴影：每个物体脚下一块柔和的圆影（比实时阴影贴图便宜一个数量级） ----------
let shadowTex = null;
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(70,45,20,0.5)');
  g.addColorStop(0.55, 'rgba(70,45,20,0.24)');
  g.addColorStop(1, 'rgba(70,45,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  return shadowTex;
}
export function blobShadow(w, d = w, y = 0.015) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.renderOrder = 2;
  return m;
}

// ---------- 文字牌 ----------
const EM = FONT.canvasPx;
const fontOf = (size, weight) => `${weight || 700} ${Math.round(size * EM)}px ${FONT.family}`;

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawIcon(ctx, name, cx, cy, r, opt = {}) {
  ctx.save();
  if (name === 'gear') {
    ctx.fillStyle = opt.color || PALETTE.teal;
    const teeth = 8;
    for (let i = 0; i < teeth; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i / teeth) * Math.PI * 2);
      roundRect(ctx, -r * 0.17, -r, r * 0.34, r * 0.55, r * 0.08);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = opt.hole || PALETTE.white;
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2); ctx.fill();
  } else if (name === 'brain') {
    ctx.fillStyle = opt.color || PALETTE.pink;
    for (const [dx, dy, rr] of [[-0.34, -0.12, 0.56], [0.34, -0.12, 0.56], [-0.3, 0.32, 0.42], [0.3, 0.32, 0.42]]) {
      ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, rr * r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = PALETTE.white; ctx.lineWidth = r * 0.09; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.6); ctx.lineTo(cx, cy + r * 0.66); ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * r * 0.36, cy - r * 0.14, r * 0.22, s > 0 ? Math.PI * 0.6 : -Math.PI * 0.4, s > 0 ? Math.PI * 1.6 : Math.PI * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + s * r * 0.3, cy + r * 0.34, r * 0.16, s > 0 ? Math.PI * 0.9 : -Math.PI * 0.1, s > 0 ? Math.PI * 2.1 : Math.PI * 1.1);
      ctx.stroke();
    }
  } else if (name === 'cross') {
    ctx.strokeStyle = opt.color || PALETTE.red; ctx.lineWidth = r * 0.34; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.58, cy - r * 0.58); ctx.lineTo(cx + r * 0.58, cy + r * 0.58);
    ctx.moveTo(cx + r * 0.58, cy - r * 0.58); ctx.lineTo(cx - r * 0.58, cy + r * 0.58);
    ctx.stroke();
  } else if (name === 'check') {
    ctx.strokeStyle = opt.color || PALETTE.green; ctx.lineWidth = r * 0.3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.6, cy + r * 0.02); ctx.lineTo(cx - r * 0.16, cy + r * 0.46); ctx.lineTo(cx + r * 0.62, cy - r * 0.44);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 文字牌：圆角底 + 若干行文字 + 可选图标/尾巴。不受光照，颜色恒定。
 * lines: [{ text, size=1, color=PALETTE.ink, weight=700, gap=0 }]（size 以 em 计）
 * size : 1em 对应的世界高度；fixed: [宽, 高] 固定世界尺寸
 */
export function createBoard({ lines = [], size = 0.5, bg = null, bgOpacity = 1, radius = 0.45, pad = [0.6, 0.4], border = null, borderWidth = 0.08, tail = null, icon = null, align = 'center', opacity = 1, fixed = null, custom = null }) {
  const cv = document.createElement('canvas');
  // willReadFrequently：让画布留在 CPU 内存里，texImage2D 读到的一定是当前这一帧的内容
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const ls = lines.map((l) => ({ size: 1, color: PALETTE.ink, weight: 700, gap: 0, ...l }));
  let textW = 0, textH = 0;
  for (const l of ls) {
    ctx.font = fontOf(l.size, l.weight);
    l.w = ctx.measureText(l.text).width / EM;
    l.h = l.size * 1.3;
    textW = Math.max(textW, l.w);
    textH += l.h + l.gap;
  }
  const iconW = icon ? icon.size + 0.5 : 0;
  const contentW = Math.max(textW + iconW, icon ? icon.size : 0);
  const tailH = tail ? 0.5 : 0;
  let w = contentW + pad[0] * 2;
  let h = textH + pad[1] * 2 + tailH;
  if (fixed) { w = fixed[0] / size; h = fixed[1] / size; }
  const cw = Math.ceil(w * EM), ch = Math.ceil(h * EM);
  const rectH = ch - tailH * EM;
  cv.width = cw; cv.height = ch;
  ctx.clearRect(0, 0, cw, ch);
  if (bg) {
    ctx.globalAlpha = bgOpacity;
    ctx.fillStyle = bg;
    roundRect(ctx, 0, 0, cw, rectH, radius * EM);
    ctx.fill();
    if (tail) {
      const tx = (tail.side === 'right' ? 1 - tail.at : tail.at) * cw;
      const tw = 0.42 * EM;
      ctx.beginPath();
      ctx.moveTo(tx - tw, rectH - 2);
      ctx.lineTo(tx + tw, rectH - 2);
      ctx.lineTo(tx + (tail.side === 'right' ? 0.25 : -0.25) * EM, ch);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = borderWidth * EM;
      roundRect(ctx, ctx.lineWidth / 2, ctx.lineWidth / 2, cw - ctx.lineWidth, rectH - ctx.lineWidth, radius * EM);
      ctx.stroke();
    }
  }
  const contentH = textH * EM;
  let y = (rectH - contentH) / 2;
  const x0 = align === 'left' ? pad[0] * EM : (cw - contentW * EM) / 2;
  if (icon) drawIcon(ctx, icon.name, x0 + (icon.size * EM) / 2, rectH / 2, (icon.size * EM) / 2, icon);
  if (custom) custom(ctx, x0, y, contentW * EM, contentH, EM);
  const tx = align === 'left' ? x0 + iconW * EM : cw / 2;
  ctx.textAlign = align === 'left' ? 'left' : 'center';
  ctx.textBaseline = 'middle';
  for (const l of ls) {
    y += l.gap * EM;
    ctx.font = fontOf(l.size, l.weight);
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, tx, y + (l.h * EM) / 2);
    y += l.h * EM;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const W = (cw / EM) * size, H = (ch / EM) * size;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false }));
  m.userData.w = W;
  m.userData.h = H;
  return m;
}
