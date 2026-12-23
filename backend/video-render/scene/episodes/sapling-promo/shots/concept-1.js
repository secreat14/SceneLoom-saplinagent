// 镜头 concept-1（c1–c3）：好应用，自己开发；完整源码；让 AI 帮你改，模型自己选。
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { PALETTE } from '../../../style/tokens.js';
import { createPill, createBubble } from '../../../assets/index.js';

export const shot = { id: 'concept-1', lines: ['c1', 'c2', 'c3'] };

export function build({ scene, k, L }) {
  const P = PALETTE;
  const idea = createPill('Good apps, built by you', P.teal, 0.36);
  const src = createPill('Full source code', P.blue, 0.32);
  const ai = createBubble([{ text: 'Ask AI to change it', size: 1 }], { size: 0.36, icon: { name: 'brain', size: 1.1 }, tail: { side: 'right', at: 0.3 } });
  const model = createPill('Your model, your choice', P.purple, 0.3);
  idea.position.set(0, 4.05, 1.0);
  src.position.set(-1.6, 4.15, 1.0);
  ai.position.set(2.0, 3.6, 1.5);
  model.position.set(-2.7, 3.2, 1.5);
  scene.add(idea, src, ai, model);
  const c1 = L('c1');
  return {
    update(t) {
      setScale(idea, show(t, c1.start + 0.2, k.c2.start - 0.05));
      setScale(src, show(t, k.tSource, k.tE - 0.1));
      setScale(ai, show(t, k.tAskAI, k.tE - 0.1));
      setScale(model, show(t, k.tModel, k.tE - 0.1));
    }
  };
}
