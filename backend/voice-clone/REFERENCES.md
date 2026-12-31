# voice-clone 外部来源

| 平台 | 官方网址 | 机构域名 | 用途 | 登录/权限 | 适用版本 | 最后核对 | 任务 |
|---|---|---|---|---|---|---|---|
| VoxCPM 源码仓库（OpenBMB） | https://github.com/OpenBMB/VoxCPM | github.com/OpenBMB | 推理接口 `VoxCPM(...)`、`generate(text, prompt_wav_path, prompt_text, reference_wav_path, cfg_value, inference_timesteps)`、极致克隆用法、Apple Silicon（mps）支持、Apache-2.0 许可 | 无 | VoxCPM2 | 2026-12-16 | TASK-20261216-001 |
| VoxCPM2 模型权重 | https://huggingface.co/openbmb/VoxCPM2 | huggingface.co/openbmb | 模型下载；实际下载 revision `7936080b41163874f38610f46f438e2c0757f9fd`，4,960,731,830 字节 | 公开，无需账号 | VoxCPM2 | 2026-12-31 | TASK-20261216-001、TASK-20261231-001 |
| VoxCPM2 模型权重（ModelScope，国内可直接访问） | https://modelscope.cn/models/OpenBMB/VoxCPM2 | modelscope.cn/OpenBMB | 模型下载的第二个地址；2026-12-31 核对：8 个模型文件的大小和 SHA-256 与 Hugging Face 的 `7936080b…` 以及本机文件完全相同，支持 Range 续传 | 公开，无需账号 | VoxCPM2 | 2026-12-31 | TASK-20261231-001 |
| voxcpm Python 包 | https://pypi.org/project/voxcpm/ | pypi.org | `pip install voxcpm==2.0.3`；依赖由 PyPI 解析，实测版本见 `engine/requirements.lock.txt`（torch 2.15.0、transformers 5.27.1 等） | 无 | 2.0.3 | 2026-12-16 | TASK-20261216-001 |
| Hugging Face Hub Python 库（2026-12-31 起下载模型不再用它，改为按清单直接下载文件） | https://huggingface.co/docs/huggingface_hub/guides/download | huggingface.co | `snapshot_download(repo_id, revision, local_dir)`、`HfApi().model_info(files_metadata=True)`、`HF_HOME`/`HF_HUB_OFFLINE` 环境变量 | 无 | 随 voxcpm 安装的版本 | 2026-12-16 | TASK-20261216-001 |
| uv（Astral） | https://docs.astral.sh/uv/ | astral.sh | 建虚拟环境、装包（`uv venv`、`uv pip install`、`UV_CACHE_DIR`）；没有 uv 时退回 `python -m venv` + pip | 无 | 本机已装版本 | 2026-12-16 | TASK-20261216-001 |

说明：

- 许可：VoxCPM 代码与 VoxCPM2 权重标注 Apache-2.0，可商用；克隆他人声音须取得本人同意（页面已提示）。
- 调研阶段对比过的备选（未采用，只作记录）：GPT-SoVITS（https://github.com/RVC-Boss/GPT-SoVITS）、Qwen3-TTS、IndexTTS。备选方案的版本与许可以各自官方仓库为准，本服务未使用，未逐项核实最新版本。
- LoRA 微调：官方仓库提供微调说明，本服务没有接入，Mac 上能否训练未验证（记在 TODO.md）。
