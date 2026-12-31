# voice-clone 运行、部署与回滚

- 环境：用户本机。Node 服务无第三方 npm 依赖；Python 引擎在项目内 `backend/voice-clone/.venv/`。需要系统 `ffmpeg`/`ffprobe`、Python 3.10–3.12，建议装 uv（更快）。推荐 Apple Silicon（mps）或 NVIDIA（cuda）；纯 CPU 能跑但很慢。实测 M5 Pro 48GB，合成时峰值约 15 GB 内存。
- 启动：运行管理器自动发现；手动 `node backend/voice-clone/server.mjs`。
- 下载模型和引擎：页面“素材库 → 音色素材”点“一键下载”，或 `POST /engine/install`。等价的手动步骤（在项目根目录）：

```bash
uv venv --python 3.12 backend/voice-clone/.venv
UV_CACHE_DIR=.cache/voice-clone/uv uv pip install --python backend/voice-clone/.venv/bin/python -r backend/voice-clone/engine/requirements.txt
backend/voice-clone/.venv/bin/python -I backend/voice-clone/engine/download_model.py data/voice-clone/models/VoxCPM2
```

  需要复现 2026-12-16 的环境时用 `engine/requirements.lock.txt` 代替 `requirements.txt`。
- 读取的敏感文件：无。模型公开下载，不需要 Hugging Face 或 ModelScope 账号。
- 部署前检查：`GET /health`；`GET /status` 的 `engine.ready` 为 true；交付包不含 `.venv/`、`data/voice-clone/`、`.cache/voice-clone/`（都被 Git 忽略，用户机器上重新安装）。
- 部署后人工确认：在“声音克隆”页写一段 10–20 秒的话并保存，照着录音，点“生成”，再试听一句，确认像本人；再把一集旁白设为这个音色，配音并试听。合成不扣费。
- 回滚：恢复上一版源码后重启。音色、录音和试听结果在 `data/voice-clone/` 中不受影响。要彻底移除：删除 `backend/voice-clone/.venv/`、`data/voice-clone/models/`、`.cache/voice-clone/`（约 7 GB），音色目录按需保留；用过克隆音色的分集要在页面改回其他音色再配音。
- 换模型版本：改 `engine/model.json`（revision、地址、每个文件的大小和 SHA-256），删除模型目录后重新点“一键下载”。
- macOS 安装包（dmg）带 `.venv/`，不带模型；打包脚本和说明在 `分发打包文件/打包脚本/`。
