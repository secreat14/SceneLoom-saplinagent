// 镜头 pain-2（p3）：ALMOST. 砸下、画面裂开；第 4 拍静音，全黑只剩光标闪。
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'pain-2', lines: ['p3'], beat: [4, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function cracks(t, t0) {
    const s = t - t0; if (s < 0) return;
    const p = eOut(prog(t, t0, t0 + 0.12));
    ctx.save(); ctx.strokeStyle = withA(C.ink, 0.55); ctx.lineWidth = 2.5 * U;
    for (let i = 0; i < 11; i++) {
      let a = hash(i * 4.1) * Math.PI * 2, x = W / 2, y = H / 2; const L = Math.hypot(W, H) * 0.55 * p;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 1; k <= 6; k++) { a += (hash(i * 13 + k) - 0.5) * 0.7; x += Math.cos(a) * L / 6; y += Math.sin(a) * L / 6; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.restore();
  }
  function draw(t) {        // ALMOST.
    if (t >= b(4, 4)) {       // 静音拍：全黑，只有光标闪
      ctx.fillStyle = C.black; ctx.fillRect(0, 0, W, H);
      if (Math.floor((t - b(4, 4)) / 0.12) % 2 === 0) { ctx.fillStyle = C.green; ctx.fillRect(W / 2 - 16 * U, H / 2 - 30 * U, 32 * U, 60 * U); }
      return;
    }
    background(t, C.red);
    cracks(t, b(4, 1));
    slam('ALMOST.', W / 2, H / 2 - 20 * U, P ? 300 * U : 360 * U, C.ink, t, b(4, 1), { from: 2.4, glow: withA(C.red, 0.6) });
    sub('就差一点。', W / 2, H / 2 + (P ? 150 : 190) * U, t, b(4, 1) + 0.1, { size: 50 * U });
  }

  return { update: draw };
}
