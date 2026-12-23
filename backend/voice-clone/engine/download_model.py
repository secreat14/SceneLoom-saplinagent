"""下载 VoxCPM2 模型权重到项目内目录（TASK-20261216-001）。

用法：python download_model.py <目标目录> [仓库名]
只从 Hugging Face 官方仓库下载（默认 openbmb/VoxCPM2，Apache-2.0），已下载完整的文件会跳过。
进度按行输出 JSON：{"event": "file", "name": ..., "size": ...} / {"event": "done", "dir": ...}
"""
import json
import os
import sys


def main() -> int:
    if len(sys.argv) < 2:
        print(json.dumps({"event": "error", "message": "缺少目标目录"}), flush=True)
        return 2
    dest = os.path.abspath(sys.argv[1])
    repo = sys.argv[2] if len(sys.argv) > 2 else "openbmb/VoxCPM2"
    from huggingface_hub import HfApi, snapshot_download

    info = HfApi().model_info(repo, files_metadata=True)
    total = sum((s.size or 0) for s in info.siblings)
    print(json.dumps({"event": "plan", "repo": repo, "revision": info.sha, "bytes": total}), flush=True)
    os.makedirs(dest, exist_ok=True)
    snapshot_download(repo_id=repo, revision=info.sha, local_dir=dest)
    with open(os.path.join(dest, ".voice-clone-model.json"), "w", encoding="utf-8") as f:
        json.dump({"repo": repo, "revision": info.sha, "bytes": total}, f)
    print(json.dumps({"event": "done", "dir": dest, "revision": info.sha}), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
