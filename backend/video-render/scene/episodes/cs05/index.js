// 第 5 集（cs05，导入自旧作《计算机素养课》ep05） · 它怎么听懂我们的话（程序就是一串按顺序执行的指令）· 外壳
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD，以及跨镜头的道具（步骤卡、茶杯、水壶、提问气泡、“bug”和“一步一步检查”标签、规则牌）。
// 只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 五段结构：问题 → 概念（指令 = 一步一步；泡茶四步；顺序不能乱；出错叫 bug）→ 例子（照步骤卡泡茶，调换顺序就泡不好）→ 误解（它不是听得懂，是照着做）→ 总结
import * as THREE from 'three';
import { PALETTE } from '../../style/tokens.js';
import { prog, easeOut, easeInOut, show, bump, span, kf, lerp } from '../../engine/anim.js';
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
import * as example1 from './shots/example-1.js';
import * as example2 from './shots/example-2.js';
import * as example3 from './shots/example-3.js';
import * as example4 from './shots/example-4.js';
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as misconception3 from './shots/misconception-3.js';
import * as misconception4 from './shots/misconception-4.js';
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, concept5, example1, example2, example3, example4, misconception1, misconception2, misconception3, misconception4, summary1, summary2];

const STEPS = ['拿杯子', '放茶叶', '倒热水', '等两分钟'];

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const cards = [0, 1, 2, 3].map(() => makeAssets(['stepcard']).stepcard);
  // 小虫子只在 example-3 出现，资产仍在这里创建（保持创建顺序），镜头文件从 A 里取
  const A = makeAssets(['teacup', 'kettle', 'bug']);
  const { teacup: cup, kettle } = A;

  // ---------- 关键时刻 ----------
  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q3 = L('q3'), q4 = L('q4');
  const c3 = L('c3');
  const m1 = L('m1'), m2 = L('m2'), m7 = L('m7');
  const s1 = L('s1'), s4 = L('s4');
  const tG = [L.at('q3', '是靠猜'), L.at('q3', '靠感觉'), L.at('q3', '还是靠有人')];
  const tStep = [L.at('c4', '第一步'), L.at('c4', '第二步'), L.at('c5', '第三步'), L.at('c5', '第四步')];
  const tProg = L.at('c6', '程序'), tRun = L.at('c7', '从第一步开始'), tClear = L.at('c8', '很具体');
  const tOrder = L.at('c9', '顺序也不能乱'), tBugWord = L.at('c11', 'bug');
  const tShortLong = L.at('c13', '很短'), tHand = L.at('c14', '交给计算机');
  const tEx1 = L.at('e2', '拿杯子'), tEx2 = L.at('e2', '放茶叶'), tEx3 = L.at('e2', '倒热水'), tEx4 = L.at('e2', '等一等');
  const tSwap = L.at('e3', '把顺序调换'), tBad3 = L.at('e3', '先倒热水'), tBad2 = L.at('e3', '再放茶叶');
  const tBug = L.at('e5', '红色的小虫子'), tFix = L.at('e6', '把顺序改回来'), tBrew = L.at('e6', '茶又泡好');
  const tGreen = L.at('e7', '每做完一步'), tAllDone = L.at('e8', '四步都做完');
  const tStamp = m2.start + 0.1, tRule = L.at('m2', '它只会');
  const tNoSkip = L.at('m7', '不会偷懒'), tCheck = L.at('m8', '一步一步检查'), tFind = L.at('m10', '先找到');
  const tTake = s1.start - 0.25, tNext = s4.start - 0.3;
  const outC = tE - 0.15, outE = tM - 0.15;

  const camKeys = cameraKeys(timeline);

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻，镜头文件直接用，保证镜头里的东西和主角动作对得上
  const k = { tG, q4, tProg, tClear, tOrder, tBugWord, tShortLong, tHand, outC, tBug, tFix, tAllDone, outE, m1, tStamp, tRule, tNoSkip, tCheck, tFind, tS, tTake, tNext, s4, END };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };

  // ---------- 站位 ----------
  // 例子段两位主角从 (±6.2, z -1.2) 挪到 (±4.6, z 1.0)：旧作站位在例子机位下机器人的右手被画面右边切掉，竖屏也贴着边；
  // 只往里收而不往前站，竖屏俯视时步骤卡会挡住机器人的天线，所以和问题/误解/总结段一样站到 z≈1，人物落在步骤卡下方
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-4.6, 0, 1.0, 0.4]], [tM, [-3.9, 0, 1.1, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [4.6, 0, 1.0, -0.4]], [tM, [3.9, 0, 1.0, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  // 步骤卡从 c4 一直用到例子段末尾，茶杯和水壶贯穿整个例子段，放外壳
  const CARD_X = [-3.9, -1.3, 1.3, 3.9];
  cards.forEach((c, i) => {
    c.group.position.set(CARD_X[i], 2.3, 0.4);
    scene.add(c.group);
  });
  cup.group.position.set(-1.0, 0, 1.0);
  kettle.group.position.set(1.6, 0, 1.0);
  scene.add(cup.group, kettle.group);
  cut.build('example-3', ctx); // 小虫子

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题 ----------
  // 提问气泡跨 question-1 和 question-2（q4 时再出现一次），放外壳
  const qBubble = createBubble([{ text: '说一句“帮我算一下”，它怎么知道要做什么？', size: 1 }], { size: 0.42, tail: { side: 'left', at: 0.14 } });
  // 这句提问很长，气泡很宽：旧作放在 x = -0.9，左边缘贴着画面左边（竖屏只剩一两个像素），挪到 -0.3 让两边留白
  qBubble.position.set(-0.3, 3.4, 0.3);
  scene.add(qBubble);
  cut.build('question-2', ctx); // 三个猜测气泡

  // ---------- 概念、例子、误解的标签（按原来的创建顺序） ----------
  cut.build('concept-3', ctx); // “泡一杯茶 = 四步”“每一步都要具体”
  cut.build('concept-4', ctx); // “顺序不能乱”
  // “bug = 步骤错了”从 c11 留到 c13（跨 concept-4 和 concept-5），放外壳
  const bugPill = createPill('bug = 步骤错了', PALETTE.red, 0.46);
  bugPill.position.set(0, 4.2, 0.4);
  cut.build('concept-5', ctx); // “程序可短可长”“交给计算机，它照着做”
  cut.build('example-4', ctx); // “四步做完，茶泡好了”
  cut.build('misconception-3', ctx); // “不偷懒，不跳步”
  // “一步一步检查”从 m8 留到 m10（跨 misconception-3 和 misconception-4），放外壳
  const checkPill = createPill('一步一步检查', PALETTE.blue, 0.46);
  checkPill.position.set(0, 1.85, 0.4);
  cut.build('misconception-4', ctx); // “先找到出错的那一步”
  scene.add(bugPill, checkPill);

  // ---------- 误解 ----------
  cut.build('misconception-1', ctx); // “它能猜到你的心思？”气泡和否定印章
  // 规则牌从 m2 留到误解段结束（跨 misconception-1 到 misconception-4），放外壳
  const rule = new THREE.Group();
  rule.position.set(0, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(7.0, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '它只会照着步骤，一条一条做', size: 1 }], size: 0.42, pad: [0.3, 0.2], icon: { name: 'gear', size: 1.7 }, align: 'left' });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);

  // ---------- 总结 ----------
  cut.build('summary-1', ctx); // “带走一句话”卡片和两个标签
  cut.build('summary-2', ctx); // 下一集预告卡和步骤卡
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
    const wProps = span(t, c3.start - 0.1, outE, 0.3, 0.3);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const cheer = span(t, tBrew + 0.2, tBrew + 2.0, 0.2, 0.4);
    const cheerS = span(t, s1.end - 0.7, s1.end + 1.3, 0.2, 0.4);
    const wave = span(t, s4.end - 0.1, END + 1, 0.2, 0.3);

    // ===== 角色 =====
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

    // ===== 问题 =====
    setScale(qBubble, Math.max(show(t, q1.start - 0.15, q3.start - 0.1), show(t, q4.start + 0.1, tC - 0.2)));

    // ===== 步骤卡（概念段和例子段都用） =====
    const swapP = t < tSwap ? 0 : t < tFix ? easeInOut(prog(t, tSwap, 0.6)) : 1 - easeInOut(prog(t, tFix, 0.6));
    const runIdx = t >= tRun && t < tOrder ? Math.min(3, Math.floor((t - tRun) / 1.1)) : -1;
    const badIdx = t >= tBug - 0.1 && t < tFix ? [1, 2] : [];
    const greenFrom = tGreen;
    cards.forEach((c, i) => {
      const x = i === 1 ? lerp(CARD_X[1], CARD_X[2], swapP) : i === 2 ? lerp(CARD_X[2], CARD_X[1], swapP) : CARD_X[i];
      c.group.position.set(x, 2.3, 0.4);
      const state = badIdx.includes(i) ? 'bad' : t >= greenFrom + i * 0.45 ? 'done' : runIdx === i ? 'active' : 'idle';
      c.animate(t, { index: i + 1, text: STEPS[i], state });
      const pulse = runIdx === i ? 1 + 0.1 * Math.sin(t * 8) : 1;
      setScale(c.group, show(t, tStep[i] - 0.15, outE, 0.4, 0.28) * pulse);
    });
    setScale(bugPill, show(t, tBugWord, tShortLong, 0.35, 0.28));

    // ===== 茶杯与水壶 =====
    setScale(cup.group, wProps * (t < tEx1 ? 0.001 : 1));
    setScale(kettle.group, wProps * (t < tEx3 - 0.4 ? 0.001 : 1));
    let tea = 0, leaf = 0, fl = 0, good = 1;
    if (t >= tEx1 && t < tSwap) {
      leaf = t >= tEx2 ? 1 : 0;
      tea = easeOut(prog(t, tEx3 + 0.3, 1.2));
      fl = t >= tEx4 ? 1 - easeInOut(prog(t, tEx4, 1.0)) : 0;
    } else if (t >= tSwap && t < tFix) {
      tea = easeOut(prog(t, tBad3 + 0.3, 1.2));
      leaf = t >= tBad2 ? 1 : 0;
      fl = t >= tBad2 ? 1 : 0;
      good = 0;
    } else if (t >= tFix) {
      leaf = 1;
      tea = easeOut(prog(t, tBrew - 0.6, 1.0));
      fl = 1 - easeInOut(prog(t, tBrew, 0.8));
    }
    cup.animate(t, { tea, leaf, float: fl, good });
    const pour = t >= tEx3 && t < tEx3 + 1.5 ? span(t, tEx3, tEx3 + 1.5, 0.2, 0.3) : t >= tBad3 && t < tBad3 + 1.5 ? span(t, tBad3, tBad3 + 1.5, 0.2, 0.3) : t >= tBrew - 0.6 && t < tBrew + 0.5 ? span(t, tBrew - 0.6, tBrew + 0.5, 0.2, 0.3) : 0;
    kettle.animate(t, { tilt: pour, pour });

    // ===== 误解：规则牌和“一步一步检查” =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, m7.start, 0.6)));
    setScale(checkPill, show(t, tCheck, tFind, 0.35, 0.28));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps };
}
