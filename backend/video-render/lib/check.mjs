// 一致性校验。两类关卡：
//   A. 结构关（静态）：分集文件不碰颜色/材质/灯光/相机/几何体，只用注册资产与全季共用模块。
//   B. 像素关（渲染）：资产标准照跨进程一致且与 assets.lock.json 一致；同一帧两次渲染逐像素一致；
//      多集用到共用主角（series/hosts.js）时，片头主角像素完全一致。
// 命令行：node lib/check.mjs [--update-lock]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { SCENE, DATA_ROOT } from './paths.mjs';
import { bundle, episodeIds } from './bundle.mjs';
import { episodeFiles, readEpisodeFile } from './episodes.mjs';
import { openPage } from './browser.mjs';
import { TEMPLATES, DEFAULT_TEMPLATE, FLAT_SEGMENT, introSeconds, INTRO_SECONDS, isFlat } from '../../../contracts/video-episode.mjs';

const sha = (d) => crypto.createHash('sha256').update(Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')).digest('hex');

export const RULES = [
  ['不出现颜色字面量', /#[0-9a-fA-F]{3,8}\b|\b0x[0-9a-fA-F]{6}\b|\b(rgba?|hsla?)\s*\(/, '颜色只能来自 style/tokens.js'],
  ['不直接创建网格/材质/几何体', /\bnew\s+THREE\s*\.\s*(Mesh|\w*Geometry|\w*Material)\b|THREE\s*\[\s*['"`]/, '模型只能来自 assets/'],
  ['不直接创建灯光/相机/渲染器/场景', /\bnew\s+THREE\s*\.\s*((\w*Light)|PerspectiveCamera|OrthographicCamera|WebGLRenderer|Scene)\b/, '由 engine/stage.js 统一提供'],
  ['不绕过资产注册表', /from\s+['"](?:\.\.\/)+assets\/(?!index\.js)/, '只能 import assets/index.js'],
  ['画面是时间的纯函数', /\bMath\s*\.\s*random\b|\bDate\b|\bperformance\s*\.|\b(setTimeout|setInterval|requestAnimationFrame)\b/, '同一帧必须每次渲染都一样'],
  ['不读写文件或网络', /\b(fetch|XMLHttpRequest|require|process|localStorage|eval|Function)\s*\(|import\s*\(/, '分集只描述画面，不做 I/O']
];
const SHARED = ['series/cameras.js', 'series/intro.js', 'series/hud.js'];
// 主角模块只对用到这两个共用主角的分集要求（2026-12-21，TASK-20261221-004：出场角色由用户选，不再每集都是他们）
const HOSTS = 'series/hosts.js';
const usesHosts = (src) => /\bcreateHosts\s*\(/.test(src);
const handHosts = (src) => /makeAssets\(\s*\[[^\]]*['"](robot|kid)['"]/.test(src);
const HIDE_BAR = /stage\.hud\.children\.at\(-1\)\.children\[0\]\.visible\s*=\s*false/;
export const lint = (src) => RULES.filter(([, re]) => re.test(src)).map(([name]) => name);

export function timelineOf(ep) {
  const f = path.join(DATA_ROOT, 'episodes', ep, 'timeline.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}

function timelineOlder(ep) {
  const at = (f) => { try { return fs.statSync(path.join(DATA_ROOT, 'episodes', ep, f)).mtimeMs; } catch { return 0; } };
  return at('script.json') > at('timeline.json');
}
function scriptOf(ep) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_ROOT, 'episodes', ep, 'script.json'), 'utf8')); } catch { return null; }
}

/** 只做结构关（快，几十毫秒），给编排后的即时反馈用 */
export function lintEpisode(ep) {
  const ef = episodeFiles(ep);
  const src = readEpisodeFile(ef.entry);
  const results = [];
  const check = (name, ok, detail = '') => results.push({ name, ok, detail });
  // 规则对外壳和每个镜头文件都适用
  for (const rel of ef.files) {
    const bad = lint(readEpisodeFile(rel));
    check(rel + ' 不碰颜色/材质/灯光/相机/几何体/I/O', bad.length === 0, bad.join('；'));
  }
  // 没有片头的分集（script.intro 为 0）不需要片头模块
  const missing = SHARED.filter((m) => (m !== 'series/intro.js' || introSeconds(scriptOf(ep)) > 0) && !new RegExp("['\"](?:\\.\\./)+" + m.replace('.', '\\.') + "['\"]").test(src));
  check(ef.entry + ' 使用全季共用模块（机位/片头/HUD）', missing.length === 0, missing.join('；'));
  // robot、kid 是共用主角，站位和入场统一由 series/hosts.js 管；没有他们出场的分集不需要它
  const loose = !new RegExp("['\"](?:\\.\\./)+" + HOSTS.replace('.', '\\.') + "['\"]").test(src) && ef.files.some((rel) => handHosts(readEpisodeFile(rel)));
  check(ef.entry + ' 机器人、孩子用共用主角模块', !loose, loose ? '改用 series/hosts.js 的 createHosts(scene)' : '');
  check(ef.entry + ' 导出 build(stage, timeline)', /export\s+function\s+build\s*\(\s*stage\s*,\s*timeline\s*\)/.test(src));
  for (const [id, rel] of Object.entries(ef.shots)) {
    const s = readEpisodeFile(rel);
    check(rel + ' 导出 shot（id 与文件名一致）和 build(ctx)', new RegExp("export\\s+const\\s+shot\\s*=\\s*\\{\\s*id:\\s*'" + id + "'").test(s) && /export\s+function\s+build\s*\(/.test(s));
  }
  // 只有镜头的分集：共用 HUD 会画一个空的段落条，外壳里要关掉。看脚本而不是时间线：出静帧时还没有时间线
  if (isFlat(scriptOf(ep))) {
    const hidden = !/\bcreateHud\s*\(/.test(src) || HIDE_BAR.test(src);
    check(ef.entry + ' 不画段落条', hidden, hidden ? '' : 'createHud 之后加一行 stage.hud.children.at(-1).children[0].visible = false;');
  }
  const tl = timelineOf(ep);
  if (tl) {
    if (isFlat(tl)) {
      // 只有镜头的分集：时间线一段、没有名称（2026-12-21）
      check(ep + ' 只有镜头、不分段', tl.segments.length === 1 && tl.segments[0].id === FLAT_SEGMENT);
    } else {
      // 老分集：段落按顺序取自模板，可以少几段；自定义模板每段都有名称
      const order = TEMPLATES[tl.template || DEFAULT_TEMPLATE]?.segments.map((s) => s.id);
      const at = order && tl.segments.map((s) => order.indexOf(s.id));
      const segOk = tl.segments.length > 0 && (order ? at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])) : tl.segments.every((s) => s.label && (s.role || s.id)));
      check(ep + ' 段落结构与模板（' + (tl.template || DEFAULT_TEMPLATE) + '）一致', segOk, tl.segments.map((s) => s.label).join('→'));
    }
    // 脚本改过、时间线还没重排时不比（下次渲染会先重排）
    const intro = introSeconds(scriptOf(ep));
    if (!timelineOlder(ep)) check(ep + ' 片头时长 ' + intro + 's', Math.abs(tl.segments[0].start - intro) < 1e-6);
    check(ep + ' 字幕不重叠且在片长内', tl.subtitles.every((s, i) => s.start < s.end && s.end <= tl.duration + 1e-6 && (i === 0 || s.start >= tl.subtitles[i - 1].end - 1e-6)), tl.subtitles.length + ' 条');
  }
  return results;
}

export async function runCheck({ updateLock = false, pixel = true, onLog = () => {} } = {}) {
  const results = [];
  const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); onLog((ok ? '✔ ' : '✘ ') + name + (detail ? ' — ' + detail : '')); };
  const eps = episodeIds();

  onLog('A. 结构关');
  for (const ep of eps) for (const r of lintEpisode(ep)) check(r.name, r.ok, r.detail);
  const evil = "import { Robot } from '../assets/robot.js';\nconst m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: '#ff0000' }));\nconst l = new THREE.DirectionalLight();\nfetch('x');\nconst r = Math.random();";
  check('反例自检（故意违规的代码会被拦下）', lint(evil).length === RULES.length, lint(evil).length + '/' + RULES.length + ' 条规则命中');
  if (!pixel) return summarize(results);

  onLog('B. 像素关');
  const src = await bundle();
  const lockPath = path.join(SCENE, 'assets.lock.json');
  const shoot = async () => {
    const { browser, page } = await openPage(src, 480, 480, onLog);
    try {
      const names = await page.evaluate(() => window.__assetNames());
      const out = {};
      for (const n of names) out[n] = sha(await page.evaluate(([n]) => window.__assetFrame(n, 480, 480), [n]));
      return out;
    } finally { await browser.close(); }
  };
  const a = await shoot();
  const b = await shoot();
  const unstable = Object.keys(a).filter((n) => a[n] !== b[n]);
  check('资产跨进程渲染一致', unstable.length === 0, unstable.length ? unstable.join(', ') : Object.keys(a).length + ' 个资产');
  if (!fs.existsSync(lockPath) || updateLock) {
    fs.writeFileSync(lockPath, JSON.stringify({ note: '每个资产在标准机位下的渲染指纹（SHA-256）。改动资产或换渲染环境后需有意识地更新基线。', assets: a }, null, 2) + '\n');
    check('资产指纹基线', true, '已写入 assets.lock.json');
  } else {
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')).assets;
    const diff = Object.keys(a).filter((n) => lock[n] !== a[n]);
    check('资产指纹与基线一致（模型没有被悄悄改动）', diff.length === 0, diff.length ? '已变化：' + diff.join(', ') + '（确认无误后用“更新基线”）' : Object.keys(a).length + ' 个资产');
  }

  const W = 960, H = 540;
  const crops = {};
  for (const ep of eps) {
    const tl = timelineOf(ep);
    if (!tl) { onLog('– ' + ep + ' 还没有时间线，跳过像素对比'); continue; }
    const frames = Array.from({ length: 12 }, (_, i) => Math.round(((i + 0.5) / 12) * tl.frames));
    const once = async () => {
      const { browser, page } = await openPage(src, W, H, onLog);
      try {
        await page.evaluate(([e, w, h, t]) => window.__init(e, w, h, t, { subtitles: false }), [ep, W, H, tl]);
        const out = {};
        for (const i of frames) out[i] = sha(await page.evaluate((i) => window.__frameData(i, 'image/png'), i));
        // 只有请两位共用主角出场、片头长度也一样的分集才互相比
        if (usesHosts(readEpisodeFile(episodeFiles(ep).entry)) && Math.abs(tl.segments[0].start - INTRO_SECONDS) < 1e-6) crops[ep] = {
          kid: sha(await page.evaluate(() => window.__frameCrop(48, 10, 240, 140, 220))),
          robot: sha(await page.evaluate(() => window.__frameCrop(48, 800, 230, 160, 230)))
        };
        return out;
      } finally { await browser.close(); }
    };
    const x = await once();
    const y = await once();
    const bad = frames.filter((i) => x[i] !== y[i]);
    check(ep + ' 同一帧两次渲染逐像素一致', bad.length === 0, bad.length ? '不一致的帧：' + bad.join(', ') : '抽样 ' + frames.length + ' 帧');
  }
  const withCrops = Object.keys(crops);
  if (withCrops.length >= 2) {
    for (const who of ['kid', 'robot']) {
      const set = new Set(withCrops.map((e) => crops[e][who]));
      check('跨集：片头' + (who === 'kid' ? '孩子' : '机器人') + '像素一致', set.size === 1, withCrops.length + ' 集');
    }
  } else onLog('– 跨集像素对比：有两集以上时间线后自动生效');
  return summarize(results);
}

const summarize = (results) => ({ ok: results.every((r) => r.ok), passed: results.filter((r) => r.ok).length, total: results.length, results });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await runCheck({ updateLock: process.argv.includes('--update-lock'), onLog: (l) => console.log('  ' + l) });
  console.log(r.ok ? '\n全部通过（' + r.total + ' 项）' : '\n未通过 ' + (r.total - r.passed) + ' 项');
  process.exit(r.ok ? 0 : 1);
}
