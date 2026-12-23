// 镜头 promise-2（c3–c6）：承诺：每两拍硬切一句 NOT QUITE RIGHT? → ASK AI（绿底）→ TO CHANGE IT. → YOUR MODEL.
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'promise-2', lines: ['c3', 'c4', 'c5', 'c6'], beat: [7, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function draw(t) {        // 承诺：每两拍一句
    const items = [
      [b(7, 1), 'NOT QUITE RIGHT?', '用着不顺手？', C.bg, C.ink],
      [b(7, 3), 'ASK AI', '让 AI', C.green, C.bg],
      [b(8, 1), 'TO CHANGE IT.', '帮你改', C.bg, C.green],
      [b(8, 3), 'YOUR MODEL.', '模型由你选', C.bg, C.ink]
    ];
    let cur = items[0]; for (const it of items) if (t >= it[0]) cur = it;
    if (cur[3] === C.bg) background(t); else { ctx.fillStyle = cur[3]; ctx.fillRect(0, 0, W, H); }
    // 斜向光带
    ctx.save(); ctx.globalAlpha = 0.08; ctx.fillStyle = cur[3] === C.bg ? C.green : C.black;
    const off_ = ((t - cur[0]) * 900 * U) % (W * 0.6);
    for (let i = -2; i < 4; i++) { ctx.beginPath(); const x = i * W * 0.6 + off_; ctx.moveTo(x, 0); ctx.lineTo(x + 160 * U, 0); ctx.lineTo(x - 240 * U, H); ctx.lineTo(x - 400 * U, H); ctx.fill(); }
    ctx.restore();
    const big = P ? 230 * U : 260 * U;
    slam(cur[1], W / 2, H / 2 - 30 * U, big, cur[4], t, cur[0], { from: 1.6 });
    sub(cur[2], W / 2, H / 2 + (P ? 120 : 140) * U, t, cur[0] + 0.05, { size: 56 * U, color: cur[3] === C.bg ? C.dim : withA(C.black, 0.7) });
  }

  return { update: draw };
}
