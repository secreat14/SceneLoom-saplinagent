// 镜头 promise-1（c1–c2）：品牌：发芽图标 + SAPLING / STORE 冲进来，再上移让出 GOOD APPS, BUILT BY YOU.
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'promise-1', lines: ['c1', 'c2'], beat: [5, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function draw(t) {        // 品牌
    background(t);
    speedLines(t, b(5, 1), C.green);
    const up = eOut(prog(t, b(6, 1), b(6, 1) + 0.3));
    const size = lerp(P ? 230 : 210, P ? 190 : 150, up) * U;
    const cy = lerp(H / 2 - 20 * U, H * (P ? 0.36 : 0.36), up);
    logo(W / 2, cy, size, t, b(5, 1));
    slam('GOOD APPS, BUILT BY YOU.', W / 2, H * (P ? 0.66 : 0.74), P ? 92 * U : 110 * U, C.ink, t, b(6, 1));
    sub('好应用，自己开发', W / 2, H * (P ? 0.66 : 0.74) + (P ? 90 : 95) * U, t, b(6, 1) + 0.08, { size: 48 * U });
  }

  return { update: draw };
}
