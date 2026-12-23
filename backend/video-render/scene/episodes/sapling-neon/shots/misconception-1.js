// 镜头 misconception-1（m1–m2）：审核看结构和内容；发布记录面板被锁环扣住——你下载的就是审核过的那一版，上架后不会被换掉。
import { show } from '../../../engine/anim.js';
import { setScale, createBoard } from '../../../engine/build.js';
import { PALETTE, FONT } from '../../../style/tokens.js';

export const shot = { id: 'misconception-1', lines: ['m1', 'm2'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const ROWS = [['App', 'Concert 0.0.1'], ['Commit', 'b7da85d…'], ['Files', 'locked'], ['Status', 'Approved']];
  const rec = k.panel(4.2, 2.6, P.teal, (c) => {
    const W = c.canvas.width, H = c.canvas.height;
    c.textBaseline = 'middle';
    c.font = `900 ${Math.round(H * 0.11)}px ${FONT.family}`; c.fillStyle = P.teal; c.textAlign = 'left';
    c.fillText('RELEASE RECORD', W * 0.07, H * 0.16);
    ROWS.forEach(([a, b], i) => {
      const y = H * (0.36 + i * 0.16);
      c.font = `600 ${Math.round(H * 0.085)}px ${FONT.family}`; c.fillStyle = P.shellShade; c.textAlign = 'left'; c.fillText(a, W * 0.07, y);
      c.font = `800 ${Math.round(H * 0.09)}px ${FONT.family}`; c.fillStyle = i === 3 ? P.green : P.white; c.textAlign = 'right'; c.fillText(b, W * 0.93, y);
      c.globalAlpha = 0.3; c.fillStyle = P.teal; c.fillRect(W * 0.07, y + H * 0.065, W * 0.86, 2); c.globalAlpha = 1;
    });
  });
  rec.position.set(0, 2.2, 0.4);
  const ring = createBoard({
    lines: [], size: 1, fixed: [4.0, 4.0], custom: (c) => {
      const W = c.canvas.width, r = W * 0.46;
      c.strokeStyle = P.teal; c.lineWidth = W * 0.012; c.globalAlpha = 0.9;
      for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(W / 2, W / 2, r, (i / 12) * 6.283 + 0.05, ((i + 0.7) / 12) * 6.283); c.stroke(); }
      c.globalAlpha = 1;
    }
  });
  ring.position.set(0, 2.2, 0.2);
  const st = k.label('✓ STRUCTURE', P.green, 0.36);
  const ct = k.label('✓ CONTENT', P.green, 0.36);
  st.position.set(-3.5, 2.75, 0.8);
  ct.position.set(-3.5, 2.05, 0.8);
  const swap = createBoard({ lines: [{ text: "CAN'T BE SWAPPED", color: P.bgBottom, size: 1, weight: 900 }], size: 0.26, bg: P.teal, radius: 1.2, pad: [0.7, 0.35] });
  swap.position.set(3.3, 2.4, 0.9);
  scene.add(ring, rec, st, ct, swap);
  return {
    update(t) {
      setScale(rec, show(t, k.m1.start, k.m3.start - 0.15, 0.45, 0.3));
      setScale(st, show(t, k.tStruct, k.m3.start - 0.15));
      setScale(ct, show(t, k.tContent, k.m3.start - 0.15));
      setScale(ring, show(t, k.m2.start, k.m3.start - 0.15, 0.5, 0.3));
      ring.rotation.z = t * 0.6;
      setScale(swap, show(t, k.tSwap, k.m3.start - 0.15));
    }
  };
}
