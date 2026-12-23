// 第 7 集（cs07，导入自旧作《计算机素养课》ep07） · 它是怎么学习的（从大量带标签的照片里找规律，用一条分界线把照片分成两边）· 外壳
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD，以及跨镜头的道具（照片卡、新照片、分界线、提问气泡、“认对了：猫”、
// “这只猫分错了”、跨两句的标签、规则牌）。只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 五段结构：问题 → 概念（大量例子 → 找规律 → 记成一组数字 → 分界线 → 歪了就一点点挪 → 训练 → 认新照片）→ 例子（一次训练：分错、挪一点、越挪越准、新照片也分对）→ 误解（它不认识猫，只是找到了规律）→ 总结
import * as THREE from 'three';
import { PALETTE } from '../../style/tokens.js';
import { show, bump, span, kf } from '../../engine/anim.js';
import { setScale, slab, createBoard } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets, createPill, createBubble } from '../../assets/index.js';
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
import * as concept6 from './shots/concept-6.js';
import * as example1 from './shots/example-1.js';
import * as example2 from './shots/example-2.js';
import * as example3 from './shots/example-3.js';
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as misconception3 from './shots/misconception-3.js';
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, concept5, concept6, example1, example2, example3, misconception1, misconception2, misconception3, summary1, summary2];

const KIND = ['cat', 'cat', 'cat', 'cat', 'dog', 'dog', 'dog', 'dog'];
const TAG = { cat: '猫', dog: '狗' };
const CX = (i) => (i - 3.5) * 1.35;   // 概念段：8 张照片排成一行
const EX = (i) => (i - 2.5) * 1.5;    // 例子段：6 张照片
// 例子段用第 2–7 张照片（3 猫 3 狗，猫狗分界在 x = 0）。旧作用前 6 张（4 猫 2 狗）：分界线歪到 -1.5 时有两只猫跑到狗那边（旁白说“一只”），
// 最后停在 0 时第 4 只猫还在狗那边，和“猫在一边，狗在另一边”“刚刚好的位置”对不上；分界线关键帧和“这只猫分错了”的位置本来就是按 3 猫 3 狗写的
const EXSLOT = (i) => (i >= 1 && i <= 6 ? i - 1 : -1);

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const cards = KIND.map(() => makeAssets(['photocard']).photocard);
  const newCard = makeAssets(['photocard']).photocard;
  const divider = makeAssets(['divider']).divider;

  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q3 = L('q3'), q4 = L('q4');
  const c1 = L('c1'), c3 = L('c3'), c8 = L('c8'), c10 = L('c10'), c13 = L('c13'), c14 = L('c14'), c15 = L('c15');
  const e3 = L('e3'), e7 = L('e7'), e9 = L('e9');
  const m1 = L('m1'), m2 = L('m2');
  const s1 = L('s1'), s2 = L('s2'), s4 = L('s4');
  const tG = [L.at('q3', '记住每一张'), L.at('q3', '靠运气'), L.at('q3', '还是靠别的')];
  const tTag = L.at('c2', '标明');
  const tFind = c3.start, tCat = L.at('c4', '猫的耳朵'), tDog = L.at('c4', '狗的鼻子');
  const tNum = L.at('c5', '记成'), tDiv = L.at('c6', '分界线'), tSide = L.at('c7', '一边算猫');
  const tWrong = c8.start, tNudge = L.at('c9', '挪一点点'), tAcc = c10.start;
  const tTrain = L.at('c11', '训练'), tNew = L.at('c12', '新的照片'), tNewTag = tNew + 1.3;
  const tFew = c13.start, tMore = c14.start, tHuman = c15.start;
  const tLeft = L.at('e2', '左边'), tSkew = L.at('e3', '歪歪的'), tFix = L.at('e4', '往右挪');
  const tMore2 = L.at('e5', '分界线'), tClear = L.at('e6', '分得清清楚楚'), tAdjust = e7.start, tJust = L.at('e8', '刚刚好');
  const tUnseen = L.at('e9', '没见过的照片');
  const tStamp = m2.start + 0.1, tRule = L.at('m2', '它只是');
  const tTake = s1.start - 0.25, tNext = s4.start - 0.3;
  const outC = tE - 0.15, outE = tM - 0.15;

  const camKeys = cameraKeys(timeline);

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻，镜头文件直接用，保证镜头里的东西和主角动作对得上；CX：概念段 8 张照片的横向位置
  const k = { tG, q4, tFind, tCat, tNum, tDiv, tSide, tWrong, tNudge, tTrain, tNew, tFew, tMore, tHuman, outC, tLeft, tSkew, tFix, tMore2, tClear, tAdjust, tJust, tUnseen, outE, m1, tStamp, tRule, tS, tTake, tNext, END };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, k, CX };

  // ---------- 站位 ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-6.0, 0, -1.3, 0.4]], [tM, [-3.9, 0, 1.1, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [6.0, 0, -1.3, -0.4]], [tM, [3.9, 0, 1.0, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  // 换段时照片挪位置（提前 1 秒开始挪，挪完才隐藏）；例子段不用的第 1、8 张留在原地（旧作它们会滑到机器人身上）
  const cardMarks = KIND.map((_, i) => {
    const ex = EXSLOT(i) < 0 ? [] : [[tE - 1.0, [EX(EXSLOT(i)), 0.6]]];
    if (i === 0) return [[0, [-1.1, 0.5]], [tC - 1.0, [CX(0), 0.6]], ...ex];
    if (i === 4) return [[0, [1.1, 0.5]], [tC - 1.0, [CX(4), 0.6]], ...ex];
    return [[0, [CX(i), 0.6]], ...ex];
  });
  // 分界线：[左右位置, 倾斜角度]
  const divKeys = [
    [0, [0, 0]],
    [tWrong, [-1.35, 0.2]], [tNudge, [-1.0, 0.14]], [tNudge + 0.5, [-0.6, 0.08]], [tNudge + 1.0, [-0.2, 0.04]], [tAcc, [0, 0]],
    [tSkew, [-1.5, 0.2]], [tFix, [-0.4, 0.1]], [tMore2, [-0.15, 0.05]], [tMore2 + 0.6, [0.1, -0.03]], [tMore2 + 1.2, [0, 0]]
  ];
  divider.group.position.z = 0.35;
  // 新照片（猫）放在分界线左边、猫这一侧：旧作放在 x = 1.9，落在狗那边，却配“认对了：猫”“也分对了”
  newCard.group.position.set(-1.9, 0, 2.3);
  cards.forEach((c) => scene.add(c.group));
  scene.add(newCard.group, divider.group);

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题 ----------
  // 提问气泡跨 question-1 和 question-2（q4 时再出现一次），放外壳
  const qBubble = createBubble([{ text: '这张照片里，是猫还是狗？', size: 1 }], { size: 0.46, tail: { side: 'left', at: 0.14 } });
  qBubble.position.set(-0.9, 3.4, 0.3);
  scene.add(qBubble);
  cut.build('question-2', ctx); // 三个猜测气泡

  const mkPills = (list, y) => list.map(([text, color, a, b, x = 0]) => {
    const p = createPill(text, color, 0.44);
    p.position.set(x, y, 0.4);
    scene.add(p);
    return { p, a, b };
  });

  // ---------- 概念：上方标签（一句一换；按原来的创建顺序，镜头文件的标签在对应位置创建） ----------
  cut.build('concept-2', ctx); // “在例子里找规律”
  cut.build('concept-3', ctx); // “规律 = 一组数字”“左边算猫，右边算狗”
  // “例子越多，分界线越准”从 c10 留到 c11（跨 concept-4 和 concept-5），放外壳
  const cPills = mkPills([
    ['例子越多，分界线越准', PALETTE.teal, tAcc, tTrain]
  ], 3.5);
  cut.build('concept-5', ctx); // “训练 = 反复调整分界线”“新照片：用这组数字去认”
  cut.build('concept-6', ctx); // “例子太少”“例子越多越好”“和人类的学习有一点像”
  // 猫狗特征标签从 c4 留到 c5（跨 concept-2 和 concept-3），放外壳
  const fPills = mkPills([
    ['猫：耳朵更尖', PALETTE.orange, tCat, tNum, -2.7],
    ['狗：鼻子更大', PALETTE.blue, tDog, tNum, 2.7]
  ], 2.35);

  // ---------- 例子：上方标签 ----------
  cut.build('example-1', ctx); // “左边是猫，右边是狗”
  cut.build('example-2', ctx); // “往右挪一点”“几百张照片”“猫在一边，狗在另一边”
  cut.build('example-3', ctx); // “一次又一次地调整”“刚刚好的位置”“没见过的照片，也分对了”
  cut.build('concept-4', ctx); // 概念段的“分错了”
  // “这只猫分错了”从 e3 留到 e4 分界线挪完（跨 example-1 和 example-2）；“认对了：猫”概念段和例子段都用，放外壳
  const wrongE = createPill('这只猫分错了', PALETTE.red, 0.36);
  wrongE.position.set(EX(2), 2.1, 0.6);
  const okPill = createPill('认对了：猫', PALETTE.green, 0.36);
  okPill.position.set(-1.9, 2.3, 2.3);   // 跟着新照片放到猫这一侧
  scene.add(wrongE, okPill);

  // ---------- 误解 ----------
  cut.build('misconception-1', ctx); // “它真的认识猫？”气泡和否定印章
  // 规则牌从 m2 留到 m9（跨三个误解镜头），放外壳
  const rule = new THREE.Group();
  rule.position.set(0, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(7.4, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '它不认识猫，只找到了照片里的规律', size: 1 }], size: 0.42, pad: [0.3, 0.2], icon: { name: 'gear', size: 1.7 }, align: 'left' });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);
  cut.build('misconception-2', ctx); // 规则牌下方的标签（m3–m5）
  cut.build('misconception-3', ctx); // 规则牌下方的标签（m6–m9）

  // ---------- 总结 ----------
  cut.build('summary-1', ctx); // “带走一句话”卡片和两个标签
  cut.build('summary-2', ctx); // 下一集预告卡和照片卡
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
    const wGuess = span(t, q3.start, q4.start, 0.3, 0.3);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const cheer = span(t, tNewTag + 0.1, tNewTag + 2.0, 0.2, 0.4);
    const cheerE = span(t, tUnseen + 1.3, tUnseen + 3.0, 0.2, 0.4);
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
      armR: ip.kid.armR + wQ * 1.35 + wGuess * 0.5 + wC * 0.3 + wE * 0.6 + wS * 2.6 * cheerS,
      armL: wS * 2.6 * cheerS,
      fwdR: wM * 2.2 * wThink,
      tilt: -0.1 * wQ - 0.12 * wGuess + 0.14 * wThink,
      yaw: 0.25 * wQ + 0.2 * wGuess + wC * 0.2 + 0.3 * wE + 0.3 * wRule + 0.2 * wS,
      bob: cheer + cheerE + cheerS,
      happy: cheer + cheerE + cheerS
    });
    robot.animate(t, {
      armL: wQ * 0.6 + wC * 0.3 + wM * 1.7 * wRule + wS * 2.6 * cheerS,
      armR: ip.robot.armR + wQ * 0.6 + wE * 2.6 * (cheer + cheerE) + wS * (2.6 * cheerS + wave * (2.5 + 0.3 * Math.sin(t * 9))),
      tilt: 0.18 * wQ + 0.1 * wGuess - 0.15 * wThink,
      yaw: -wC * 0.2 - 0.3 * wE - 0.2 * wS,
      bob: cheer + cheerE + cheerS,
      happy: cheer + cheerE + cheerS + 0.6 * wRule
    });

    intro.update(t);
    setScale(qBubble, Math.max(show(t, q1.start - 0.15, q3.start - 0.1), show(t, q4.start + 0.1, tC - 0.2)));

    // ===== 照片卡 =====
    cards.forEach((c, i) => {
      const m = kf(t, cardMarks[i], 0.9);
      c.group.position.set(m[0], 0, m[1]);
      c.animate(t, { kind: KIND[i], tag: t >= tTag ? TAG[KIND[i]] : '' });
      const inQ = i === 0 || i === 4 ? show(t, q1.start - 0.1, tC - 0.35) : 0;
      const inC = show(t, c1.start - 0.1 + i * 0.12, outC);
      const inE = EXSLOT(i) >= 0 ? show(t, tE + 0.1 + EXSLOT(i) * 0.08, outE) : 0;
      setScale(c.group, Math.max(inQ, inC, inE) * (1 + 0.07 * bump(t, tMore2 + i * 0.05, 0.4)));
    });
    const dv = kf(t, divKeys, 0.6);
    divider.animate(t, { x: dv[0], angle: dv[1] });
    setScale(divider.group, Math.max(show(t, tDiv - 0.2, outC), show(t, tE + 0.1, outE)));
    divider.group.scale.y *= 0.8;   // 压低一点，别顶到上方的标签
    setScale(newCard.group, Math.max(show(t, tNew, outC), show(t, tUnseen, outE)));
    newCard.animate(t, { kind: 'cat', tag: (t >= tNewTag && t < outC) || (t >= tUnseen + 1.2 && t < outE) ? '猫' : '' });
    // 分界线在 e4“往右挪”时开始挪，标签同时收起：旧作留到挪完后 0.6 秒，挪动的那段分界线正好被这块标签挡住
    setScale(wrongE, show(t, tSkew + 0.5, tFix - 0.1, 0.35, 0.28));
    setScale(okPill, Math.max(show(t, tNewTag, outC, 0.35, 0.28), show(t, tUnseen + 1.2, outE, 0.35, 0.28)));

    // ===== 跨镜头的标签 =====
    cPills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));
    fPills.forEach(({ p, a, b }) => setScale(p, show(t, a, b, 0.35, 0.28)));

    // ===== 误解：规则牌 =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, L('m3').start, 0.6)));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps };
}
