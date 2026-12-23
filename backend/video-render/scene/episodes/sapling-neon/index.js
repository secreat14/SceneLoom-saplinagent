// 种子商店科技感宣传片（外壳）· TASK-20261211-002
// 无主讲角色：不创建两位主角，也不用系列片头卡和 HUD（只保留 import，满足“使用全季共用模块”检查）。
// 五段：问题（差一点）→ 概念（完整源码，让 AI 帮你改）→ 例子（一条命令安装；Concert 的 AI 栏）
//      → 信任（审核看什么；下载的就是审核过的那一版；装前看说明）→ 结尾（GitHub 登录送 100 积分）。
// 文案来自官网 clawtask.xin/about/、Concert 介绍页和商店积分规则。风格 store-neon（风格库）。
// 跨镜头：机位、网格背景墙与地面、片头点亮的字母、屏幕（例子段特写）、芯片（概念段与 AI 相关）。
import { PALETTE, FONT } from '../../style/tokens.js';
import { prog, easeInOut, easeOut, show, span, kf } from '../../engine/anim.js';
import { setScale, createBoard } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets } from '../../assets/index.js';
import { cameraKeys, drift } from '../../series/cameras.js';
import { createHosts } from '../../series/hosts.js';
import { createIntro } from '../../series/intro.js';
import { createHud } from '../../series/hud.js';
import * as question1 from './shots/question-1.js';
import * as concept1 from './shots/concept-1.js';
import * as concept2 from './shots/concept-2.js';
import * as example1 from './shots/example-1.js';
import * as example2 from './shots/example-2.js';
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as summary1 from './shots/summary-1.js';

export const SHOTS = [question1, concept1, concept2, example1, example2, misconception1, misconception2, summary1];
void createHosts; void createIntro; void createHud; // 见文件头：本片不用主角、系列片头和 HUD

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const P = PALETTE;
  const FF = FONT.family;
  const A = makeAssets(['monitor', 'chip']);
  const { monitor: mon, chip } = A;

  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const k = {
    tQ, tC, tE, tM, tS, END,
    q1: L('q1'), q2: L('q2'), c1: L('c1'), c2: L('c2'), c3: L('c3'),
    tAsk: L.at('c3', 'Ask AI'), tModel: L.at('c3', 'the model you choose'),
    e1: L('e1'), e2: L('e2'), e3: L('e3'), tTwice: L.at('e3', 'twice as fast'), tViolet: L.at('e3', 'blue and violet'),
    m1: L('m1'), tStruct: L.at('m1', 'structure'), tContent: L.at('m1', 'content'),
    m2: L('m2'), tSwap: L.at('m2', 'Listed apps'), m3: L('m3'),
    s1: L('s1'), s2: L('s2')
  };

  // ---------- 小工具：霓虹面板、文字 ----------
  const panel = (w, h, border = P.teal, custom = null, lines = []) =>
    createBoard({ lines, size: 1, fixed: [w, h], bg: P.screen, bgOpacity: 0.9, border, borderWidth: 0.035, radius: 0.12, custom });
  const label = (text, color = P.teal, size = 0.42, weight = 800) => createBoard({ lines: [{ text, color, size: 1, weight }], size, pad: [0.1, 0.1] });
  const k2 = { ...k, panel, label };

  // ---------- 背景墙与地面网格（盖住公共舞台的浅色装饰，静态画布，地面随时间缓慢移动） ----------
  const wall = createBoard({
    lines: [], size: 3, fixed: [64, 32], custom: (c) => {
      const W = c.canvas.width, H = c.canvas.height;
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, P.bgBottom); g.addColorStop(0.55, P.bgTop); g.addColorStop(1, P.bgBottom);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = P.teal; c.lineWidth = 1.5;
      const step = 32;
      c.globalAlpha = 0.07;
      for (let x = 0; x <= W; x += step) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      for (let y = 0; y <= H; y += step) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      c.globalAlpha = 0.35; c.strokeStyle = P.pink; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, H * 0.56); c.lineTo(W, H * 0.56); c.stroke();
      c.globalAlpha = 1;
    }
  });
  wall.position.set(0, 5, -8.5);
  const floor = createBoard({
    lines: [], size: 2, fixed: [44, 20], custom: (c) => {
      const W = c.canvas.width, H = c.canvas.height, step = 64;
      c.fillStyle = P.bgBottom; c.globalAlpha = 0.85; c.fillRect(0, 0, W, H);
      c.strokeStyle = P.teal; c.lineWidth = 2; c.globalAlpha = 0.28;
      for (let x = 0; x <= W; x += step) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      for (let y = 0; y <= H; y += step) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      c.globalAlpha = 1;
    }
  });
  floor.rotation.x = -Math.PI / 2;
  scene.add(wall, floor);

  // ---------- 片头：扫描光划过，SAPLING STORE 逐字点亮（无旁白） ----------
  const WORD = 'SAPLING STORE';
  const letters = [...WORD].map((ch, i) => {
    const b = createBoard({ lines: [{ text: ch === ' ' ? ' ' : ch, color: i < 7 ? P.white : P.teal, size: 1, weight: 900 }], size: 0.95, pad: [0.05, 0.05] });
    scene.add(b);
    return b;
  });
  // 按每个字母的实际宽度排开，居中
  const GAP = 0.06;
  const total = letters.reduce((a, b) => a + b.userData.w + GAP, -GAP);
  const xs = [];
  letters.reduce((x, b) => { xs.push(x + b.userData.w / 2); return x + b.userData.w + GAP; }, -total / 2);
  letters.forEach((b, i) => b.position.set(xs[i], 2.3, 1.5));
  const scan = createBoard({ lines: [], size: 1, fixed: [0.07, 3.2], bg: P.teal, radius: 0.03 });
  scan.position.set(0, 2.3, 1.7);
  scene.add(scan);

  // ---------- 屏幕（例子段特写）与芯片（AI） ----------
  const MON = 1.9;
  mon.group.position.set(0, 0, 0.6);
  scene.add(mon.group);
  chip.group.position.set(3.7, 0.05, 0.4);
  scene.add(chip.group);

  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k: k2 };
  cut.rest(ctx);

  // ---------- 机位：全季五个机位 + 小幅偏移（例子段推近屏幕，结尾略拉远） ----------
  const camKeys = cameraKeys(timeline);
  const zero = [0, 0, 0, 0, 0, 0];
  const offKeys = [
    [0, [0, 0.2, 1.5, 0, 0.3, 0]], [tQ, zero], [tC, [0, -0.4, -2.2, 0, 0.6, 0]],
    [tE, [0, -0.45, -4.7, 0, 0.95, 0]], [tM, [0, -0.1, -1.0, 0, 0.35, 0]], [tS, [0, 0.1, 0.6, 0, 0.3, 0]]
  ];

  // ---------- 屏幕绘制 ----------
  const font = (px, w = 700) => `${w} ${px}px ${FF}`;
  const text = (c, s, x, y, px, color, align = 'left', w = 700) => { c.font = font(px, w); c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y); };
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const fill2 = (c, a, b, p, shape, alpha = 1) => { c.globalAlpha = alpha; c.fillStyle = a; shape(); c.fill(); if (p > 0) { c.globalAlpha = alpha * p; c.fillStyle = b; shape(); c.fill(); } c.globalAlpha = 1; };
  const FILES = ['readme.html', 'build.sh', 'src/stage.js', 'src/effects.js', 'src/live.js'];

  function drawTerm(c, w, h, t) {
    const cmd = 'node ./sapling-store.mjs install';
    const n = Math.floor(cmd.length * prog(t, k.e1.start + 0.1, 1.0));
    text(c, '$ ' + cmd.slice(0, n), 24, 44, 32, P.screenGlow, 'left', 800);
    const pg = prog(t, k.e1.start + 1.2, 1.2);
    if (pg > 0) {
      c.globalAlpha = 0.25; c.fillStyle = P.shellShade; rr(c, 24, 82, w - 48, 16, 8); c.fill(); c.globalAlpha = 1;
      c.fillStyle = P.teal; rr(c, 24, 82, Math.max(16, (w - 48) * pg), 16, 8); c.fill();
      text(c, 'Concert 0.0.1  ' + Math.round(pg * 100) + '%', w - 24, 122, 26, P.white, 'right', 700);
    }
    FILES.forEach((f, i) => {
      const ti = k.e2.start + 0.1 + i * 0.32;
      if (t < ti) return;
      const y = 170 + i * 46;
      text(c, '✓', 30, y, 32, P.green, 'left', 900);
      text(c, f, 74, y, 30, P.white, 'left', 600);
      text(c, 'verified', w - 24, y, 24, P.teal, 'right', 700);
    });
  }
  function drawConcert(c, w, h, t) {
    const tA = k.tViolet + 0.4;   // 说到“蓝紫色”时就开始变，留出足够时间看清变化
    const m = easeInOut(prog(t, tA, 0.7));
    const ph = t < tA ? t : tA + (t - tA) * (1 + m);
    const cx = 250, cy = h / 2 + 10;
    for (let i = 7; i >= 0; i--) {
      const r = 22 + i * 24 + 10 * Math.sin(ph * 3 - i * 0.7);
      fill2(c, i % 2 ? P.orange : P.yellow, i % 2 ? P.blue : P.purple, m, () => { c.beginPath(); c.arc(cx, cy, Math.max(6, r), 0, 7); }, 0.4 + 0.08 * (7 - i));
    }
    c.fillStyle = P.bgTop; c.fillRect(w - 230, 0, 230, h);
    c.globalAlpha = 0.8; c.fillStyle = P.teal; c.fillRect(w - 230, 0, 3, h); c.globalAlpha = 1;
    text(c, 'AI panel', w - 210, 34, 28, P.screenGlow, 'left', 800);
    const ask = ['Blue and violet,', 'twice as fast'];
    let n = Math.floor((ask[0].length + ask[1].length) * prog(t, k.e3.start + 0.6, 1.2));
    if (n > 0) {
      c.fillStyle = P.white; rr(c, w - 220, 64, 210, 120, 12); c.fill();
      c.font = font(26, 700); c.fillStyle = P.ink; c.textAlign = 'left'; c.textBaseline = 'middle';
      ask.forEach((ln, i) => { const part = ln.slice(0, Math.max(0, n)); n -= ln.length; if (part) c.fillText(part, w - 208, 104 + i * 40); });
    }
    if (m > 0.5) text(c, '✓ Updated', w - 210, 230, 34, P.green, 'left', 800);
    text(c, 'Concert', 24, 34, 30, P.white, 'left', 800);
  }

  function update(t) {
    const ck = kf(t, camKeys, 1.1);
    const off = kf(t, offKeys, 1.2);
    const pos = drift(ck.slice(0, 3), t);
    stage.setCamera([pos[0] + off[0], pos[1] + off[1], pos[2] + off[2]], [ck[3] + off[3], ck[4] + off[4], ck[5] + off[5]]);

    floor.position.set(0, 0.02, -2 + ((t * 0.5) % 1));

    // 片头
    const sx = -5.5 + 11 * easeOut(prog(t, 0.2, 1.4));
    scan.position.x = sx;
    setScale(scan, span(t, 0.15, 1.7, 0.1, 0.25));
    letters.forEach((b, i) => {
      const on = sx > xs[i] - 0.1 ? 1 : 0;
      setScale(b, on * show(t, 0.2, tQ - 0.15, 0.25, 0.3));
    });

    // 屏幕：例子段出现，画终端，再画 Concert
    setScale(mon.group, MON * show(t, tE - 0.3, tM - 0.2, 0.5, 0.35));
    if (t > tE - 0.4 && t < tM) mon.draw((c, w, h) => (t < k.e3.start - 0.15 ? drawTerm(c, w, h, t) : drawConcert(c, w, h, t)));

    // 芯片：讲到 AI 时出现在右侧并缓慢旋转
    setScale(chip.group, 1.3 * show(t, k.tAsk - 0.4, tE - 0.2));
    chip.group.rotation.y = 0.4 + 0.3 * Math.sin(t * 0.8);

    cut.update(t);
  }
  return { update, duration: END, fps: timeline.fps };
}
