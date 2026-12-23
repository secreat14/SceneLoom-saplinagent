// 镜头 summary-1（s1–s3）：不顺手？让 AI 帮你改；GitHub 登录送 100 积分；找一个顺手的，或者自己做一个。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill, createBubble } from '../../../assets/index.js';

export const shot = { id: 'summary-1', lines: ['s1', 's2', 's3'] };

export function build({ scene, k }) {
  const P = PALETTE;
  const main = createBubble([{ text: 'Not quite right?', size: 0.8, color: P.ink }, { text: 'Ask AI to change it.', size: 1, color: P.teal }], { size: 0.42 });
  const pts = createPill('Sign in with GitHub · 100 free points', P.orange, 0.3);
  const fit = createPill('Find an app that fits, or build your own', P.purple, 0.28);
  main.position.set(0, 4.2, 1.0);
  pts.position.set(0, 4.15, 1.0);
  fit.position.set(0, 4.15, 1.0);
  scene.add(main, pts, fit);
  return {
    update(t) {
      setScale(main, show(t, k.s1.start, k.s2.start - 0.05));
      setScale(pts, show(t, k.s2.start, k.s3.start - 0.05));
      setScale(fit, show(t, k.s3.start, k.END + 1));
    }
  };
}
