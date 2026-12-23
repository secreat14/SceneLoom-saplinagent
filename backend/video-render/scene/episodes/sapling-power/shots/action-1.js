// 镜头 action-1（s1–s3）：结尾：100 FREE POINTS（GitHub 登录），然后图标 + 标语，最后 clawtask.xin。
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'action-1', lines: ['s1', 's2', 's3'], beat: [19, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function draw(t) {        // 行动号召
    background(t);
    if (t < b(20, 1)) {
      speedLines(t, b(19, 1), C.green);
      const n = Math.round(100 * eOut(prog(t, b(19, 1), b(19, 1) + 0.35)));
      const y = H / 2 - (P ? 120 : 90) * U;
      slam(String(n), W / 2, y, P ? 400 * U : 420 * U, C.green, t, b(19, 1), { glow: withA(C.green, 0.5) });
      slam('FREE POINTS', W / 2, y + (P ? 260 : 250) * U, P ? 150 * U : 140 * U, C.ink, t, b(19, 2));
      sub('Sign in with GitHub  ·  用 GitHub 登录送 100 积分', W / 2, y + (P ? 380 : 350) * U, t, b(19, 3), { size: 44 * U, color: C.ink });
      return;
    }
    const zoom = 1 + 0.04 * prog(t, b(21, 1), END);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H / 2);
    if (t >= b(21, 1)) speedLines(t, b(21, 1), C.green);
    const size = P ? 200 * U : 170 * U;
    const cy = H * (P ? 0.4 : 0.36);
    logo(W / 2, cy, size, t, b(20, 1), { from: 1.5 });
    const ly = cy + size * 0.92 + (P ? 180 : 150) * U;
    sub('NOT QUITE RIGHT? ASK AI TO CHANGE IT.', W / 2, ly, t, b(20, 1) + 0.15, { size: P ? 50 * U : 54 * U, color: C.ink });
    sub('用着不顺手？让 AI 帮你改', W / 2, ly + 64 * U, t, b(20, 1) + 0.25, { size: 42 * U });
    if (t >= b(21, 1)) {
      const p = eBack(prog(t, b(21, 1), b(21, 1) + 0.3));
      const pw = 560 * U, ph = 104 * U, py = ly + (P ? 190 : 175) * U;
      ctx.save(); ctx.translate(W / 2, py); ctx.scale(p, p);
      ctx.shadowColor = C.green; ctx.shadowBlur = 50 * U;
      ctx.fillStyle = C.green; rr(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2); ctx.fill();
      ctx.shadowBlur = 0;
      textAt(ctx, 'clawtask.xin', 0, 2 * U, 64 * U, C.onGreen, { weight: 900, noFit: true });
      ctx.restore();
    }
    ctx.restore();
  }

  return { update: draw };
}
