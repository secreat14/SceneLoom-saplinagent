"""下载声音克隆模型（TASK-20261231-001）。

用法：python download_model.py <目标目录> [清单文件，默认同目录的 model.json]
清单里写着模型名称、官方下载地址、每个文件的大小和 SHA-256。
- 先试各个地址的速度，用快的那个；连不上、断线或太慢就自动换另一个。
- 没下完的部分留在 <目标目录>/.download/，再运行一次会接着下。两个地址的文件内容相同，换地址也能接着下。
- 每个文件下完都核对 SHA-256，全部对上才写完成标记 .voice-clone-model.json。
进度按行输出 JSON：{"event": "plan" | "source" | "progress" | "verify" | "done" | "error", ...}
"""
import hashlib
import json
import os
import shutil
import sys
import threading
import time

import requests

MARKER = ".voice-clone-model.json"
CHUNK = 1 << 20
PROBE_BYTES = 6 << 20      # 试速度时每个地址最多取这么多
PROBE_SECONDS = 6
SLOW = 200 * 1024          # 低于这个速度（字节/秒）就看看另一个地址是不是更快
SLOW_CHECK = 45            # 两次“是不是太慢”检查至少隔这么多秒
MAX_FAILS = 8              # 连续这么多次没有进展就停下来
SPARE = 500 * 1000 * 1000  # 下载后至少还要剩这么多磁盘空间


class DownloadError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


class BadContent(Exception):
    """收到的内容和清单对不上"""


class Slow(Exception):
    """当前地址太慢，换一个"""


def emit(event, **data):
    print(json.dumps({"event": event, **data}, ensure_ascii=False), flush=True)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 22), b""):
            h.update(block)
    return h.hexdigest()


def size_of(path):
    try:
        return os.path.getsize(path)
    except OSError:
        return 0


class Downloader:
    def __init__(self, dest, manifest):
        self.dest = dest
        self.m = manifest
        self.parts = os.path.join(dest, ".download")
        self.total = sum(f["size"] for f in manifest["files"])
        self.finished = 0            # 已核对的文件的总字节数
        self.http = requests.Session()
        self.http.headers["Accept-Encoding"] = "identity"  # 要原样的字节，才能接着下
        self.sources = list(manifest["sources"])
        self.window = []             # [(时间, 已下载字节)]，算最近几秒的速度
        self.last_emit = 0.0
        self.last_rank = 0.0

    def final(self, f):
        return os.path.join(self.dest, *f["path"].split("/"))

    def part(self, f):
        return os.path.join(self.parts, *f["path"].split("/")) + ".part"

    # ---------- 选地址 ----------
    def probe(self, src, f, out):
        """取一小段，返回速度；连不上算 0"""
        try:
            t0 = time.monotonic()
            got = 0
            end = min(f["size"], PROBE_BYTES) - 1
            with requests.get(src["file"].format(path=f["path"]), headers={"Range": f"bytes=0-{end}", "Accept-Encoding": "identity"}, stream=True, timeout=(8, 8)) as r:
                r.raise_for_status()
                for block in r.iter_content(64 * 1024):
                    got += len(block)
                    if got > end or time.monotonic() - t0 > PROBE_SECONDS:
                        break
            out[src["id"]] = got / max(time.monotonic() - t0, 1e-3)
        except (requests.RequestException, OSError):
            out[src["id"]] = 0

    def rank(self):
        """同时试所有地址，快的排前面。返回 {地址编号: 字节/秒}"""
        self.last_rank = time.monotonic()
        speeds = {}
        big = max(self.m["files"], key=lambda f: f["size"])
        ts = [threading.Thread(target=self.probe, args=(s, big, speeds), daemon=True) for s in self.sources]
        for t in ts:
            t.start()
        for t in ts:
            t.join(PROBE_SECONDS + 12)
        self.sources.sort(key=lambda s: -speeds.get(s["id"], 0))
        return speeds

    def offline(self):
        return DownloadError("MODEL_NETWORK", "连不上下载地址（" + "、".join(s["label"] for s in self.sources) + "）。请检查网络或代理后再点一次，已下载的部分会接着用")

    # ---------- 下载 ----------
    def progress(self, current, src, force=False):
        now = time.monotonic()
        done = self.finished + current
        if not force and now - self.last_emit < 1:
            return
        self.last_emit = now
        self.window.append((now, done))
        while len(self.window) > 2 and now - self.window[0][0] > 8:
            self.window.pop(0)
        t0, b0 = self.window[0]
        speed = max(0, (done - b0) / (now - t0)) if now > t0 else None
        emit("progress", bytes=done, total=self.total, speed=round(speed) if speed is not None else None, source=src["id"])

    def fetch(self, f, src):
        """从已有的位置接着下，直到这个文件下完；中途出错就抛出去"""
        part = self.part(f)
        os.makedirs(os.path.dirname(part), exist_ok=True)
        have = size_of(part)
        if have > f["size"]:
            os.remove(part)
            have = 0
        if have == f["size"]:
            return
        headers = {"Range": f"bytes={have}-"} if have else {}
        with self.http.get(src["file"].format(path=f["path"]), headers=headers, stream=True, timeout=(10, 30)) as r:
            r.raise_for_status()
            if have and r.status_code != 206:  # 这个地址不支持接着下：从头来
                have = 0
            self.window = []
            began, begin_bytes = time.monotonic(), have
            with open(part, "r+b" if have else "wb") as out:
                out.seek(have)
                for block in r.iter_content(CHUNK):
                    out.write(block)
                    have += len(block)
                    if have > f["size"]:
                        raise BadContent()
                    self.progress(have, src)
                    took = time.monotonic() - began
                    if took > SLOW_CHECK:
                        if len(self.sources) > 1 and (have - begin_bytes) / took < SLOW and time.monotonic() - self.last_rank > SLOW_CHECK:
                            raise Slow()
                        began, begin_bytes = time.monotonic(), have
        if have != f["size"]:
            raise requests.ConnectionError("连接中途断开")

    def get(self, f):
        fails = bad = 0
        while True:
            src = self.sources[0]
            before = size_of(self.part(f))
            try:
                self.fetch(f, src)
                if f["size"] > 50_000_000:
                    emit("verify", name=f["path"])
                if sha256(self.part(f)) != f["sha256"]:
                    raise BadContent()
                os.makedirs(os.path.dirname(self.final(f)), exist_ok=True)
                os.replace(self.part(f), self.final(f))
                self.finished += f["size"]
                return
            except BadContent:
                os.remove(self.part(f))
                bad += 1
                if bad > len(self.sources):
                    raise DownloadError("MODEL_CHECKSUM", f"{f['path']} 下载后核对不上，可能是网络改动了内容（例如需要先登录的 Wi-Fi）。请换个网络再点一次")
                self.sources.append(self.sources.pop(0))
            except Slow:
                self.rank()
                if self.sources[0] is not src:
                    emit("source", source=self.sources[0]["id"], label=self.sources[0]["label"], reason="slow")
            except (requests.RequestException, OSError) as e:
                if isinstance(e, OSError) and e.errno == 28:
                    raise DownloadError("DISK_FULL", "磁盘空间不够了。腾出空间后再点一次，会接着下")
                fails = 0 if size_of(self.part(f)) - before > CHUNK else fails + 1
                if fails >= MAX_FAILS:
                    raise self.offline()
                if len(self.sources) > 1:
                    self.sources.append(self.sources.pop(0))
                    emit("source", source=self.sources[0]["id"], label=self.sources[0]["label"], reason="error")
                time.sleep(min(2 ** fails, 10) if fails else 1)

    def run(self):
        os.makedirs(self.dest, exist_ok=True)
        todo = []
        for f in sorted(self.m["files"], key=lambda f: f["size"]):
            p = self.final(f)
            if size_of(p) == f["size"] and sha256(p) == f["sha256"]:
                self.finished += f["size"]
            else:
                todo.append(f)
        left = sum(f["size"] - min(size_of(self.part(f)), f["size"]) for f in todo)
        emit("plan", repo=self.m["repo"], revision=self.m["revision"], bytes=self.total, left=left)
        free = shutil.disk_usage(self.dest).free
        if todo and free < left + SPARE:
            raise DownloadError("DISK_FULL", f"磁盘空间不够：还要下载 {left / 1e9:.1f} GB，现在只剩 {free / 1e9:.1f} GB。腾出空间后再点一次")
        if todo:
            if not any(self.rank().values()):  # 一个地址都连不上：马上告诉用户，不让人干等
                raise self.offline()
            emit("source", source=self.sources[0]["id"], label=self.sources[0]["label"], reason="start")
            for f in todo:
                self.get(f)
            shutil.rmtree(self.parts, ignore_errors=True)
        with open(os.path.join(self.dest, MARKER), "w", encoding="utf-8") as out:
            json.dump({"repo": self.m["repo"], "revision": self.m["revision"], "bytes": self.total}, out)
        emit("done", dir=self.dest, revision=self.m["revision"])


def main():
    if len(sys.argv) < 2:
        emit("error", code="USAGE", message="缺少目标目录")
        return 2
    manifest = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.json")
    with open(manifest, encoding="utf-8") as f:
        m = json.load(f)
    try:
        Downloader(os.path.abspath(sys.argv[1]), m).run()
        return 0
    except DownloadError as e:
        emit("error", code=e.code, message=str(e))
        return 1


if __name__ == "__main__":
    sys.exit(main())
