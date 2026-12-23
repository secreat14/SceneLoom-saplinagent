// 第 2 集（cs02，导入自旧作《计算机素养课》ep02） · 怎么表示信息（所有信息都是 0 和 1 的组合）· 外壳
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD，以及跨镜头的道具（八位开关、字母牌、像素墙、屏幕、提问气泡、类别标签、规则牌）。
// 只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 五段结构：问题 → 概念（开关 = 0/1，8 位 = 256 种，文字/图片/声音都能变成 0 和 1）→ 例子（8 个开关表示字母，8×8 像素拼出图案）→ 误解（它不认识字，只存 0 和 1）→ 总结
import * as THREE from 'three';
import { PALETTE, FONT } from '../../style/tokens.js';
import { prog, easeInOut, pop, show, bump, span, kf } from '../../engine/anim.js';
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
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, concept5, example1, example2, misconception1, misconception2, summary1, summary2];

const BITS = [
  [0, 1, 0, 0, 0, 0, 0, 1],
  [0, 1, 0, 0, 0, 0, 1, 0],
  [0, 1, 0, 0, 0, 0, 1, 1],
  [0, 1, 0, 0, 0, 1, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 1]
];
const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const SMILEY = [
  0, 0, 1, 1, 1, 1, 0, 0,
  0, 1, 0, 0, 0, 0, 1, 0,
  1, 0, 1, 0, 0, 1, 0, 1,
  1, 0, 0, 0, 0, 0, 0, 1,
  1, 0, 1, 0, 0, 1, 0, 1,
  1, 0, 0, 1, 1, 0, 0, 1,
  0, 1, 0, 0, 0, 0, 1, 0,
  0, 0, 1, 1, 1, 1, 0, 0
];
const HEART = [
  0, 1, 1, 0, 0, 1, 1, 0,
  1, 1, 1, 1, 1, 1, 1, 1,
  1, 1, 1, 1, 1, 1, 1, 1,
  1, 1, 1, 1, 1, 1, 1, 1,
  0, 1, 1, 1, 1, 1, 1, 0,
  0, 0, 1, 1, 1, 1, 0, 0,
  0, 0, 0, 1, 1, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0
];

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const A = makeAssets(['switch', 'bitpair', 'bitrow', 'pixelwall', 'monitor']);
  const { bitrow, pixelwall: wall, monitor: mon } = A;

  // ---------- 关键时刻 ----------
  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q3 = L('q3'), q4 = L('q4'), q5 = L('q5');
  const c1 = L('c1'), c6 = L('c6'), c8 = L('c8'), c10 = L('c10'), c11 = L('c11');
  const e1 = L('e1'), e4 = L('e4'), e5 = L('e5'), e7 = L('e7');
  const m1 = L('m1'), m2 = L('m2'), m3 = L('m3'), m4 = L('m4');
  const s1 = L('s1'), s4 = L('s4');
  const tG = [L.at('q4', '是在记数字'), L.at('q4', '是在记文字'), L.at('q4', '还是在记')];
  const tOff = L.at('c1', '断开'), tOn = L.at('c1', '接通');
  const tZero = L.at('c2', '零'), tOne = L.at('c2', '一');
  const tOne1 = L.at('c3', '一个开关'), tTwo = L.at('c3', '两个开关');
  const tEight = L.at('c4', '八个开关'), t256 = L.at('c4', '二百五十六');
  const tWords = [L.at('c6', '文字'), L.at('c6', '图片'), L.at('c6', '声音')];
  const tLetter = L.at('c7', '一个字母');
  const tGrid = L.at('c8', '很多小方格');
  // 像素墙在 c8 开头（“一张图片呢”）出现；类别标签、字母牌和八位开关在它出现前收掉，免得被像素墙压住（旧作这里重叠约 2.5 秒）
  const tPic = c8.start - 0.1;
  const tBits = L.at('c11', '零和一'), tBin = L.at('c12', '二进制');
  const tTry = e1.start + 0.3, tSetA = L.at('e3', '把开关');
  const tPix = e4.start - 0.1, tSmile = L.at('e5', '涂黑'), tHeart = L.at('e6', '别的图案');
  const tBack = e7.start - 0.1;
  const tStamp = m2.start + 0.1, tRule = L.at('m2', '它存下来');
  const tKeep = L.at('m4', '原原本本'), tScreen = L.at('m5', '屏幕');
  const tTake = s1.start - 0.25, tNext = s4.start - 0.3;
  const outC = tE - 0.15, outE = tM - 0.15;

  const camKeys = cameraKeys(timeline);

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻，镜头文件直接用，保证镜头里的东西和主角动作对得上
  const k = { tG, q5, c1, tOff, tOn, tZero, tOne, tOne1, tTwo, tEight, t256, c6, tBits, tBin, outC, m1, tStamp, tRule, tTake, tNext, s4, END };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };

  // ---------- 站位 ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-5.2, 0, -1.0, 0.4]], [tM, [-3.7, 0, 0.9, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [5.2, 0, -1.0, -0.4]], [tM, [3.7, 0, 0.8, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  bitrow.group.position.set(0, 0, 1.0);
  wall.group.position.set(0, 0, 0.3);
  mon.group.position.set(0, 0, 0.1);
  scene.add(bitrow.group, wall.group, mon.group);

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题 ----------
  // 提问气泡跨 question-1 和 question-2（q5 时再出现一次），放外壳
  const qBubble = createBubble([{ text: '文字、图片、音乐，怎么存下来？', size: 1 }], { size: 0.5, tail: { side: 'left', at: 0.14 } });
  qBubble.position.set(-0.9, 3.4, 0.3);
  scene.add(qBubble);
  cut.build('question-2', ctx); // 三个猜测气泡

  // ---------- 概念：开关 = 0 和 1 ----------
  cut.build('concept-1', ctx); // 一个开关、两位开关和前两个标签
  cut.build('concept-2', ctx); // “8 位 = 256 种组合”标签（前两个标签在 concept-1）
  // 类别标签从 c6 一直留到 c8（跨 concept-3 和 concept-4），放外壳
  const kindPills = [['文字', PALETTE.blue], ['图片', PALETTE.orange], ['声音', PALETTE.green]].map(([text, color], i) => {
    const p = createPill(text, color, 0.5);
    p.position.set((i - 1) * 2.6, 3.3, 0.4);
    scene.add(p);
    return p;
  });
  // 字母牌：概念段和例子段都用
  const letterBoards = LETTERS.map((ch, i) => {
    const b = createBoard({ lines: [{ text: ch + ' = ' + BITS[i].join(''), size: 1 }], size: 0.5, bg: PALETTE.white, radius: 0.6, pad: [0.6, 0.35] });
    b.position.set(0, 2.25, 0.4); // 旧作 2.5 时会碰到上方类别标签
    scene.add(b);
    return b;
  });
  cut.build('concept-5', ctx); // “0 和 1”“二进制”标签

  // ---------- 误解 ----------
  cut.build('misconception-1', ctx); // “它真的认识字和图？”气泡和否定印章
  // 规则牌从 m2 留到 m6（跨 misconception-1 和 misconception-2），放外壳
  const rule = new THREE.Group();
  rule.position.set(0, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(6.8, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '存下来的，只是一串 0 和 1', size: 1 }], size: 0.42, pad: [0.3, 0.2] });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);

  // ---------- 总结 ----------
  cut.build('summary-1', ctx); // “带走一句话”卡片和两个标签
  cut.build('summary-2', ctx); // 下一集预告卡和两位开关
  cut.rest(ctx); // 其余镜头（目前没有自己的元素）

  const hudUI = createHud(stage.hud, timeline, stage.frame);

  // 八个开关在某一时刻的拨动状态：每 step 秒换一组，换的时候有 0.25 秒过渡
  const cycleBits = (t, t0, step) => {
    const i = Math.max(0, Math.floor((t - t0) / step));
    const cur = BITS[i % BITS.length];
    const prev = i === 0 ? cur : BITS[(i - 1) % BITS.length];
    const p = easeInOut(prog(t, t0 + i * step, 0.25));
    return { bits: cur.map((b, j) => prev[j] + (b - prev[j]) * p), index: i % BITS.length };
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
    const wGuess = span(t, q4.start, q5.start, 0.3, 0.3);
    const wRow = span(t, tEight - 0.2, tPic, 0.3, 0.3);
    const wWall = span(t, c8.start - 0.1, c10.start, 0.3, 0.3);
    const wSound = span(t, c10.start - 0.1, c11.start, 0.3, 0.3);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const cheer = span(t, L.at('e5', '笑脸') + 0.1, L.at('e5', '笑脸') + 1.8, 0.2, 0.4);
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
      armR: ip.kid.armR + wQ * 1.35 + wGuess * 0.5 + wC * (0.3 + 0.5 * wRow) + wE * 0.5 + wS * 2.6 * cheerS,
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
    setScale(qBubble, Math.max(show(t, q1.start - 0.15, q3.start - 0.1), show(t, q5.start + 0.1, tC - 0.2)));

    // ===== 概念：类别标签 =====
    kindPills.forEach((p, i) => setScale(p, show(t, tWords[i], tPic - 0.28, 0.35, 0.28) * (1 + 0.2 * bump(t, tWords[i] + 0.3, 0.5))));

    // ===== 概念：8 位、字母、图片、声音（八位开关和字母牌在例子段也用） =====
    const inRow = t >= tEight - 0.2 && t < tPic;
    const inEx = t >= tTry - 0.3 && t < tPix;
    const inEx2 = t >= tBack && t < outE;
    const rowOn = Math.max(wRow, span(t, tTry - 0.3, tPix, 0.3, 0.3), span(t, tBack, outE, 0.3, 0.3));
    setScale(bitrow.group, rowOn);
    let letterIndex = 0;
    if (inRow) {
      bitrow.animate(t, { bits: BITS[0].map((b, i) => b * easeInOut(prog(t, tLetter + i * 0.08, 0.25))) });
      letterIndex = 0;
    } else if (inEx) {
      if (t < tSetA) {
        const c = cycleBits(t, tTry, 0.9);
        bitrow.animate(t, { bits: c.bits });
        letterIndex = c.index;
      } else {
        bitrow.animate(t, { bits: BITS[0].map((b, i) => b * easeInOut(prog(t, tSetA + i * 0.16, 0.25))) });
        letterIndex = 0;
      }
    } else if (inEx2) {
      const c = cycleBits(t, tBack + 0.2, 0.9);
      bitrow.animate(t, { bits: c.bits });
      letterIndex = c.index;
    }
    // 字母牌跟着开关换字母。旧作把三段都写成 show(t, tLetter, tGrid)，例子段时已过 tGrid，字母牌从没出现过；这里按各段自己的时间显示
    const letterOn = inRow ? show(t, tLetter, tPic - 0.28, 0.35, 0.28) : inEx ? show(t, tTry, tPix - 0.28, 0.35, 0.28) : inEx2 ? show(t, tBack + 0.2, outE - 0.28, 0.35, 0.28) : 0;
    letterBoards.forEach((b, i) => setScale(b, i === letterIndex && (t >= tLetter || !inRow) ? letterOn : 0));
    setScale(wall.group, Math.max(wWall, span(t, tPix, tBack, 0.3, 0.3)));
    const smileFill = easeInOut(prog(t, tSmile, Math.max(0.6, e5.end - tSmile)));
    const toHeart = t >= tHeart;
    wall.animate(t, {
      bits: toHeart ? HEART : SMILEY,
      fill: t < tGrid ? 0.35 : toHeart ? 1 : smileFill,
      dim: t < tGrid ? 0.34 : 0.16
    });
    setScale(mon.group, Math.max(wSound, span(t, tKeep - 0.3, tS - 0.2, 0.3, 0.3)));
    mon.draw((ctx, w, h) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (t < c11.start) {
        // 声音：一条起伏的波形，下面记成一串数字
        ctx.strokeStyle = PALETTE.screenGlow;
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let x = 40; x <= w - 40; x += 8) {
          const y = h * 0.36 + Math.sin(x * 0.035 + t * 3) * 52 * Math.sin(x * 0.006 + 1);
          if (x === 40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = PALETTE.white;
        ctx.font = '700 54px ' + FONT.family;
        for (let i = 0; i < 8; i++) {
          const v = Math.round(5 + 4 * Math.sin(i * 1.3 + Math.floor(t * 3)));
          ctx.fillText(String(v), 70 + i * 80, h * 0.78);
        }
      } else {
        // 误解：一串 0/1，再变回文字和图片
        const showText = t >= tScreen;
        ctx.fillStyle = PALETTE.screenGlow;
        ctx.font = '700 76px ' + FONT.family;
        ctx.fillText('0 1 0 0 0 0 0 1', w / 2, h * 0.3);
        if (showText) {
          const s = pop(t, tScreen, 0.45);
          ctx.fillStyle = PALETTE.white;
          ctx.font = '700 ' + Math.round(120 * s) + 'px ' + FONT.family;
          ctx.fillText('字', w * 0.3, h * 0.7);
          ctx.fillStyle = PALETTE.screenGlow;
          for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
              if ((r + c * 2) % 3 === 0) continue;
              ctx.fillRect(w * 0.6 + c * 30 * s, h * 0.52 + r * 30 * s, 24 * s, 24 * s);
            }
          }
        }
      }
    });

    // ===== 误解：规则牌 =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, m3.start, 0.6) + 0.06 * bump(t, m4.start, 0.6)));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps, debug: { mon } };
}
