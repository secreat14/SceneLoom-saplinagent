// 背景音乐铺底：全集一首（不够长就首尾等功率交叉淡化循环），或若干段配乐按顺序交叉淡化接成一整段；每段先统一响度，
// 再整体压到旁白下面，片头（第一句旁白前）抬起，片尾淡出。移植自模板 scripts/make-bgm.mjs。
// 配置见 contracts/video-bgm.mjs（track 全集一首 / segments 多段接力）
import { run, runStderr } from './exec.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { readBgm, bgmKey, readPlan, isSingle, filesOf, trackPath, BGM_PLAN } from '../../../contracts/video-bgm.mjs';

const SR = 48000;
const SEG_LUFS = -23;
const lufsOf = async (args) => {
  const e = await runStderr('ffmpeg', ['-hide_banner', '-nostats', ...args, '-af', 'ebur128', '-f', 'null', '-']);
  const m = /I:\s+(-?[0-9.]+) LUFS/.exec(e.split('Summary:').pop() || '');
  return m ? Number(m[1]) : -23;
};
const lufsRaw = (f) => lufsOf(['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', f]);
const toF32 = (f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const writeF32 = (f, a) => fs.writeFileSync(f, Buffer.from(a.buffer, a.byteOffset, a.length * 4));

/**
 * 返回铺底 WAV 路径；没有 bgm.json 时返回 null（成片不加配乐）。
 * 同时写摆放文件 out/bgm_bed.json（每段配乐在整集里的起止时间）。配乐指纹没变且文件都在时直接沿用上次的铺底。
 */
export async function makeBed({ dir, timeline, outFile, tmpDir, log = () => {} }) {
  const cfg = readBgm(dir);
  if (!cfg) return null;
  const key = bgmKey(dir, timeline);
  const planFile = path.join(dir, BGM_PLAN);
  const old = readPlan(dir);
  if (old?.key === key && fs.existsSync(outFile) && path.resolve(path.dirname(planFile)) === path.resolve(path.dirname(outFile))) { log('配乐铺底沿用上次结果（配乐没变）'); return outFile; }
  const XFADE = cfg.crossfade ?? 2.0, BED = cfg.bed_lufs ?? -33, LIFT = cfg.intro_lift_db ?? 6, FADE_OUT = cfg.fade_out ?? 1.5;
  fs.mkdirSync(tmpDir, { recursive: true });
  const trim = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse';
  const trimEnd = 'areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse';
  const segs = [];
  for (const [i, s] of filesOf(cfg).entries()) {
    const src = trackPath(dir, s.file);
    if (!src || !fs.existsSync(src)) throw Object.assign(new Error('配乐文件不存在或越界：' + s.file), { code: 'BGM_MISSING' });
    const full = path.join(tmpDir, 'bgm_full_' + i + '.f32');
    // 全集一首且指定了开始秒数（用户在长曲子里选了一段）：不去掉开头静音，保证 from 就是原曲时间
    const exact = isSingle(cfg) && Number(s.from) > 0;
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', exact ? trimEnd : trim, '-ar', String(SR), '-ac', '2', '-f', 'f32le', full]);
    const all = toF32(full);
    fs.rmSync(full, { force: true });
    const frames = all.length / 2;
    const a = Math.min(frames, Math.round((s.from || 0) * SR)), b = Math.min(frames, Math.round((s.to ?? frames / SR) * SR));
    const pcm = all.slice(a * 2, b * 2);
    const raw = path.join(tmpDir, 'bgm_slice_' + i + '.f32');
    writeF32(raw, pcm);
    const measured = await lufsRaw(raw);
    fs.rmSync(raw, { force: true });
    segs.push({ pcm, gain: Math.pow(10, (SEG_LUFS - measured) / 20), file: s.file, from: s.from || 0, to: s.to ?? null, pass: 1 });
  }
  // 全集一首：同一首重复到够长，接缝处首尾交叉淡化
  if (isSingle(cfg)) {
    const one = segs[0];
    const len = one.pcm.length / 2 / SR;
    if (len <= XFADE + 1) throw Object.assign(new Error('配乐太短，无法循环：' + one.file), { code: 'BGM_TOO_SHORT' });
    // loop_from：第 2 遍起从这里开始（跳过安静的前奏，避免接缝处音量下陷）
    const lf = Number(cfg.track.loop_from) > (one.from || 0) ? Number(cfg.track.loop_from) : null;
    const loop = lf == null ? one : { ...one, from: lf, pcm: one.pcm.slice(Math.min(one.pcm.length / 2, Math.round((lf - (one.from || 0)) * SR)) * 2) };
    const loopLen = loop.pcm.length / 2 / SR;
    if (loopLen <= XFADE + 1) throw Object.assign(new Error('配乐循环段太短：' + one.file), { code: 'BGM_TOO_SHORT' });
    const passes = len >= timeline.duration ? 1 : 1 + Math.ceil((timeline.duration - len) / (loopLen - XFADE));
    for (let k = 2; k <= passes; k++) segs.push({ ...loop, pass: k });
    log('全集配乐 ' + one.file + '（' + len.toFixed(1) + ' 秒）' + (passes > 1 ? '，循环 ' + passes + ' 遍' + (lf != null ? '（第 2 遍起从 ' + lf + ' 秒开始）' : '') : ''));
  }
  const xf = Math.round(XFADE * SR);
  let total = 0;
  segs.forEach((s, i) => { total += s.pcm.length / 2 - (i > 0 ? xf : 0); });
  const bed = new Float32Array(Math.ceil(total) * 2);
  let pos = 0;
  segs.forEach((s, idx) => {
    const len = s.pcm.length / 2;
    for (let i = 0; i < len; i++) {
      const t = pos + i;
      if (t * 2 + 1 >= bed.length) break;
      let w = s.gain;
      if (idx > 0 && i < xf) w *= Math.sin((Math.PI / 2) * (i / xf));
      if (idx < segs.length - 1 && i >= len - xf) w *= Math.cos((Math.PI / 2) * ((i - (len - xf)) / xf));
      bed[t * 2] += s.pcm[i * 2] * w;
      bed[t * 2 + 1] += s.pcm[i * 2 + 1] * w;
    }
    pos += len - xf;
  });
  const tmpRaw = path.join(tmpDir, 'bgm_bed_raw.f32');
  writeF32(tmpRaw, bed);
  const gain = Math.pow(10, (BED - await lufsRaw(tmpRaw)) / 20);
  fs.rmSync(tmpRaw);
  const lift = Math.pow(10, LIFT / 20);
  const firstLine = Math.min(...Object.values(timeline.lines).map((l) => l.start));
  const tLiftEnd = firstLine - 0.25, ramp = 0.5 * SR, tFade = Math.round((timeline.duration - FADE_OUT) * SR);
  for (let t = 0; t < bed.length / 2; t++) {
    let g = gain;
    if (t < tLiftEnd * SR) g *= 1 + (lift - 1) * Math.min(Math.min(1, t / (0.3 * SR)), Math.min(1, Math.max(0, (tLiftEnd * SR - t) / ramp)));
    if (t > tFade) g *= Math.max(0, 1 - (t - tFade) / (FADE_OUT * SR));
    bed[t * 2] *= g;
    bed[t * 2 + 1] *= g;
  }
  const rawOut = path.join(tmpDir, 'bgm_bed.f32');
  writeF32(rawOut, bed);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', rawOut, '-t', String(timeline.duration), '-c:a', 'pcm_s16le', outFile]);
  fs.rmSync(rawOut);
  const len = bed.length / 2 / SR;
  // 摆放：每段在整集里的起止（含交叉淡化重叠部分），只记录片长以内的段
  let p = 0;
  const placed = segs.map((sg, i) => { const n = sg.pcm.length / 2; const start = p / SR; p += n - (i < segs.length - 1 ? xf : 0); return { file: sg.file, from: sg.from, to: sg.to, pass: sg.pass, start: +start.toFixed(3), end: +Math.min(timeline.duration, (start * SR + n) / SR).toFixed(3) }; })
    .filter((x) => x.start < timeline.duration);
  fs.writeFileSync(planFile, JSON.stringify({ key, mode: isSingle(cfg) ? 'single' : 'chain', duration: timeline.duration, crossfade: XFADE, fadeOut: FADE_OUT, segments: placed }, null, 2) + '\n');
  log('配乐 ' + segs.length + ' 段，拼接后 ' + len.toFixed(1) + ' 秒' + (len < timeline.duration ? '（不足片长，片尾会没有音乐）' : ''));
  return outFile;
}
