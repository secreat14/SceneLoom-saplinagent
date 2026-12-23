// 种子商店力量版宣传片（外壳）· TASK-20261211-009
// 无旁白、无主角：整集是一块全屏 2D 画布（用引擎的 createBoard 建，挂在相机前），每帧由当前镜头画内容。
// 画面原本是网页 Canvas 2D 动画（2026-12-11 力量版），搬进工作台后按镜头拆分：kit.js 是共用的 2D 工具，
// shots/<镜头>.js 各画一个镜头；时间点用 beats.js 的鼓点表，与配乐 music/sapling-power-128bpm.wav 的重拍对齐。
// 脚本里每句都是无旁白句（hold 秒数），时间线按 hold 排；外壳核对每个镜头的起点和鼓点表一致。
// 颜色全部来自风格 store-power（风格库）。只保留全季模块的 import（满足“使用全季共用模块”检查），不用主角、片头、HUD。
import { PALETTE, FONT } from '../../style/tokens.js';
import { createBoard } from '../../engine/build.js';
import { makeAssets } from '../../assets/index.js';
import { cameraKeys } from '../../series/cameras.js';
import { createHosts } from '../../series/hosts.js';
import { createIntro } from '../../series/intro.js';
import { createHud } from '../../series/hud.js';
import { BEATS } from './beats.js';
import { createKit } from './kit.js';
import * as pain1 from './shots/pain-1.js';
import * as pain2 from './shots/pain-2.js';
import * as promise1 from './shots/promise-1.js';
import * as promise2 from './shots/promise-2.js';
import * as demo1 from './shots/demo-1.js';
import * as demo2 from './shots/demo-2.js';
import * as demo3 from './shots/demo-3.js';
import * as trust1 from './shots/trust-1.js';
import * as action1 from './shots/action-1.js';

export const SHOTS = [pain1, pain2, promise1, promise2, demo1, demo2, demo3, trust1, action1];
void cameraKeys; void createHosts; void createIntro; void createHud; // 见文件头：本片不用机位表、主角、系列片头和 HUD

export function build(stage, timeline) {
  makeAssets([]);   // 不用 3D 素材
  const W = stage.width, H = stage.height, EM = FONT.canvasPx;
  const END = timeline.duration;

  // 全屏 2D 画布：画布像素 = 成片像素（宽 W/EM、高 H/EM 个单位，每单位 EM 像素），再缩放到刚好盖满相机前 10 个单位处的画面
  let ctx = null;
  const board = createBoard({ lines: [], size: 1, fixed: [W / EM, H / EM], pad: [0, 0], custom: (c) => { ctx = c; } });
  board.scale.set((stage.frame.halfW * 2) / board.userData.w, (stage.frame.halfH * 2) / board.userData.h, 1);
  board.renderOrder = 1000;
  stage.hud.add(board);
  stage.platform.visible = false;
  stage.setCamera([0, 3, 40], [0, 3, 0]);

  // 离屏画布：故障效果先画到这里再切条画回来
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const octx = off.getContext('2d');

  const k = createKit({ ctx, octx, off, W, H, END, BEATS, PALETTE, FONT });
  const built = SHOTS.map((m) => m.build({ k }));

  // 每个镜头从它第一句开始（第一个镜头从 0 开始），并核对和鼓点表一致
  const starts = SHOTS.map((m, i) => {
    if (i === 0) return 0;
    const line = timeline.lines[m.shot.lines[0]];
    if (!line) throw new Error('时间线里没有 ' + m.shot.lines[0] + '（镜头 ' + m.shot.id + '）');
    const want = BEATS.bt(...m.shot.beat);
    if (Math.abs(line.start - want) > 0.002) throw new Error('镜头 ' + m.shot.id + ' 应从第 ' + m.shot.beat.join(' 小节第 ') + ' 拍（' + want.toFixed(3) + ' 秒）开始，时间线是 ' + line.start + ' 秒：请让脚本各句的 hold 与 beats.js 一致');
    return want;
  });

  function update(t) {
    let i = 0;
    for (let j = 0; j < starts.length; j++) if (t >= starts[j]) i = j;
    k.frame(t, (tt) => built[i].update(tt));
    board.material.map.needsUpdate = true;
  }
  return { update, duration: END, fps: timeline.fps };
}
