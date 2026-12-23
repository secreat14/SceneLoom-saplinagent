// 第 4 集（cs04，导入自旧作《计算机素养课》ep04） · 它把东西记在哪里（内存像工作台，硬盘像仓库）· 外壳
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD，以及跨镜头的道具（工作台、仓库、书包、作文本、草稿本、提问气泡、
// “内存 = 工作台”“正在做的/想留住的”标签、规则牌）。只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 五段结构：问题 → 概念（两种记东西的地方：工作台快但断电清空，仓库慢但断电还在）→ 例子（写作文：书包→桌子→存回书包→停电）→ 误解（不是记性差，是分工不同）→ 总结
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
import * as concept6 from './shots/concept-6.js';
import * as example1 from './shots/example-1.js';
import * as example2 from './shots/example-2.js';
import * as example3 from './shots/example-3.js';
import * as example4 from './shots/example-4.js';
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as misconception3 from './shots/misconception-3.js';
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, concept5, concept6, example1, example2, example3, example4, misconception1, misconception2, misconception3, summary1, summary2];

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const A = makeAssets(['desk', 'warehouse', 'bag', 'book']);
  const { desk, warehouse, bag } = A;
  const book = A.book;
  const draft = makeAssets(['book']).book;

  // ---------- 关键时刻 ----------
  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q3 = L('q3'), q4 = L('q4');
  const c4 = L('c4'), c6 = L('c6'), c10 = L('c10'), c11 = L('c11'), c12 = L('c12'), c13 = L('c13');
  const e1 = L('e1'), e3 = L('e3'), e6 = L('e6');
  const m1 = L('m1'), m2 = L('m2'), m5 = L('m5');
  const s1 = L('s1'), s4 = L('s4');
  const tG = [L.at('q3', '是记在屏幕'), L.at('q3', '记在芯片'), L.at('q3', '还是记在')];
  const tDesk = L.at('c2', '内存'), tFast = L.at('c3', '很快');
  const tHouse = L.at('c4', '硬盘'), tSlow = L.at('c5', '慢一些');
  const tToDesk = L.at('c6', '从仓库搬到工作台'), tBack = L.at('c7', '放回仓库');
  const tOff = L.at('c8', '断电'), tKeep = L.at('c9', '断电以后');
  const tDoing = L.at('c10', '正在做的事'), tKeepPill = L.at('c10', '想留住的');
  const tBits = L.at('c14', '零和一');
  const tTake = L.at('e2', '从书包里拿出来'), tWrite = L.at('e3', '写完一句'), tSave = L.at('e4', '放回书包');
  const tPower = L.at('e5', '停电'), tSafe = L.at('e6', '还好好地'), tSavePill = L.at('e7', '存一次'), tSplit = L.at('e8', '存过的内容');
  const tStamp = m2.start + 0.1, tRule = L.at('m2', '没存过的内容');
  const tSlowPill = L.at('m4', '那样太慢'), tSaveTip = L.at('m5', '记得保存'), tNotPill = L.at('m6', '它不是记不住');
  const tTake2 = s1.start - 0.25, tNext = s4.start - 0.3;
  const outC = tE - 0.15, outE = tM - 0.15;

  const camKeys = cameraKeys(timeline);

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻，镜头文件直接用，保证镜头里的东西和主角动作对得上
  const k = { tG, q4, tFast, c4, tHouse, tSlow, c6, tOff, tKeep, c10, tBits, outC, tSavePill, tSplit, outE, m1, tStamp, tRule, tSlowPill, tSaveTip, tNotPill, tS, tTake2, tNext, END };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };

  // ---------- 站位 ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-6.0, 0, -1.2, 0.4]], [tM, [-3.9, 0, 1.1, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [6.0, 0, -1.2, -0.4]], [tM, [3.9, 0, 1.0, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  // 工作台、仓库、书包、作文本跨概念段和例子段的多个镜头；草稿本从 e3 留到 e5 停电（跨 example-2 和 example-3），都放外壳
  const P_DESK = [-2.9, 1.22, 0.3], P_HOUSE = [3.0, 0.95, 0.6], P_BAG = [3.3, 1.95, 0.35], P_DRAFT = [-1.8, 1.22, 0.6];
  desk.group.position.set(-2.8, 0, 0.3);
  warehouse.group.position.set(3.6, 0, -0.3);
  bag.group.position.set(3.3, 0, 0.2);
  scene.add(desk.group, warehouse.group, bag.group, book.group, draft.group);

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题 ----------
  // 提问气泡跨 question-1 和 question-2（q4 时再出现一次），放外壳
  const qBubble = createBubble([{ text: '关掉电脑，刚才写的字还在吗？', size: 1 }], { size: 0.5, tail: { side: 'left', at: 0.14 } });
  qBubble.position.set(-0.9, 3.4, 0.3);
  scene.add(qBubble);
  cut.build('question-2', ctx); // 三个猜测气泡

  // ---------- 概念 / 例子 / 误解的标签 ----------
  // “内存 = 工作台”从 c2 留到 c6（跨 concept-1 和 concept-2），放外壳
  const deskPill = createPill('内存 = 工作台', PALETTE.blue, 0.46);
  deskPill.position.set(-3.3, 3.3, 0.4);
  cut.build('concept-1', ctx); // “快”
  cut.build('concept-2', ctx); // “硬盘 = 仓库”“慢一点，但放得多”
  cut.build('concept-4', ctx); // “断电 → 清空”“断电 → 还在”
  // “正在做的 → 工作台”“想留住的 → 仓库”从 c10 留到概念段结束（跨 concept-5 和 concept-6），放外壳
  // 旧作放在 (±2.6, 0.5, 1.4)，正好挡在工作台桌面和仓库下层前面、一挡近 20 秒；抬到道具上方（c8–c9 两个断电标签那一行，它们已在 c10 开头收起）
  const doingPill = createPill('正在做的 → 工作台', PALETTE.blue, 0.4);
  doingPill.position.set(-2.6, 3.05, 0.6);
  const keepPill2 = createPill('想留住的 → 仓库', PALETTE.orange, 0.4);
  keepPill2.position.set(2.6, 3.05, 0.6);
  cut.build('concept-6', ctx); // “都是靠 0 和 1 记东西”
  cut.build('example-4', ctx); // “写完一段，存一次”“存过的在仓库，没存过的在工作台”
  cut.build('misconception-2', ctx); // “全放仓库：太慢”“重要的东西，记得保存”
  cut.build('misconception-3', ctx); // “不是记不住，是分地方放”
  scene.add(deskPill, doingPill, keepPill2);

  // ---------- 误解 ----------
  cut.build('misconception-1', ctx); // 思考气泡和否定印章
  // 规则牌从 m2 留到误解段结束（跨 misconception-1 到 misconception-3），放外壳
  const rule = new THREE.Group();
  rule.position.set(0, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(7.2, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '没存过的，只在工作台上', size: 1 }], size: 0.44, pad: [0.3, 0.2], icon: { name: 'gear', size: 1.7 }, align: 'left' });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);

  // ---------- 总结 ----------
  cut.build('summary-1', ctx); // “带走一句话”卡片
  cut.build('summary-2', ctx); // 下一集预告卡
  cut.rest(ctx); // 其余镜头（目前没有自己的元素）

  const hudUI = createHud(stage.hud, timeline, stage.frame);

  // 从 a 点搬到 b 点，途中跳一下
  const carry = (obj, a, b, p) => {
    obj.position.set(lerp(a[0], b[0], p), lerp(a[1], b[1], p) + Math.sin(Math.PI * p) * 0.9, lerp(a[2], b[2], p));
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
    const wDesk = span(t, tDesk - 0.2, tM - 0.2, 0.3, 0.3);
    const wHouse = span(t, tHouse - 0.2, tE - 0.2, 0.3, 0.3);
    const wBag = span(t, e1.start - 0.1, tM - 0.2, 0.3, 0.3);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const powerOff = Math.max(span(t, tOff, c10.start, 0.15, 0.3), span(t, tPower, e6.end, 0.15, 0.3));
    const cheer = span(t, tSafe, tSafe + 1.8, 0.2, 0.4);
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

    // ===== 工作台与仓库 =====
    setScale(desk.group, wDesk);
    desk.animate(t, { power: 1 - powerOff });
    setScale(warehouse.group, wHouse);
    warehouse.animate(t, { active: span(t, tToDesk - 0.2, tBack + 1.2, 0.2, 0.3) });
    setScale(bag.group, wBag);
    bag.animate(t, { open: Math.max(span(t, tTake - 0.4, tTake + 0.9, 0.2, 0.3), span(t, tSave - 0.3, tSave + 1.2, 0.2, 0.3)) });
    setScale(deskPill, show(t, tDesk, c6.start, 0.35, 0.28) * (1 + 0.1 * bump(t, c11.start, 0.5)));
    setScale(doingPill, show(t, tDoing, outC, 0.35, 0.28));
    setScale(keepPill2, show(t, tKeepPill, outC, 0.35, 0.28));
    setScale(desk.group, wDesk * (1 + 0.06 * bump(t, c12.start, 0.6)));
    setScale(warehouse.group, wHouse * (1 + 0.06 * bump(t, c13.start, 0.6)));

    // ===== 作文本：概念段在仓库和工作台之间搬一趟 =====
    const inConcept = t >= tToDesk - 0.3 && t < outC;
    const inExample = t >= e1.start && t < tM - 0.2;
    if (inConcept) {
      const p1 = easeInOut(prog(t, tToDesk, 1.2));
      const p2 = easeInOut(prog(t, tBack, 1.4));
      carry(book.group, P_HOUSE, P_DESK, p1 * (1 - p2));
      // 旧作到 outC 才收、而且是直接消失：仓库在 tE - 0.5 开始缩，作文本还悬在原处。改成在仓库开始缩之前先收起
      setScale(book.group, show(t, tToDesk - 0.3, tE - 0.8, 0.3, 0.3));
      book.animate(t, { written: 0 });
    } else if (inExample) {
      const p1 = easeInOut(prog(t, tTake, 1.2));
      const p2 = easeInOut(prog(t, tSave, 1.3));
      carry(book.group, P_BAG, P_DESK, p1 * (1 - p2));
      // 旧作到 tM - 0.2 才开始收、随即被切掉：书包从 tM - 0.5 起已经在缩，作文本单独悬在半空约 0.3 秒。改成在书包开始缩之前先收起
      setScale(book.group, show(t, e1.start + 0.2, tM - 0.8, 0.3, 0.3));
      book.animate(t, { written: p1 > 0.9 && p2 < 0.1 ? easeOut(prog(t, tWrite, Math.max(0.8, e3.end - tWrite))) : 0 });
    } else {
      setScale(book.group, 0);
    }
    // 草稿本：只写在工作台上，没存过
    draft.group.position.set(P_DRAFT[0], P_DRAFT[1], P_DRAFT[2]);
    setScale(draft.group, show(t, tWrite + 0.6, tPower + 0.2, 0.3, 0.25));
    draft.animate(t, { written: easeOut(prog(t, tWrite + 0.6, Math.max(0.8, tPower - tWrite - 0.6))) });

    // ===== 误解：规则牌 =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, m5.start, 0.6)));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps };
}
