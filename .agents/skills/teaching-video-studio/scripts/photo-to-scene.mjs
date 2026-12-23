#!/usr/bin/env node
// 把一张外部素材照片变成画面代码可以直接用的模块（2026-12-21，TASK-20261221-005）。
// 渲染一帧时不会等图片加载，所以把缩小后的像素写进这一集自己的文件夹，画面代码同步取用；原照片不动。
// 用法（项目根目录）：node .agents/skills/teaching-video-studio/scripts/photo-to-scene.mjs <分集 id> <外部素材文件名> [最长边，默认 960，最大 1920]
// 产物：backend/video-render/scene/episodes/<分集 id>/photos/<编号>.js，导出 photo()（返回画布）和 width、height。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = process.env.PHOTO_ROOT || process.cwd();
const [ep, name, size = '960'] = process.argv.slice(2);
const stop = (m) => { console.error(m); process.exit(1); };
const max = Number(size);
if (!/^[a-z][a-z0-9_-]{0,39}$/.test(ep || '') || !name || path.basename(name) !== name) stop('用法：photo-to-scene.mjs <分集 id> <外部素材文件名> [最长边]');
if (!Number.isInteger(max) || max < 64 || max > 1920) stop('最长边要在 64–1920 之间');
const src = path.join(root, 'data', 'video-studio', 'episodes', ep, 'media', name);
const dir = path.join(root, 'backend', 'video-render', 'scene', 'episodes', ep);
if (!fs.existsSync(src)) stop('没有这个外部素材：' + src);
if (!fs.existsSync(path.join(dir, 'index.js'))) stop('这一集还没有拆成镜头文件的画面代码：' + dir);

const id = 'photo-' + crypto.createHash('sha256').update(name).digest('hex').slice(0, 8);
const tmpDir = path.join(root, '.cache', 'video-studio');
fs.mkdirSync(tmpDir, { recursive: true });
const a = path.join(tmpDir, id + '-a.png'), b = path.join(tmpDir, id + '-b.png');
try {
  // HEIC、SVG 要靠 macOS 自带的 sips；手机照片的方向由 ffmpeg 转正，再读实际尺寸
  let input = src;
  if (process.platform === 'darwin') { execFileSync('/usr/bin/sips', ['-s', 'format', 'png', src, '--out', a], { stdio: 'ignore' }); if (fs.existsSync(a)) input = a; }
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', input, '-frames:v', '1', '-update', '1', '-vf', "scale='min(" + max + ",iw)':'min(" + max + ",ih)':force_original_aspect_ratio=decrease", b]);
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', b]).toString().trim().split(',').map(Number);
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', b, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 });
  if (raw.length !== w * h * 4) stop('读出的像素和尺寸对不上：' + w + '×' + h);
  const out = path.join(dir, 'photos', id + '.js');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, '// 外部素材 ' + JSON.stringify(name) + ' 的像素（' + w + '×' + h + ' RGBA）。由 photo-to-scene.mjs 生成，不要手改；换照片重新生成。\n'
    + 'export const width = ' + w + ', height = ' + h + ';\n'
    + "const B64 = '" + raw.toString('base64') + "';\n"
    + 'let cv = null;\n'
    + 'export function photo() {\n  if (cv) return cv;\n  const bin = atob(B64), px = new Uint8ClampedArray(bin.length);\n  for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);\n'
    + "  cv = document.createElement('canvas');\n  cv.width = width;\n  cv.height = height;\n  cv.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(px, width, height), 0, 0);\n  return cv;\n}\n");
  console.log(JSON.stringify({ file: path.relative(root, out), width: w, height: h, import: "import { photo, width, height } from '../photos/" + id + ".js';" }));
} finally { fs.rmSync(a, { force: true }); fs.rmSync(b, { force: true }); }
