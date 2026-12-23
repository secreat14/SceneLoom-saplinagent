// 合成：拼接分段视频 + 按时间线摆放旁白 + 配乐铺底 + 首尾淡入淡出 → <分集>/out/<format>/<id>_<format>.mp4
// 字幕默认在渲染时画进画面（不依赖 libass），这里另外输出 SRT 和 VTT；设置为不烧录时成片带一条可开关的字幕轨。
import { run } from './exec.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { makeBed } from './bgm.mjs';

const pad = (n, w = 2) => String(n).padStart(w, '0');
const vttTime = (t) => { const ms = Math.round(t * 1000); return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' + pad(Math.floor(ms / 1000) % 60) + '.' + pad(ms % 1000, 3); };
/** 字幕文本：双语时两行（第二行是第二语言） */
const cueText = (s) => s.text + (s.text2 ? '\n' + s.text2 : '');
const srtTime = (t) => { const ms = Math.round(t * 1000); return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' + pad(Math.floor(ms / 1000) % 60) + ',' + pad(ms % 1000, 3); };
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const fail = (code, message) => Object.assign(new Error(message), { code });

export async function compose({ dir, episode, format, renderDir = null, log = () => {} }) {
  const tl = readJson(path.join(dir, 'timeline.json'));
  const segDir = renderDir || path.join(dir, 'render', format);
  const regFile = path.join(segDir, 'segments.json');
  if (!fs.existsSync(regFile)) throw fail('RENDER_MISSING', '还没有渲染 ' + format + ' 画面');
  const reg = readJson(regFile);
  const outDir = path.join(dir, 'out', format);
  fs.mkdirSync(outDir, { recursive: true });
  const ff = (args) => run('ffmpeg', ['-y', '-loglevel', 'error', ...args], { cwd: outDir });

  // 1) 分段必须首尾相接、恰好覆盖全片
  let expect = 0;
  for (const s of reg.segments) {
    if (Math.abs(s.from - expect) > 1e-6) throw fail('SEGMENTS_GAP', '分段不连续：' + s.file + ' 应从 ' + expect + 's 开始，实际 ' + s.from + 's（请重新渲染）');
    if (!fs.existsSync(path.join(segDir, s.file))) throw fail('SEGMENT_MISSING', '分段文件丢失：' + s.file);
    expect = s.to;
  }
  if (Math.round(expect * tl.fps) !== tl.frames) throw fail('SEGMENTS_INCOMPLETE', '画面还没渲染完：' + expect.toFixed(2) + 's / ' + tl.duration + 's');
  fs.writeFileSync(path.join(outDir, 'concat.txt'), reg.segments.map((s) => "file '" + path.join(segDir, s.file).replace(/'/g, "'\\''") + "'").join('\n') + '\n');
  await ff(['-f', 'concat', '-safe', '0', '-i', 'concat.txt', '-c', 'copy', 'video.mp4']);
  log('拼接 ' + reg.segments.length + ' 段');

  // 2) 旁白：每句按时间线起点摆放，统一响度；有配乐时叠加铺底
  const bed = await makeBed({ dir, timeline: tl, outFile: path.join(dir, 'out', 'bgm_bed.wav'), tmpDir: path.join(outDir, '.tmp'), log });
  // 只摆有配音的句子；无旁白句（hold，audio 为 null）不放声音
  const ids = Object.keys(tl.lines).filter((id) => tl.lines[id].audio);
  const inputs = ['-f', 'lavfi', '-t', String(tl.duration), '-i', 'anullsrc=r=48000:cl=stereo'];
  const filters = [];
  ids.forEach((id, i) => {
    inputs.push('-i', path.join(dir, tl.lines[id].audio));
    filters.push('[' + (i + 1) + ':a]aresample=48000,aformat=channel_layouts=stereo,adelay=' + Math.round(tl.lines[id].start * 1000) + ':all=1[a' + i + ']');
  });
  if (bed) inputs.push('-i', bed);
  // 整集都是无旁白句时没有人声可统一响度：直接用静音轨，成片响度由配乐铺底的 bed_lufs 决定
  if (ids.length) filters.push('[0:a]' + ids.map((_, i) => '[a' + i + ']').join('') + 'amix=inputs=' + (ids.length + 1) + ':normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11[narr]');
  else filters.push('[0:a]anull[narr]');
  if (bed) {
    filters.push('[' + (ids.length + 1) + ':a]aformat=sample_rates=48000:channel_layouts=stereo[bed]');
    filters.push('[narr][bed]amix=inputs=2:normalize=0:duration=first,apad=whole_dur=' + tl.duration + '[out]');
  } else filters.push('[narr]apad=whole_dur=' + tl.duration + '[out]');
  await ff([...inputs, '-filter_complex', filters.join(';'), '-map', '[out]', '-t', String(tl.duration), '-ar', '48000', '-ac', '2', 'narration.wav']);
  log('旁白 ' + ids.length + ' 句' + (ids.length < Object.keys(tl.lines).length ? '（另有 ' + (Object.keys(tl.lines).length - ids.length) + ' 句无旁白）' : '') + (bed ? ' + 配乐铺底' : '（无配乐）'));

  // 3) 外挂字幕 SRT 和 WebVTT（上传视频平台用；双语时每条两行）
  const srt = episode + '_' + format + '.srt';
  fs.writeFileSync(path.join(outDir, srt), tl.subtitles.map((s, i) => (i + 1) + '\n' + srtTime(s.start) + ' --> ' + srtTime(s.end) + '\n' + cueText(s) + '\n').join('\n'));
  const vtt = episode + '_' + format + '.vtt';
  fs.writeFileSync(path.join(outDir, vtt), 'WEBVTT\n\n' + tl.subtitles.map((s, i) => (i + 1) + '\n' + vttTime(s.start) + ' --> ' + vttTime(s.end) + '\n' + cueText(s) + '\n').join('\n'));
  // 字幕不烧进画面时，成片里带一条可开关的字幕轨（mov_text）
  const soft = tl.subtitleStyle?.burn === false;

  // 4) 成片：首尾淡入淡出 + 混音
  const name = episode + '_' + format + '.mp4';
  const tmpOut = name + '.part.mp4';
  const vf = 'fade=t=in:st=0:d=0.4,fade=t=out:st=' + (tl.duration - 0.5).toFixed(3) + ':d=0.5';
  await ff(['-i', 'video.mp4', '-i', 'narration.wav', ...(soft ? ['-i', srt] : []), '-map', '0:v', '-map', '1:a', ...(soft ? ['-map', '2:s', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=chi'] : []), '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(tl.fps),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(tl.duration), '-f', 'mp4', tmpOut]);
  fs.renameSync(path.join(outDir, tmpOut), path.join(outDir, name));
  for (const f of ['video.mp4', 'narration.wav', 'concat.txt']) fs.rmSync(path.join(outDir, f), { force: true });
  fs.rmSync(path.join(outDir, '.tmp'), { recursive: true, force: true });
  fs.rmSync(path.join(outDir, 'verify.json'), { force: true });   // 新成片需要重新校验
  const bytes = fs.statSync(path.join(outDir, name)).size;
  log('成片 ' + name + '（' + (bytes / 1048576).toFixed(1) + ' MB）');
  return { file: path.join('out', format, name), srt: path.join('out', format, srt), vtt: path.join('out', format, vtt), softSubtitles: soft, bytes, duration: tl.duration, hasBgm: !!bed };
}
