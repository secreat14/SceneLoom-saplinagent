// 镜头 explain-1（p1–p2）：光在水面拐弯；眼睛沿直线往回看，才会觉得筷子断了。
import { PALETTE } from '../../../style/tokens.js';
import { createDot } from '../../../assets/index.js';

export const shot = { id: 'explain-1', lines: ['p1', 'p2'] };

export function build({ scene, k }) {
  const [cx, , cz] = k.cupAt;
  const sy = k.surfaceY;
  const ray = createDot(
    [[cx - 0.08, sy - 0.5, cz + 0.16], [cx + 0.16, sy, cz + 0.16], [cx + 1.15, sy + 0.85, cz + 0.2]],
    { r: 0.08, color: PALETTE.yellow }
  );
  const back = createDot(
    [[cx + 1.15, sy + 0.85, cz + 0.2], [cx + 0.16, sy, cz + 0.16], [cx + 0.55, sy - 0.55, cz + 0.16]],
    { r: 0.07, color: PALETTE.pink }
  );
  scene.add(ray.mesh, back.mesh);
  return {
    update(t) {
      ray.update(t, k.tDir, k.tBack);
      back.update(t, k.tBack, k.tC);
    }
  };
}
