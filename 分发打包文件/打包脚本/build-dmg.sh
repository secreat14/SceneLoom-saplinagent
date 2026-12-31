#!/usr/bin/env bash
# 生成可以公开分发的 macOS 安装包：不含声音克隆模型、MiniMax 生成的媒体和任何个人内容（TASK-20261231-001）。
# 用法：bash 分发打包文件/打包脚本/build-dmg.sh <基础 dmg> <临时目录>
#   基础 dmg：以前打好的完整包，只取它里面重定位好的 ffmpeg / Python / Node / Codex / Go 和清理过的数据；不会改动它。
#   临时目录：放中间文件，约需 6 GB，用完可以删除。
# 版本号取自 sapling-app.json，成品写到 分发打包文件/。
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd "$HERE/../.." && pwd -P)"
BASE="$1"; WORK="$2"
VERSION="$(/usr/bin/plutil -extract version raw -o - "$ROOT/sapling-app.json")"
OUT="$ROOT/分发打包文件/ai视频工作台-macOS-arm64-$VERSION.dmg"
MNT="$WORK/base"; STAGE="$WORK/stage"; APP="$STAGE/.payload/app"
[ ! -e "$OUT" ] || { echo "已经有 $OUT，先改版本号或移走它"; exit 1; }
[ ! -e "$STAGE" ] || { echo "$STAGE 已存在，请换一个空的临时目录"; exit 1; }
mkdir -p "$MNT" "$APP"
hdiutil attach -readonly -nobrowse -noautoopen -noverify -mountpoint "$MNT" "$BASE" >/dev/null
trap 'hdiutil detach "$MNT" >/dev/null 2>&1 || true' EXIT

echo "[1/6] 复制基础内容（不含模型、旧浏览器缓存和 MiniMax 媒体）"
/usr/bin/rsync -a \
  --exclude='/data/voice-clone/models/' \
  --exclude='/.cache/ms-playwright/' \
  --exclude='/data/video-studio/sample-media/' \
  --exclude='/data/video-studio/music/*.mp3' \
  --exclude='/data/video-studio/episodes/ep01/audio/' --exclude='/data/video-studio/episodes/ep01/bgm/' \
  --exclude='/data/video-studio/episodes/ep01/bgm.json' --exclude='/data/video-studio/episodes/ep01/bgm.chain.json' \
  --exclude='/data/video-studio/episodes/ep01/out/' --exclude='/data/video-studio/episodes/ep01/render/' \
  --exclude='/data/video-studio/episodes/ep01/timeline.json' --exclude='/data/video-studio/episodes/ep01/shots/' --exclude='/data/video-studio/episodes/ep01/stills/' \
  "$MNT/.payload/app/" "$APP/"
mkdir -p "$APP/data/voice-clone/models"

echo "[2/6] 换成现在的源码和页面"
rm -rf "$APP/front/dist"  # 临时目录里的旧页面，下面复制刚构建的
for d in backend front contracts docs .agents licenses; do
  /usr/bin/rsync -a \
    --exclude='node_modules/' --exclude='.venv/' --exclude='.DS_Store' --exclude='ai-tasks/' --exclude='__pycache__/' \
    --exclude='/video-render/scene/episodes/' --exclude='/video-render/scene/assets/' --exclude='/video-render/scene/engine/episodes.gen.js' \
    --exclude='/mcp-runtime/REFERENCES.md' --exclude='/skills/teaching-video-episode/SKILL.md' \
    "$ROOT/$d/" "$APP/$d/"
done
for f in sapling-app.json THIRD_PARTY_NOTICES.md LICENSE README.md readme.html; do cp "$ROOT/$f" "$APP/$f"; done

echo "[3/6] 整理样例分集：只留脚本和分镜，画面都是“未做”，由用户自己渲染（旧结果会显示“需重做”）"
"$APP/.runtime/tool-store/node-v24.21.0-darwin-arm64/bin/node" -e '
  const fs = require("fs"), f = process.argv[1], b = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const s of b.shots) s.levels = { stills: { state: "todo" }, preview: { state: "todo" }, final: { state: "todo" } };
  b.composed = null; fs.writeFileSync(f, JSON.stringify(b, null, 2) + "\n");
' "$APP/data/video-studio/episodes/ep01/storyboard.json"

echo "[4/6] 去掉本机用户名路径（等长替换，不影响二进制）"
VPN="backend/clawtask-auth/vpn-tunnel/bin/clawtask-vpn"
{ (cd "$APP" && LC_ALL=C grep -rlaE "/Users/$USER" . --exclude-dir=node_modules --exclude-dir=.venv --exclude-dir=tool-store || true); } | while IFS= read -r f; do
  FAKE="$(printf '%*s' "${#USER}" '' | tr ' ' 'x')"; [ "$FAKE" != "$USER" ] || FAKE="$(printf '%s' "$FAKE" | tr x u)"
  LC_ALL=C /usr/bin/perl -pi -e "s|/Users/\Q$USER\E|/Users/$FAKE|g" "$APP/$f"; echo "  $f"
done
/usr/bin/codesign --force --sign - "$APP/$VPN"

ln -sfn "../../../../.runtime/tools/python3.12/Python.framework/Versions/3.12/bin/python3.12" "$APP/backend/voice-clone/.venv/bin/python"

echo "[5/6] 检查不该公开的内容"
bad=0; say(){ echo "  ✗ $1"; bad=1; }
[ -z "$(find "$APP/data/voice-clone/models" -type f)" ] || say "还有模型文件"
[ -z "$(find "$APP/data/voice-clone/profiles" "$APP/data/voice-clone/outputs" "$APP/logs" "$APP/data/workspace" "$APP/data/agent-runtime" "$APP/data/attachments" -type f 2>/dev/null)" ] || say "还有录音、对话或日志"
[ "$(find "$APP/local-secrets" -type f | wc -l | tr -d ' ')" = 1 ] || say "local-secrets 里有多余文件"
[ -z "$(find "$APP" -type f \( -iname '*.heic' -o -name '.DS_Store' \))" ] || say "还有私人素材"
[ -z "$(LC_ALL=C grep -rlaE "/Users/$USER" "$APP" --exclude-dir=.venv | head -3)" ] || say "还有本机路径"
[ -z "$(find "$APP" -type l -lname '/*' | grep -v node_modules | head -1)" ] || say "有指向本机的绝对链接"
[ -z "$(find "$APP/data" -type f \( -name '*.mp3' -o -name '*.mp4' \))" ] || say "还有 MiniMax 媒体或成片"
"$APP/backend/voice-clone/.venv/bin/python" -I -c 'import sys; assert sys.version_info[:2] == (3, 12)' || say "声音克隆的 Python 启动不了"
[ "$bad" = 0 ] || exit 1
echo "  ✓ 通过"

echo "[6/6] 生成 dmg"
SIZE="$(du -sk "$APP" | awk '{printf "%.1f", $1/1024/1024}')"
INST="$STAGE/安装 ai视频工作台.app"
/usr/bin/ditto "$MNT/安装 ai视频工作台.app" "$INST"
sed -e "s/__VERSION__/$VERSION/g" -e "s/__SIZE__/$SIZE/g" "$HERE/install-runner.sh" > "$INST/Contents/Resources/install-runner.sh"
chmod 755 "$INST/Contents/Resources/install-runner.sh"
sed -e "s/__VERSION__/$VERSION/g" -e "s/__SIZE__/$SIZE/g" "$HERE/使用说明.txt" > "$STAGE/使用说明.txt"
/usr/bin/xattr -cr "$INST"; /usr/bin/codesign --force --deep --sign - "$INST"; /usr/bin/codesign --verify --deep --strict "$INST"
hdiutil create -quiet -volname "ai视频工作台 $VERSION" -srcfolder "$STAGE" -fs APFS -format ULMO "$OUT"
(cd "$(dirname "$OUT")" && shasum -a 256 "$(basename "$OUT")" > "$(basename "$OUT").sha256")
echo "完成：$OUT"; echo "程序 $SIZE GB，dmg $(stat -f %z "$OUT" | awk '{printf "%.2f GiB", $1/2^30}')"
