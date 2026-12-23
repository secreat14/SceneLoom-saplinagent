// 种子商店宣传片（外壳）· TASK-20261211-001
// 五段：问题（下下来不顺手）→ 概念（完整源码，让 AI 帮你改）→ 例子（一条命令安装；Concert 的 AI 栏改特效）
//      → 误解（审核不等于万无一失；下载的就是审核过的那一版）→ 总结（GitHub 登录送 100 积分）。
// 所有文案来自官网 clawtask.xin/about/、Concert 介绍页和商店积分规则。
// 跨镜头：机位、两位主角、片头卡、HUD、中间的大屏幕（屏幕内容按段落切换）。只在一个镜头里出现的字卡放在 shots/。
// 片头：宣传片不是课程的一集，所以不用系列片头卡（createIntro 会显示系列名和集数），在这里画一张商店片头卡。
import { PALETTE, FONT } from '../../style/tokens.js';
import { prog, easeInOut, easeOut, show, bump, span, kf } from '../../engine/anim.js';
import { setScale, slab, createBoard } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets } from '../../assets/index.js';
import { cameraKeys, drift } from '../../series/cameras.js';
import { createHosts, INTRO_MARK, introPose, hostsEntrance } from '../../series/hosts.js';
import { createIntro } from '../../series/intro.js';
import { createHud } from '../../series/hud.js';
import * as question1 from './shots/question-1.js';
import * as concept1 from './shots/concept-1.js';
import * as example1 from './shots/example-1.js';
import * as example2 from './shots/example-2.js';
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as summary1 from './shots/summary-1.js';

export const SHOTS = [question1, concept1, example1, example2, misconception1, misconception2, summary1];
void createIntro; // 见文件头：宣传片用自己的片头卡

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const A = makeAssets(['monitor']);
  const mon = A.monitor;
  const P = PALETTE;
  const FF = FONT.family;

  // ---------- 关键时刻（全部来自旁白） ----------
  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const k = {
    tQ, tC, tE, tM, tS, END,
    q1: L('q1'), q2: L('q2'), q3: L('q3'),
    tSource: L.at('c2', 'full source code'), tAskAI: L.at('c3', 'ask AI'), tModel: L.at('c3', 'whichever model'), c2: L('c2'),
    tCopy: L.at('e1', 'copy one command'), tOwn: L.at('e2', 'your own computer'), tCheck: L.at('e2', 'every file'),
    e3: L('e3'), e4: L('e4'), tPanel: L.at('e4', 'Ask its AI panel'), tTwice: L.at('e4', 'twice as fast'),
    m1: L('m1'), tNo: L.at('m2', 'no'), tChecks: L.at('m2', 'Review checks'),
    m3: L('m3'), tSwap: L.at('m3', 'Listed apps'), m4: L('m4'),
    s1: L('s1'), s2: L('s2'), s3: L('s3')
  };

  // ---------- 屏幕：放大后立在两位主角中间 ----------
  const MON = 1.75;
  mon.group.scale.setScalar(MON);
  mon.group.position.set(0, 0, 0.2);
  scene.add(mon.group);

  // ---------- 片头卡 ----------
  const card = slab(7.4, 2.9, 0.18, 0.5, P.white);
  const cTitle = createBoard({ lines: [{ text: 'Sapling Store', color: P.ink, size: 1 }], size: 0.82 });
  const cLead = createBoard({ lines: [{ text: 'Good apps, built by you.', color: P.teal, size: 1 }], size: 0.42 });
  cTitle.position.set(0, 0.42, 0.13);
  cLead.position.set(0, -0.62, 0.13);
  card.add(cTitle, cLead);
  card.position.set(0, 2.35, 1.2);
  scene.add(card);

  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };
  cut.rest(ctx);
  const hud = createHud(stage.hud, timeline, stage.frame);
  const camKeys = cameraKeys(timeline);

  // ---------- 站位（主角在屏幕两侧） ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.0, 0, 1.2, 0.45]], [tC, [-3.1, 0, 1.3, 0.35]], [tE, [-3.2, 0, 1.4, 0.5]], [tM, [-2.9, 0, 1.3, 0.4]], [tS, [-3.0, 0, 1.2, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.0, 0, 1.1, -0.45]], [tC, [3.1, 0, 1.2, -0.35]], [tE, [3.2, 0, 1.3, -0.5]], [tM, [2.9, 0, 1.2, -0.4]], [tS, [3.0, 0, 1.1, -0.3]]];

  // ---------- 屏幕绘制（每帧由 t 推出） ----------
  // 两种调色板颜色之间过渡：先画 a，再按比例叠一层 b（不写颜色字面量）
  const fill2 = (c, a, b, p, shape, alpha = 1) => { c.globalAlpha = alpha; c.fillStyle = a; shape(); c.fill(); if (p > 0) { c.globalAlpha = alpha * p; c.fillStyle = b; shape(); c.fill(); } c.globalAlpha = 1; };
  const font = (px, w = 700) => `${w} ${px}px ${FF}`;
  const text = (c, s, x, y, px, color, align = 'left', w = 700) => { c.font = font(px, w); c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y); };
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };

  // 问题：一个应用窗口，三块功能，第四块是空的（缺点什么）
  function drawApp(c, w, h, t) {
    c.fillStyle = P.shell; rr(c, 40, 34, w - 80, h - 68, 18); c.fill();
    c.fillStyle = P.shellShade; rr(c, 40, 34, w - 80, 46, 18); c.fill();
    [P.red, P.yellow, P.green].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.arc(74 + i * 28, 57, 8, 0, 7); c.fill(); });
    const cols = [P.teal, P.orange, P.blue];
    for (let i = 0; i < 4; i++) {
      const x = 70 + (i % 2) * 290, y = 104 + Math.floor(i / 2) * 140;
      if (i < 3) { c.fillStyle = cols[i]; rr(c, x, y, 270, 120, 14); c.fill(); text(c, ['Notes', 'Export', 'Sync'][i], x + 22, y + 60, 44, P.white, 'left', 800); }
      else {
        const p = 0.6 + 0.4 * Math.sin(t * 4);
        c.globalAlpha = p; c.strokeStyle = P.ink; c.lineWidth = 4; c.setLineDash([14, 10]); rr(c, x, y, 270, 120, 14); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        text(c, '?', x + 135, y + 62, 70, P.ink, 'center', 800);
      }
    }
  }
  // 概念：完整源码，一行一行出现；“让 AI 改”时其中一行换掉
  function drawCode(c, w, h, t) {
    c.fillStyle = P.screen; c.fillRect(0, 0, w, h);
    const rows = [[P.purple, 0.32, P.teal, 0.28], [P.blue, 0.2, P.yellow, 0.4], [P.teal, 0.5], [P.orange, 0.18, P.blue, 0.34], [P.pink, 0.26, P.teal, 0.3], [P.yellow, 0.42], [P.blue, 0.22, P.purple, 0.3], [P.teal, 0.36, P.orange, 0.16], [P.purple, 0.48]];
    const shown = Math.floor(rows.length * easeOut(prog(t, k.c2.start, k.tSource - k.c2.start + 0.8)));
    const edit = easeInOut(prog(t, k.tAskAI, 0.9));
    rows.forEach((r, i) => {
      if (i >= shown) return;
      const y = 40 + i * 40;
      text(c, String(i + 1), 46, y + 2, 22, P.shellShade, 'right', 400);
      let x = 70;
      for (let j = 0; j < r.length; j += 2) {
        const x0 = x;
        fill2(c, r[j], P.green, i === 4 ? edit : 0, () => rr(c, x0, y - 10, r[j + 1] * 560, 20, 8));
        x += r[j + 1] * 560 + 18;
      }
    });
    if (edit > 0) { c.globalAlpha = 0.25 * edit; c.fillStyle = P.green; c.fillRect(56, 40 + 4 * 40 - 20, w - 80, 40); c.globalAlpha = 1; text(c, 'AI edit', w - 30, 40 + 4 * 40, 30, P.green, 'right', 800); }
    text(c, 'full source', w - 30, h - 34, 34, P.screenGlow, 'right', 800);
  }
  // 例子 1：终端里一条命令安装，逐个检查文件
  function drawTerm(c, w, h, t) {
    c.fillStyle = P.screen; c.fillRect(0, 0, w, h);
    const cmd = 'node ./sapling-store.mjs install';
    const n = Math.floor(cmd.length * prog(t, k.tCopy, 0.9));
    text(c, '$ ' + cmd.slice(0, n), 26, 60, 34, P.screenGlow, 'left', 700);
    const pg = prog(t, k.tCopy + 1.0, 1.6);
    if (pg > 0) {
      text(c, 'Downloading Concert 0.0.1', 26, 130, 32, P.white, 'left', 600);
      c.fillStyle = P.shellShade; c.globalAlpha = 0.3; rr(c, 34, 160, w - 68, 22, 11); c.fill(); c.globalAlpha = 1;
      c.fillStyle = P.teal; rr(c, 34, 160, Math.max(22, (w - 68) * pg), 22, 11); c.fill();
      text(c, Math.round(pg * 100) + '%', w - 26, 130, 32, P.white, 'right', 700);
    }
    if (t > k.tCheck) text(c, '✓ Files verified', 26, 250, 42, P.green, 'left', 800);
    if (t > k.tCheck + 1.1) text(c, '✓ Installed on this computer', 26, 330, 42, P.green, 'left', 800);
  }
  // 例子 2：Concert 的特效。问过 AI 栏后变成蓝紫色、快一倍（相位连续）
  function drawConcert(c, w, h, t) {
    c.fillStyle = P.screen; c.fillRect(0, 0, w, h);
    const tA = k.tTwice + 0.3;   // 说到“快一倍”时特效开始变（在这一段结束前留出近 2 秒看变化）
    const m = easeInOut(prog(t, tA, 0.7));
    const ph = t < tA ? t : tA + (t - tA) * (1 + m);
    const cx = 250, cy = h / 2;
    for (let i = 7; i >= 0; i--) {
      const r = 22 + i * 24 + 10 * Math.sin(ph * 3 - i * 0.7);
      fill2(c, i % 2 ? P.orange : P.yellow, i % 2 ? P.blue : P.purple, m, () => { c.beginPath(); c.arc(cx, cy, Math.max(6, r), 0, 7); }, 0.35 + 0.08 * (7 - i));
    }
    c.fillStyle = P.ink; c.fillRect(w - 230, 0, 230, h);
    text(c, 'AI panel', w - 210, 34, 28, P.screenGlow, 'left', 800);
    const ask = ['Blue and violet,', 'twice as fast'];
    let n = Math.floor((ask[0].length + ask[1].length) * prog(t, k.e4.start, 1.4));
    if (n > 0) {
      c.fillStyle = P.white; rr(c, w - 220, 64, 210, 120, 12); c.fill();
      c.font = font(26, 700); c.fillStyle = P.ink; c.textAlign = 'left'; c.textBaseline = 'middle';
      ask.forEach((ln, i) => { const part = ln.slice(0, Math.max(0, n)); n -= ln.length; if (part) c.fillText(part, w - 208, 104 + i * 40); });
    }
    if (m > 0.5) text(c, '✓ Updated', w - 210, 230, 34, P.green, 'left', 800);
    text(c, 'Concert', 24, 34, 30, P.white, 'left', 800);
  }
  // 误解：审核看什么；下载的就是审核过的那一版（Concert 实际提交号）
  function drawReview(c, w, h, t) {
    c.fillStyle = P.shell; c.fillRect(0, 0, w, h);
    if (t < k.m3.start - 0.2) {
      text(c, 'Review checks', 50, 80, 52, P.ink, 'left', 800);
      const a = prog(t, k.tChecks, 0.4), b = prog(t, k.tChecks + 0.7, 0.4);
      c.globalAlpha = a; text(c, '✓ Structure', 70, 200, 64, P.teal, 'left', 800); c.globalAlpha = b; text(c, '✓ Content', 70, 310, 64, P.teal, 'left', 800); c.globalAlpha = 1;
      return;
    }
    text(c, 'Release record', 40, 54, 40, P.ink, 'left', 800);
    const rows = [['App', 'Concert 0.0.1'], ['Commit', 'b7da85d…'], ['Files', 'locked'], ['Status', 'Approved']];
    rows.forEach(([a, b], i) => { const y = 130 + i * 76; text(c, a, 40, y, 36, P.ink, 'left', 500); text(c, b, w - 40, y, 40, i === 3 ? P.green : P.ink, 'right', 800); c.fillStyle = P.shellShade; c.fillRect(40, y + 36, w - 80, 3); });
  }
  // 总结：网址
  function drawEnd(c, w, h) {
    c.fillStyle = P.teal; c.fillRect(0, 0, w, h);
    text(c, 'Sapling Store', w / 2, h / 2 - 70, 64, P.white, 'center', 800);
    text(c, 'clawtask.xin', w / 2, h / 2 + 50, 80, P.white, 'center', 800);
  }

  function update(t) {
    const ck = kf(t, camKeys, 1.1);
    stage.setCamera(drift(ck.slice(0, 3), t), ck.slice(3));

    const ip = introPose(t, tQ);
    const wQ = span(t, tQ, tC, 0.3, 0.3), wC = span(t, tC, tE, 0.3, 0.3), wE = span(t, tE, tM, 0.3, 0.3), wM = span(t, tM, tS, 0.3, 0.3), wS = span(t, tS, END + 1, 0.3, 0.3);
    const km = kf(t, kidMarks, 0.9), rm = kf(t, robotMarks, 0.9);
    const segT = [tQ, tC, tE, tM, tS].reduce((a, b) => (t >= b ? b : a), 0);
    const hop = bump(t, segT, 0.9) * 0.2;
    kid.group.position.set(km[0], hop, km[2]); kid.group.rotation.y = km[3];
    robot.group.position.set(rm[0], hop, rm[2]); robot.group.rotation.y = rm[3];
    const ent = hostsEntrance(t);
    setScale(kid.group, ent.kid); setScale(robot.group, ent.robot);
    const ask = span(t, k.e4.start, k.e4.end, 0.2, 0.3);
    kid.animate(t, {
      armR: ip.kid.armR + wQ * 0.9 + ask * 1.3 + wS * 2.2,
      tilt: -0.12 * wQ + 0.1 * span(t, k.m1.start, k.m1.end, 0.2, 0.3),
      yaw: 0.3 * wQ + 0.35 * wE,
      happy: 0.85 * wS + 0.6 * span(t, k.tTwice + 0.8, tM, 0.3, 0.3),
      talk: wQ * 0.8 + ask
    });
    robot.animate(t, {
      armR: ip.robot.armR + wS * 2.2,
      armL: wC * 1.3 + wE * 0.8 + wM * 1.1,
      tilt: 0.12 * wQ,
      yaw: -0.3 * wC - 0.25 * wM,
      happy: 0.7 * wS + 0.4 * wC,
      talk: wC * 0.8 + wM * 0.8 + wE * 0.4
    });

    setScale(card, show(t, 0.15, tQ - 0.3, 0.5, 0.3));
    setScale(mon.group, MON * show(t, tQ - 0.1, END + 1));
    mon.draw((c, w, h) => {
      if (t < tC) drawApp(c, w, h, t);
      else if (t < tE) drawCode(c, w, h, t);
      else if (t < k.e3.start - 0.1) drawTerm(c, w, h, t);
      else if (t < tM) drawConcert(c, w, h, t);
      else if (t < tS) drawReview(c, w, h, t);
      else drawEnd(c, w, h);
    });

    cut.update(t);
    hud.update(t);
  }
  return { update, duration: END, fps: timeline.fps };
}
