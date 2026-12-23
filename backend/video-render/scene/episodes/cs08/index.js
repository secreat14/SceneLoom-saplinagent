// 第 8 集（cs08，导入自旧作《计算机素养课》ep08） · 上网时怎么保护自己（三把锁：密码、验证码、不乱点链接；三步：停一下、想一想、核对一下）
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD，以及跨镜头的道具（三把锁、手机、锁下的名字标签、三步标签、规则牌）。
// 只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 五段结构：问题 → 概念（三把锁 → 三步 → 盾牌）→ 例子（假老师要验证码 → 三步走一遍；人工智能也会答错）→ 误解（头像名字可能是假的，它不是全对）→ 总结（全季收尾）
import * as THREE from 'three';
import { PALETTE } from '../../style/tokens.js';
import { show, bump, span, kf } from '../../engine/anim.js';
import { setScale, slab, createBoard } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets, createPill } from '../../assets/index.js';
import { cameraKeys, drift } from '../../series/cameras.js';
import { createHosts, INTRO_MARK, introPose, hostsEntrance } from '../../series/hosts.js';
import { createIntro } from '../../series/intro.js';
import { createHud } from '../../series/hud.js';
import * as question1 from './shots/question-1.js';
import * as question2 from './shots/question-2.js';
import * as concept1 from './shots/concept-1.js';
import * as concept2 from './shots/concept-2.js';
import * as concept3 from './shots/concept-3.js';
import * as concept4 from './shots/concept-4.js';
import * as concept5 from './shots/concept-5.js';
import * as example1 from './shots/example-1.js';
import * as example2 from './shots/example-2.js';
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as misconception3 from './shots/misconception-3.js';
import * as misconception4 from './shots/misconception-4.js';
import * as misconception5 from './shots/misconception-5.js';
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, concept5, example1, example2, misconception1, misconception2, misconception3, misconception4, misconception5, summary1, summary2];

// 锁下名字标签的宽度不同（“不乱点链接”最宽）。旧作锁距 1.8、手机在 1.2，“验证码”“不乱点链接”“临时密码”三个标签互相压住；
// 现在锁距 2.1、整排右移，手机和“临时密码”挪到 2.1（与右边 3.8 的盾牌仍隔开），标签之间留出空隙
const LOCK_X = [-4.4, -2.3, -0.2];
const PHONE_CX = 2.1;
const CODE = '8246';

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const locks = [0, 1, 2].map(() => makeAssets(['padlock']).padlock);
  const phone = makeAssets(['phone']).phone;
  // 盾牌只在 concept-5、手机旁的锁只在 example-1 出现，由镜头文件放进各自的组；仍在这里按原来的顺序创建，经 ctx.A 传过去
  const shield = makeAssets(['shield']).shield;
  const eLock = makeAssets(['padlock']).padlock;
  const A = { shield, eLock };

  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q2 = L('q2'), q3 = L('q3'), q4 = L('q4');
  const c1 = L('c1'), c3 = L('c3'), c5 = L('c5'), c8 = L('c8'), c9 = L('c9'), c10 = L('c10'), c11 = L('c11'), c12 = L('c12'), c13 = L('c13');
  const e1 = L('e1'), e2 = L('e2'), e3 = L('e3'), e4 = L('e4'), e5 = L('e5'), e6 = L('e6'), e7 = L('e7'), e8 = L('e8');
  const m1 = L('m1'), m2 = L('m2');
  const s1 = L('s1'), s2 = L('s2'), s3 = L('s3');
  const tOnly = L.at('c2', '只有你自己');
  const tL1 = c1.start, tL1b = L.at('c1', '密码'), tL2 = c3.start, tL2b = L.at('c3', '验证码');
  const tPhone = L.at('c4', '发给手机'), tWarn = L.at('c4', '别人要走了');
  const tL3 = c5.start, tL3b = L.at('c5', '不乱点链接');
  const tChips = [L.at('c7', '停一下'), L.at('c7', '想一想'), L.at('c7', '核对一下')];
  const tD = [c8.start, c9.start, c10.start];
  const tShield = c11.start, tAll = c12.start, tStranger = c13.start;
  const tE2 = e2.start, tE3 = e3.start, tE4 = e4.start, tE5 = e5.start, tAns = L.at('e5', '它说等于三');
  const tE6 = e6.start, tE7 = e7.start, tE8 = e8.start;
  const tStamp = m2.start + 0.1, tRule = L.at('m2', '头像');
  const tTake = s1.start - 0.25, tNext = s3.start - 0.3;
  const outC = tE - 0.15, outE = tM - 0.15;

  const camKeys = cameraKeys(timeline);

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻，镜头文件直接用，保证镜头里的东西和主角动作对得上
  const k = { q1, q2, q3, q4, tC, tOnly, tL2, tWarn, tL3, tD, tShield, tAll, tStranger, outC, e1, tE2, tE3, tE4, tE5, tAns, tE6, tE7, tE8, outE, m1, tStamp, tRule, tS, tTake, tNext, END };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };

  // ---------- 站位 ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-6.0, 0, -1.3, 0.4]], [tM, [-3.9, 0, 1.1, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [6.0, 0, -1.3, -0.4]], [tM, [3.9, 0, 1.0, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  const phoneMarks = [[0, [0, 0.4]], [tC - 1.0, [PHONE_CX, 0.5]], [tE - 0.2, [-1.7, 0.8]]];
  locks.forEach((lk, i) => lk.group.position.set(LOCK_X[i], 0, 0.5));
  scene.add(phone.group);
  locks.forEach((lk) => scene.add(lk.group));

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题 ----------
  // 手机从 q1 留到 q4（跨两个镜头，概念段、例子段还要用），在外壳
  cut.build('question-1', ctx); // 前两个提问气泡
  cut.build('question-2', ctx); // 第三个提问气泡、“三把锁”时弹出的三把锁

  const mkPills = (list, y, size = 0.44) => list.map(([text, color, a, b, x = 0, yy = y]) => {
    const p = createPill(text, color, size);
    p.position.set(x, yy, 0.4);
    scene.add(p);
    return { p, a, b };
  });
  // ---------- 概念 ----------
  cut.build('concept-1', ctx); // 顶部标签“密码只有你自己知道”
  cut.build('concept-2', ctx); // 红色提醒标签“别人拿走验证码，就能登进你的账号”
  // 三步标签从 c7 留到概念段结束（跨 concept-4 和 concept-5），在外壳
  const cChips = mkPills([
    ['停一下', PALETTE.blue, tChips[0], outC, -2.6],
    ['想一想', PALETTE.orange, tChips[1], outC, 0],
    ['核对一下', PALETTE.teal, tChips[2], outC, 2.6]
  ], 3.6);
  cut.build('concept-4', ctx); // 三步各自的说明标签
  cut.build('concept-5', ctx); // 盾牌和三句说明标签
  // 锁下的名字标签从出现留到 c7（跨 concept-1 到 concept-4），在外壳
  const cLabels = mkPills([
    ['密码', PALETTE.blue, tL1b, tChips[0], LOCK_X[0]],
    ['验证码', PALETTE.orange, tL2b, tChips[0], LOCK_X[1]],
    ['不乱点链接', PALETTE.purple, tL3b, tChips[0], LOCK_X[2]],
    ['临时密码', PALETTE.teal, tPhone, tChips[0], PHONE_CX]
  ], 2.3, 0.34); // 字号 0.36 → 0.34，配合上面的锁距让四个标签互不重叠

  // ---------- 例子 ----------
  cut.build('example-1', ctx); // 红框消息、手机旁的锁、三步标签和说明
  cut.build('example-2', ctx); // “你问 / 它答”和四个说明标签

  // ---------- 误解 ----------
  cut.build('misconception-1', ctx); // 思考气泡和否定印章
  // 规则牌从 m2 留到误解段结束（跨 misconception-1 到 misconception-5），在外壳
  const rule = new THREE.Group();
  rule.position.set(0, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(7.0, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '头像和名字，都可能是假的', size: 1 }], size: 0.44, pad: [0.3, 0.2], icon: { name: 'gear', size: 1.7 }, align: 'left' });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);
  cut.build('misconception-2', ctx); // 规则牌下面一句一换的标签（m3–m4）
  cut.build('misconception-3', ctx); // （m5–m6）
  cut.build('misconception-4', ctx); // （m7–m8）
  cut.build('misconception-5', ctx); // （m9–m11）

  // ---------- 总结 ----------
  cut.build('summary-1', ctx); // “带走一句话”卡片和三步标签
  cut.build('summary-2', ctx); // “全季结束”卡片和盾牌
  cut.rest(ctx); // 其余镜头（目前没有自己的元素）

  const hudUI = createHud(stage.hud, timeline, stage.frame);

  function update(t) {
    const ck = kf(t, camKeys, 1.1);
    stage.setCamera(drift(ck.slice(0, 3), t), ck.slice(3));

    const ip = introPose(t, tQ);
    const wQ = span(t, tQ, tC, 0.3, 0.3);
    const wC = span(t, tC, tE, 0.3, 0.3);
    const wE = span(t, tE, tM, 0.3, 0.3);
    const wM = span(t, tM, tS, 0.3, 0.3);
    const wS = span(t, tS, END + 1, 0.3, 0.3);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const cheer = span(t, tE4 + 0.6, tE4 + 2.4, 0.2, 0.4);
    const cheerS = span(t, s1.end - 0.7, s1.end + 1.3, 0.2, 0.4);
    const wave = span(t, s3.end - 0.1, END + 1, 0.2, 0.3);

    const km = kf(t, kidMarks, 0.9), rm = kf(t, robotMarks, 0.9);
    const segT = [tQ, tC, tE, tM, tS].reduce((a, b) => (t >= b ? b : a), 0);
    const hop = bump(t, segT, 0.9) * 0.28;
    kid.group.position.set(km[0], hop, km[2]);
    kid.group.rotation.y = km[3];
    robot.group.position.set(rm[0], hop, rm[2]);
    robot.group.rotation.y = rm[3];
    const ent = hostsEntrance(t);
    setScale(kid.group, ent.kid);
    setScale(robot.group, ent.robot);
    kid.animate(t, {
      armR: ip.kid.armR + wQ * 1.35 + wC * 0.3 + wE * 0.6 + wS * 2.6 * cheerS,
      armL: wS * 2.6 * cheerS,
      fwdR: wM * 2.2 * wThink,
      tilt: -0.1 * wQ + 0.14 * wThink,
      yaw: 0.25 * wQ + wC * 0.2 + 0.3 * wE + 0.3 * wRule + 0.2 * wS,
      bob: cheer + cheerS,
      happy: cheer + cheerS
    });
    robot.animate(t, {
      armL: wQ * 0.6 + wC * 0.3 + wM * 1.7 * wRule + wS * 2.6 * cheerS,
      armR: ip.robot.armR + wQ * 0.6 + wE * 2.6 * cheer + wS * (2.6 * cheerS + wave * (2.5 + 0.3 * Math.sin(t * 9))),
      tilt: 0.18 * wQ - 0.15 * wThink,
      yaw: -wC * 0.2 - 0.3 * wE - 0.2 * wS,
      bob: cheer + cheerS,
      happy: cheer + cheerS + 0.6 * wRule
    });

    intro.update(t);

    // ===== 概念：三把锁 + 手机（盾牌在 concept-5） =====
    const lockIn = [tL1, tL2, tL3];
    const lockBump = [tOnly, tWarn, tStranger];
    locks.forEach((lk, i) => {
      setScale(lk.group, show(t, lockIn[i], outC) * (1 + 0.1 * bump(t, lockBump[i], 0.5)) * (1 + 0.1 * bump(t, tAll + i * 0.15, 0.5)));
      lk.animate(t, { open: 0 });
    });
    const pm = kf(t, phoneMarks, 0.9);
    phone.group.position.set(pm[0], 0, pm[1]);
    const inQ = show(t, q1.start - 0.1, q4.start - 0.35);
    const inC = show(t, tPhone, outC);
    const inE = show(t, e1.start + 0.1, tE5 - 0.1);
    setScale(phone.group, Math.max(inQ, inC, inE));
    phone.animate(t, { title: '验证码', code: CODE, warn: (t >= tWarn && t < outC) || (t >= tE2 && t < outE) ? 1 : 0 });

    // ===== 跨镜头的标签 =====
    cChips.forEach(({ p, a, b }, i) => setScale(p, show(t, a, b, 0.35, 0.28) * (1 + 0.16 * bump(t, tD[i] + 0.1, 0.5))));
    cLabels.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));

    // ===== 误解：规则牌 =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, L('m3').start, 0.6)));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps };
}
