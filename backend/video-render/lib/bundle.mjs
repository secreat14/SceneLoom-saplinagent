// 打包：扫描 scene/episodes/ 生成分集注册表 → esbuild 打成一个 IIFE，注入无头浏览器页面。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SCENE, CACHE } from './paths.mjs';

import { episodeIds, episodeFiles, EP_ID } from './episodes.mjs';

const require = createRequire(import.meta.url);
export { episodeIds };

export function isEpisodeId(id) {
  return typeof id === 'string' && EP_ID.test(id);
}

function writeRegistry(ids) {
  const name = (id) => 'ep_' + id.replace(/[^a-z0-9_]/g, '_');
  const src = [
    '// 自动生成：由 backend/video-render/lib/bundle.mjs 按 scene/episodes/ 生成，请勿手改',
    "import { SERIES } from '../style/tokens.js';",
    ...ids.map((id) => `import { build as ${name(id)} } from '../episodes/${episodeFiles(id).entry}';`),
    // 片头的系列名称和本季集数（2026-12-21，TASK-20261221-004）：分集自己设过（时间线里有 series）就用它的，没设过保持默认值。
    // 名称空着时放一个空格：文字板不能是零宽
    'const SERIES0 = { ...SERIES };',
    "const on = (build) => (stage, timeline) => { const s = timeline?.series; Object.assign(SERIES, SERIES0, s ? { name: s.name || ' ', total: s.total } : {}); return build(stage, timeline); };",
    `export const EPISODES = { ${ids.map((id) => `'${id}': on(${name(id)})`).join(', ')} };`,
    ''
  ].join('\n');
  const file = path.join(SCENE, 'engine', 'episodes.gen.js');
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== src) fs.writeFileSync(file, src);
}

/** 打包并返回脚本源码。每次调用都会重新扫描分集目录，所以新增分集后无需重启服务。 */
export async function bundle() {
  writeRegistry(episodeIds());
  const esbuild = require('esbuild');
  fs.mkdirSync(CACHE, { recursive: true });
  const outfile = path.join(CACHE, 'entry.bundle.js');
  await esbuild.build({
    entryPoints: [path.join(SCENE, 'engine', 'entry.js')],
    bundle: true,
    format: 'iife',
    outfile,
    logLevel: 'warning',
    absWorkingDir: path.dirname(SCENE)
  });
  return fs.readFileSync(outfile, 'utf8');
}
