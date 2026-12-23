// 镜头 trust-1（m1–m3）：信任：挂锁合上，REVIEWED. LOCKED.，下面一句“下载的就是审核过的那一版”。
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'trust-1', lines: ['m1', 'm2', 'm3'], beat: [17, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function padlock(cx, cy, s, closed) {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
    ctx.strokeStyle = C.green; ctx.lineWidth = 22; ctx.lineCap = 'round';
    const lift = (1 - closed) * 46;
    ctx.beginPath(); ctx.moveTo(-50, -20 - lift); ctx.lineTo(-50, -70 - lift); ctx.arc(0, -70 - lift, 50, Math.PI, 0); ctx.lineTo(50, -20 - lift * (closed < 1 ? 0.2 : 1)); ctx.stroke();
    ctx.fillStyle = C.green; rr(ctx, -90, -30, 180, 140, 22); ctx.fill();
    ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(0, 26, 16, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-7, 30, 14, 40);
    ctx.restore();
  }
  function draw(t) {        // 信任
    background(t);
    const closed = eIn(prog(t, b(17, 3) - 0.1, b(17, 3)));
    const pop = eBack(prog(t, b(17, 1), b(17, 1) + 0.25));
    const ly = H * (P ? 0.3 : 0.27);
    padlock(W / 2, ly, pop * (P ? 1.3 : 1.15) * U, closed);
    if (t >= b(17, 3)) speedLines(t, b(17, 3), C.green);
    const wy = H * (P ? 0.5 : 0.56), fs = P ? 170 * U : 190 * U;
    if (P) {
      slam('REVIEWED.', W / 2, wy, fs, C.ink, t, b(17, 1));
      slam('LOCKED.', W / 2, wy + fs * 0.95, fs, C.green, t, b(17, 3), { glow: withA(C.green, 0.45) });
    } else {
      // 两个词按实际宽度并排居中
      const s1 = fit('REVIEWED.  LOCKED.', fs, 900, EN, W * 0.86);
      ctx.font = font(s1, 900, EN); ctx.letterSpacing = '0px';
      const w1 = ctx.measureText('REVIEWED.').width, w2 = ctx.measureText('LOCKED.').width, gap = s1 * 0.3;
      const x0 = W / 2 - (w1 + gap + w2) / 2;
      slam('REVIEWED.', x0 + w1 / 2, wy, s1, C.ink, t, b(17, 1));
      slam('LOCKED.', x0 + w1 + gap + w2 / 2, wy, s1, C.green, t, b(17, 3), { glow: withA(C.green, 0.45) });
    }
    const ty = P ? wy + fs * 1.9 : wy + 150 * U;
    sub('What you download is exactly the version we reviewed.', W / 2, ty, t, b(18, 1), { size: 40 * U, color: C.ink });
    sub('Listed apps can\'t be swapped.', W / 2, ty + 56 * U, t, b(18, 1) + 0.1, { size: 40 * U, color: C.ink });
    sub('你下载的，就是审核过的那一版；上架后不会被换掉', W / 2, ty + 120 * U, t, b(18, 1) + 0.2, { size: 40 * U });
  }

  return { update: draw };
}
