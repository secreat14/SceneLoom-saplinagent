// 成片校验：规格 / 帧数 / 时长 / 音画同步 / 响度 / 配乐 / 字幕时间。结果写入 out/<format>/verify.json。
// 移植自模板 scripts/verify.mjs。字幕烧录用像素抽查（段落间无字幕的一刻 vs 有字幕的一刻），不烧录时检查字幕轨；
// 分段边界逐帧比对（需要渲染服务出参考帧）这一版未做，已记入 TODO。
import fs from 'node:fs';
import path from 'node:path';
import { run, runStderr } from './exec.mjs';
import { FORMATS } from '../../../contracts/video-episode.mjs';

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const HOP = 160;   // 16 kHz 下 10 ms 一帧包络

async function envelope(file) {
  const raw = await new Promise((resolve, reject) => {
    import('node:child_process').then(({ spawn }) => {
      const c = spawn('ffmpeg', ['-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
      const chunks = [];
      c.stdout.on('data', (d) => chunks.push(d));
      c.on('error', reject);
      c.on('close', (code) => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error('ffmpeg 解码音频失败：' + path.basename(file))));
    });
  });
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
  const n = Math.floor(pcm.length / HOP);
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < HOP; k++) { const x = pcm[i * HOP + k] / 32768; s += x * x; } e[i] = Math.sqrt(s / HOP); }
  return e;
}

/** 成片里 t 秒这一帧，第 y0–y1 行（比例）的 RGB 像素 */
async function band(file, t, w, h, y0, y1) {
  const top = Math.floor(h * y0), bh = Math.max(2, Math.floor(h * (y1 - y0)));
  const { spawn } = await import('node:child_process');
  return new Promise((resolve, reject) => {
    const c = spawn('ffmpeg', ['-loglevel', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-vf', 'crop=' + w + ':' + bh + ':0:' + top, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    c.stdout.on('data', (d) => chunks.push(d));
    c.on('error', reject);
    c.on('close', (code) => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error('ffmpeg 抽帧失败')));
  });
}
/** 和字幕文字颜色接近的像素占比 */
function colorShare(buf, hex) {
  const v = parseInt(hex.slice(1), 16), R = (v >> 16) & 255, G = (v >> 8) & 255, B = v & 255;
  let n = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) if (Math.abs(buf[i] - R) + Math.abs(buf[i + 1] - G) + Math.abs(buf[i + 2] - B) < 60) n++;
  return n / (buf.length / 3);
}
/** 字幕所在的行范围（比例），与 scene/engine/subtitles.js 的位置一致并留余量 */
function subtitleRows(style, portrait) {
  const base = portrait ? 0.80 : 0.946;
  if (style?.position === 'top') return portrait ? [0.1, 0.32] : [0.08, 0.34];
  const b = style?.position === 'raised' ? base - (portrait ? 0.1 : 0.08) : base;
  return [Math.max(0, b - (portrait ? 0.16 : 0.2)), Math.min(1, b + 0.03)];
}

export async function verify({ dir, episode, format, subtitlePrimary = null, log = () => {} }) {
  const fmt = FORMATS[format];
  const tl = readJson(path.join(dir, 'timeline.json'));
  const outDir = path.join(dir, 'out', format);
  const video = path.join(outDir, episode + '_' + format + '.mp4');
  if (!fs.existsSync(video)) throw Object.assign(new Error('还没有成片，请先合成'), { code: 'VIDEO_MISSING' });
  const results = [];
  const ok = (group, name, pass, detail = '') => { results.push({ group, name, ok: !!pass, detail }); log((pass ? '✔ ' : '✘ ') + name + (detail ? ' — ' + detail : '')); };

  // A. 规格与帧数
  const info = JSON.parse(await run('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,nb_read_frames,pix_fmt,sample_rate,channels', '-of', 'json', video]));
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  const dur = Number(info.format.duration);
  ok('规格', '分辨率 ' + v.width + '×' + v.height, v.width === fmt.width && v.height === fmt.height, fmt.label);
  ok('规格', '帧率 ' + v.r_frame_rate, v.r_frame_rate === tl.fps + '/1');
  ok('规格', '帧数 ' + v.nb_read_frames, Number(v.nb_read_frames) === tl.frames, '时间线 ' + tl.frames);
  ok('规格', '时长 ' + dur.toFixed(3) + 's', Math.abs(dur - tl.duration) < 0.05, '时间线 ' + tl.duration + 's');
  ok('规格', '视频 ' + v.codec_name + ' ' + v.pix_fmt, v.codec_name === 'h264' && v.pix_fmt === 'yuv420p');
  ok('规格', '音频 ' + (a ? a.codec_name + ' ' + a.sample_rate + 'Hz ' + a.channels + 'ch' : '缺失'), a && a.codec_name === 'aac');

  // B. 音画同步：把每句配音按时间线摆成“期望包络”，与成片音频做互相关求整体偏移
  const rms = await envelope(video);
  const n = rms.length;
  const exp = new Float32Array(n);
  const leads = [];
  // 只对有配音的句子做对齐；无旁白句（hold）没有声音
  const voicedLines = Object.values(tl.lines).filter((l) => l.audio);
  for (const ln of voicedLines) {
    const e = await envelope(path.join(dir, ln.audio));
    const i0 = Math.round(ln.start * 100);
    const th = Math.max(...e) * 0.05;
    leads.push(Math.max(0, e.findIndex((x) => x > th)) / 100);
    for (let i = 0; i < e.length && i0 + i < n; i++) exp[i0 + i] += e[i];
  }
  let bestLag = 0, bestC = -1;
  for (let lag = -60; lag <= 60; lag++) {
    let c = 0;
    for (let i = 60; i < n - 60; i++) c += rms[i + lag] * exp[i];
    if (c > bestC) { bestC = c; bestLag = lag; }
  }
  if (voicedLines.length) {
    ok('音画同步', '成片音频相对时间线的整体偏移 ' + (bestLag / 100).toFixed(2) + ' 秒', Math.abs(bestLag / 100) <= 0.05);
    ok('音画同步', '配音句首静音 ' + Math.min(...leads).toFixed(2) + '～' + Math.max(...leads).toFixed(2) + ' 秒', Math.max(...leads) < 0.6, '画面按时间线走，略早于声音');
  } else ok('音画同步', '无旁白分集：没有配音需要对齐', true, '全部 ' + Object.keys(tl.lines).length + ' 句都是无旁白句（hold），画面按时间线走');

  // C. 响度
  const eb = (await runStderr('ffmpeg', ['-hide_banner', '-nostats', '-i', video, '-af', 'ebur128=peak=true', '-f', 'null', '-'])).split('Summary:').pop() || '';
  const I = /I:\s+(-?[0-9.]+) LUFS/.exec(eb), TP = /Peak:\s+(-?[0-9.]+) dBFS/.exec(eb);
  ok('响度', '整体响度 ' + (I ? I[1] : '?') + ' LUFS', !!I && Number(I[1]) > -20 && Number(I[1]) < -13, '目标 −16');
  ok('响度', '真峰值 ' + (TP ? TP[1] : '?') + ' dBFS', !!TP && Number(TP[1]) <= -0.5);

  // D. 配乐：片头没有旁白，那里应有音乐，且明显低于人声
  const hasBed = fs.existsSync(path.join(dir, 'bgm.json'));
  if (hasBed) {
    const seg = (x, y) => { let s = 0, k = 0; for (let i = Math.round(x * 100); i < Math.round(y * 100) && i < n; i++) { s += rms[i] * rms[i]; k++; } return k ? 10 * Math.log10(s / k + 1e-12) : -120; };
    const firstLine = Math.min(...Object.values(tl.lines).map((l) => l.start));
    const dIntro = seg(0.6, firstLine - 0.4);
    ok('配乐', '片头有配乐（' + dIntro.toFixed(1) + ' dBFS）', dIntro > -50);
    if (voicedLines.length) {
      const mid = voicedLines.find((l) => l.dur > 3) || voicedLines[0];
      const dVoice = seg(mid.start + 0.3, mid.end - 0.3);
      ok('配乐', '配乐明显低于人声（人声 ' + dVoice.toFixed(1) + ' dBFS）', dIntro < dVoice - 6);
    } else {
      // 无旁白分集：配乐就是主声音，全片（去掉首尾各 1 秒）都要听得见
      const dAll = seg(1, tl.duration - 1);
      ok('配乐', '无旁白分集：配乐是主声音（全片平均 ' + dAll.toFixed(1) + ' dBFS）', dAll > -30);
    }
  }

  // E. 字幕时间
  const subs = tl.subtitles;
  let over = 0;
  for (let i = 1; i < subs.length; i++) if (subs[i].start < subs[i - 1].end - 1e-6) over++;
  ok('字幕', subs.length + ' 条，互不重叠且都在片长内', over === 0 && (!subs.length || subs[subs.length - 1].end <= tl.duration + 1e-6));

  // F. 字幕烧录（2026-12-10）：烧进画面时抽查几处“段落间没有字幕的一刻”和紧接着“有字幕的一刻”，
  //    字幕区域里接近字幕颜色的像素应明显变多；不烧录时成片要带字幕轨。
  if (tl.subtitleStyle?.burn === false) {
    const st = (info.streams || []).find((s) => s.codec_type === 'subtitle');
    ok('字幕', '成片带可开关的字幕轨（' + (st ? st.codec_name : '缺失') + '）', !!st && st.codec_name === 'mov_text', '设置为不烧录进画面');
  } else if (subs.length) {
    const rows = subtitleRows(tl.subtitleStyle, fmt.height > fmt.width);
    const color = subtitlePrimary || '#FFFFFF';
    const pairs = [];
    for (let i = 1; i < subs.length && pairs.length < 3; i++) if (subs[i].start - subs[i - 1].end >= 0.3) pairs.push([(subs[i - 1].end + subs[i].start) / 2, Math.min(subs[i].start + 0.25, subs[i].end - 0.05)]);
    if (!pairs.length) pairs.push([Math.max(0.2, subs[0].start - 0.4), subs[0].start + 0.25]);
    let hits = 0;
    const detail = [];
    for (const [tOff, tOn] of pairs) {
      const a = colorShare(await band(video, tOff, fmt.width, fmt.height, ...rows), color);
      const b = colorShare(await band(video, tOn, fmt.width, fmt.height, ...rows), color);
      if (b - a > 0.002) hits++;
      detail.push(tOn.toFixed(1) + 's ' + (a * 100).toFixed(2) + '%→' + (b * 100).toFixed(2) + '%');
    }
    ok('字幕', '字幕已烧进画面（抽查 ' + pairs.length + ' 处，' + hits + ' 处字幕颜色像素明显增加）', hits >= Math.ceil(pairs.length / 2), detail.join('；'));
  }

  const report = { ok: results.every((r) => r.ok), passed: results.filter((r) => r.ok).length, total: results.length, at: new Date().toISOString(), format, results };
  fs.writeFileSync(path.join(outDir, 'verify.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
