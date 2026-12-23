// 分集场景代码的两种形态：
//   单文件  scene/episodes/<id>.js
//   镜头文件 scene/episodes/<id>/index.js（外壳）+ scene/episodes/<id>/shots/<镜头 id>.js
// 打包、结构检查、代码查看和镜头指纹都从这里取文件，不各自猜路径。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SCENE } from './paths.mjs';

export const EP_ID = /^[a-z][a-z0-9_-]{0,39}$/;
const SHOT_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.js$/;
const DIR = () => path.join(SCENE, 'episodes');

/** 分集 id 列表（单文件与镜头文件夹都算；同名时以文件夹为准） */
export function episodeIds() {
  const ids = new Set();
  for (const e of fs.readdirSync(DIR(), { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith('.js')) ids.add(e.name.slice(0, -3));
    else if (e.isDirectory() && fs.existsSync(path.join(DIR(), e.name, 'index.js'))) ids.add(e.name);
  }
  return [...ids].filter((id) => EP_ID.test(id)).sort();
}

/** 一集的源码文件。rel 都相对 scene/episodes/ */
export function episodeFiles(id) {
  const dir = path.join(DIR(), id);
  if (fs.existsSync(path.join(dir, 'index.js'))) {
    const shotDir = path.join(dir, 'shots');
    const shots = fs.existsSync(shotDir) ? fs.readdirSync(shotDir).filter((f) => SHOT_FILE.test(f)).sort() : [];
    return {
      kind: 'shots',
      entry: id + '/index.js',
      files: [id + '/index.js', ...shots.map((f) => id + '/shots/' + f)],
      shots: Object.fromEntries(shots.map((f) => [f.slice(0, -3), id + '/shots/' + f]))
    };
  }
  return { kind: 'single', entry: id + '.js', files: [id + '.js'], shots: {} };
}

export const readEpisodeFile = (rel) => fs.readFileSync(path.join(DIR(), rel), 'utf8');

/**
 * 删除分集时（2026-12-11，TASK-20261211-008）：把这一集的场景代码（<id>/ 文件夹、<id>.js）移到 dest 文件夹。
 * 返回移走的路径（相对 scene/episodes/）；这一集没有代码时返回 []。打包注册表下次打包时按现有目录重新生成。
 */
export function moveEpisodeCode(id, dest) {
  if (!EP_ID.test(id)) throw new Error('分集 id 不合规：' + id);
  const names = [id, id + '.js'].filter((n) => fs.existsSync(path.join(DIR(), n)));
  for (const n of names) {
    const src = path.join(DIR(), n), to = path.join(dest, n);
    fs.mkdirSync(dest, { recursive: true });
    try { fs.renameSync(src, to); }
    catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(src, to, { recursive: true }); fs.rmSync(src, { recursive: true, force: true }); }
  }
  return names;
}
export const scenePath = (rel) => 'backend/video-render/scene/episodes/' + rel;

/**
 * 场景指纹。all：scene/ 下全部源码；episodes[id]：
 *   base  = 这一集的外壳 + 分集目录以外的全部源码（素材、全季模块、风格、引擎……），不含镜头文件和别的集
 *   shots = 每个镜头文件自己的指纹
 * 改一个镜头文件只改变它自己的 shots 指纹，base 不变。
 */
export function sceneHashes() {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(js|json)$/.test(e.name) && e.name !== 'episodes.gen.js') files.push([path.relative(SCENE, f).split(path.sep).join('/'), fs.readFileSync(f)]);
    }
  };
  walk(SCENE);
  const digest = (list) => { const h = crypto.createHash('sha256'); for (const [r, b] of list) { h.update(r + '\0'); h.update(b); } return h.digest('hex').slice(0, 16); };
  const episodes = {};
  for (const id of episodeIds()) {
    const ef = episodeFiles(id);
    if (ef.kind !== 'shots') continue;
    const own = new Set(Object.values(ef.shots).map((r) => 'episodes/' + r));
    episodes[id] = {
      base: digest(files.filter(([r]) => (!r.startsWith('episodes/') || r.startsWith('episodes/' + id + '/')) && !own.has(r))),
      shots: Object.fromEntries(Object.entries(ef.shots).map(([s, r]) => [s, digest(files.filter(([x]) => x === 'episodes/' + r))]))
    };
  }
  return { all: digest(files), episodes };
}
