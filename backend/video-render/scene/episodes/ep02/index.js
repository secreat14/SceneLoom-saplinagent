// 第 2 集 · 光的折射（外壳）
// 跨镜头：机位、主角、片头、HUD、水杯和筷子。只在一个镜头里出现的字卡和光线放在 shots/。
// 时刻都从旁白推出。实验演示结构：提出问题 → 猜想 → 实验 → 解释 → 结论。
import { prog, easeInOut, pop, show, bump, span, kf } from '../../engine/anim.js';
import { setScale } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets } from '../../assets/index.js';
import { cameraKeys, drift } from '../../series/cameras.js';
import { createHosts, INTRO_MARK, introPose, hostsEntrance } from '../../series/hosts.js';
import { createIntro } from '../../series/intro.js';
import { createHud } from '../../series/hud.js';
import * as question1 from './shots/question-1.js';
import * as guess1 from './shots/guess-1.js';
import * as experiment1 from './shots/experiment-1.js';
import * as explain1 from './shots/explain-1.js';
import * as conclusion1 from './shots/conclusion-1.js';

export const SHOTS = [question1, guess1, experiment1, explain1, conclusion1];

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);
  const S = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  const END = timeline.duration;
  const { robot, kid } = createHosts(scene);
  const A = makeAssets(['cup', 'chopstick', 'hand']);
  const { cup, chopstick: stick, hand } = A;

  const tQ = S.question.start;
  const tG = S.guess.start;
  const tX = S.experiment.start;
  const tP = S.explain.start;
  const tC = S.conclusion.start;
  const q1 = L('q1');
  const q2 = L('q2');
  const tSnap = L.at('q1', '折断');
  const tStraight = L.at('q2', '直的');
  const tPress = L.at('g1', '压弯');
  const tBendGuess = L.at('g2', '拐了弯');
  const tDip = L.at('t1', '插入');
  const tKink = L.at('t2', '折了');
  const tDir = L.at('p1', '方向');
  const tBack = L.at('p2', '往回看');
  const tName = L.at('c1', '折射');
  const tCross = L.at('c2', '方向');

  const cupAt = [0.15, 0, 0.25];
  const surfaceY = cup.surfaceY;
  const k = {
    tQ, tG, tX, tP, tC, END, q1, q2,
    tSnap, tStraight, tPress, tBendGuess, tDip, tKink, tDir, tBack, tName, tCross,
    cupAt, surfaceY
  };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, S, A, k };

  const camKeys = cameraKeys(timeline);
  const kidMarks = [
    [0, INTRO_MARK.kid],
    [tQ, [-2.35, 0, 1.05, 0.4]],
    [tG, [-2.5, 0, 1.15, 0.2]],
    [tX, [-2.7, 0, 1.25, 0.55]],
    [tP, [-2.15, 0, 1.4, 0.65]],
    [tC, [-2.3, 0, 1.05, 0.25]]
  ];
  const robotMarks = [
    [0, INTRO_MARK.robot],
    [tQ, [2.35, 0, 0.95, -0.4]],
    [tG, [2.5, 0, 1.05, -0.25]],
    [tX, [2.65, 0, 1.15, -0.55]],
    [tP, [2.2, 0, 1.3, -0.6]],
    [tC, [2.35, 0, 0.95, -0.25]]
  ];
  const stickMarks = [
    [0, [-1.15, 1.4, 0.8, 0.2]],
    [tQ, [-1.05, 1.5, 0.75, 0.28]],
    [tG, [0.05, 1.55, 0.5, 0.04]],
    [tDip, [cupAt[0], surfaceY, cupAt[2] + 0.12, -0.62]],
    [tC, [cupAt[0], surfaceY, cupAt[2] + 0.12, -0.5]]
  ];

  cup.group.position.set(cupAt[0], 0, cupAt[2]);
  scene.add(cup.group, stick.group, hand.group);

  const intro = createIntro(timeline, tQ - 0.3);
  scene.add(intro.group);
  cut.build('question-1', ctx);
  cut.build('guess-1', ctx);
  cut.build('experiment-1', ctx);
  cut.build('explain-1', ctx);
  cut.build('conclusion-1', ctx);
  cut.rest(ctx);

  const hud = createHud(stage.hud, timeline, stage.frame);

  function update(t) {
    const ck = kf(t, camKeys, 1.1);
    stage.setCamera(drift(ck.slice(0, 3), t), ck.slice(3));

    const ip = introPose(t, tQ);
    const wQ = span(t, tQ, tG, 0.3, 0.3);
    const wG = span(t, tG, tX, 0.3, 0.3);
    const wX = span(t, tX, tP, 0.3, 0.3);
    const wP = span(t, tP, tC, 0.3, 0.3);
    const wC = span(t, tC, END + 1, 0.3, 0.3);
    const km = kf(t, kidMarks, 0.9);
    const rm = kf(t, robotMarks, 0.9);
    const segT = [tQ, tG, tX, tP, tC].reduce((a, b) => (t >= b ? b : a), 0);
    const hop = bump(t, segT, 0.9) * 0.22;
    kid.group.position.set(km[0], hop, km[2]);
    kid.group.rotation.y = km[3];
    robot.group.position.set(rm[0], hop, rm[2]);
    robot.group.rotation.y = rm[3];
    const ent = hostsEntrance(t);
    setScale(kid.group, ent.kid);
    setScale(robot.group, ent.robot);
    kid.animate(t, {
      armR: ip.kid.armR + wQ * 1.4 + wG * 1.15,
      tilt: -0.08 * wQ + wC * 0.12 * Math.sin(t * 3.5),
      yaw: 0.22 * wQ + 0.38 * wG + 0.16 * wX,
      happy: 0.85 * wC,
      talk: wQ
    });
    robot.animate(t, {
      armR: ip.robot.armR + wC * 2.2,
      armL: wG * 1.25 + wX * 0.7 + wP * 1.35,
      tilt: 0.12 * wQ,
      yaw: -0.28 * wG - 0.22 * wP,
      happy: 0.75 * wC,
      talk: wP * 0.6 + wC * 0.4
    });

    const at = kf(t, stickMarks, 0.8);
    stick.group.position.set(at[0], at[1], at[2]);
    stick.group.rotation.z = at[3];
    const kink = span(t, tKink, tName - 0.05, 0.28, 0.3);
    stick.upper.rotation.set(0, 0, 0);
    stick.lower.rotation.set(0, 0, kink * 0.72);
    const dip = pop(t, tDip - 0.05, 0.4);
    setScale(stick.group, show(t, tQ - 0.15, END + 1));
    setScale(cup.group, show(t, tX - 0.25, END + 1));
    setScale(hand.group, Math.min(show(t, tDip - 0.12, tKink + 0.4), 0.35 + 0.65 * dip));
    hand.group.position.set(cupAt[0] + 0.55, surfaceY + 0.95, cupAt[2] + 0.35);
    hand.group.rotation.z = 1.05 * easeInOut(prog(t, tDip - 0.2, 0.45));

    intro.update(t);
    cut.update(t);
    hud.update(t);
  }
  return { update, duration: END, fps: timeline.fps };
}
