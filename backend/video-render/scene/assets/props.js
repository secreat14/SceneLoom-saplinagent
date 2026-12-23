// 通用构件（不是注册资产）：玻璃管与数据点、标签、气泡、印章、段落条、进度点、步骤块。
// 注册资产一个一个文件放在本目录（小手 hand.js、开关 switch.js …）。
import * as THREE from 'three';
import { M, G, glass, mesh, rbox, sphere, createBoard, setScale } from '../engine/build.js';
import { PALETTE, SEGMENTS } from '../style/tokens.js';
import { clamp, pop } from '../engine/anim.js';

/** 玻璃管：数据点在管里流动 */
export function createTube(points, radius = 0.14) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, radius, 16, false), glass(PALETTE.shellShade, 0.5));
  m.userData.curve = curve;
  return m;
}

/** 沿若干路径流动的数据点。update(t, start, end) */
export function createFlow(paths, { count = 3, period = 1.3, r = 0.1, color = PALETTE.orange } = {}) {
  const g = new THREE.Group();
  const geo = sphere(r, 16, 12);
  const mat = G(color);
  const dots = [];
  for (const p of paths) {
    const curve = new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(...v)), false, 'catmullrom', 0.5);
    for (let k = 0; k < count; k++) {
      const d = new THREE.Mesh(geo, mat);
      g.add(d);
      dots.push({ d, curve, k });
    }
  }
  const v = new THREE.Vector3();
  return {
    group: g,
    update(t, start, end) {
      const on = t >= start && t <= end;
      g.visible = on;
      if (!on) return;
      const fade = Math.min(clamp((t - start) / 0.25), clamp((end - t) / 0.25));
      for (const { d, curve, k } of dots) {
        const u = ((((t - start) / period + k / count) % 1) + 1) % 1;
        curve.getPointAt(u, v);
        d.position.copy(v);
        d.scale.setScalar(Math.max(0.001, Math.pow(Math.sin(Math.PI * u), 0.6) * fade));
      }
    }
  };
}

/** 单个数据点：沿路径从 u=0 走到 u=1 */
export function createDot(path, { r = 0.13, color = PALETTE.orange } = {}) {
  const curve = new THREE.CatmullRomCurve3(path.map((v) => new THREE.Vector3(...v)), false, 'catmullrom', 0.5);
  const d = mesh(sphere(r, 16, 12), G(color));
  const v = new THREE.Vector3();
  return {
    mesh: d,
    update(t, start, end) {
      const on = t >= start && t <= end;
      d.visible = on;
      if (!on) return;
      curve.getPointAt(clamp((t - start) / (end - start)), v);
      d.position.copy(v);
      d.scale.setScalar(0.4 + 0.6 * Math.sin(Math.PI * clamp((t - start) / (end - start))));
    }
  };
}

export function createPill(text, color, size = 0.6) {
  return createBoard({ lines: [{ text, color: PALETTE.white, size: 1 }], size, bg: color, radius: 1.2, pad: [0.9, 0.38] });
}

export function createBubble(lines, { size = 0.5, tail = null, icon = null, align = 'center' } = {}) {
  return createBoard({ lines, size, bg: PALETTE.white, radius: 0.7, pad: [0.7, 0.5], tail, icon, align });
}

/** 红色叉号印章 */
export function createStamp(size = 1.3) {
  return createBoard({
    lines: [], size: 0.5, bg: PALETTE.white, radius: 2, pad: [0.3, 0.3],
    border: PALETTE.red, borderWidth: 0.16, icon: { name: 'cross', size: 1.7 }, fixed: [size, size]
  });
}

/** 步骤块：写着序号的小方块 */
export function createStepChip(label) {
  const g = new THREE.Group();
  g.add(mesh(rbox(0.74, 0.74, 0.18, 0.14), M(PALETTE.teal), 0, 0, 0));
  const txt = createBoard({ lines: [{ text: label, size: 1.1, color: PALETTE.white }], size: 0.42 });
  txt.position.z = 0.1;
  g.add(txt);
  return g;
}

/** 背景是不是深色（深色风格下 HUD 改用浅色字，保证未激活的标签看得清；浅色风格的画面不变） */
export function darkBackground() {
  const lum = (hex) => { const v = parseInt(String(hex).replace('#', '').slice(0, 6), 16); const c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  return (lum(PALETTE.bgTop) + lum(PALETTE.bgBottom)) / 2 < 0.25;
}

/** HUD 段落条：这一集的各段（默认 问题 / 概念 / 例子 / 误解 / 总结），当前段高亮 */
export class SegmentBar {
  constructor(labels = SEGMENTS.map((s) => s.label)) {
    const g = (this.group = new THREE.Group());
    const dark = darkBackground();
    this.items = labels.map((label) => {
      const off = dark
        ? createBoard({ lines: [{ text: label, color: PALETTE.white, size: 1 }], size: 0.15, pad: [0.5, 0.28], radius: 1.2, bg: PALETTE.white, bgOpacity: 0.16, opacity: 0.85 })
        : createBoard({ lines: [{ text: label, color: PALETTE.ink, size: 1 }], size: 0.15, pad: [0.5, 0.28], radius: 1.2, opacity: 0.5 });
      const on = createBoard({ lines: [{ text: label, color: PALETTE.white, size: 1 }], size: 0.15, pad: [0.5, 0.28], radius: 1.2, bg: PALETTE.orange });
      const holder = new THREE.Group();
      holder.add(off, on);
      g.add(holder);
      return { holder, off, on };
    });
    let x = 0;
    for (const it of this.items) {
      it.holder.position.x = x + it.off.userData.w / 2;
      x += it.off.userData.w + 0.1;
    }
    this.width = x - 0.1;
  }
  /** active: 当前段下标（-1 表示都不高亮）；since: 切到该段的时刻 */
  set(active, t, since) {
    this.items.forEach((it, i) => {
      const a = i === active ? pop(t, since, 0.4) : 0;
      setScale(it.on, a);
      it.off.visible = a < 0.5;
    });
  }
}

/** HUD 进度点：这一季共几集，现在在第几集 */
export function createDots(current, total, size = 0.15) {
  const dark = darkBackground();
  return createBoard({
    lines: [], size, pad: [0.2, 0.2], fixed: [(total * 0.62 + 0.4) * size, 0.9 * size],
    custom: (ctx, x, y, w, h, EM) => {
      const gap = 0.62 * EM, r = 0.2 * EM;
      for (let i = 0; i < total; i++) {
        ctx.beginPath();
        ctx.arc(x + r + i * gap, y + h / 2, i === current ? r * 1.5 : r, 0, Math.PI * 2);
        ctx.globalAlpha = i === current ? 1 : dark ? 0.4 : 0.25;
        ctx.fillStyle = i === current ? PALETTE.orange : dark ? PALETTE.white : PALETTE.ink;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  });
}
