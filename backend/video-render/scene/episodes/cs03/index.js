// 第 3 集（cs03，导入自旧作《计算机素养课》ep03） · 它是怎么算数的（计算就是按规则拨开关）· 外壳
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD，以及跨镜头的道具（芯片、八位开关、两位开关、算式牌、时钟、计数器、
// 提问气泡、规则牌）。
// 只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 五段结构：问题 → 概念（芯片里是一排排开关，加法规则，时钟节拍）→ 例子（两个开关做加法，计数器飞涨）→ 误解（它不是在想，是在拨）→ 总结
import * as THREE from 'three';
import { PALETTE } from '../../style/tokens.js';
import { prog, easeInOut, show, bump, span, kf } from '../../engine/anim.js';
import { setScale, slab, createBoard } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets, createBubble } from '../../assets/index.js';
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
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, concept5, example1, example2, misconception1, misconception2, misconception3, summary1, summary2];

const BITS = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 1],
  [0, 0, 0, 0, 0, 0, 1, 0],
  [0, 0, 0, 0, 0, 1, 0, 1],
  [0, 0, 0, 0, 1, 0, 1, 0],
  [0, 0, 0, 1, 0, 0, 1, 1],
  [0, 0, 1, 0, 0, 1, 0, 0],
  [0, 1, 0, 0, 0, 0, 0, 1],
  [0, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 0, 0]
];
const CASES = [
  { a: 0, b: 0, text: '0 + 0 = 0' },
  { a: 0, b: 1, text: '0 + 1 = 1' },
  { a: 1, b: 0, text: '1 + 0 = 1' },
  { a: 1, b: 1, text: '1 + 1 = 10' }
];

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const A = makeAssets(['chip', 'bitrow', 'bitpair', 'clock', 'counter']);
  const { chip, bitrow, bitpair, clock, counter } = A;

  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q3 = L('q3'), q4 = L('q4');
  const c1 = L('c1'), c2 = L('c2'), c3 = L('c3'), c4 = L('c4'), c5 = L('c5'), c6 = L('c6'), c7 = L('c7'), c8 = L('c8'), c9 = L('c9'), c10 = L('c10'), c11 = L('c11'), c12 = L('c12'), c13 = L('c13');
  const e1 = L('e1'), e2 = L('e2'), e3 = L('e3'), e4 = L('e4'), e5 = L('e5'), e6 = L('e6'), e7 = L('e7');
  const m1 = L('m1'), m2 = L('m2'), m4 = L('m4'), m5 = L('m5'), m6 = L('m6');
  const s1 = L('s1'), s2 = L('s2'), s4 = L('s4');
  const tG = [L.at('q3', '是在数手指'), L.at('q3', '是在背口诀'), L.at('q3', '还是在查')];
  const tRowIn = L.at('c1', '一排排');
  const tBitsPill = L.at('c2', '零和一'), tRulePill = L.at('c3', '按规则');
  const tCase = [L.at('c4', '零加零'), L.at('c4', '零加一'), L.at('c4', '一加零'), L.at('c5', '一加一')];
  const tCarry = L.at('c5', '进一位'), tBin = L.at('c6', '二进制');
  const tOps = [L.at('c7', '加一加'), L.at('c7', '比一比'), L.at('c7', '选一选')];
  const tClock = L.at('c9', '时钟'), tFast = L.at('c10', '几十亿'), tNotSmart = L.at('c11', '不是它聪明');
  const tBig = L.at('c12', '更大的数');
  const tExCase = [L.at('e2', '零加零'), L.at('e3', '零加一'), L.at('e4', '一加一')];
  const tCount = L.at('e5', '计数器'), tFly = L.at('e6', '越跳越快'), tThree = L.at('e7', '三位数');
  const tStamp = m2.start + 0.1, tRule = L.at('m2', '它只是');
  const tRight = L.at('m4', '对就是对'), tSum = L.at('m5', '二加三'), tNot = L.at('m6', '它不是在想');
  const tTake = s1.start - 0.25, tNext = s4.start - 0.3;
  const outC = tE - 0.15, outE = tM - 0.15;

  const camKeys = cameraKeys(timeline);

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻，镜头文件直接用，保证镜头里的东西和主角动作对得上
  const k = { tG, q4, tBitsPill, tRulePill, c4, tBin, c7, tOps, c9, tFast, c11, tNotSmart, c12, tBig, c13, outC, tThree, outE, m1, tStamp, tRule, tRight, tSum, tNot, tS, tTake, tNext, s4, END };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };

  // ---------- 站位 ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-5.6, 0, -1.2, 0.4]], [tM, [-3.7, 0, 0.9, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [5.6, 0, -1.2, -0.4]], [tM, [3.7, 0, 0.8, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  chip.group.position.set(0, 0, -0.6);
  bitrow.group.position.set(0, 0, 1.5);
  bitpair.group.position.set(0, 0, 1.4);
  // 旧作时钟在 x = -4.3：例子段孩子站到 -5.6 后，时钟挡住孩子半个身子（旧作成片也是这样），竖屏还会切到 |x| > 4 的部分；
  // 移到 -2.8，和右边的计数器（2.8）对称
  clock.group.position.set(-2.8, 0, 0.3);
  counter.group.position.set(2.8, 0, 0.5);
  scene.add(chip.group, bitrow.group, bitpair.group, clock.group, counter.group);

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题 ----------
  // 提问气泡跨 question-1 和 question-2（q4 时再出现一次），放外壳
  const qBubble = createBubble([{ text: '1 + 1 = 2，它是怎么算的？', size: 1 }], { size: 0.5, tail: { side: 'left', at: 0.14 } });
  qBubble.position.set(-0.9, 3.4, 0.3);
  scene.add(qBubble);
  cut.build('question-2', ctx); // 三个猜测气泡

  // ---------- 概念 ----------
  // 算式牌：概念段（c4–c6）和例子段（e2–e4）都用，放外壳；芯片、开关、时钟、计数器也跨镜头，在上面统一加进场景
  const caseBoards = CASES.map((c) => {
    const b = createBoard({ lines: [{ text: c.text, size: 1 }], size: 0.62, bg: PALETTE.white, radius: 0.6, pad: [0.6, 0.35] });
    b.position.set(0, 2.7, 0.4);
    scene.add(b);
    return b;
  });
  cut.build('concept-1', ctx); // “只有 0 和 1”“计算 = 按规则拨开关”标签
  cut.build('concept-2', ctx); // “二进制：逢二进一”标签
  cut.build('concept-3', ctx); // “加一加”“比一比”“选一选”标签
  cut.build('concept-4', ctx); // “1 秒 = 几十亿拍”“不是聪明，是拨得快”标签
  cut.build('concept-5', ctx); // “8 位 → 0 到 255”牌子
  cut.build('example-2', ctx); // “10 + 1 = 11”牌子

  // ---------- 误解 ----------
  cut.build('misconception-1', ctx); // “它是在心里想出来的？”气泡和否定印章
  // 规则牌从 m2 留到误解段结束（跨三个误解镜头），放外壳
  const rule = new THREE.Group();
  rule.position.set(0, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(6.8, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '它只是照着规则拨开关', size: 1 }], size: 0.44, pad: [0.3, 0.2], icon: { name: 'gear', size: 1.7 }, align: 'left' });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);
  cut.build('misconception-2', ctx); // “对就是对，错就是错”“2 + 3 = 5”牌子（依次替换）
  cut.build('misconception-3', ctx); // “不是在想，是在拨”标签

  // ---------- 总结 ----------
  cut.build('summary-1', ctx); // “带走一句话”卡片和三个标签
  cut.build('summary-2', ctx); // 下一集预告卡和两位开关
  cut.rest(ctx); // 其余镜头（目前没有自己的元素）

  const hudUI = createHud(stage.hud, timeline, stage.frame);

  const cycleBits = (t, t0, step) => {
    const k = Math.max(0, Math.floor((t - t0) / step));
    const cur = BITS[k % BITS.length];
    const prev = k === 0 ? cur : BITS[(k - 1) % BITS.length];
    const p = easeInOut(prog(t, t0 + k * step, 0.2));
    return { bits: cur.map((b, i) => prev[i] + (b - prev[i]) * p), index: k % BITS.length };
  };
  const lastIndex = (t, cues) => {
    let k = -1;
    cues.forEach((c, i) => { if (t >= c) k = i; });
    return k;
  };

  function update(t) {
    const ck = kf(t, camKeys, 1.1);
    stage.setCamera(drift(ck.slice(0, 3), t), ck.slice(3));

    const ip = introPose(t, tQ);
    const wQ = span(t, tQ, tC, 0.3, 0.3);
    const wC = span(t, tC, tE, 0.3, 0.3);
    const wE = span(t, tE, tM, 0.3, 0.3);
    const wM = span(t, tM, tS, 0.3, 0.3);
    const wS = span(t, tS, END + 1, 0.3, 0.3);
    const wGuess = span(t, q3.start, q4.start, 0.3, 0.3);
    const wChip = span(t, c1.start - 0.2, outE, 0.3, 0.3);
    const wRow = span(t, tRowIn, c4.start - 0.2, 0.3, 0.3);
    const wPair = span(t, c4.start - 0.2, c7.start, 0.3, 0.3);
    const wOps = span(t, tOps[0], c9.start, 0.3, 0.3);
    const wClock = span(t, tClock - 0.2, tBig, 0.3, 0.3);
    const wBig = span(t, tBig - 0.2, outC, 0.3, 0.3);
    const wExPair = span(t, e1.start - 0.1, tCount, 0.3, 0.3);
    const wExCount = span(t, tCount - 0.2, outE, 0.3, 0.3);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const cheer = span(t, tFly + 0.2, tFly + 2.2, 0.2, 0.4);
    const cheerS = span(t, s1.end - 0.7, s1.end + 1.3, 0.2, 0.4);
    const wave = span(t, s4.end - 0.1, END + 1, 0.2, 0.3);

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
      armR: ip.kid.armR + wQ * 1.35 + wGuess * 0.5 + wC * (0.3 + 0.5 * wOps) + wE * 0.5 + wS * 2.6 * cheerS,
      armL: wS * 2.6 * cheerS,
      fwdR: wM * 2.2 * wThink,
      tilt: -0.1 * wQ - 0.12 * wGuess + 0.14 * wThink,
      yaw: 0.25 * wQ + 0.2 * wGuess + wC * 0.2 + 0.3 * wE + 0.3 * wRule + 0.2 * wS,
      bob: cheer + cheerS,
      happy: cheer + cheerS
    });
    robot.animate(t, {
      armL: wQ * 0.6 + wC * 0.3 + wM * 1.7 * wRule + wS * 2.6 * cheerS,
      armR: ip.robot.armR + wQ * 0.6 + wE * 2.6 * cheer + wS * (2.6 * cheerS + wave * (2.5 + 0.3 * Math.sin(t * 9))),
      tilt: 0.18 * wQ + 0.1 * wGuess - 0.15 * wThink,
      yaw: -wC * 0.2 - 0.3 * wE - 0.2 * wS,
      bob: cheer + cheerS,
      happy: cheer + cheerS + 0.6 * wRule
    });

    intro.update(t);
    setScale(qBubble, Math.max(show(t, q1.start - 0.15, q3.start - 0.1), show(t, q4.start + 0.1, tC - 0.2)));

    // ===== 芯片与开关 =====
    setScale(chip.group, wChip);
    const chipActive = Math.max(span(t, tRowIn, c7.start, 0.2, 0.3), span(t, tClock, tBig, 0.2, 0.3), span(t, e1.start, outE, 0.2, 0.3), span(t, tRule, tS, 0.2, 0.3));
    chip.animate(t, { active: chipActive });
    const wMisRow = span(t, tRule + 0.2, tS - 0.2, 0.3, 0.3);
    setScale(bitrow.group, Math.max(wRow, wBig, wMisRow * 0.6));
    if (t < c7.start) {
      bitrow.animate(t, { bits: BITS[0].map((b, i) => b + (i % 2) * easeInOut(prog(t, tRowIn + 0.4 + i * 0.1, 0.25))) });
    } else if (t >= tBig - 0.2 && t < outC) {
      const c = cycleBits(t, tBig + 0.2, 0.55);
      bitrow.animate(t, { bits: c.bits });
      counter.animate(t, { label: '十进制', value: parseInt(c.bits.map((b) => (b > 0.5 ? 1 : 0)).join(''), 2) });
    } else if (t >= tRule + 0.2) {
      const c = cycleBits(t, tRule + 0.4, 0.7);
      bitrow.animate(t, { bits: c.bits });
    }

    // ===== 加法规则 =====
    const inConceptCases = t >= c4.start - 0.2 && t < c7.start;
    const inExCases = t >= e1.start - 0.1 && t < tCount;
    setScale(bitpair.group, Math.max(wPair, wExPair));
    const ci = inConceptCases ? lastIndex(t, tCase) : inExCases ? [0, 1, 3][Math.max(0, lastIndex(t, tExCase))] : -1;
    if (ci >= 0) {
      const cur = CASES[ci];
      // 例子段跳过 1 + 0（0 + 1 之后直接 1 + 1）。旧作仍从 CASES[ci - 1]（1 + 0）起拨，e4 一开头右边开关会闪成 0 再拨回 1；这里从上一步实际显示的组合起拨
      const prev = CASES[inConceptCases ? Math.max(0, ci - 1) : [0, 1, 3][Math.max(0, lastIndex(t, tExCase) - 1)]];
      const t0 = inConceptCases ? tCase[ci] : tExCase[Math.max(0, lastIndex(t, tExCase))];
      const p = easeInOut(prog(t, t0, 0.25));
      bitpair.animate(t, { bits: [prev.a + (cur.a - prev.a) * p, prev.b + (cur.b - prev.b) * p] });
    }
    caseBoards.forEach((b, i) => setScale(b, i === ci ? show(t, inConceptCases ? tCase[ci] : (i === 0 ? tExCase[0] : i === 1 ? tExCase[1] : tExCase[2]), inConceptCases ? c7.start : tCount, 0.35, 0.28) * (1 + 0.12 * bump(t, tCarry, 0.5)) : 0));

    // ===== 时钟与计数器 =====
    setScale(clock.group, Math.max(wClock, wExCount));
    const beatRate = t >= tCount ? 2.5 : 2;
    const beats = t < tClock ? 0 : (t - tClock) * beatRate;
    clock.animate(t, { beats });
    setScale(counter.group, Math.max(wClock, wExCount));
    if (t < tBig) {
      counter.animate(t, { label: '拍', value: Math.floor(beats) });
    } else if (t >= tCount) {
      const dt = Math.max(0, t - tCount);
      counter.animate(t, { label: '计数', value: Math.min(9999, Math.floor(3 * dt + 1.6 * dt * dt)) });
    }

    // ===== 误解 =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, m4.start, 0.6)));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps };
}
