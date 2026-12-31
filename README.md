# ai视频工作台 · AI Video Studio

面向需要制作教学视频的人：写旁白脚本，用 three.js 代码编排画面，在本机生成横屏 16:9 或竖屏 9:16 的成片，带配音、配乐和字幕。角色、道具、配色和机位都是全季共用的代码，所以每一集的人物完全一致。

For people who make teaching videos. Write a narration script, arrange the scene in three.js code, and export a landscape 16:9 or portrait 9:16 video with narration, music and subtitles on your own Mac. The cast, props, palette and cameras are shared code, so characters are identical in every episode.

本应用基于 [Saplingagent](https://github.com/extendmachine/Saplingagent) 内核 1.0.3 构建（MIT）。内核自带的说明保留在 [README.saplingagent.md](README.saplingagent.md) 和 [README.saplingagent.zh-CN.md](README.saplingagent.zh-CN.md)。

## 下载安装包 / Download

Apple 芯片的 Mac 可以直接下载打包好的安装包，不用装 ffmpeg、Python 或 Node：[Releases](https://github.com/secreat14/SceneLoom-saplinagent/releases)。双击 dmg 里的“安装 ai视频工作台”，按提示操作。安装包没有苹果开发者签名，第一次打开会被 macOS 拦下，到“系统设置 → 隐私与安全性”点“仍要打开”。声音克隆模型（约 5 GB）不在安装包里，在 素材库 → 音色素材 点“一键下载”。

On an Apple silicon Mac you can install the packaged app from [Releases](https://github.com/secreat14/SceneLoom-saplinagent/releases) without setting up ffmpeg, Python or Node. It is not signed with an Apple Developer ID, so on first open go to System Settings → Privacy & Security and choose Open Anyway. The voice-cloning model (about 5 GB) is downloaded separately inside the app.

下面是从源码安装的说明。/ The rest of this page covers installing from source.

## 系统与依赖 / Requirements

| 需要 | 说明 |
|---|---|
| macOS 13.5 及以上 | Apple 芯片或 Intel。目前只声明并验证了 macOS。 |
| ffmpeg / ffprobe（含 libx264） | `brew install ffmpeg`。不随包附带。字幕在画面内绘制，不需要 libass。 |
| Google Chrome | 无头渲染用。也可以在 `backend/video-render` 下运行 `npx playwright install chromium`。 |
| Node.js | 由安装器准备（项目内运行时或每用户共享工具库），不需要自己安装。 |
| MiniMax API Key（可选） | 只在为新句子或改过的句子配音时需要。由你自己申请，费用计入你的账户。 |
| AI 模型账户（可选） | 只在让 AI 编排新分集画面时需要，在安装时的设置页里配置。 |

npm 依赖按各目录的 `package-lock.json` 安装：`front/`、`kernel/`、`backend/agent-runtime`、`backend/app-builder`、`backend/mcp-runtime`、`backend/video-render`（three 0.170.0、playwright 1.65.2、esbuild 0.25.12）。其余 video-* 服务没有第三方依赖。

## 安装与首次配置 / Install and first setup

```bash
bash build.sh
```

1. `build.sh` 先检查 ffmpeg 和 Chrome，缺少时给出提示，然后调用 `Saplingagent.sh install`。
2. 按提示选择语言，在打开的本地设置页里配置 AI 账户。不配置 AI 也能对已有分集出片。
3. 安装完成后打开生成的应用（或运行 `bash Saplingagent.sh start`）。

安装失败时，按提示解决问题后重新运行 `bash build.sh` 即可。

## 使用 / Usage

1. 主页面就是工作台。左侧是分集列表，里面有样例"第 1 集"。
2. 选择 **横屏 16:9** 或 **竖屏 9:16**，点 **一键出片**。依次运行：配音 → 时间线 → 渲染 → 合成 → 校验。也可以单独运行某一步。
3. 新的一集：**新建分集** → 填镜头数，在左侧列表增减镜头、写每个镜头的旁白 → 在 **配音设置** 填写 MiniMax Key → 运行配音和时间线 → 在对话里说"为 ep02 编排画面" → 一键出片。
4. 成片可以在页面里播放，也可以下载 MP4 和 SRT。**一致性校验** 用来检查画面代码规则、资产指纹、同帧复现和跨集主角是否一致。

## 数据位置 / Where data lives

| 内容 | 位置 |
|---|---|
| 分集脚本、配音、配乐、时间线、渲染分段、成片 | `data/video-studio/episodes/<id>/` |
| 每集画面代码 | `backend/video-render/scene/episodes/<id>.js` |
| 剪辑工程与导出 | `data/video-studio/edits/<id>/` |
| 自定义风格、缩略图、素材快照 | `data/video-studio/library/` |
| 配音 API Key | `local-secrets/api-keys/tts-minimax.json`（权限 600，不进 Git、不会显示） |
| 配音设置（区域、模型） | `config/video-voice.json` |
| 日志（保留 30 天） | `logs/<服务名>/` |

备份时，复制 `data/video-studio/` 和 `backend/video-render/scene/` 即可。素材库会把全部建模源码自动存成快照（`data/video-studio/library/snapshots/`），可以在"素材库"页面恢复。

## 启动与停止 / Start and stop

- 启动：打开安装时生成的应用，或运行 `bash Saplingagent.sh start`。五个视频服务（video-studio、video-render、video-voice、video-compose、video-library）会被自动发现并与应用一起启动。
- 重启：在应用的 设置 → 运行 里选择"重启应用"。
- 停止：退出应用（Command-Q）。关闭浏览器标签页不会停止服务。

## 文档 / Documentation

- 产品定位：[docs/positioning.html](docs/positioning.html)
- 接口审阅：[docs/api-interfaces.html#teaching-video](docs/api-interfaces.html)
- 服务说明：[services/README.md](services/README.md)
- AI 编排技能：[.agents/skills/teaching-video-episode/SKILL.md](.agents/skills/teaching-video-episode/SKILL.md)
- AI 操作工作台（出片、剪辑、风格、素材，经 MCP `video_*` 工具）：[.agents/skills/teaching-video-studio/SKILL.md](.agents/skills/teaching-video-studio/SKILL.md)

## 许可 / License

应用自有部分为商业授权（专有）；随附的 Saplingagent 内核与基线文件适用 MIT。详见 [LICENSE](LICENSE)、[NOTICE](NOTICE) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

Application code is proprietary (commercial license); the included Saplingagent kernel and baseline files are MIT. See LICENSE.
