"""voice-clone 引擎进程（TASK-20261216-001）：加载一次 VoxCPM2，之后按请求逐句合成。

由 backend/voice-clone/lib/engine.mjs 用项目内 .venv 的 Python 启动：python -I -u worker.py --model <模型目录>
协议：stdin / stdout 每行一个 JSON。
  输入  {"id": "...", "op": "synthesize", "text": "...", "out": "/abs/out.wav",
         "reference_wav": "/abs/ref.wav", "prompt_wav": "/abs/ref.wav", "prompt_text": "录音里说的话",
         "cfg": 2.0, "steps": 10}
        {"op": "shutdown"}
  输出  {"type": "ready", "device": "mps", "sample_rate": 48000, "load_seconds": 12.3}
        {"type": "result", "id": "...", "out": "...", "duration": 3.2, "seconds": 4.1}
        {"type": "error", "id": "...", "code": "SPEAK_FAILED", "message": "..."}
        {"type": "fatal", "code": "ENGINE_LOAD_FAILED", "message": "..."}
模型目录只读本地文件（运行时设置了 HF_HUB_OFFLINE=1）；不加载降噪模型（那会另外联网下载）。
"""
import argparse
import json
import os
import sys
import time

# 协议只走原来的 stdout；第三方库往 stdout 打印的内容一律改到 stderr，免得混进协议
_proto = os.fdopen(os.dup(1), "w", buffering=1, encoding="utf-8")
os.dup2(2, 1)
sys.stdout = sys.stderr


def send(msg):
    _proto.write(json.dumps(msg, ensure_ascii=False) + "\n")
    _proto.flush()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--device", default="auto")
    args = ap.parse_args()

    t0 = time.time()
    try:
        import numpy as np
        import soundfile as sf
        import torch
        from voxcpm import VoxCPM

        model = VoxCPM(
            voxcpm_model_path=args.model,
            zipenhancer_model_path=None,
            enable_denoiser=False,
            # torch.compile 只支持 CUDA；Mac（MPS）和 CPU 上关掉
            optimize=bool(torch.cuda.is_available()),
            device=args.device,
        )
        sample_rate = int(model.tts_model.sample_rate)
        device = str(model.tts_model.device)
    except Exception as e:  # noqa: BLE001 — 任何加载失败都要报回 Node
        send({"type": "fatal", "code": "ENGINE_LOAD_FAILED", "message": f"{type(e).__name__}: {e}"[:800]})
        return 1

    send({"type": "ready", "device": device, "sample_rate": sample_rate, "load_seconds": round(time.time() - t0, 1)})

    for raw in sys.stdin:
        raw = raw.strip()
        if not raw:
            continue
        try:
            req = json.loads(raw)
        except json.JSONDecodeError:
            continue
        op = req.get("op")
        if op == "shutdown":
            break
        if op != "synthesize":
            send({"type": "error", "id": req.get("id"), "code": "UNKNOWN_OP", "message": f"unknown op {op!r}"})
            continue
        rid = req.get("id")
        t1 = time.time()
        try:
            prompt_wav = req.get("prompt_wav") or None
            prompt_text = req.get("prompt_text") or None
            # 只做极致克隆：录音和对应的文字缺一不可，不退回只学音色的普通克隆
            if prompt_wav is None or prompt_text is None:
                raise ValueError("prompt_wav and prompt_text are both required")
            wav = model.generate(
                text=str(req["text"]),
                prompt_wav_path=prompt_wav,
                prompt_text=prompt_text,
                reference_wav_path=req.get("reference_wav") or None,
                cfg_value=float(req.get("cfg") or 2.0),
                inference_timesteps=int(req.get("steps") or 10),
            )
            wav = np.asarray(wav, dtype=np.float32).reshape(-1)
            if wav.size == 0:
                raise RuntimeError("模型没有输出音频")
            out = str(req["out"])
            os.makedirs(os.path.dirname(out), exist_ok=True)
            sf.write(out, wav, sample_rate, subtype="PCM_16")
            send({"type": "result", "id": rid, "out": out, "duration": round(wav.size / sample_rate, 3), "seconds": round(time.time() - t1, 2)})
        except Exception as e:  # noqa: BLE001
            send({"type": "error", "id": rid, "code": "SPEAK_FAILED", "message": f"{type(e).__name__}: {e}"[:800]})
        finally:
            if device.startswith("mps"):
                try:
                    torch.mps.empty_cache()
                except Exception:  # noqa: BLE001
                    pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
