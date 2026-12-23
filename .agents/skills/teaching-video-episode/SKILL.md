---
name: teaching-video-episode
description: Write or revise the three.js scene code (backend/video-render/scene/episodes/<id>/index.js plus one file per shot in <id>/shots/, or a single <id>.js) for a teaching-video episode in this project, e.g. "为 ep02 编排画面" / "write the scene for ep02" / "让第 3 集的机器人在讲误解时摇头". Also use when the user asks to fix a failed scene-code check or consistency check. Not for narration text only (the user edits that in the studio page) and not for changing existing characters or props (that is an asset change; see section 5).
---

# 教学视频分集画面编排

本应用把教学视频拆成五层：旁白脚本（用户写）→ 配音（video-voice）→ 时间线（video-studio）→ **画面编排代码（你写）** → 渲染/合成/校验（video-render、video-compose）。素材（角色和道具都是素材）、配色、灯光、机位、片头、HUD 是共用的，分集代码只写"这一集讲什么、怎么动"。这样同一个角色在哪一集都长得一样。**谁出场由分镜决定**：`storyboard.json` 里 `brief.cast` 是本集角色，每个镜头的 `cast` 是这个镜头的角色，可以是素材库里任何一个素材，也可以是还没做出来的名字（如“老师”）。没写角色就是没有角色，不要默认放机器人和孩子（2026-12-21）。

开始前先读：`contracts/video-episode.mjs`（脚本格式、字幕设置、校验规则）、`backend/video-render/CONTRACT.md`、范例 `backend/video-render/scene/episodes/ep01/`（外壳 `index.js` + `shots/` 下 12 个镜头文件）和 `scene/engine/shots.js`。按项目规则给出规则阅读回执。

## 1. 先拿到时间线

分集代码只引用"某句旁白的某个词"，从不写死秒数。所以必须先有该集的时间线：

1. 读 `data/video-studio/episodes/<id>/script.json` 了解每句的 `id`、`tts`、`sub`，再读 `storyboard.json`（或 `video_storyboard_get`）看每个镜头有哪几句、画面说明、机位、角色和素材。机位是用户随手写的文字（如“从桌面往上摇”），按意思换算成机位数值。**一集就是一串镜头，不分“问题 / 概念 / 例子 / 总结”这类段落**（2026-12-21）：脚本的 `segments` 只有一项（id 为 `shot`），不要自己加段。
2. 读 `data/video-studio/episodes/<id>/timeline.json`。没有时让用户在工作台点"配音 ▶"再点"时间线 ▶"。也可以调 MCP 工具 `video_episode_run {id, format:'landscape', steps:['voice','timeline']}`，然后用 `video_job_get` 等待结果；`video_episode_get` 和 `video_episode_timeline_get` 可以直接读脚本和时间线。配音需要用户自己的 MiniMax Key。没有 Key 时不要绕过；时间线会报 `VOICE_MISSING`。

## 2. 文件骨架

一集拆成**外壳 + 镜头文件**（推荐，打包时按文件夹名自动注册）：

```text
backend/video-render/scene/episodes/<id>/
  index.js              外壳：export function build(stage, timeline)。跨镜头的东西：机位、角色站位与动作、片头、HUD、
                        贯穿多个镜头的道具（屏幕、设备、管道、标签……）
  shots/<镜头 id>.js     每个分镜镜头一个文件，文件名 = storyboard.json 里的镜头 id
```

镜头文件只放**只在这个镜头里出现**的画面元素：

```js
import { show } from '../../../engine/anim.js';
import { setScale } from '../../../engine/build.js';
import { createBubble } from '../../../assets/index.js';

export const shot = { id: 'shot-2', lines: ['s3', 's4'] };   // id 与文件名一致；lines 与分镜一致
export function build({ scene, k, A, L, timeline, stage, window }) {   // window = {t0, t1}：这个镜头的起止秒
  // scene 是这个镜头自己的组：只在镜头时间窗（前后各 0.5 秒）内可见
  const b = createBubble([{ text: '打字？', size: 1 }], { size: 0.42 }); scene.add(b);
  return { update(t) { setScale(b, show(t, L('s3').start, L('s4').start - 0.25)); } };
}
```

外壳里用 `createShots(scene, timeline, SHOTS)`（`engine/shots.js`）登记镜头文件，按分镜顺序 import；在原本创建这些元素的位置调 `cut.build('<镜头 id>', ctx)`，最后 `cut.rest(ctx)`，`update(t)` 里调 `cut.update(t)`。`ctx.k` 是外壳算好的关键时刻，镜头文件直接用，保证与主角动作对齐。

- 改一个镜头的画面只改它的镜头文件：分镜里只有这个镜头和前后相邻镜头会标为“场景代码改过”需重做。改外壳、素材、全季模块或风格源码会让整集都需重做，改之前先告诉用户。
- 一个元素跨了多个镜头（如例子里快放和慢放都用的光点），放外壳，不要放进某个镜头文件，否则会在镜头窗外被隐藏。
- 镜头 id 或台词划分变了（`video_storyboard_save_shots`），同步改镜头文件名和 `shot.lines`。
- 也可以仍用单文件 `scene/episodes/<id>.js`（同名时文件夹优先）；那样任何改动都会让整集需重做。

外壳骨架（`<id>/index.js`）：

```js
import { PALETTE, FONT } from '../../style/tokens.js';
import { prog, easeOut, easeInOut, pop, show, bump, wobble, span, kf } from '../../engine/anim.js';
import { setScale, slab, mesh, sphere, M, createBoard, drawIcon } from '../../engine/build.js';
import { makeCue } from '../../engine/timeline.js';
import { createShots } from '../../engine/shots.js';
import { makeAssets, createPill, createBubble, createStamp, createStepChip, createFlow, createDot } from '../../assets/index.js';
import { CAM, drift } from '../../series/cameras.js';
import { createIntro } from '../../series/intro.js';   // 片头时长为 0（没有片头）时不要这行
import { createHud } from '../../series/hud.js';
import * as shot1 from './shots/shot-1.js';   // ……每个镜头一行，按分镜顺序
import * as shot2 from './shots/shot-2.js';
export const SHOTS = [shot1, shot2 /* , … */];
// 每个镜头用哪个全季机位：远 concept(15.8)、中 summary(13.6) / example(13.2)、近 misconception(11.8) / question(11.5)
const CAMERA = { 'shot-1': 'question', 'shot-2': 'concept' };

export function build(stage, timeline) {
  const { scene } = stage;
  const L = makeCue(timeline);                 // L('s1') → {start, dur, end}；L.at('s1', '某个词', lead) → 秒
  const T0 = timeline.segments[0].start;       // 片头结束、正片开始
  const END = timeline.duration;
  const A = makeAssets(['laptop', 'monitor']); // 分镜里的角色和道具；只能用注册表里的名字
  for (const x of Object.values(A)) scene.add(x.group);
  const intro = T0 > 0.5 ? createIntro(timeline, T0 - 0.3) : null; if (intro) scene.add(intro.group);
  const camKey = (t, cam) => [t, [...cam.pos, ...cam.look]];
  const camKeys = [camKey(0, CAM.intro), ...SHOTS.map(({ shot }, i) => camKey(i ? L(shot.lines[0]).start : T0, CAM[CAMERA[shot.id]] || CAM.concept))];
  const hud = createHud(stage.hud, timeline, stage.frame);
  stage.hud.children.at(-1).children[0].visible = false;   // 不画左上角的段落条，只留右上角的进度点
  const k = { /* 镜头文件要用的关键时刻 */ };
  const cut = createShots(scene, timeline, SHOTS);
  const ctx = { stage, timeline, L, A, k };
  // ……在这里创建跨镜头的板子、标签，并 scene.add(...)；只属于某个镜头的东西写进它的镜头文件
  cut.rest(ctx);

  function update(t) {                          // t 秒 → 画面；必须是纯函数
    const ck = kf(t, camKeys, 1.1);
    stage.setCamera(drift(ck.slice(0, 3), t), ck.slice(3));
    // 角色和道具：A.laptop.group.position/rotation；A.laptop.animate(t, {…})（参数见素材文件的类注释）；
    // 进出场：setScale(A.laptop.group, show(t, 出现时刻, 消失时刻))，时刻取自它出场的镜头
    intro?.update(t);
    cut.update(t);
    hud.update(t);
  }
  return { update, duration: END, fps: timeline.fps };
}
```

- `createHud` 后面那行 `visible = false` 不能少：共用 HUD 会按 `timeline.segments` 画一个段落条，只有镜头的分集没有段落名，不关会留一个空牌子（检查会拦）。不要为此改 `series/hud.js`：改共用文件会让所有已完成的分集都变成需重做。
- **角色里有机器人（`robot`）或孩子（`kid`）时**，不要用 `makeAssets` 造，改用 `import { createHosts, introPose, hostsEntrance } from '../../series/hosts.js'` 和 `const { robot, kid } = createHosts(scene)`，造型、朝向、进场动作才和其他分集一致（检查会拦）。只要其中一个时，另一个设 `group.visible = false`。两个都不出场就完全不用这个文件。
- **片头**：系列名称、第几集、进度点个数、片头时长、句间停顿都是分集设置（页面“编辑大纲 → 片头、停顿和风格”，或 `video_storyboard_save_brief` 的 `intro`），写进脚本和时间线，代码不用管，也不要写死 2.6 秒：一律用 `timeline.segments[0].start`。
- 机位按镜头给，不按段落给。需要特写时在 CAM 机位基础上小幅偏移。
- **2026-12-21 以前建的分集**（`script.template` 不是 `shots`）脚本里仍有几段，外壳用 `S.question.start`、`cameraKeys(timeline)` 这类按段落取的时刻。改这些分集时沿用它们原来的写法，不要把旧脚本改成一段，否则整集要重写重渲；写代码前先看 `script.json` 里实际有哪些段（可能比模板少），没有的段不要引用。页面上这些分集也只显示一串镜头，跟用户说话时用“第几个镜头”，不要说段落名。

## 3. 硬规则（检查会拦截）

- **只用注册表资产**：`makeAssets([...])` 取角色和道具；可用名字见 `scene/assets/index.js` 的 `ASSETS`。临时图形用 `engine/build.js` 的 `slab/mesh/sphere/M` 和 `assets/index.js` 的 `createPill/createBubble/createStamp/createStepChip/createFlow/createDot/createTube`。不得 `new THREE.Mesh/…Geometry/…Material`，也不得用 `THREE['…']` 绕过。
- **只用调色板**：颜色写 `PALETTE.teal` 这类名字。分集文件里不能出现 `#rrggbb`、`0x…` 或 `rgb(...)`。这样换风格（风格库）时整集会跟着变色；在模块顶层把 `PALETTE.x` 存进常量也不行，必须在 `build()` 里取值。
- **不加灯光、不建相机**：灯光由 engine/stage.js 统一，机位只通过 `stage.setCamera(pos, look)` 设，取值用 `cameraKeys` 加 `drift`。需要特写时，在 CAM 机位基础上做小幅偏移插值。
- **纯函数**：`update(t)` 不能读写上一帧状态，不能用 `Math.random()`、`Date`、`performance`、计时器、`fetch` 或任何 I/O。所有动画由 `t` 和时间线推出（`show/span/bump/wobble/kf/prog`）。
- **时刻来自旁白**：用 `L('c3').start`、`L.at('c3', '处理')`，不要写 `12.4` 这类魔法秒数。片头之后的固定偏移（如 `+0.3`）可以。
- **竖屏**：画面会保持横向视野，`stage.setCamera` 在竖屏时自动换成竖屏机位（往前推、抬高俯视，见 `style/tokens.js` 的 `PORTRAIT_CAMERA`），分集代码照常给横屏机位。舞台中心约 ±4.4 宽的范围内的内容横竖屏都能看到，重要元素不要放到 |x|>4。需要竖屏单独排布时，用 `stage.frame.aspect < 1` 判断。HUD 和字幕由公共代码处理（字幕的字号、位置、双语等是分集设置），不要自己画字幕。
- **不分段**：不要在画面里加“问题 / 概念 / 例子 / 误解 / 总结”这类段落标签或分段条，除非用户自己要。

## 4. 自检与交付

1. 静态检查：MCP `video_episode_lint {id}`（或 `POST /api/video/episodes/<id>/lint`），或在工作台点"检查编排代码"。也可以在 `backend/video-render` 下运行 `node lib/check.mjs`。必须全部 ✔。
2. 抽帧：工作台"抽帧预览"（横、竖屏各一次），或 MCP `video_episode_stills {id, format, times}`，再用 `video_job_get {jobId, peer:'video-render', waitSeconds:60}` 等它完成。产物在 `data/video-studio/episodes/<id>/stills/`。用读图工具实际查看：主角是否在画内，道具是否与旁白同步出现，字幕是否被遮挡。没看图不能说"画面正确"。
3. 告诉用户可以点"一键出片"。整集渲染需要几分钟，是否接受成片由用户决定。

## 5. 不在本技能范围

剪辑、风格、素材库的操作见技能 `teaching-video-studio`。

**分镜里标了“待新建”的角色和道具**是用户已经点名要的，直接按下面“一个素材一个文件”建模，不用再确认；建好后把分镜里的名字换成新素材名（`video_storyboard_save_brief` 的 `cast`、`video_shot_save` 的 `cast` / `assets`，用这个角色配音的台词同时换 `speaker`），再写画面代码。造型没说清时按画面说明和观众来定，做完抽一帧给用户看。

改已有的角色、道具、配色或机位，属于共用资产变更。要改 `scene/assets/`、`scene/style/`、`scene/series/`，并在用户确认后运行一致性校验的"确认变化并更新基线"（会重写 `scene/assets.lock.json`）。动手前先和用户确认，因为这会改变已出片的所有集。

新建素材时一个素材一个文件：`scene/assets/<素材名>.js` 只放这一个类，在 `scene/assets/index.js` 里 import 并加进 `ASSETS`。素材快照按单个素材的源文件保存和恢复，多个素材放在同一个文件里会让恢复互相牵连。通用构件（不是注册资产）放在 `props.js`。

## 6. 素材速查与编排经验（2026-12-11 借鉴旧作 8 集《计算机素养课》）

素材库共 36 个，先用 `video_assets_catalog` 查。每个素材的 `animate(t, {...})` 参数写在它自己文件的类注释里。下表是从旧作第 2–8 集导入的 22 个道具，造型与旧作成片一致：

| 主题 | 素材：`animate` 参数 |
|---|---|
| 表示与计算 | `pixelwall` 像素墙：`{bits[64], fill, dim}`；`bitrow` 八位开关、`bitpair` 两位开关：`{bits[]}`（小数表示正在拨）；`clock` 时钟：`{beats}`；`counter` 计数器：`{value, label}` |
| 存储 | `desk` 工作台（内存）：`{power}`；`warehouse` 仓库（硬盘）：`{active}`；`bag` 书包：`{open}`；`book` 作文本：`{written}` |
| 程序与步骤 | `stepcard` 步骤卡：`{index, text, state: idle/active/done/bad}`；`teacup` 茶杯：`{tea, leaf, float, good}`；`kettle` 水壶：`{tilt, pour}`；`bug` 小虫子：`{on}` |
| 网络 | `router` 路由器：`{active}`；`server` 服务器：`{active}`；`parcel` 包裹：`{num}`；`cloud` 云（字牌固定写“云”，英文分集别让字牌入镜） |
| 机器学习 | `photocard` 照片卡：`{kind: cat/dog, tag}`；`divider` 分界线：`{x, angle}` |
| 上网安全 | `shield` 盾牌：`{on}`；`padlock` 锁：`{open}`；`phone` 手机：`{title, code, warn}` |
| 设备（2026-12-11 新建） | `laptop` 笔记本电脑：`{open}`，屏幕用 `draw(fn)` 每帧重画（同 `monitor`） |

- 旧作里的 `cup`（茶杯）在本项目叫 `teacup`（`cup` 是透明水杯），`lock` 叫 `padlock`。
- `bug.animate` 会改整个组的缩放，`divider.animate` 会改 `group.position.x`。还要另外控制出场缩放或位置时，把它的 `group` 放进一个外层 `THREE.Group` 再动外层。
- 写在画布上的文字（`counter`、`stepcard`、`parcel`、`photocard`、`phone`）字号固定，步骤卡文字约 6 个汉字以内，手机标题约 5 个汉字以内。

旧作抽帧复查时返工过的地方，编排时直接避开：

1. **标签别压住道具**：讲概念、举例子的镜头里， `createPill` 标签要和道具、算式牌、步骤卡错开（旧作第 3、5、6 集都因此重渲）。看 `video_episode_stills` 的多张帧，比只看一两帧更容易发现。
2. **道具多的镜头把主角收进画面**：道具多时把角色的站位往里收，不要让画面边缘切掉角色（竖屏更要注意 |x|>4 的内容）。
3. **机位近的镜头少放东西**：只留规则牌和标签，隐藏会和角色重叠的道具。
4. **画面方向和旁白一致**：旁白里的“左/右/先/后”要和道具实际位置一致（旧作第 7 集猫在左、狗在右，旁白却说“往左挪”，最后改旁白重配）。用 `L.at()` 挂动作时顺便核对。
5. **片头标题别太长**：`series/intro.js` 已在 2026-12-11 从旧作搬来“标题过长等比缩小”（限宽 5.5，约 7 个汉字以内原大小）。超长标题不会越出卡片，但字会变小；十个字以上或长英文标题仍建议抽一帧片头看看是否还看得清。

## 7. 无旁白的 2D 大字卡片（2026-12-11，示例 `sapling-power`）

没有旁白、画面是全屏 2D 动画（大字卡、界面演示、鼓点剪辑）的片子也按分集来做，参照 `scene/episodes/sapling-power/`：

1. **脚本**：每句写 `hold`（秒），不配音；`tts/sub/sub2` 写画面上的字（用作字幕轨）。`segments[0]` 的 `pre/post`、脚本 `gap` 设 0，让各句首尾相接；正片从片头结束后开始（不要片头就把 `intro.seconds` 设为 0，正片从 0 秒开始）。字幕设 `burn:false`（画面里已经有字），需要双语字幕轨就 `bilingual:true`。
2. **全屏 2D 画布**：外壳用 `createBoard({ lines: [], size: 1, fixed: [W / FONT.canvasPx, H / FONT.canvasPx], pad: [0, 0], custom: (c) => { ctx = c; } })` 建一块和成片同像素的画布，按 `stage.frame` 缩放后挂到 `stage.hud`，`stage.platform.visible = false`；每帧画完设 `board.material.map.needsUpdate = true`。不用新建网格或材质，不改共用模块。
3. **颜色**：仍然只能来自 `PALETTE`。给这类片子在风格库建专用风格（示例 `store-power`），在分集自己的工具文件里把调色板的键映射成用途（背景、主文字、强调色……）；需要透明度时把 `#RRGGBB` 拼成 `#RRGGBBAA`，不要写 `rgba(`。
4. **鼓点对齐**：节奏写在分集自己的 `beats.js`（BPM、每小节放什么、冲击点）；镜头文件用 `b(小节, 拍)` 定时间；各句 hold 按拍长换算，外壳核对每个镜头起点和鼓点表一致（不一致直接报错）。配乐用同一份鼓点表合成或按 128 BPM 生成后导入配乐库，曲子第 1 拍在 0 秒；bgm.json 设 `bed_lufs` ≈ −14、`intro_lift_db` 0，片长不要超过曲子（去掉尾部静音后）。
5. **复用**：做同类新片时复制 `sapling-power/` 为新分集，改 `beats.js`、镜头文件和脚本 hold；`kit.js` 里的砸字、裂屏、震屏、闪光、速度线、终端打勾、对话气泡、光标点击可以直接用。新分集不分段，全部句子放在一项 `shot` 里；`sapling-power` 的脚本是旧的分段写法，只复制画面代码，不复制脚本的段落。
