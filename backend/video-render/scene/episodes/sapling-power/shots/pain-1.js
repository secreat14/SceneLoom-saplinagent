// 镜头 pain-1（p1–p2）：痛点：出故障的应用线框随心跳闪，EVERY APP / IS ALMOST / RIGHT. 逐行砸下。
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'pain-1', lines: ['p1', 'p2'], beat: [1, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function draw(t) {        // 痛点：EVERY APP IS ALMOST RIGHT.
    background(t, C.red);
    const ww = Math.min(W * 0.78, 1150 * U), wh = ww * 0.62;
    octx.clearRect(0, 0, W, H);
    const heart = kickEnv(t);
    const dimmed = t >= b(2, 1) ? 0.22 : 1;
    appWindow(octx, W / 2, H / 2, ww, wh, t, (0.35 + 0.65 * heart) * dimmed);
    const gl = (hash(Math.floor(t * 12)) > 0.72 ? 1 : 0) + heart * 0.6;
    glitchBlit(t, gl);
    const fs = P ? 190 * U : 200 * U, lh = fs * 0.95, y0 = H / 2 - lh - (P ? 40 * U : 30 * U);
    slam('EVERY APP', W / 2, y0, fs, C.ink, t, b(2, 1));
    slam('IS ALMOST', W / 2, y0 + lh, fs, C.ink, t, b(2, 3));
    slam('RIGHT.', W / 2, y0 + lh * 2, fs, C.red, t, b(3, 1));
    sub('你下载的每个应用，都差一点', W / 2, y0 + lh * 2 + fs * 0.75, t, b(3, 1), { size: 46 * U });
  }

  return { update: draw };
}
