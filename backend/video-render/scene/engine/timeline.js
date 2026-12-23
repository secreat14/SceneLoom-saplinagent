// 时间线：旁白实测时长 → 每句的起止时间。动画只引用"某句的某个词"，不写死秒数。
const strip = (s) => s.replace(/[，。？！：；、\s→]/g, '');

export function makeCue(tl) {
  /** 某句里某个词开始出现的大致时刻（按字数比例估算） */
  const at = (id, sub, lead = 0) => {
    const l = tl.lines[id];
    const full = strip(l.tts);
    const i = full.indexOf(strip(sub));
    return l.start + l.dur * (i < 0 ? 0 : i / full.length) - lead;
  };
  const L = (id) => tl.lines[id];
  L.at = at;
  return L;
}
