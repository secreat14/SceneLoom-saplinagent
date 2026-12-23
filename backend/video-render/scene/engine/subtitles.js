// 字幕叠加：把 WebGL 画面画到 2D 画布上，再按时间线画字幕（默认白字描边），输出整帧。
// 不依赖 ffmpeg 的 libass / drawtext：字幕与画面一起逐帧确定性渲染。
// opt（来自时间线 subtitleStyle，见 contracts/video-episode.mjs 的字幕设置）：size 字号倍数、position 位置、
// outline 描边粗细、box 半透明底条、bilingual 双语（第二行 text2，字号小一些）。不给就是默认外观（与 2026-12-10 之前一致）。
const OUTLINE = { none: 0, thin: 0.5, normal: 1, thick: 1.6 };

export function createSubtitles(w, h, items, { SUBTITLE, FONT }, opt = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  const portrait = h > w;
  const layout = SUBTITLE.layout[portrait ? 'portrait' : 'landscape'];
  const k = Math.min(w, h) / 1080;                 // 以 1080 短边为基准缩放
  const size = Math.round(SUBTITLE.size * k * (layout.scale || 1) * (opt.size || 1));
  const size2 = Math.round(size * 0.72);
  const outline = SUBTITLE.outlineWidth * k * 2 * (OUTLINE[opt.outline] ?? 1);   // 描边是画在字形两侧的，宽度取 2 倍
  const lineGap = Math.round(size * 1.3), lineGap2 = Math.round(size2 * 1.35);
  const maxWidth = w * layout.maxWidth;
  const font1 = '700 ' + size + 'px ' + FONT.family, font2 = '600 ' + size2 + 'px ' + FONT.family;

  // 按宽度折行：中文逐字折行（与 2026-12-10 之前相同）；英文等按词折行
  const wrap = (text, font) => {
    ctx.font = font;
    const lines = [];
    let line = '';
    if (!/[A-Za-z]{2,}\s+[A-Za-z]/.test(text)) {
      for (const ch of text) {
        const next = line + ch;
        if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = ch; } else line = next;
      }
      if (line) lines.push(line);
      return lines;
    }
    for (const wd of text.split(/\s+/)) {
      const next = line ? line + ' ' + wd : wd;
      if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = wd; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  };
  const cache = new Map();
  const linesOf = (s) => {
    if (!cache.has(s)) cache.set(s, { a: wrap(s.text, font1), b: opt.bilingual && s.text2 ? wrap(s.text2, font2) : [] });
    return cache.get(s);
  };
  const at = (t) => items.find((s) => t >= s.start && t < s.end);

  const toData = (type, q) => new Promise((res) => canvas.toBlob((b) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.readAsDataURL(b);
  }, type, q));

  const drawLine = (text, x, y, font) => {
    ctx.font = font;
    if (outline > 0) ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  };

  return {
    compose(glCanvas, t, type = 'image/jpeg', q = 0.95) {
      ctx.drawImage(glCanvas, 0, 0, w, h);
      const s = at(t);
      if (s) {
        const { a, b } = linesOf(s);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round';
        ctx.lineWidth = outline;
        ctx.strokeStyle = SUBTITLE.outline;
        ctx.fillStyle = SUBTITLE.primary;
        // 整块字幕的高度：主字幕 a 行 + 第二语言 b 行
        const blockH = (a.length - 1) * lineGap + (b.length ? b.length * lineGap2 : 0);
        // 最后一行的基线位置
        let base = h * layout.baseline;
        if (opt.position === 'raised') base = h * (layout.baseline - (portrait ? 0.1 : 0.08));
        if (opt.position === 'top') base = h * (portrait ? 0.16 : 0.13) + size + blockH;
        const top = base - blockH - size;
        if (opt.box) {
          ctx.font = font1;
          const wMax = Math.max(...a.map((x) => ctx.measureText(x).width), ...(b.length ? (ctx.font = font2, b.map((x) => ctx.measureText(x).width)) : [0]));
          const padX = size * 0.6, padY = size * 0.35;
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.fillStyle = SUBTITLE.outline;
          const bx = w / 2 - wMax / 2 - padX, by = top - padY * 0.6, bw = wMax + padX * 2, bh = blockH + size * 1.25 + padY * 1.2;
          const r = Math.min(size * 0.4, bh / 2);
          ctx.beginPath();
          ctx.moveTo(bx + r, by); ctx.arcTo(bx + bw, by, bx + bw, by + bh, r); ctx.arcTo(bx + bw, by + bh, bx, by + bh, r);
          ctx.arcTo(bx, by + bh, bx, by, r); ctx.arcTo(bx, by, bx + bw, by, r); ctx.closePath();
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = SUBTITLE.primary;
        }
        const firstBase = base - blockH;
        a.forEach((text, i) => drawLine(text, w / 2, firstBase + i * lineGap, font1));
        b.forEach((text, i) => drawLine(text, w / 2, firstBase + (a.length - 1) * lineGap + (i + 1) * lineGap2, font2));
      }
      return toData(type, q);
    }
  };
}
