#!/usr/bin/env bash
# 教学视频工作台安装入口（macOS）。先检查渲染所需的系统程序（只提示，不自动安装），再调用 Saplingagent 内核安装器。
# 失败会把退出码传给调用者；问题解决后可以直接重跑。
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"

warn() { printf '\n[教学视频工作台] %s\n[Teaching Video Studio] %s\n' "$1" "$2" >&2; }

if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  warn '未找到 ffmpeg/ffprobe：渲染与合成需要它们。可用 Homebrew 安装：brew install ffmpeg' \
       'ffmpeg/ffprobe not found. Rendering and composing need them. Install with Homebrew: brew install ffmpeg'
elif ! ffmpeg -hide_banner -encoders 2>/dev/null | grep -q ' libx264 '; then
  warn '当前 ffmpeg 不含 libx264 编码器，请安装完整版 ffmpeg（brew install ffmpeg）。' \
       'This ffmpeg lacks the libx264 encoder. Install a full build (brew install ffmpeg).'
fi
if [ ! -d "/Applications/Google Chrome.app" ] && [ ! -d "$HOME/Applications/Google Chrome.app" ]; then
  warn '未找到 Google Chrome：渲染需要 Chrome，或在 backend/video-render 下运行 npx playwright install chromium。' \
       'Google Chrome not found. Rendering needs Chrome, or run npx playwright install chromium in backend/video-render.'
fi

exec bash "$root/Saplingagent.sh" install --platform auto "$@"
