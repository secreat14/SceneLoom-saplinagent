// 镜头 question-1（q1–q2）：应用线框悬浮在网格空间里，第四块是闪红光的缺口；“Almost.” 时画面抖动一下并打出大字。
import { show, span } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';

export const shot = { id: 'question-1', lines: ['q1', 'q2'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const frame = k.panel(4.4, 2.8, P.teal);
  frame.position.set(0, 1.95, 0.2);
  const cols = [P.teal, P.blue, P.purple];
  const tiles = [0, 1, 2, 3].map((i) => {
    const b = i < 3
      ? createBoard({ lines: [{ text: ['Notes', 'Export', 'Sync'][i], color: P.white, size: 1, weight: 800 }], size: 0.3, fixed: [1.8, 0.9], bg: cols[i], bgOpacity: 0.35, border: cols[i], borderWidth: 0.12, radius: 0.4 })
      : createBoard({ lines: [{ text: '?', color: P.red, size: 1.6, weight: 900 }], size: 0.3, fixed: [1.8, 0.9], border: P.red, borderWidth: 0.14, radius: 0.4 });
    b.position.set(-1.0 + (i % 2) * 2.0, 2.35 - Math.floor(i / 2) * 1.05, 0.3);
    return b;
  });
  const almost = createBoard({ lines: [{ text: 'ALMOST.', color: P.pink, size: 1, weight: 900 }], size: 0.95, pad: [0.1, 0.1] });
  almost.position.set(0, 4.0, 0.8);
  scene.add(frame, ...tiles, almost);
  const all = [frame, ...tiles];
  const base = all.map((o) => o.position.x);
  return {
    update(t) {
      const on = show(t, k.tQ + 0.05, k.tC - 0.15, 0.5, 0.3);
      all.forEach((o) => setScale(o, on));
      setScale(tiles[3], on * (1 + 0.06 * Math.sin(t * 9)));
      // “Almost.” 时的抖动：时间的确定函数
      const g = span(t, k.q2.start, k.q2.start + 0.45, 0.02, 0.1);
      all.forEach((o, i) => { o.position.x = base[i] + g * 0.12 * Math.sin(t * 83 + i); });
      setScale(almost, show(t, k.q2.start, k.tC - 0.15, 0.25, 0.3));
    }
  };
}
