# 使用指南：怎么构建、怎么出片

本文件是操作手册；方案设计（为什么这么做）见 `DESIGN.md`。

## 1. 这是什么

用 three.js 代码建模 + 无头浏览器逐帧渲染，出 1920×1080 / 30 fps 的课程视频，配 TTS 旁白、连续配乐和烧录字幕。第 1 集已出片；第 2–8 集复用同一套资产、风格与模板。

## 2. 环境准备

| 需要 | 说明 |
|---|---|
| Node.js 22 | 脚本全部是 ESM（`.mjs` + `"type":"module"`） |
| ffmpeg / ffprobe | 需带 libx264、libass（烧录字幕）、libmp3lame |
| 中文字体 | 画面文字与字幕用 `Noto Sans CJK SC`（见 `style/tokens.js` 的 `FONT` / `SUBTITLE`）。系统没有时会回退到 Noto Sans SC / 思源黑体 / 苹方 / 微软雅黑，字幕外观会变 |
| npm 源 | `npm install` 装 three、esbuild、playwright |
| Playwright Chromium | `npx playwright install chromium`，渲染用 |
| GPU | 不需要。没有 GPU 时走 SwiftShader 软件渲染，约 0.5–0.7 秒/帧 |

```bash
cd course-video
npm install
npx playwright install chromium
```

`package-lock.json` 锁定了依赖版本。`node_modules` 不随包附带：esbuild、playwright 都含平台相关二进制，换操作系统要重装。

## 3. 生成顺序（出片管线）

严格按这个顺序，前一步的产物是后一步的输入。

| # | 步骤 | 命令 | 读什么 | 产出 | 第 1 集实测耗时 |
|---|---|---|---|---|---|
| 1 | 写旁白脚本 | 手写 | — | `script/epNN.json` | — |
| 2 | 逐句配音 | `node scripts/tts.mjs epNN` | `script/epNN.json` | `audio/epNN/<id>.mp3` + `manifest.json`（实测时长） | 32 句，约 2 分钟 |
| 3 | 排时间线 | `node scripts/build-timeline.mjs epNN` | 脚本 + manifest | `timeline/epNN.json`（起止时刻、字幕切分、总帧数） | 秒级 |
| 4 | 配乐铺底 | `node scripts/make-bgm.mjs epNN` | `audio/epNN/bgm.json` + `bgm/*.mp3` | `audio/epNN/bgm_bed.wav` | 约 20 秒 |
| 5 | 渲染画面 | `node scripts/render-all.mjs epNN 15` | `episodes/epNN.js` + 时间线 | `out/epNN/seg_XX.mp4` + `segments.json` | 5600 帧，约 65 分钟 |
| 6 | 合成 | `node scripts/compose.mjs epNN epNN_full.mp4` | 分段 + 配音 + 铺底 + 时间线 | `out/epNN_full.mp4` | 约 5 分钟 |
| 7 | 一致性校验 | `node scripts/check-consistency.mjs` | 全工程 | 12 项检查结果 | 约 1–2 分钟 |
| 8 | 成片验证 | `node scripts/verify.mjs epNN out/epNN_full.mp4` | 成片 + 时间线 | 规格 / 分段对齐 / 音画同步 / 响度 / 配乐 / 字幕 | 约 3 分钟 |
| 9 | 角色转面图（可选） | `node scripts/turnaround.mjs` | 资产 | `out/characters_turnaround.jpg` | 约 1 分钟 |

关键点：

- 第 2 步需要 `mcode-tools` CLI 与 Matrix 连接器（`batch_text_to_audio`）。**包内已带第 1 集的 32 句配音，不改旁白就不用跑这一步。**
- 第 3 步的时间线完全由配音实测时长算出，不写死秒数。改了旁白，重跑第 3 步之后必须重渲（动画挂在旁白的词上）。
- 第 5 步按 15 秒一段渲染，每段渲完立刻登记到 `out/epNN/segments.json`；中断或浏览器崩溃后**重跑同一条命令**即可续渲，已完成的分段会跳过。
- 第 6 步会检查分段是否首尾相接并恰好覆盖全片，不满足会直接报错。
- 第 4 步和第 6 步只动音频：改配乐只需重跑 4 → 6 → 8，**不用重渲**（第 1 集这次换连续配乐就是这么做的）。

## 4. 只改一样东西时重跑哪些

| 改了什么 | 重跑 |
|---|---|
| 配乐（换片段 / 改顺序 / 改音量） | 4 → 6 → 8 |
| 旁白文字 / 音色 / 语速 / 情绪 | 2 → 3 → 5 → 6 → 8 |
| 画面（道具、动作、机位） | 5 → 6 → 8；只改某一段就只重渲那一段：`node scripts/render.mjs epNN --from A --to B --out out/epNN/seg_XX.mp4` |
| 字幕样式 / 调色板 / 字体 | 5 → 6 → 8（`style/tokens.js` 是全季唯一风格来源） |
| 新增或修改资产模型 | 5 → 6 → 7（`check-consistency` 会发现指纹变化；确认无误后 `--update-lock` 更新基线） |

## 5. 目录说明

```
course-video/
├─ DESIGN.md              方案文档（一致性机制、五段落地、八集视觉方案、验证结果）
├─ GUIDE.md               本文件
├─ package.json           npm 脚本快捷方式
├─ package-lock.json      依赖版本锁定
├─ style/tokens.js        全季唯一风格来源：调色板、字体、灯光、相机、字幕样式、五段定义、规格
├─ engine/                stage 舞台 / build 建模工具 / anim 时间函数 / timeline 时间线 / entry 渲染入口
├─ assets/                资产库：robot、kid（两位主角）、computer、props，以及 index.js 注册表；assets.lock.json 是渲染指纹基线
├─ series/                全季共用：cameras 六个机位、hosts 主角、intro 片头卡、hud 进度条
├─ episodes/ep01.js       第 1 集编排（只写概念 / 例子 / 误解三段的道具与动作）
├─ script/ep01.json       旁白脚本 + 音色配置（voice_id / speed / emotion）
├─ audio/ep01/            逐句配音 <id>.mp3、manifest.json、bgm/ 配乐片段、bgm.json 拼接顺序、bgm_bed.wav（铺底成品）
├─ timeline/ep01.json     时间线 + 字幕切分（脚本生成，不要手改）
├─ scripts/               tts / build-timeline / make-bgm / render / render-all / compose / check-consistency / verify / turnaround
└─ out/                   分段视频、字幕、成片（可全部删除后重建）
```

## 6. 音频资产

**旁白**：`audio/ep01/` 下 32 个 mp3，文件名就是脚本里的句子 id（`q1–q4` 问题、`c1–c11` 概念、`e1–e6` 例子、`m1–m6` 误解、`s1–s5` 总结）。`manifest.json` 记录每句的文本、音色、语速、情绪、实测时长和来源 node_id；改了 `script/ep01.json` 里某句的文本或音色，`tts.mjs` 只会重配那几句。

**配乐**：`audio/ep01/bgm/` 下 11 个片段，`bgm.json` 决定顺序：

1. `bgm_i`（20.0 秒）
2. `clip_45`（21.9 秒）
3. `clip_38`（22.7 秒）
4. `long_i` 的前 20 秒
5. `clip_10`（20.4 秒）
6. `clip_13`（20.3 秒）
7. `clip_4`（17.1 秒）
8. `clip_30`（19.7 秒）
9. `clip_44`（22.1 秒）
10. `clip_41`（16.7 秒）
11. `clip_35`（17.1 秒）

`make-bgm.mjs` 的处理：每段先统一到 −23 LUFS → 接缝 2 秒等功率交叉淡化 → 整体压到 −33 LUFS → 片头（第一句旁白之前）抬起 6 dB → 片尾淡出 1.5 秒 → 截到时间线长度。11 段接起来 197.5 秒，够 186.667 秒用，整集没有重复段落。`bgm_bed.wav` 是产物，不随包附带，跑一次第 4 步就有。

**要换配乐**：把新片段放进 `audio/epNN/bgm/`，在 `bgm.json` 里排好顺序（每段可指定 `from` / `to` 秒数），然后跑 `make-bgm` → `compose` → `verify`。`crossfade`、`bed_lufs`、`intro_lift_db`、`fade_out` 也都在 `bgm.json` 里。

**生成新配乐的方法**（需要 `mcode-tools` + Matrix 连接器）：

```bash
# 1) 生成：每次最多 5 条，连续调用间隔约 24 秒
mcode-tools connector call connector__matrix__batch_text_to_music --args-file req.json
# req.json: {"requests":[{"prompt":"...","output_file":"clip_1","format":"mp3","bitrate":128000,"sample_rate":44100}]}

# 2) 下载
mcode-tools get_asset_url <node_id>        # → {"download_url": ...}，再下载到本地

# 3) 用音频理解模型筛查：每次最多 10 条
mcode-tools upload_temp_url <file>         # → {"temp_url": ...}
mcode-tools connector call connector__matrix__audios_understand --args-file check.json
# check.json: {"audio_info":[{"url":"...","mime_type":"audio/mpeg","prompt":"有没有人声演唱或说话？衔接是否自然？"}]}
```

筛选要求（都是踩过的坑）：

- 只要 10–22 秒的短曲。让模型出 90 秒以上的长曲，只要提示词带童趣 / 欢快，就一定长出人声演唱。
- 每段都要**全段**复核，只抽查中段会漏掉首尾的人声。
- 第一段要挑「开头 3 秒电平接近自身平均」的片段，否则片头配乐会明显偏弱。
- 判断「是不是机械循环」要用 30 秒以上的窗口；10 秒窗口会把正常节奏型误判成循环。
- 本次 11 段的生成提示词没有归档；以后生成时建议把 prompt 记进 `bgm.json` 的 `note`。

## 7. 加一集（ep02 … ep08）

1. 写 `script/epNN.json`：五段顺序必须与 `style/tokens.js` 的 `SEGMENTS` 一致；`tts` 是送去配音的文本，`sub` 是字幕文本（可以不同，例如「0 和 1」读作「零和一」）。
2. `node scripts/tts.mjs epNN` → `node scripts/build-timeline.mjs epNN`。
3. 复制 `episodes/ep01.js` 为 `episodes/epNN.js`：片头、HUD、机位、主角开场都不用改，只改「概念 / 例子 / 误解」三段的道具与动作，动作挂在旁白的词上（`L.at('c2', '键盘')`）。分集文件里不能出现颜色字面量、材质、灯光、相机参数，`check-consistency` 会拦下。
4. 配乐片段放进 `audio/epNN/bgm/`，写 `audio/epNN/bgm.json`，跑 `make-bgm`。
5. 新道具加进 `assets/` 并在 `assets/index.js` 注册，跑 `check-consistency`（首次会提示指纹变化，确认后用 `--update-lock` 更新基线）。
6. `render-all` → `compose` → `verify`。
7. 多集之后，`check-consistency` 会自动加上「跨集片头主角像素一致」的检查。

八集的内容规划见 `DESIGN.md` 第 5 节。

## 8. 已知限制与踩坑

- **配乐**：模型给不出长的纯器乐；用中置消除去人声，在单声道下混会抵消，不可靠。所以用「多段干净短曲 + 交叉淡化」。
- **渲染**：无 GPU 时 1080p 约 0.5–0.7 秒/帧，一集 3 分钟约 1 小时；单条命令最长 30 分钟，必须分段 + 落盘续渲。中途浏览器可能意外退出，重跑同一条命令即可。
- **不要开实时阴影**：每帧多花约 0.5 秒，改用脚下的接触阴影。
- **帧数取整**：`engine/entry.js` 用 `Math.round`；早先用 `Math.ceil` 会多渲 1 帧，导致 `compose` 报「分段未覆盖全片」。
- **ffmpeg 切片**：`make-bgm.mjs` 是整段解码后在脚本里切片。把 `-t` 放在 `-i` 前面、配合 `silenceremove…areverse…` 滤镜链，会输出空文件。
- **验证脚本的音画同步**用「期望包络互相关」，因为有配乐时绝对阈值法会被干扰。
- **字幕字体**依赖系统里的 `Noto Sans CJK SC`。
- **调用上限**：`batch_text_to_music` 单次最多 5 条；`audios_understand` 单次最多 10 条（超过会返回没有 results）。

## 9. 命令速查

```bash
npm install                                        # 装依赖
npx playwright install chromium                    # 装渲染用浏览器
node scripts/tts.mjs ep01                          # 配音（需要 mcode-tools）
node scripts/build-timeline.mjs ep01               # 排时间线
node scripts/make-bgm.mjs ep01                     # 配乐铺底
node scripts/render-all.mjs ep01 15                # 分段渲染（可续渲）
node scripts/render.mjs ep01 --from 30 --to 45 --out out/ep01/seg_02.mp4        # 只渲一段
node scripts/render.mjs ep01 --stills 1.5,6.2 --size 960x540 --outdir out/ep01/stills   # 抽帧看画面
node scripts/compose.mjs ep01 ep01_full.mp4        # 合成
node scripts/check-consistency.mjs                 # 一致性校验（--update-lock 更新资产基线）
node scripts/verify.mjs ep01 out/ep01_full.mp4     # 成片验证
node scripts/turnaround.mjs                        # 角色转面图
```

也可以用 `npm run tts / timeline / bgm / render / compose / verify / check / turnaround`。

## 10. 第 1 集这次的生成记录

- 旁白：32 句，音色 `Chinese (Mandarin)_Straightforward_Boy`、语速 1.0、情绪 `happy`，语音合计 163.80 秒。
- 时间线：186.667 秒 / 5600 帧；五段占比 10 / 36 / 22 / 16 / 15。
- 渲染：13 段（12 段各 450 帧 + 末段 200 帧），0.60–0.68 秒/帧。
- 配乐：11 段短曲拼接（见第 6 节），铺底实测 −33 LUFS。
- 成片：1920×1080 / 30 fps / 5600 帧 / 186.667 秒，H.264 + AAC，32.4 MB；整体 −16.1 LUFS，真峰值 −1.3 dBFS；84 条字幕全部烧录。
- 验证：`verify.mjs` 全部通过；`check-consistency.mjs` 12 项全过。
