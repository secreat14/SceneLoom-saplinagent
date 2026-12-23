// 镜头 demo-1（e1–e2）：衔接：SHOW ME. 上移缩小，Concert 应用卡片弹出（Mac 视频特效与多屏演出工作台，50 积分）。
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'demo-1', lines: ['e1', 'e2'], beat: [9, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function concertCard(cx, cy, w, t, t0) {
    const p = eBack(prog(t, t0, t0 + 0.3));
    if (t < t0) return;
    const h = w * (P ? 0.62 : 0.42);
    ctx.save(); ctx.translate(cx, cy); ctx.scale(lerp(0.6, 1, p), lerp(0.6, 1, p)); ctx.globalAlpha = clamp(prog(t, t0, t0 + 0.12));
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, C.blue); g.addColorStop(1, C.violet);
    ctx.fillStyle = withA(C.stage, 0.92); rr(ctx, -w / 2, -h / 2, w, h, 26 * U); ctx.fill();
    ctx.strokeStyle = g; ctx.lineWidth = 5 * U; rr(ctx, -w / 2, -h / 2, w, h, 26 * U); ctx.stroke();
    textAt(ctx, 'CONCERT', 0, -h * 0.17, 170 * U, C.ink, { maxW: w * 0.8 });
    textAt(ctx, 'VIDEO EFFECTS & MULTI-SCREEN STAGE · macOS', 0, h * 0.12, 42 * U, C.lilac, { maxW: w * 0.86, weight: 700 });
    textAt(ctx, 'Mac 上的视频特效与多屏演出工作台', 0, h * 0.27, 36 * U, C.dim, { fam: CN, weight: 500, maxW: w * 0.86 });
    const pw = 260 * U, ph = 56 * U;
    ctx.fillStyle = C.violet; rr(ctx, -pw / 2, h * 0.36, pw, ph, ph / 2); ctx.fill();
    textAt(ctx, '50 POINTS · 50 积分', 0, h * 0.36 + ph / 2, 30 * U, C.white, { fam: CN, weight: 700, maxW: pw * 0.9 });
    ctx.restore();
  }
  function draw(t) {        // 衔接：SHOW ME. → Concert
    background(t, C.violet);
    // 上冲光线
    const r = prog(t, b(9, 1.5), b(10, 1));
    ctx.save(); ctx.strokeStyle = C.violet; ctx.lineWidth = 3 * U;
    for (let i = 0; i < 30; i++) {
      const x = hash(i * 3.7) * W, len = (60 + 300 * r) * U, y = H - ((t * (600 + 2600 * r * r) * U + hash(i) * H) % (H + len));
      ctx.globalAlpha = 0.15 + 0.5 * r; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + len); ctx.stroke();
    }
    ctx.restore();
    const move = eOut(prog(t, b(9, 3), b(9, 3) + 0.25));
    const sy = lerp(H / 2 - 30 * U, H * (P ? 0.2 : 0.17), move), ss = lerp(1, 0.5, move);
    ctx.save(); ctx.translate(W / 2, sy); ctx.scale(ss, ss); ctx.translate(-W / 2, -sy);
    slam('SHOW ME.', W / 2, sy, P ? 260 * U : 280 * U, C.ink, t, b(9, 1));
    ctx.restore();
    sub('拿一个真实应用试试', W / 2, sy + lerp(140, 75, move) * U, t, b(9, 1) + 0.08, { size: 50 * U });
    concertCard(W / 2, H * (P ? 0.56 : 0.6), Math.min(W * 0.86, 1100 * U), t, b(9, 3));
  }

  return { update: draw };
}
