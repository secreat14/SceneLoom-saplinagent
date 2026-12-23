// 镜头 demo-3（e5–e8）：加功能：Concert 窗口 NO GIF EXPORT.；对 AI 说要导出 GIF，代码流入；重拍弹出 EXPORT GIF + NEW FEATURE.；点击后 effect.gif 飞出，DONE.
// 时间点用鼓点表 b(小节, 拍)，与配乐的重拍对齐；beat 是这个镜头开始的小节和拍（外壳据此核对时间线）。
export const shot = { id: 'demo-3', lines: ['e5', 'e6', 'e7', 'e8'], beat: [13, 1] };

export function build({ k }) {
  const { ctx, octx, W, H, P, U, B, END, C, EN, CN, MONO, withA, b, clamp, lerp, prog, eOut, eIn, eBack, hash, kickEnv,
    font, fit, textAt, slam, sub, rr, background, speedLines, cornerLabel, appWindow, glitchBlit, sprout, stageFx, logo, panel } = k;

  function draw(t) {
    const drop = t >= b(15, 1);
    background(t, drop ? C.violet : C.blue);
    if (drop) speedLines(t, b(15, 1), C.violet);
    const topY = H * (P ? 0.13 : 0.12);
    // 顶部大字
    if (t < b(14, 1)) {
      slam('NO GIF EXPORT.', W / 2, topY, P ? 170 * U : 170 * U, C.ink, t, b(13, 1));
      sub('Concert 原本不能导出 GIF', W / 2, topY + 95 * U, t, b(13, 1) + 0.08, { size: 44 * U });
    } else if (t < b(15, 1)) {
      ctx.save(); ctx.globalAlpha = clamp(prog(t, b(14, 1), b(14, 1) + 0.2));
      textAt(ctx, 'TELL AI WHAT YOU NEED', W / 2, topY, 90 * U, C.dim);
      ctx.restore();
      sub('告诉 AI 你要什么', W / 2, topY + 70 * U, t, b(14, 1) + 0.1, { size: 40 * U });
    } else if (t < b(16, 3)) {
      slam('NEW FEATURE.', W / 2, topY, P ? 180 * U : 190 * U, C.ink, t, b(15, 1), { glow: withA(C.violet, 0.8), from: 2.2 });
      sub('新功能，加上了', W / 2, topY + 100 * U, t, b(15, 1) + 0.08, { size: 46 * U, color: C.lilac });
    } else {
      slam('DONE.', W / 2, topY, P ? 220 * U : 220 * U, C.green, t, b(16, 3), { glow: withA(C.green, 0.5) });
      sub('导出 GIF，搞定', W / 2, topY + 110 * U, t, b(16, 3) + 0.08, { size: 46 * U });
    }
    // 版面
    const chatIn = eOut(prog(t, b(14, 1), b(14, 1) + 0.3));
    let ax, ay, aw, ah, cx_, cy_, cw_, ch_;
    if (P) {
      aw = W * 0.9; ax = W * 0.05; ay = H * 0.25; ah = H * 0.36;
      cw_ = W * 0.9; cx_ = W * 0.05; cy_ = ay + ah + 24 * U; ch_ = H * 0.33;
    } else {
      const full = Math.min(W * 0.9, 1640 * U);
      const appW = lerp(full, full * 0.6, chatIn);
      ax = W / 2 - full / 2; ay = H * 0.25; aw = appW; ah = H * 0.68;
      cx_ = ax + appW + 24 * U; cy_ = ay; cw_ = full - appW - 24 * U; ch_ = ah;
    }
    // Concert 窗口
    panel(ax, ay, aw, ah, 'Concert', withA(C.violet, 0.55));
    const tbH = 86 * U;
    stageFx(ctx, ax + 18 * U, ay + 60 * U, aw - 36 * U, ah - 60 * U - tbH - 18 * U, t, drop ? 1.6 : 1);
    // 工具栏
    const ty = ay + ah - tbH / 2 - 10 * U;
    const btns = ['▶  PLAY', 'STAGE', 'EFFECTS'];
    let bx = ax + 24 * U;
    ctx.save();
    btns.forEach((s) => {
      ctx.font = font(26 * U, 700, EN); const w = ctx.measureText(s).width + 44 * U;
      ctx.fillStyle = withA(C.white, 0.08); rr(ctx, bx, ty - 26 * U, w, 52 * U, 10 * U); ctx.fill();
      textAt(ctx, s, bx + w / 2, ty, 26 * U, C.gray, { weight: 700, noFit: true });
      bx += w + 14 * U;
    });
    // GIF 槽位
    const gw = 250 * U, gx = bx, gy = ty - 26 * U, gh = 52 * U;
    if (!drop) {
      ctx.setLineDash([10 * U, 8 * U]); ctx.strokeStyle = C.red; ctx.lineWidth = 3 * U;
      ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(t * 6)); rr(ctx, gx, gy, gw, gh, 10 * U); ctx.stroke(); ctx.setLineDash([]);
      textAt(ctx, 'GIF  ✕', gx + gw / 2, ty, 26 * U, C.red, { weight: 800, noFit: true });
    } else {
      const pop = eBack(prog(t, b(15, 1), b(15, 1) + 0.28));
      const press = t >= b(16, 1) && t < b(16, 1) + 0.12 ? 0.9 : 1;
      ctx.globalAlpha = 1;
      ctx.translate(gx + gw / 2, ty); ctx.scale(pop * press, pop * press);
      ctx.shadowColor = C.violet; ctx.shadowBlur = (30 + 30 * kickEnv(t)) * U;
      const g = ctx.createLinearGradient(-gw / 2, 0, gw / 2, 0); g.addColorStop(0, C.blue); g.addColorStop(1, C.violet);
      ctx.fillStyle = g; rr(ctx, -gw / 2, -gh / 2, gw, gh, 10 * U); ctx.fill();
      ctx.shadowBlur = 0;
      textAt(ctx, 'EXPORT GIF', 0, 0, 28 * U, C.white, { weight: 900, noFit: true });
      // 点击波纹
      if (t >= b(16, 1)) {
        const rp = prog(t, b(16, 1), b(16, 1) + 0.45);
        ctx.strokeStyle = withA(C.lilac, 1 - rp); ctx.lineWidth = 4 * U;
        ctx.beginPath(); ctx.arc(0, 0, gw * (0.4 + rp * 0.9), 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.restore();
    // 光标
    if (drop) {
      const mv = eOut(prog(t, b(15, 3), b(16, 1)));
      const sx = ax + aw * 0.6, sy = ay + ah * 0.4, tx = gx + gw * 0.6, tyy = ty + 6 * U;
      const mx = lerp(sx, tx, mv), my = lerp(sy, tyy, mv);
      if (t >= b(15, 2.5)) {
        ctx.save(); ctx.translate(mx, my); ctx.scale(1.6 * U, 1.6 * U);
        ctx.fillStyle = C.white; ctx.strokeStyle = C.black; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 26); ctx.lineTo(7, 20); ctx.lineTo(12, 31); ctx.lineTo(16, 29); ctx.lineTo(11, 18); ctx.lineTo(19, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
    // 对话面板
    if (t >= b(14, 1)) {
      ctx.save();
      if (P) ctx.translate(0, (1 - chatIn) * 200 * U); else ctx.translate((1 - chatIn) * 300 * U, 0);
      ctx.globalAlpha = chatIn;
      panel(cx_, cy_, cw_, ch_, 'AI', C.line);
      const pad_ = 26 * U;
      const prompt = 'Add a button that exports the effect as a GIF.';
      const n = Math.floor(prompt.length * prog(t, b(14, 1) + 0.08, b(14, 2.5)));
      // 用户气泡（自动换行）
      const fs = 30 * U; ctx.font = font(fs, 700, '"Avenir Next", sans-serif');
      const words = prompt.slice(0, n).split(' '); const lines = []; let cur = '';
      const maxW = cw_ - pad_ * 2 - 40 * U;
      words.forEach((w) => { const tst = cur ? cur + ' ' + w : w; if (ctx.measureText(tst).width > maxW) { lines.push(cur); cur = w; } else cur = tst; });
      lines.push(cur);
      const bh = lines.length * fs * 1.3 + 30 * U;
      const bxx = cx_ + pad_, byy = cy_ + 66 * U;
      ctx.fillStyle = C.green; rr(ctx, bxx, byy, cw_ - pad_ * 2, bh, 16 * U); ctx.fill();
      lines.forEach((l, i) => textAt(ctx, l, bxx + 20 * U, byy + 15 * U + fs * 0.65 + i * fs * 1.3, fs, C.onGreen, { fam: '"Avenir Next", sans-serif', weight: 700, align: 'left', noFit: true }));
      let y = byy + bh + 14 * U;
      sub('加一个按钮，把特效导出成 GIF', bxx + (cw_ - pad_ * 2) / 2, y + 16 * U, t, b(14, 1) + 0.3, { size: 28 * U });
      y += 52 * U;
      // AI 写代码：一行行飞速写入
      const code = [
        '+ import { encodeGif } from "./gif.js";',
        '+ export async function exportGif(stage) {',
        '+   const frames = await stage.capture({ fps: 30 });',
        '+   return encodeGif(frames, { loop: true });',
        '+ }',
        '+ toolbar.add(button("EXPORT GIF", exportGif));',
        '  ✓ build passed'
      ];
      const cf = fit(code[2], 24 * U, 500, MONO, cw_ - pad_ * 2);
      const shown = Math.floor(code.length * prog(t, b(14, 2.5), b(14, 4.25)));
      const avail = cy_ + ch_ - 20 * U - y;
      const lh = Math.min(cf * 1.55, avail / code.length);
      code.slice(0, shown + 1).forEach((l, i) => {
        if (i > shown) return;
        const partial = i === shown ? l.slice(0, Math.floor(l.length * ((prog(t, b(14, 2.5), b(14, 4.25)) * code.length) % 1))) : l;
        textAt(ctx, partial, cx_ + pad_, y + i * lh, cf, i === code.length - 1 ? C.green : C.mint, { fam: MONO, weight: 500, align: 'left', noFit: true });
      });
      ctx.restore();
    }
    // GIF 文件飞出
    if (t >= b(16, 1) + 0.05) {
      const fp = eOut(prog(t, b(16, 1) + 0.05, b(16, 2)));
      const cw2 = P ? W * 0.62 : 520 * U, chh = cw2 * 0.7;
      const ex = P ? W / 2 : ax + aw * 0.5, ey = P ? H * 0.46 : ay + ah * 0.45;
      const x = lerp(gx + gw / 2, ex, fp), y = lerp(ty, ey, fp), s = lerp(0.2, 1, fp);
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(lerp(-0.25, -0.04, fp));
      ctx.shadowColor = withA(C.black, 0.6); ctx.shadowBlur = 40 * U;
      ctx.fillStyle = C.white; rr(ctx, -cw2 / 2 - 14 * U, -chh / 2 - 14 * U, cw2 + 28 * U, chh + 80 * U, 18 * U); ctx.fill();
      ctx.shadowBlur = 0;
      stageFx(ctx, -cw2 / 2, -chh / 2, cw2, chh, (t * 1.6) % 2, 1.6);
      textAt(ctx, 'effect.gif', -cw2 / 2 + 4 * U, chh / 2 + 34 * U, 30 * U, C.plum, { fam: MONO, weight: 700, align: 'left', noFit: true });
      ctx.fillStyle = C.violet; rr(ctx, cw2 / 2 - 96 * U, chh / 2 + 14 * U, 96 * U, 40 * U, 8 * U); ctx.fill();
      textAt(ctx, 'GIF', cw2 / 2 - 48 * U, chh / 2 + 34 * U, 26 * U, C.white, { weight: 900, noFit: true });
      ctx.restore();
    }
    // 静音半拍压暗
    if (t >= b(14, 4.5) && t < b(15, 1)) { ctx.fillStyle = withA(C.black, 0.55); ctx.fillRect(0, 0, W, H); }
    cornerLabel(t, b(10, 1), b(17, 1));
  }

  return { update: draw };
}
