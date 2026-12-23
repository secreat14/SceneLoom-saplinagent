// 配乐共享约定：配置文件、铺底产物位置、配乐指纹。video-compose 生成铺底，video-studio 读取摆放、判断试听片段是否还是旧配乐。
// 配置：<分集>/bgm.json，两种写法：
//   全集一首（推荐）：{ track: { file: "music/x.mp3", from?, to?, loop_from? }, crossfade, bed_lufs, intro_lift_db, fade_out }——整集只用这一首，不够长就首尾交叉淡化循环；loop_from 是第 2 遍起的开始秒数（跳过前奏）
//   file 写法：music/<名字> 是全局配乐库 data/video-studio/music/（所有分集共用）；bgm/<名字> 是这一集自己的目录（旧写法，仍可用）
//   from 是从曲子第几秒开始用（长曲子选其中一段，长度 = 成片长度）
//   多段接力（旧）：  { segments: [{ file, from, to }], ... }——按顺序接成一整段，不重复
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const BGM_CONFIG = 'bgm.json';
/** 整集铺底音频（48 kHz 立体声 WAV） */
export const BGM_BED = 'out/bgm_bed.wav';
/** 铺底摆放：{ key, duration, crossfade, segments: [{ file, from, to, start, end }] }，start/end 是整集时间（秒） */
export const BGM_PLAN = 'out/bgm_bed.json';

/** 全局配乐库目录名（在 data/video-studio/ 下） */
export const MUSIC_LIB = 'music';
/** 分集目录 data/video-studio/episodes/<id> → 全局配乐库 data/video-studio/music */
export const musicRoot = (dir) => path.resolve(dir, '..', '..', MUSIC_LIB);
/** 配置里的曲目路径 → 绝对路径；越界或写法不对时返回 null */
export function trackPath(dir, file) {
  if (typeof file !== 'string' || !file) return null;
  if (file.startsWith(MUSIC_LIB + '/')) {
    const root = musicRoot(dir);
    const abs = path.resolve(root, file.slice(MUSIC_LIB.length + 1));
    return abs.startsWith(root + path.sep) ? abs : null;
  }
  const abs = path.resolve(dir, file);
  return abs.startsWith(path.resolve(dir) + path.sep) ? abs : null;
}

/** 读配置；没有配置或没有曲目时返回 null（成片不加配乐） */
export function readBgm(dir) {
  const f = path.join(dir, BGM_CONFIG);
  if (!fs.existsSync(f)) return null;
  const cfg = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (cfg.track && typeof cfg.track.file === 'string') return cfg;
  return Array.isArray(cfg.segments) && cfg.segments.length ? cfg : null;
}
/** 全集一首（循环）还是多段接力 */
export const isSingle = (cfg) => !!cfg?.track;
/** 配置里用到的所有曲目文件 */
export const filesOf = (cfg) => (isSingle(cfg) ? [cfg.track] : cfg.segments);

/** 配乐指纹：配置内容 + 每个配乐文件的大小和修改时间 + 片长和第一句旁白时刻（影响片头抬升和片尾淡出） */
export function bgmKey(dir, timeline) {
  const cfg = readBgm(dir);
  if (!cfg) return null;
  const files = filesOf(cfg).map((s) => { try { const st = fs.statSync(trackPath(dir, s.file)); return [s.file, st.size, Math.round(st.mtimeMs)]; } catch { return [s.file, null]; } });
  const first = timeline ? Math.min(...Object.values(timeline.lines || {}).map((l) => l.start)) : null;
  // note（说明文字）和 trims（各曲目记住的循环点）不影响声音，不进指纹
  const { note, trims, ...sound } = cfg;
  return crypto.createHash('sha256').update(JSON.stringify([sound, files, timeline?.duration ?? null, first])).digest('hex').slice(0, 16);
}

/** 已生成的铺底摆放（不存在时返回 null） */
export function readPlan(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, BGM_PLAN), 'utf8')); } catch { return null; }
}

/** 还没生成铺底时的估算摆放（按 from/to 计算，没有去掉首尾静音），approx:true */
export function estimatePlan(dir, duration = null) {
  const cfg = readBgm(dir);
  if (!cfg) return null;
  const xf = cfg.crossfade ?? 2.0;
  if (isSingle(cfg)) {
    // 不知道曲长时整集算一遍
    return { key: null, approx: true, mode: 'single', crossfade: xf, duration, segments: [{ file: cfg.track.file, from: cfg.track.from || 0, to: cfg.track.to ?? null, start: 0, end: duration ?? 0, pass: 1 }] };
  }
  let pos = 0;
  const segments = cfg.segments.map((s, i) => {
    const len = Math.max(0, (s.to ?? 0) - (s.from || 0));
    const start = pos;
    pos += len - xf;
    return { file: s.file, from: s.from || 0, to: s.to ?? null, start: +start.toFixed(3), end: +(start + len).toFixed(3) };
  });
  return { key: null, approx: true, mode: 'chain', crossfade: xf, duration: +(pos + xf).toFixed(3), segments };
}
