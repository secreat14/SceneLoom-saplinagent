#!/usr/bin/env bash
set -euo pipefail

DMG_ROOT="${1:-}"
SRC_APP="$DMG_ROOT/.payload/app"
DEFAULT_DATA_DIR="$HOME/Applications/ai视频工作台-数据"
LAUNCHER_APP="$HOME/Applications/ai视频工作台.app"

clear
echo "============================================================"
echo "  ai视频工作台 · AI Video Studio (macOS arm64)"
echo "  版本：v__VERSION__ / Saplingagent 内核 1.0.3"
echo "  内置：ffmpeg/ffprobe + Python 3.12 + Node + Codex + Go"
echo "  （免装 Homebrew；声音克隆模型在应用里一键下载）"
echo "============================================================"
echo ""

if [ ! -d "$SRC_APP" ]; then
  echo "[错误] 未找到安装包内容：$SRC_APP"
  echo "请确保直接从已挂载的 DMG 窗口中双击「安装 ai视频工作台.app」。"
  exit 1
fi

ARCH="$(uname -m)"
if [ "$ARCH" != "arm64" ]; then
  echo "[警告] 本安装包内含 Apple Silicon (arm64) 运行时与动态库，当前机器架构为 $ARCH。"
  read -r -p "是否仍要继续安装？[y/N]: " ans
  [[ "${ans:-N}" =~ ^[Yy]$ ]] || exit 0
fi

OS_VER="$(sw_vers -productVersion)"
OS_MAJOR="${OS_VER%%.*}"
OS_MINOR="$(echo "$OS_VER" | cut -d. -f2)"
if [ "$OS_MAJOR" -lt 13 ] || { [ "$OS_MAJOR" -eq 13 ] && [ "$OS_MINOR" -lt 5 ]; }; then
  echo "[错误] 需要 macOS 13.5 及以上版本（当前 $OS_VER）。"
  exit 1
fi

echo "将安装到以下位置（无需管理员密码，全部环境与动态库独立保存在用户目录下）："
echo "  程序与环境：$DEFAULT_DATA_DIR"
echo "  启动器应用：$LAUNCHER_APP"
echo ""

FREE_KB="$(df -k "$HOME" | awk 'NR==2{print $4}')"
FREE_GB="$((FREE_KB / 1024 / 1024))"
echo "当前磁盘可用空间：约 ${FREE_GB} GB（程序约需 __SIZE__ GB；要用声音克隆，再留 5 GB 下载模型）"
if [ "$FREE_GB" -lt 10 ]; then
  echo "[警告] 磁盘空间可能不足，请确认是否继续。"
fi
echo ""

MODE="fresh"
if [ -d "$DEFAULT_DATA_DIR" ]; then
  echo "检测到已存在安装：$DEFAULT_DATA_DIR"
  echo "  1) 更新程序并保留你的密钥、录音、自建分集与对话数据（推荐）"
  echo "  2) 取消安装"
  read -r -p "请选择 [1-2, 默认 1]: " choice
  choice="${choice:-1}"
  if [ "$choice" != "1" ]; then
    echo "已取消安装。"
    exit 0
  fi
  MODE="update"
else
  read -r -p "按回车开始安装，或输入 q 取消：" go
  if [ "${go:-}" = "q" ] || [ "${go:-}" = "Q" ]; then
    echo "已取消安装。"
    exit 0
  fi
fi

mkdir -p "$HOME/Applications"

echo ""
echo "[1/5] 正在复制程序、自包含动态库与运行环境（约 __SIZE__ GB，请稍候 1–3 分钟）..."
if [ "$MODE" = "fresh" ]; then
  mkdir -p "$DEFAULT_DATA_DIR"
  /usr/bin/ditto "$SRC_APP" "$DEFAULT_DATA_DIR"
else
  /usr/bin/rsync -a \
    --exclude='/local-secrets/' \
    --exclude='/logs/' \
    --exclude='data/voice-clone/profiles/' \
    --exclude='data/voice-clone/outputs/' \
    --exclude='data/video-studio/episodes/' \
    --exclude='data/video-studio/edits/' \
    --exclude='data/video-studio/music/' \
    --exclude='data/video-studio/library/styles/' \
    --exclude='data/video-studio/episode-groups.json' \
    --exclude='data/video-studio/voice-default.json' \
    --exclude='data/agent-runtime/' \
    --exclude='data/workspace/' \
    --exclude='config/project.json' \
    --exclude='config/project-icon.png' \
    --exclude='config/ui-language.json' \
    "$SRC_APP/" "$DEFAULT_DATA_DIR/"
  if [ ! -d "$DEFAULT_DATA_DIR/data/video-studio/episodes/ep01" ] && [ -d "$SRC_APP/data/video-studio/episodes/ep01" ]; then
    /usr/bin/ditto "$SRC_APP/data/video-studio/episodes/ep01" "$DEFAULT_DATA_DIR/data/video-studio/episodes/ep01"
  fi
fi

echo "[2/5] 清理隔离标记并绑定内置 Python 3.12 / ffmpeg..."
/usr/bin/xattr -dr com.apple.quarantine "$DEFAULT_DATA_DIR" 2>/dev/null || true

BUNDLED_FF="$DEFAULT_DATA_DIR/.runtime/tools/ffmpeg/bin"
BUNDLED_PY_DIR="$DEFAULT_DATA_DIR/.runtime/tools/python3.12/Python.framework/Versions/3.12/bin"
BUNDLED_PY="$BUNDLED_PY_DIR/python3.12"
VENV="$DEFAULT_DATA_DIR/backend/voice-clone/.venv"

if [ -d "$VENV" ] && [ -x "$BUNDLED_PY" ]; then
  ln -sfn "../../../../.runtime/tools/python3.12/Python.framework/Versions/3.12/bin/python3.12" "$VENV/bin/python"
  ln -sf python "$VENV/bin/python3"
  ln -sf python "$VENV/bin/python3.12"
  if [ -f "$VENV/pyvenv.cfg" ]; then
    /usr/bin/perl -i -pe "s|^home = .*|home = $BUNDLED_PY_DIR|" "$VENV/pyvenv.cfg"
  fi
  for f in "$VENV/bin/"*; do
    [ -f "$f" ] && [ ! -L "$f" ] || continue
    first="$(head -c 256 "$f" | head -n 1 || true)"
    if [[ "$first" == "#!/"* && "$first" == *"backend/voice-clone/.venv/bin/python"* ]]; then
      /usr/bin/perl -i -pe "if (\$. == 1) { s|^#!.*backend/voice-clone/\.venv/bin/python.*|#!$VENV/bin/python| }" "$f" || true
    fi
  done
  if "$VENV/bin/python" -I -c 'import requests, voxcpm' >/dev/null 2>&1; then
    echo "  ✓ 内置 Python 3.12 与声音克隆环境自检通过"
  else
    echo "  ! 声音克隆环境自检没通过（其他功能不受影响），请把这一行告诉开发者"
  fi
fi

if [ -x "$BUNDLED_FF/ffmpeg" ] && "$BUNDLED_FF/ffmpeg" -version >/dev/null 2>&1; then
  echo "  ✓ 内置 ffmpeg / ffprobe（含 libx264 / aac / mp3）自检通过"
else
  echo "  ! 内置 ffmpeg 自检异常，请检查系统安全设置或尝试：brew install ffmpeg"
fi

echo "[3/5] 准备渲染浏览器（Playwright Chromium / Google Chrome）..."
if [ -d "/Applications/Google Chrome.app" ] || [ -d "$HOME/Applications/Google Chrome.app" ]; then
  echo "  ✓ 检测到本机已安装 Google Chrome"
elif [ -d "$DEFAULT_DATA_DIR/.cache/ms-playwright/chromium-1255" ]; then
  echo "  ✓ 检测到匹配的 Playwright Chromium 已就绪"
else
  echo "  未检测到 Google Chrome 或匹配的 Playwright Chromium (chromium-1255)。"
  read -r -p "  是否现在自动下载匹配的 Chromium（约 200 MB，需联网）？[Y/n]: " dl_cr
  if [[ "${dl_cr:-Y}" =~ ^[Yy]$ ]]; then
    NODE_BIN="$DEFAULT_DATA_DIR/.runtime/node-v24.21.0-darwin-arm64/bin"
    (
      cd "$DEFAULT_DATA_DIR/backend/video-render"
      export PATH="$NODE_BIN:$PATH"
      export PLAYWRIGHT_BROWSERS_PATH="$DEFAULT_DATA_DIR/.cache/ms-playwright"
      "$NODE_BIN/npx" playwright install chromium
    ) && echo "  ✓ Chromium 自动安装完成" || echo "  ! 自动下载失败，后续可安装 Google Chrome 作为渲染浏览器"
  fi
fi

echo "[4/5] 生成桌面级启动应用：$LAUNCHER_APP"
rm -rf "$LAUNCHER_APP"
TMP_SCRIPT="$(mktemp)"
cat > "$TMP_SCRIPT" <<APPLESCRIPT
on run
  tell application "Terminal"
    activate
    do script "/bin/bash " & quoted form of "$DEFAULT_DATA_DIR/start-app.sh"
  end tell
end run
APPLESCRIPT
/usr/bin/osacompile -o "$LAUNCHER_APP" "$TMP_SCRIPT"
rm -f "$TMP_SCRIPT"
if [ -f "$DEFAULT_DATA_DIR/ai视频工作台-icon.icns" ]; then
  cp "$DEFAULT_DATA_DIR/ai视频工作台-icon.icns" "$LAUNCHER_APP/Contents/Resources/applet.icns"
elif [ -f "$(dirname "$0")/applet.icns" ]; then
  cp "$(dirname "$0")/applet.icns" "$LAUNCHER_APP/Contents/Resources/applet.icns"
fi
/usr/bin/xattr -dr com.apple.quarantine "$LAUNCHER_APP" 2>/dev/null || true
/usr/bin/codesign --force --sign - "$LAUNCHER_APP" 2>/dev/null || true

echo "[5/5] 写入完成，自检结果："
echo "  • Node / Codex / Go : 内置便携版（无需另外安装）"
echo "  • ffmpeg / ffprobe  : 内置自包含动态库（无需 Homebrew）"
echo "  • Python 3.12       : 内置自包含框架 + .venv（无需 Homebrew）"
if [ -f "$DEFAULT_DATA_DIR/data/voice-clone/models/VoxCPM2/.voice-clone-model.json" ]; then
  echo "  • 声音克隆模型      : 之前已下载，继续使用"
else
  echo "  • 声音克隆模型      : 没有内置。要用时打开应用 → 素材库 → 音色素材 → 点「一键下载」（约 5 GB）"
  echo "                        模型名称 openbmb/VoxCPM2"
  echo "                        模型地址 https://huggingface.co/openbmb/VoxCPM2"
  echo "                                 https://modelscope.cn/models/OpenBMB/VoxCPM2（国内）"
fi
echo ""
echo "============================================================"
echo "  安装完成！"
echo "  启动应用：$LAUNCHER_APP"
echo "  数据目录：$DEFAULT_DATA_DIR"
echo "  配置 AI ：双击数据目录里的「配置AI.command」或在页面登录 Clawtask"
echo "  卸载方式：删除以上两个路径即可"
echo "============================================================"
echo ""
read -r -p "是否现在直接启动「ai视频工作台」？[Y/n]: " launch_now
if [[ "${launch_now:-Y}" =~ ^[Yy]$ ]]; then
  /usr/bin/open "$LAUNCHER_APP"
fi
