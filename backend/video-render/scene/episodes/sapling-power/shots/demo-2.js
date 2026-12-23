// 镜头 demo-2（e3–e4）：安装：ONE COMMAND. 终端打出安装命令、下载；EVERY FILE CHECKED. 文件每半拍打一个勾，✓ installed。
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'demo-2', lines: ['e3', 'e4'], beat: [10, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function draw(t) {        // 安装
    background(t);
    const topY = H * (P ? 0.16 : 0.14);
    const second = t >= b(11, 1);
    if (!second) {
      slam('ONE COMMAND.', W / 2, topY, P ? 170 * U : 180 * U, C.ink, t, b(10, 1));
      sub('一条命令装好', W / 2, topY + (P ? 100 : 105) * U, t, b(10, 1) + 0.08, { size: 46 * U });
    } else {
      slam('EVERY FILE CHECKED.', W / 2, topY, P ? 150 * U : 180 * U, C.green, t, b(11, 1), { glow: withA(C.green, 0.35) });
      sub('每个文件都检查', W / 2, topY + (P ? 95 : 105) * U, t, b(11, 1) + 0.08, { size: 46 * U });
    }
    speedLines(t, b(10, 1), C.green);
    const pw = Math.min(W * 0.9, 1300 * U), ph = P ? H * 0.58 : H * 0.6;
    const px = W / 2 - pw / 2, py = P ? H * 0.32 : H * 0.3;
    const rise = eOut(prog(t, b(10, 1), b(10, 1) + 0.3));
    ctx.save(); ctx.translate(0, (1 - rise) * 120 * U); ctx.globalAlpha = rise;
    panel(px, py, pw, ph, 'terminal', C.line);
    const cmd = '$ node sapling-store.mjs install concert --version 0.0.1';
    const fs = fit(cmd, 34 * U, 500, MONO, pw - 70 * U);
    const n = Math.floor(cmd.length * prog(t, b(10, 1) + 0.1, b(10, 3)));
    let y = py + 90 * U; const lh = fs * 1.7;
    textAt(ctx, cmd.slice(0, n) + (n < cmd.length && Math.floor(t * 8) % 2 ? '▌' : ''), px + 36 * U, y, fs, C.ink, { fam: MONO, weight: 500, align: 'left', noFit: true });
    y += lh;
    if (t >= b(10, 3)) {
      const pr = prog(t, b(10, 3), b(11, 1));
      textAt(ctx, '↓ downloading concert 0.0.1', px + 36 * U, y, fs, C.dim, { fam: MONO, weight: 500, align: 'left', noFit: true });
      y += lh * 0.8;
      const bw = pw - 72 * U;
      ctx.fillStyle = withA(C.white, 0.08); ctx.fillRect(px + 36 * U, y, bw, 14 * U);
      ctx.fillStyle = C.green; ctx.fillRect(px + 36 * U, y, bw * pr, 14 * U);
      y += lh * 0.9;
    }
    // 文件逐个打勾：每半拍一行
    const rows = [];
    for (let k = 0; k < 16; k++) { const tk = b(11, 1) + k * B / 2; if (t >= tk) rows.push([k, tk]); }
    const maxRows = Math.max(1, Math.floor((py + ph - 30 * U - y) / lh));
    rows.slice(-maxRows).forEach(([k, tk]) => {
      const fresh = clamp(1 - (t - tk) / 0.25);
      const last = k === 15;
      const label = last ? '✓ installed · concert 0.0.1' : `✓ file ${String(k + 1).padStart(2, '0')}/15   checked`;
      ctx.save();
      if (fresh > 0) { ctx.fillStyle = withA(C.green, 0.18 * fresh); ctx.fillRect(px + 20 * U, y - lh / 2, pw - 40 * U, lh); }
      textAt(ctx, label, px + 36 * U, y, fs, last ? C.green : (fresh > 0 ? C.ink : C.gray), { fam: MONO, weight: last ? 700 : 500, align: 'left', noFit: true });
      ctx.restore();
      y += lh;
    });
    ctx.restore();
    cornerLabel(t, b(10, 1), b(17, 1));
  }
  // Concert 窗口（示意）：舞台 + 工具栏 + 可选的对话面板

  return { update: draw };
}
