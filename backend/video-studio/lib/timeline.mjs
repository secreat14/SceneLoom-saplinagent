// 时间线：旁白脚本 + 配音实测时长（无旁白句用 hold 秒数）→ 每句起止时刻、各段起止（按教学结构模板）、字幕切分、总帧数。
// 不写死秒数：动画挂在"某句的某个词"上，改旁白后重排时间线，画面自动跟着变。
import { FPS, introSeconds, segmentsOf, subtitleSettings, DEFAULT_TEMPLATE, silentLine } from '../../../contracts/video-episode.mjs';
import { ServiceError } from '../../../contracts/video-service.mjs';

const r3 = (x) => Math.round(x * 1000) / 1000;

export function buildTimeline(script, manifest) {
  const segInfo = Object.fromEntries(segmentsOf(script).map((s) => [s.id, s]));
  const subSet = subtitleSettings(script);
  let t = introSeconds(script);
  const gap = script.gap ?? 0.35;
  const segments = [];
  const lines = {};
  const missing = [];
  for (const seg of script.segments) {
    const start = t;
    t += seg.pre ?? 0.5;
    seg.lines.forEach((l, i) => {
      const sub = l.sub ?? l.tts;
      // 无旁白句（hold）：不配音，按 hold 秒数占时间，audio 为 null（合成时不放声音）
      if (silentLine(l)) {
        lines[l.id] = { id: l.id, segment: seg.id, start: r3(t), end: r3(t + l.hold), dur: l.hold, tts: l.tts, sub, ...(l.sub2 ? { sub2: l.sub2 } : {}), audio: null, hold: true };
        t += l.hold + (i < seg.lines.length - 1 ? gap : 0);
        return;
      }
      const m = manifest[l.id];
      // 用户录音（provider 'recording'）一直有效，与 video-voice 的判断一致；AI 配音要和现在的朗读文本一致
      if (!m || (m.provider !== 'recording' && m.tts !== l.tts)) { missing.push(l.id); return; }
      lines[l.id] = { id: l.id, segment: seg.id, start: r3(t), end: r3(t + m.dur), dur: m.dur, tts: l.tts, sub, ...(l.sub2 ? { sub2: l.sub2 } : {}), audio: m.file };
      t += m.dur + (i < seg.lines.length - 1 ? gap : 0);
    });
    t += seg.post ?? 0.5;
    const info = segInfo[seg.id];
    segments.push({ id: seg.id, label: info.label, labelEn: info.labelEn, role: info.role, start: r3(start), end: r3(t) });
  }
  if (missing.length) throw new ServiceError('VOICE_MISSING', '以下旁白还没有配音或配音已过期，请先运行“配音”：' + missing.join(', '), 409, { missing });
  const frames = Math.ceil(t * FPS);
  const duration = r3(frames / FPS);

  // 字幕：长句按标点拆成几条短字幕，时间按字数比例分配
  const ids = Object.keys(lines);
  const subtitles = [];
  ids.forEach((id, k) => {
    const line = lines[id];
    const nextStart = k + 1 < ids.length ? lines[ids[k + 1]].start : duration;
    // 双语字幕：一句一条（不按标点拆），第二行是 sub2
    if (subSet.bilingual) {
      subtitles.push({ start: line.start, end: r3(Math.min(line.end + 0.35, nextStart - 0.04)), text: line.sub.trim() || line.tts, ...(line.sub2 ? { text2: line.sub2.trim() } : {}) });
      return;
    }
    const parts = line.sub.split(/[，。？！：；,.?!;:]/).map((s) => s.trim()).filter(Boolean);
    const merged = [];
    for (const p of parts) {
      const len = p.replace(/[\s→]/g, '').length;
      if (merged.length && len < 5) merged[merged.length - 1] += '，' + p;
      else merged.push(p);
    }
    if (!merged.length) merged.push(line.sub.trim() || line.tts);
    const lens = merged.map((p) => Math.max(1, p.replace(/[\s→]/g, '').length));
    const total = lens.reduce((a, b) => a + b, 0);
    const limit = Math.min(line.end + 0.35, nextStart - 0.04);
    let acc = 0;
    merged.forEach((text, i) => {
      const s = line.start + (line.dur * acc) / total;
      acc += lens[i];
      const e = i === merged.length - 1 ? limit : line.start + (line.dur * acc) / total;
      subtitles.push({ start: r3(s), end: r3(e), text });
    });
  });

  return { episode: script.episode, title: script.title, template: script.template || DEFAULT_TEMPLATE, ...(script.lang === 'en' ? { lang: 'en' } : {}), ...(script.series ? { series: { name: script.series.name, total: script.series.total } } : {}), fps: FPS, duration, frames, segments, lines, subtitles, subtitleStyle: subSet };
}
