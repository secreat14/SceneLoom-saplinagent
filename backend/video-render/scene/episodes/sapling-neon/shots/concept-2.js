// 镜头 concept-2（c2–c3）：三层代码面板展开（完整源码）；讲到“Ask AI”时芯片沿数据流把一行代码改成绿光；模型由你选。
import { show, pop } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createTube, createFlow } from '../../../assets/index.js';

export const shot = { id: 'concept-2', lines: ['c2', 'c3'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const rows = [[0.32, 0.28], [0.2, 0.4], [0.5], [0.18, 0.34], [0.26, 0.3], [0.42], [0.22, 0.3], [0.36, 0.16]];
  const colsOf = (j) => [P.purple, P.teal, P.blue, P.pink, P.yellow][j % 5];
  const code = (seed) => (c) => {
    const W = c.canvas.width, H = c.canvas.height, lh = H / 10;
    rows.forEach((r, i) => {
      let x = W * 0.1;
      const y = lh * (i + 1.2);
      c.globalAlpha = 0.5; c.fillStyle = P.shellShade; c.fillRect(W * 0.04, y - lh * 0.12, W * 0.025, lh * 0.24);
      c.globalAlpha = 1;
      r.forEach((wv, j) => { c.fillStyle = colsOf(i + j + seed); c.fillRect(x, y - lh * 0.18, wv * W * 0.8, lh * 0.36); x += wv * W * 0.8 + W * 0.03; });
    });
  };
  const layers = [0, 1, 2].map((i) => {
    const b = k.panel(3.4, 2.2, [P.blue, P.purple, P.teal][i], code(i));
    b.position.set(-1.2 + i * 0.55, 2.55 - i * 0.4, -0.8 + i * 0.7);
    return b;
  });
  const front = layers[2];
  const hi = createBoard({ lines: [], size: 1, fixed: [2.9, 0.2], bg: P.green, bgOpacity: 0.85, radius: 0.08 });
  hi.position.set(front.position.x, front.position.y + 2.2 * (0.5 - 5.2 / 10), front.position.z + 0.02);
  const src = k.label('FULL SOURCE CODE', P.teal, 0.42);
  src.position.set(-1.6, 4.4, 0.5);
  const ask = createBoard({ lines: [{ text: 'ASK AI TO CHANGE IT', color: P.bgBottom, size: 1, weight: 900 }], size: 0.4, bg: P.green, radius: 1.2, pad: [0.7, 0.35] });
  ask.position.set(1.6, 3.9, 0.9);
  const model = createBoard({ lines: [{ text: 'YOUR MODEL, YOUR CHOICE', color: P.pink, size: 1, weight: 800 }], size: 0.3, border: P.pink, borderWidth: 0.12, radius: 1.2, pad: [0.6, 0.35], bg: P.screen, bgOpacity: 0.85 });
  model.position.set(3.65, 3.1, 0.6);
  const PATH = [[3.45, 0.7, 0.4], [2.4, 1.0, 0.9], [1.6, 1.6, 1.2], [front.position.x + 1.1, hi.position.y, front.position.z + 0.1]];
  const tube = createTube(PATH, 0.05);
  const flow = createFlow([PATH], { count: 5, period: 0.9, r: 0.07, color: P.green });
  scene.add(...layers, hi, src, ask, model, tube, flow.group);
  return {
    update(t) {
      layers.forEach((b, i) => setScale(b, show(t, k.c2.start + i * 0.25, k.tE - 0.15, 0.45, 0.3)));
      setScale(src, show(t, k.c2.start + 0.3, k.tAsk - 0.1));
      setScale(tube, show(t, k.tAsk - 0.2, k.tE - 0.15));
      flow.update(t, k.tAsk, k.tE - 0.2);
      setScale(hi, Math.min(pop(t, k.tAsk + 0.8, 0.4), show(t, k.tAsk + 0.8, k.tE - 0.15)));
      setScale(ask, show(t, k.tAsk, k.tE - 0.15));
      setScale(model, show(t, k.tModel, k.tE - 0.15));
    }
  };
}
