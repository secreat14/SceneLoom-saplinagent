// 第 1 集 · 计算机在做什么（完整正片）· 外壳
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD、屏幕、概念段的设备/管道/标签、总结卡。
// 只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 编排只引用时间线里的"某句的某个词"，不写死秒数；所有状态都是 t 的纯函数。
// 五段结构：问题 → 概念（输入/处理/输出）→ 例子（按键出字：先快放，再慢放）→ 误解（不会自己思考）→ 总结（带走一句话 + 下集预告）
// 角色、道具、配色、灯光、机位都来自 assets/、series/、style/；这里只写"这一集讲什么、怎么动"。
import * as THREE from 'three';
import { PALETTE, FONT } from '../../style/tokens.js';
import { prog, easeOut, pop, show, bump, wobble, span, kf } from '../../engine/anim.js';
import { setScale, slab, createBoard, drawIcon } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets, createTube, createFlow, createDot, createPill, createBubble, createStepChip } from '../../assets/index.js';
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
import * as example1 from './shots/example-1.js';
import * as example2 from './shots/example-2.js';
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, example1, example2, misconception1, misconception2, summary1, summary2];

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const A = makeAssets(['monitor', 'keyboard', 'microphone', 'webcam', 'chip', 'speaker', 'printer', 'hand', 'switch']);
  const { monitor: mon, keyboard: kb, microphone: mic, webcam: cam, chip, speaker: spk, printer: prn } = A;
  const sw = [A.switch, makeAssets(['switch']).switch];

  // ---------- 关键时刻（全部由旁白时间线推出） ----------
  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q2 = L('q2'), q3 = L('q3'), q4 = L('q4');
  const c1 = L('c1'), c2 = L('c2'), c4 = L('c4'), c5 = L('c5'), c7 = L('c7'), c8 = L('c8'), c9 = L('c9'), c11 = L('c11');
  const e1 = L('e1'), e2 = L('e2'), e5 = L('e5');
  const m1 = L('m1'), m2 = L('m2'), s1 = L('s1'), s4 = L('s4');
  // 问题：孩子的三个猜测
  const tG = [L.at('q3', '是在打字'), L.at('q3', '是在画'), L.at('q3', '还是在')];
  // 概念：输入 / 处理 / 输出
  const cueIn = L.at('c1', '输入'), cueProc = L.at('c1', '处理'), cueOut = L.at('c1', '输出');
  const cueKb = L.at('c2', '键盘'), cueMic = L.at('c2', '话筒'), cueCam = L.at('c2', '摄像头'), cueIsIn = L.at('c2', '这是输入');
  const tKb2 = L.at('c3', '敲键盘'), tMic2 = L.at('c3', '话筒'), tCam2 = L.at('c3', '摄像头'), cueInfo = L.at('c4', '都是信息');
  const cueChip = L.at('c5', '芯片'), cueIsProc = L.at('c5', '这是处理');
  const tAdd = L.at('c6', '加一加'), tCmp = L.at('c6', '比一比'), tPick = L.at('c6', '选一选');
  const tTidy = L.at('c7', '整理好'), tResult = L.at('c7', '算出结果');
  const cueMon = L.at('c8', '屏幕'), cueSpk = L.at('c8', '音箱'), cuePrn = L.at('c8', '打印机'), cueIsOut = L.at('c8', '这是输出');
  const tMon2 = L.at('c9', '屏幕'), tSpk2 = L.at('c9', '音箱'), tPrn2 = L.at('c9', '打印机');
  const tOutText = L.at('c10', '文字'), tOutSound = L.at('c10', '声音'), tOutPaper = L.at('c10', '一张纸');
  const tR = [L.at('c11', '输入'), L.at('c11', '处理'), L.at('c11', '输出')];
  const flowIn0 = L.at('c2', '把信息'), flowIn1 = c4.end + 0.3;
  const flowOut0 = L.at('c8', '把结果'), flowOut1 = c9.end + 0.4;
  // 例子：先快放（e1），再慢放（e2–e4）
  const tPress = L.at('e1', '按下', 0.05);
  const tChip = tPress + 0.95, tDone = tChip + 0.75;
  const tChar = Math.max(tDone + 0.85, L.at('e1', '出现', 0.1));
  const tReplay = e2.start;
  const tPress2 = L.at('e2', '按下去', 0.05), tMsg = L.at('e2', '消息');
  const tChip2 = L.at('e3', '芯片'), tKnow = L.at('e3', '知道');
  const tPix = L.at('e4', '屏幕'), tQueue = L.at('e4', '排好队');
  const tChar2 = Math.max(tQueue + 1.0, L.at('e4', '拼成', 0.05));
  const tE5 = [L.at('e5', '输入'), L.at('e5', '处理'), L.at('e5', '输出')];
  const tMicIn = L.at('e6', '话筒'), tSpkOut = L.at('e6', '音箱');
  const tEx = [L.at('e2', '键盘', 0.1), L.at('e3', '芯片', 0.1), L.at('e4', '屏幕', 0.1)];
  // 误解
  const tStamp = m2.start + 0.1;
  const tRule = L.at('m2', '它只是', 0.15);
  const tSteps = L.at('m2', '一步步');
  const tNo = [L.at('m3', '不会猜'), L.at('m3', '不会累'), L.at('m3', '不会突然')];
  const tM4 = [L.at('m4', '输入进来'), L.at('m4', '按规则'), L.at('m4', '再输出')];
  const tFast = L.at('m5', '很快'), tNotKnow = L.at('m5', '并不知道'), tCalc = L.at('m6', '它是在算');
  // 总结
  const tTake = s1.start - 0.25;
  const tS3 = [L.at('s2', '输入'), L.at('s2', '处理'), L.at('s2', '输出')];
  const tThree = L.at('s3', '这三步');
  const tNext = s4.start - 0.3;
  const devIn = tC + 0.15;
  const outEx = tE - 0.15, outMis = tM - 0.15;

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻，镜头文件直接用，保证镜头里的东西和主角动作对得上
  const k = { tG, q4, tPress, tChip, tDone, tChar, tReplay, tPress2, tMsg, tChip2, m1, tStamp, tRule, tM4, tS, tNext, s4, END };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, sw, k };

  // ---------- 机位（series/cameras.js：全季同一套） ----------
  const camKeys = cameraKeys(timeline);

  // ---------- 站位 ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-4.6, 0, 1.3, 0.7]], [tM, [-3.7, 0, 0.9, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [4.4, 0, 1.3, -0.7]], [tM, [3.7, 0, 0.8, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  const monMarks = [[0, [0, 0, -0.4, 0]], [tC, [4.8, 0, -0.9, 0]], [tE, [2.8, 0, 0.3, -0.1]]];
  const kbMarks = [[0, [-5.0, 0, 0.9, 0]], [tE, [-3.0, 0, 0.8, 0]]];
  mic.group.position.set(-5.9, 0, -0.9);
  cam.group.position.set(-4.1, 0, -0.9);
  chip.group.position.set(0, 0, 0);
  spk.group.position.set(3.6, 0, 0.9);
  prn.group.position.set(6.0, 0, 0.9);
  scene.add(mon.group, kb.group, mic.group, cam.group, chip.group, spk.group, prn.group);

  // ---------- 片头卡（series/intro.js：全季同一张卡） ----------
  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题：孩子提问，再猜三次 ----------
  const qBubble = createBubble([{ text: '计算机到底在忙什么？', size: 1 }], { size: 0.5, tail: { side: 'left', at: 0.14 } });
  qBubble.position.set(-0.9, 3.4, 0.3);
  scene.add(qBubble);
  cut.build('question-2', ctx); // 孩子的三个猜测

  // ---------- 概念：输入 → 处理 → 输出 ----------
  const tubeA = createTube([[-3.75, 0.14, 0.35], [-2.7, 0.14, 0.35], [-1.6, 0.5, 0.15], [-0.74, 0.98, 0]]);
  const tubeB = createTube([[0.74, 0.98, 0], [1.5, 0.5, 0.15], [2.3, 0.14, 0.3], [3.1, 0.14, 0.3]]);
  const tubeA2 = createTube([[-1.85, 0.14, 0.55], [-1.4, 0.34, 0.3], [-0.74, 0.98, 0]]);
  const tubeB2 = createTube([[0.74, 0.98, 0], [1.3, 0.34, 0.2], [1.55, 0.14, 0.3]]);
  scene.add(tubeA, tubeB, tubeA2, tubeB2);
  const PATH_A = [[-3.75, 0.14, 0.35], [-2.7, 0.14, 0.35], [-1.6, 0.5, 0.15], [-0.74, 0.98, 0]];
  const PATH_B = [[0.74, 0.98, 0], [1.5, 0.5, 0.15], [2.3, 0.14, 0.3], [3.1, 0.14, 0.3]];
  const flowIn = createFlow([
    [[-5.9, 1.0, -0.9], [-4.9, 0.9, -0.5], ...PATH_A],
    [[-4.1, 0.7, -0.9], [-3.9, 0.5, -0.3], ...PATH_A],
    [[-5.0, 0.35, 0.9], [-4.2, 0.25, 0.6], ...PATH_A]
  ], { count: 3, period: 1.5 });
  const flowOut = createFlow([
    [...PATH_B, [3.3, 0.5, -0.2], [3.85, 0.95, -0.75]],
    [...PATH_B, [3.4, 0.6, 0.6]],
    [...PATH_B, [4.6, 0.45, 0.55], [5.55, 0.6, 0.8]]
  ], { count: 3, period: 1.5 });
  scene.add(flowIn.group, flowOut.group);
  const pillIn = createPill('输入', PALETTE.blue, 0.62);
  const pillProc = createPill('处理', PALETTE.orange, 0.62);
  const pillOut = createPill('输出', PALETTE.green, 0.62);
  pillIn.position.set(-4.9, 3.2, -0.6);
  pillProc.position.set(0, 3.2, -0.6);
  pillOut.position.set(4.9, 3.2, -0.6);
  scene.add(pillIn, pillProc, pillOut);

  // ---------- 例子：按下一个键，屏幕上出现一个字 ----------
  cut.build('example-1', ctx); // 手、按键弹出的字、键盘到芯片的光点
  // 芯片到屏幕的光点：快放（example-1）和慢放（example-2）都用
  const dot2 = createDot([[0.74, 0.98, 0], [1.3, 0.34, 0.2], [1.55, 0.16, 0.3], [1.75, 0.7, 0.32]]);
  scene.add(dot2.mesh);
  // 芯片认出了是哪个字
  const chipChar = createBoard({ lines: [{ text: '字', color: PALETTE.ink, size: 1 }], size: 0.3 });
  chipChar.position.set(0, 0, 0.15);
  chip.board.add(chipChar);
  // 屏幕上的小光点：把"字"采样成 24×24 的点阵（只算一次）
  const N = 24, PITCH = 14;
  const glyph = (() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N * PITCH;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = PALETTE.white;
    cx.font = '700 ' + Math.round(N * PITCH * 0.92) + 'px ' + FONT.family;
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText('字', (N * PITCH) / 2, (N * PITCH) / 2 + N * PITCH * 0.03);
    const px = cx.getImageData(0, 0, cv.width, cv.height).data;
    const out = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        let s = 0;
        for (let y = 0; y < PITCH; y++) for (let x = 0; x < PITCH; x++) s += px[((r * PITCH + y) * cv.width + c * PITCH + x) * 4 + 3];
        out.push(s / (PITCH * PITCH * 255) > 0.4);
      }
    }
    return out;
  })();

  // ---------- 误解：你以为它会自己思考 ----------
  cut.build('misconception-1', ctx); // "它像人一样思考？"气泡和否定印章
  const rule = new THREE.Group();
  rule.position.set(0.2, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(6.6, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '照着规则，一步步处理信息', size: 1 }], size: 0.42, pad: [0.3, 0.2], icon: { name: 'gear', size: 1.7 }, align: 'left' });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);
  const steps = [1, 2, 3].map((n, i) => {
    const chip = createStepChip(String(n));
    chip.position.set(0.2 + (i - 1) * 1.1, 1.95, 0.3);
    scene.add(chip);
    return chip;
  });
  const arrows = [0, 1].map((i) => {
    const a = createBoard({ lines: [{ text: '→', color: PALETTE.teal, size: 1 }], size: 0.4 });
    a.position.set(0.2 + (i - 0.5) * 1.1, 1.95, 0.3);
    scene.add(a);
    return a;
  });
  const STEPS = [['输入', PALETTE.blue], ['处理', PALETTE.orange], ['输出', PALETTE.green]];
  cut.build('misconception-2', ctx); // 三步下面的小标签

  // ---------- 总结：带走一句话 + 下一集预告 ----------
  const take = new THREE.Group();
  take.position.set(0, 2.75, 0.3);
  scene.add(take);
  take.add(slab(7.8, 3.0, 0.18, 0.45, PALETTE.white));
  const takeTag = createPill('带走一句话', PALETTE.orange, 0.36);
  takeTag.position.set(-2.5, 1.5, 0.13);
  const takeText = createBoard({ lines: [{ text: '计算机不是魔法，', size: 1 }, { text: '是信息处理系统。', size: 1, color: PALETTE.teal }], size: 0.62, pad: [0.3, 0.2] });
  takeText.position.set(0, -0.2, 0.13);
  take.add(takeTag, takeText);
  const sumPills = STEPS.map(([text, color], i) => {
    const p = createPill(text, color, 0.4);
    p.position.set((i - 1) * 2.3, 0.72, 0.3);
    scene.add(p);
    return p;
  });
  const sumArrows = [-1, 1].map((s) => {
    const a = createBoard({ lines: [{ text: '→', color: PALETTE.teal, size: 1 }], size: 0.4 });
    a.position.set(s * 1.15, 0.72, 0.3);
    scene.add(a);
    return a;
  });
  cut.build('summary-2', ctx); // 下一集预告卡和两个开关
  cut.rest(ctx); // 其余镜头（目前没有自己的元素）

  // ---------- HUD（series/hud.js：全季同一套） ----------
  const hudUI = createHud(stage.hud, timeline, stage.frame);

  function update(t) {
    // ===== 机位 =====
    const ck = kf(t, camKeys, 1.1);
    stage.setCamera(drift(ck.slice(0, 3), t), ck.slice(3));

    // ===== 段落窗口 =====
    const ip = introPose(t, tQ);
    const wQ = span(t, tQ, tC, 0.3, 0.3);
    const wC = span(t, tC, tE, 0.3, 0.3);
    const wE = span(t, tE, tM, 0.3, 0.3);
    const wM = span(t, tM, tS, 0.3, 0.3);
    const wS = span(t, tS, END + 1, 0.3, 0.3);
    const wGuess = span(t, q3.start, q4.start, 0.3, 0.3);
    const wIn = span(t, c2.start - 0.2, c5.start, 0.3, 0.3);
    const wProc = span(t, c5.start, c8.start, 0.3, 0.3);
    const wOut = span(t, c8.start, c11.start, 0.3, 0.3);
    const wRecap = span(t, c11.start, tE, 0.3, 0.3);
    const wPoint = span(t, tPress - 1.0, tPress + 0.9, 0.3, 0.3);
    const cheer = span(t, tChar + 0.15, Math.min(tChar + 2.0, tReplay - 0.1), 0.2, 0.4);
    const wSlow = span(t, tReplay, e5.start, 0.3, 0.3);
    const cheer2 = span(t, tChar2 + 0.15, tChar2 + 2.2, 0.2, 0.4);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const shake = wobble(t, m2.start + 0.05, 0.7) * 0.45 + wobble(t, tNo[0], 0.6) * 0.3 + wobble(t, tNo[1], 0.6) * 0.3 + wobble(t, tNo[2], 0.6) * 0.3;
    const shrug = span(t, tFast, tCalc, 0.3, 0.3);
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
      armR: ip.kid.armR + wQ * 1.35 + wGuess * 0.5 + wC * (0.25 + 0.9 * wIn + 0.3 * wOut) + wE * (wPoint + 0.6 * wSlow) + wS * 2.6 * cheerS,
      armL: wS * 2.6 * cheerS,
      fwdR: wM * 2.2 * wThink,
      tilt: -0.1 * wQ - 0.12 * wGuess + 0.14 * wThink,
      yaw: 0.25 * wQ + 0.2 * wGuess + wC * (0.15 + 0.25 * wProc) + 0.3 * wE + 0.3 * wRule + 0.2 * wS,
      bob: 0.8 * cheer + cheer2 + cheerS,
      happy: cheer + cheer2 + cheerS + 0.6 * wRecap
    });
    robot.animate(t, {
      armL: wQ * 0.6 + wC * (0.25 + 0.9 * wOut) + wM * 1.7 * wRule + 0.5 * shrug + wS * 2.6 * cheerS,
      armR: ip.robot.armR + wQ * 0.6 + wE * 2.6 * (cheer + cheer2) + 0.5 * shrug + wS * (2.6 * cheerS + wave * (2.5 + 0.3 * Math.sin(t * 9))),
      tilt: 0.18 * wQ + 0.1 * wGuess - 0.15 * wThink,
      yaw: -wC * (0.15 + 0.25 * wProc) - 0.3 * wE + shake - 0.2 * wS,
      bob: cheer + cheer2 + cheerS,
      happy: cheer + cheer2 + cheerS + 0.6 * wRule
    });

    // ===== 片头卡 =====
    intro.update(t);

    // ===== 问题 =====
    setScale(qBubble, Math.max(show(t, q1.start - 0.15, q3.start - 0.1), show(t, q4.start + 0.1, tC - 0.2)));

    // ===== 屏幕 =====
    const mm = kf(t, monMarks, 0.9);
    mon.group.position.set(mm[0], mm[1], mm[2]);
    mon.group.rotation.y = mm[3];
    setScale(mon.group, show(t, tQ + 0.15, outMis));
    mon.draw((ctx, w, h) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = PALETTE.screenGlow;
      if (t < tC + 0.4) {
        const s = pop(t, tQ + 0.5, 0.5);
        if (s > 0) {
          ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 5);
          ctx.font = '700 ' + Math.round(230 * s) + 'px ' + FONT.family;
          ctx.fillText('?', w / 2, h / 2 + 12);
        }
        if (t >= q2.start) {
          for (let i = 0; i < 3; i++) {
            ctx.globalAlpha = 0.2 + 0.8 * Math.max(0, Math.sin(t * 6 - i * 0.9));
            ctx.beginPath();
            ctx.arc(w / 2 + (i - 1) * 64, h / 2 + 168, 15, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      } else if (t < tE) {
        const s = pop(t, cueMon, 0.5) * (1 + 0.12 * bump(t, tMon2, 0.5) + 0.12 * bump(t, tOutText, 0.5));
        if (s > 0) {
          drawIcon(ctx, 'check', 210, h / 2, 105 * s);
          ctx.fillStyle = PALETTE.white;
          ctx.font = '700 ' + Math.round(150 * s) + 'px ' + FONT.family;
          ctx.fillText('结果', 480, h / 2 + 8);
        } else {
          // 还没出结果：三个慢慢呼吸的光点
          for (let i = 0; i < 3; i++) {
            ctx.globalAlpha = 0.15 + 0.45 * Math.max(0, Math.sin(t * 2.4 - i * 0.8));
            ctx.beginPath();
            ctx.arc(w / 2 + (i - 1) * 64, h / 2, 15, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      } else if (t < tPix) {
        // 例子：光标；快放时字出现，慢放开始时收起来
        const s = t < tReplay ? pop(t, tChar, 0.5) : 1 - easeOut(prog(t, tReplay, 0.25));
        if (s > 0) {
          ctx.font = '700 ' + Math.round(250 * s) + 'px ' + FONT.family;
          ctx.fillText('字', w / 2, h / 2 + 14);
        } else if (Math.sin(t * 6) > 0) {
          ctx.fillRect(w / 2 - 9, h / 2 - 70, 18, 140);
        }
      } else {
        // 慢放：屏幕上的小光点排好队，拼成"字"
        const x0 = (w - N * PITCH) / 2, y0 = (h - N * PITCH) / 2;
        const dim = Math.min(1, (t - tPix) / 0.4);
        const lit = (t - tQueue) / Math.max(0.4, tChar2 + 0.5 - tQueue);
        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            const k = r * N + c;
            const x = x0 + c * PITCH, y = y0 + r * PITCH;
            if (glyph[k] && lit > k / (N * N)) {
              ctx.globalAlpha = 1;
              ctx.fillRect(x + 1, y + 1, PITCH - 3, PITCH - 3);
            } else {
              ctx.globalAlpha = 0.14 * dim;
              ctx.fillRect(x + 4, y + 4, PITCH - 9, PITCH - 9);
            }
          }
        }
        ctx.globalAlpha = 1;
      }
    });

    // ===== 概念 =====
    const kbm = kf(t, kbMarks, 0.9);
    kb.group.position.set(kbm[0], kbm[1], kbm[2]);
    kb.group.rotation.y = kbm[3];
    setScale(kb.group, show(t, devIn + 0.24, outMis));
    setScale(mic.group, show(t, devIn, outEx));
    setScale(cam.group, show(t, devIn + 0.12, outEx));
    setScale(chip.group, show(t, devIn + 0.4, outMis) * (1 + 0.07 * (bump(t, tAdd, 0.5) + bump(t, tCmp, 0.5) + bump(t, tPick, 0.5) + bump(t, tTidy, 0.5) + bump(t, tResult, 0.5))));
    setScale(spk.group, show(t, devIn + 0.55, outEx) * (1 + 0.08 * (bump(t, cueSpk, 0.5) + bump(t, tSpk2, 0.5) + bump(t, tOutSound, 0.5))));
    setScale(prn.group, show(t, devIn + 0.67, outEx) * (1 + 0.08 * (bump(t, cuePrn, 0.5) + bump(t, tPrn2, 0.5) + bump(t, tOutPaper, 0.5))));
    setScale(tubeA, show(t, devIn + 0.8, outEx));
    setScale(tubeB, show(t, devIn + 0.9, outEx));
    setScale(tubeA2, show(t, tE + 0.45, outMis));
    setScale(tubeB2, show(t, tE + 0.55, outMis));
    if (t < c11.start) {
      flowIn.update(t, flowIn0, flowIn1);
      flowOut.update(t, flowOut0, flowOut1);
    } else {
      flowIn.update(t, c11.start, c11.end + 0.2);
      flowOut.update(t, c11.start, c11.end + 0.2);
    }
    // 三个标签：概念段讲一遍，例子段再跟一遍
    const pillS = (inA, outA, inB, outB, bumps) =>
      Math.max(show(t, inA, outA), show(t, inB, outB)) * (1 + 0.25 * bumps.reduce((a, x) => a + bump(t, x, 0.6), 0));
    setScale(pillIn, pillS(cueIn, outEx, tEx[0], outMis, [cueIsIn, cueInfo, tR[0], tE5[0], tMicIn]));
    setScale(pillProc, pillS(cueProc, outEx, tEx[1], outMis, [cueIsProc, tR[1], tE5[1]]));
    setScale(pillOut, pillS(cueOut, outEx, tEx[2], outMis, [cueIsOut, tR[2], tE5[2], tSpkOut]));
    kb.animate(t, {
      press: Math.max(span(t, tPress - 0.08, tPress + 0.3, 0.08, 0.15), span(t, tPress2 - 0.08, tPress2 + 0.3, 0.08, 0.15)),
      ripple: Math.max(span(t, cueKb, cueKb + 1.3, 0.15, 0.3), span(t, tKb2, tKb2 + 1.6, 0.15, 0.3))
    });
    mic.animate(t, { active: Math.max(span(t, cueMic, cueMic + 1.2, 0.15, 0.3), span(t, tMic2, tMic2 + 1.6, 0.15, 0.3)) });
    cam.animate(t, { active: Math.max(span(t, cueCam, cueCam + 1.2, 0.15, 0.3), span(t, tCam2, tCam2 + 1.6, 0.15, 0.3)) });
    chip.animate(t, { active: Math.max(span(t, cueChip, c7.end + 0.4, 0.2, 0.4), span(t, tChip - 0.1, tDone + 0.1, 0.1, 0.2), span(t, tChip2, tPix + 0.2, 0.2, 0.4)) });
    spk.animate(t, { active: Math.max(span(t, cueSpk, cueSpk + 1.8, 0.2, 0.4), span(t, tSpk2, tSpk2 + 1.6, 0.2, 0.4)) });
    prn.animate(t, { out: easeOut(prog(t, cuePrn, 0.8)) });

    // ===== 例子：芯片到屏幕的光点（手和按键在 shots/example-1.js） =====
    if (t < tReplay) dot2.update(t, tDone, tChar - 0.08);
    else dot2.update(t, tPix, tQueue - 0.1);
    setScale(chipChar, show(t, tKnow, tPix + 0.1, 0.3, 0.25));

    // ===== 误解 =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, tCalc, 0.6)));
    const loop = t >= tFast && t < tNotKnow ? ((t - tFast) / 0.9) % 3 : -1;
    steps.forEach((c, i) => {
      const pulse = loop >= 0 && Math.floor(loop) === i ? Math.sin(Math.PI * (loop % 1)) : 0;
      setScale(c, show(t, tSteps + i * 0.4, tS - 0.15, 0.4, 0.28) * (1 + 0.18 * (bump(t, tNo[i], 0.5) + bump(t, tM4[i], 0.5)) + 0.14 * pulse));
    });
    arrows.forEach((a, i) => setScale(a, show(t, tSteps + (i + 1) * 0.4 - 0.2, tS - 0.15, 0.3, 0.28)));

    // ===== 总结 =====
    setScale(take, show(t, tTake, tNext));
    sumPills.forEach((p, i) => setScale(p, show(t, tS3[i], tNext, 0.35, 0.28) * (1 + 0.2 * bump(t, tThree + i * 0.25, 0.5))));
    sumArrows.forEach((a, i) => setScale(a, show(t, tS3[i + 1] - 0.1, tNext, 0.3, 0.28)));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    // ===== HUD =====
    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps, debug: { mon } };
}
