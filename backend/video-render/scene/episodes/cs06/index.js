// 第 6 集（cs06，导入自旧作《计算机素养课》ep06） · 它怎么和别的电脑说话（网络把信息切成小包，写上地址，送到服务器）· 外壳
// 外壳只放跨镜头的东西：机位、主角站位与动作、片头、HUD，以及跨镜头的道具（发送端电脑、路由器、服务器、云、4 个小包、提问气泡、
// “北京”“云 = 别人的服务器机房”“包小，路上不容易堵”“不是一条线，是一张网”这几个跨镜头标签、规则牌）。
// 只在某个镜头里出现的画面元素放在 shots/<镜头 id>.js，改它只影响那个镜头（见 engine/shots.js）。
// 五段结构：问题 → 概念（切包、写地址、路由器选路、服务器拼好、云 = 机房）→ 例子（照片切成 4 个包，走两条路，按编号拼回）→ 误解（不是一条线，是一张网）→ 总结
import * as THREE from 'three';
import { PALETTE } from '../../style/tokens.js';
import { prog, easeInOut, show, bump, span, kf, lerp } from '../../engine/anim.js';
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
import * as misconception1 from './shots/misconception-1.js';
import * as misconception2 from './shots/misconception-2.js';
import * as misconception3 from './shots/misconception-3.js';
import * as misconception4 from './shots/misconception-4.js';
import * as misconception5 from './shots/misconception-5.js';
import * as summary1 from './shots/summary-1.js';
import * as summary2 from './shots/summary-2.js';

/** 镜头文件，按分镜顺序 */
export const SHOTS = [question1, question2, concept1, concept2, concept3, concept4, concept5, example1, example2, example3, misconception1, misconception2, misconception3, misconception4, misconception5, summary1, summary2];

const along = (pts, p) => {
  const segs = pts.length - 1;
  const f = Math.min(segs - 1e-6, Math.max(0, p * segs));
  const i = Math.floor(f), k = f - i;
  return [0, 1, 2].map((d) => pts[i][d] + (pts[i + 1][d] - pts[i][d]) * k);
};

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const A = makeAssets(['monitor', 'router', 'server', 'cloud']);
  const { monitor: sender, router, server, cloud } = A;
  // 接收端电脑只在 example-3 里出现，在那个镜头文件里创建
  const parcels = [0, 1, 2, 3].map(() => makeAssets(['parcel']).parcel);

  // ---------- 关键时刻 ----------
  const tQ = S.question.start, tC = S.concept.start, tE = S.example.start, tM = S.misconception.start, tS = S.summary.start;
  const q1 = L('q1'), q3 = L('q3'), q4 = L('q4');
  const c1 = L('c1'), c6 = L('c6'), c9 = L('c9');
  const m1 = L('m1'), m2 = L('m2'), m5 = L('m5');
  const s1 = L('s1'), s4 = L('s4');
  const tG = [L.at('q3', '是坐高铁'), L.at('q3', '是坐飞机'), L.at('q3', '还是顺着')];
  const tCut = L.at('c2', '切成很多小包'), tAddr = L.at('c3', '收件地址');
  const tRouter = L.at('c4', '路由器'), tSign = L.at('c5', '指示牌');
  const tSplit = L.at('c6', '分头走'), tServer = L.at('c7', '服务器'), tSort = L.at('c8', '按编号排好');
  const tCloud = L.at('c9', '云'), tRoom = L.at('c10', '大机房');
  const tFour = [L.at('c11', '切包'), L.at('c11', '写地址'), L.at('c11', '选路'), L.at('c11', '拼回来')];
  const tSmall = L.at('c12', '不容易堵住'), tPoint = L.at('c13', '一个点'), tBack = L.at('c14', '回一条');
  const tParcels = L.at('e2', '四个小包'), tP1 = L.at('e3', '一号包'), tP2 = L.at('e3', '二号包');
  const tLater = L.at('e4', '两个包后到'), tJoin = L.at('e5', '按一到四'), tPhoto = L.at('e6', '原来那张照片');
  const tLost = L.at('e7', '有一个包丢了'), tResend = L.at('e7', '再送一次');
  const tStamp = m2.start + 0.1, tRule = L.at('m2', '它被切成');
  const tCloudM = L.at('m5', '云也不是'), tNet = L.at('m6', '它不是一条线'), tWait = L.at('m7', '先别着急'), tWeb = L.at('m10', '这张网');
  const tTake = s1.start - 0.25, tNext = s4.start - 0.3;
  const outC = tE - 0.15, outE = tM - 0.15;

  const camKeys = cameraKeys(timeline);

  // 电脑屏幕上的照片（山和太阳），reveal = 已经拼好的块数；发送端（外壳）和接收端（example-3）共用
  const drawPhoto = (ctx, w, h, reveal) => {
    for (let q = 0; q < 4; q++) {
      if (q >= reveal) continue;
      const x0 = (q % 2) * (w / 2), y0 = Math.floor(q / 2) * (h / 2);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, w / 2, h / 2);
      ctx.clip();
      ctx.fillStyle = PALETTE.bgTop;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = PALETTE.yellow;
      ctx.beginPath(); ctx.arc(w * 0.72, h * 0.28, 46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PALETTE.teal;
      ctx.beginPath(); ctx.moveTo(w * 0.05, h * 0.85); ctx.lineTo(w * 0.38, h * 0.32); ctx.lineTo(w * 0.7, h * 0.85); ctx.closePath(); ctx.fill();
      ctx.fillStyle = PALETTE.green;
      ctx.fillRect(0, h * 0.8, w, h * 0.2);
      ctx.restore();
    }
  };

  // ---------- 镜头文件 ----------
  // k：外壳算好的关键时刻（和共用的画照片函数），镜头文件直接用，保证镜头里的东西和主角动作、小包路线对得上
  const k = {
    tG, q4, tAddr, tRouter, tSign, tServer, tSort, tCloud, tFour, tSmall, tPoint, tBack, outC,
    tJoin, tLost, outE, drawPhoto, m1, tStamp, tRule, tCloudM, tNet, tWait, tWeb, tS, tTake, tNext, END
  };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };

  // ---------- 站位 ----------
  const kidMarks = [[0, INTRO_MARK.kid], [tQ, [-3.1, 0, 0.9, 0.3]], [tC, [-7.1, 0, -1.6, 0.4]], [tE, [-6.0, 0, -1.3, 0.4]], [tM, [-3.9, 0, 1.1, 0.3]], [tS, [-4.7, 0, 1.0, 0.3]]];
  const robotMarks = [[0, INTRO_MARK.robot], [tQ, [3.1, 0, 0.8, -0.3]], [tC, [7.1, 0, -1.6, -0.4]], [tE, [6.0, 0, -1.3, -0.4]], [tM, [3.9, 0, 1.0, -0.35]], [tS, [4.7, 0, 0.9, -0.3]]];
  const senderMarks = [[0, [-4.4, 0, 0.2, 0]], [tE, [-3.7, 0, 0.2, 0]]];
  const routerMarks = [[0, [-0.9, 0, 0.4, 0]], [tE, [-1.2, 0, 0.4, 0]]];
  const serverMarks = [[0, [2.4, 0, -0.2, 0]], [tE, [1.0, 0, -0.2, 0]]];
  const cloudMarks = [[0, [4.6, 0, 0.2, 0]]];
  scene.add(sender.group, router.group, server.group, cloud.group);
  parcels.forEach((p) => scene.add(p.group));

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);

  // ---------- 问题 ----------
  // 提问气泡跨 question-1 和 question-2（q4 时再出现一次），放外壳
  const qBubble = createBubble([{ text: '这条消息，是怎么跑过去的？', size: 1 }], { size: 0.5, tail: { side: 'left', at: 0.14 } });
  qBubble.position.set(-0.9, 3.4, 0.3);
  scene.add(qBubble);
  cut.build('question-2', ctx); // 三个猜测气泡

  // ---------- 概念 ----------
  // “北京”标签从 c1 留到 c6（跨 concept-1 和 concept-2），放外壳
  const cityPills = [['北京', PALETTE.blue, -4.4], ['上海', PALETTE.orange, 4.6]].map(([text, color, x]) => {
    const p = createPill(text, color, 0.42);
    p.position.set(x, 2.5, 0.4);
    scene.add(p);
    return p;
  });
  cut.build('concept-1', ctx); // “每个包：地址 + 编号”
  cut.build('concept-2', ctx); // “路由器 = 路口的指示牌”
  cut.build('concept-3', ctx); // “服务器：按编号拼好”
  // “云 = 别人的服务器机房”从 c9 留到 c11（跨 concept-3 和 concept-4），放外壳
  const cloudPill = createPill('云 = 别人的服务器机房', PALETTE.teal, 0.42);
  cloudPill.position.set(0, 3.4, 0.4);
  cut.build('concept-4', ctx); // 切包、写地址、选路、拼回来
  // “包小，路上不容易堵”从 c12 留到 c13（跨 concept-4 和 concept-5），放外壳
  const smallPill = createPill('包小，路上不容易堵', PALETTE.blue, 0.42);
  smallPill.position.set(0, 3.4, 0.4);
  cut.build('concept-5', ctx); // “网上的一个点”“回一条收到了”

  // ---------- 例子 ----------
  cut.build('example-3', ctx); // 接收端电脑和“包丢了，就再送一次”

  // ---------- 误解 ----------
  cut.build('misconception-3', ctx); // “云不在天上，在机房里”
  // “不是一条线，是一张网”从 m6 留到 m7（跨 misconception-3 和 misconception-4），放外壳
  const netPill = createPill('不是一条线，是一张网', PALETTE.purple, 0.46);
  netPill.position.set(0, 1.85, 0.4);
  cut.build('misconception-4', ctx); // “网速慢，先别着急”
  cut.build('misconception-5', ctx); // “这张网，把很多电脑连在一起”
  scene.add(cloudPill, smallPill, netPill);

  cut.build('misconception-1', ctx); // 思考气泡和否定印章
  // 规则牌从 m2 留到 m11（跨 misconception-1 到 misconception-5），放外壳
  const rule = new THREE.Group();
  rule.position.set(0, 3.3, 0.3);
  scene.add(rule);
  rule.add(slab(7.4, 1.9, 0.16, 0.4, PALETTE.white));
  const ruleText = createBoard({ lines: [{ text: '切成小包，还可能走不同的路', size: 1 }], size: 0.42, pad: [0.3, 0.2], icon: { name: 'gear', size: 1.7 }, align: 'left' });
  ruleText.position.set(0, 0, 0.12);
  rule.add(ruleText);

  // ---------- 总结 ----------
  cut.build('summary-1', ctx); // “带走一句话”卡片和两个标签
  cut.build('summary-2', ctx); // 下一集预告卡和两个编号小包
  cut.rest(ctx); // 其余镜头（目前没有自己的元素）

  const hudUI = createHud(stage.hud, timeline, stage.frame);

  // 概念段与例子段各自的路线
  const cSender = (i) => [-4.9 + i * 0.75, 0, 1.0];
  const cRouteA = (i) => [cSender(i), [-2.6, 0.9, 1.0], [-0.9, 1.1, 1.0], [1.0, 0.9, 1.0], [1.5 + i * 0.7, 0, 1.0]];
  const cRouteB = (i) => [cSender(i), [-2.6, 0.2, 1.4], [-0.9, 0.2, 1.5], [1.0, 0.2, 1.4], [1.5 + i * 0.7, 0, 1.0]];
  const eSender = (i) => [-4.6 + i * 0.7, 0, 1.1];
  const eSlot = (k) => [0.4 + k * 0.6, 0, 1.1];
  const eRouteA = (i, k) => [eSender(i), [-2.2, 1.0, 1.1], [-1.2, 1.2, 1.1], [0.2, 1.0, 1.1], eSlot(k)];
  const eRouteB = (i, k) => [eSender(i), [-2.2, 0.2, 1.5], [-1.2, 0.2, 1.6], [0.2, 0.2, 1.5], eSlot(k)];
  const ORDER = [0, 2, 1, 3];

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
    const wSender = span(t, c1.start - 0.2, outE, 0.3, 0.3);
    const wRouter = span(t, tRouter - 0.2, outE, 0.3, 0.3);
    const wServer = span(t, tServer - 0.2, outE, 0.3, 0.3);
    const wCloud = span(t, tCloud - 0.2, outC, 0.3, 0.3);
    const wThink = span(t, m1.start - 0.2, tRule, 0.3, 0.3);
    const wRule = span(t, tRule, tS, 0.3, 0.3);
    const cheer = span(t, tPhoto + 0.1, tPhoto + 2.0, 0.2, 0.4);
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

    // ===== 设备（概念段和例子段都用） =====
    const sm = kf(t, senderMarks, 0.9), rtm = kf(t, routerMarks, 0.9), svm = kf(t, serverMarks, 0.9), clm = kf(t, cloudMarks, 0.9);
    sender.group.position.set(sm[0], sm[1], sm[2]);
    router.group.position.set(rtm[0], rtm[1], rtm[2]);
    server.group.position.set(svm[0], svm[1], svm[2]);
    cloud.group.position.set(clm[0], clm[1], clm[2]);
    setScale(sender.group, wSender);
    setScale(router.group, wRouter * (1 + 0.08 * bump(t, tSign, 0.5)));
    setScale(server.group, wServer);
    setScale(cloud.group, wCloud * (1 + 0.08 * bump(t, tRoom, 0.5)));
    router.animate(t, { active: Math.max(span(t, tSplit, tSort, 0.2, 0.3), span(t, tP1 - 0.2, tJoin + 0.5, 0.2, 0.3), span(t, tResend, tResend + 2, 0.2, 0.3)) });
    server.animate(t, { active: Math.max(span(t, tSort - 0.2, c9.start, 0.2, 0.3), span(t, tJoin - 0.2, outE, 0.2, 0.3)) });
    cityPills.forEach((p, i) => setScale(p, show(t, c1.start, c6.start, 0.35, 0.28) * (i === 0 ? 1 : 0)));

    sender.draw((ctx, w, h) => {
      drawPhoto(ctx, w, h, 4);
    });

    // ===== 包裹（概念段和例子段都用） =====
    const inConcept = t >= tCut - 0.3 && t < outC;
    const inExample = t >= tParcels - 0.3 && t < outE;
    parcels.forEach((p, i) => {
      p.animate(t, { num: i + 1 });
      if (inConcept) {
        const route = i % 2 === 0 ? cRouteA(i) : cRouteB(i);
        const pr = easeInOut(prog(t, tSplit + i * 0.35, 2.2));
        const pos = along(route, pr);
        p.group.position.set(pos[0], pos[1], pos[2]);
        setScale(p.group, show(t, tCut + i * 0.15, outC, 0.35, 0.3));
      } else if (inExample) {
        const start = i === 0 ? tP1 : i === 2 ? tP1 + 0.5 : i === 1 ? tP2 : tP2 + 0.5;
        // 旧作 2、4 号包走 2.4 秒就到，e4 说“两个包先到，两个包后到”时四个包早已排好（算好的 tLater 没用上）；
        // 改成走下面那条路的 2、4 号包在说“两个包后到”时才到
        const dur = i === 0 || i === 2 ? 1.6 : tLater + (i === 1 ? 0.2 : 0.6) - start;
        const route = i % 2 === 0 ? eRouteA(i, ORDER[i]) : eRouteB(i, ORDER[i]);
        const lost = i === 2 && t >= tLost;
        if (!lost) {
          const pr = easeInOut(prog(t, start, dur));
          const pos = along(route, pr);
          const fix = easeInOut(prog(t, tJoin + 0.1, 0.8));
          const target = eSlot(i);
          p.group.position.set(lerp(pos[0], target[0], fix), pos[1], lerp(pos[2], target[2], fix));
          setScale(p.group, show(t, tParcels + i * 0.15, outE, 0.35, 0.3));
        } else {
          const pr = easeInOut(prog(t, tResend, 1.6));
          const pos = along(eRouteA(i, i), pr);
          p.group.position.set(pos[0], pos[1], pos[2]);
          setScale(p.group, show(t, tResend - 0.2, outE, 0.35, 0.3) * (t < tResend ? 0.001 : 1));
        }
      } else {
        setScale(p.group, 0);
      }
    });

    // ===== 跨镜头的标签 =====
    setScale(cloudPill, show(t, tCloud, tFour[0], 0.35, 0.28));
    setScale(smallPill, show(t, tSmall, tPoint, 0.35, 0.28));

    // ===== 误解：规则牌和跨镜头标签 =====
    setScale(rule, show(t, tRule + 0.15, tS - 0.15) * (1 + 0.06 * bump(t, m5.start, 0.6)));
    setScale(netPill, show(t, tNet, tWait, 0.35, 0.28));

    // ===== 各镜头自己的元素 =====
    cut.update(t);

    hudUI.update(t);
  }

  return { update, duration: END, fps: timeline.fps };
}
