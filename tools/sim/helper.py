#!/usr/bin/env python3
"""Runs the real transcript helper (tools/transcriber/host.py) as a smaller laptop.

    python tools/sim/helper.py <low|mid|high> <video|ocr> <input file>

The process is pinned to the profile's number of threads and host.py is told the
profile's CPU and RAM, so it picks the same model and thread counts it would pick
there. It never downloads: a model that is not on this computer is reported.
RAM is not capped, only measured. A slower processor per core is not simulated.
"""
import io
import json
import os
import sys
import tempfile
import threading
import time

os.environ["HF_HUB_OFFLINE"] = "1"

import psutil

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "transcriber"))
import host  # noqa: E402

HOME = os.path.expanduser("~")


def tree_rss():
    me = psutil.Process()
    total = 0
    for p in [me] + me.children(recursive=True):
        try:
            total += p.memory_info().rss
        except psutil.Error:
            pass
    return total


def main():
    name, kind, path = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(os.path.join(HERE, "profiles.json"), encoding="utf-8") as fh:
        profile = json.load(fh)[name]
    threads = min(profile["threads"], os.cpu_count())
    psutil.Process().cpu_affinity(list(range(threads)))

    # Keep the real helper's cache, speed record and locks untouched.
    work = tempfile.mkdtemp(prefix="htu-sim-")
    host.HERE = work
    host.CACHE_DIR = os.path.join(work, "cache")
    host.SPEED_FILE = os.path.join(work, "speed.json")
    host.PROTO = io.BytesIO()
    host.CPUS = threads
    host.ram_gb = lambda: profile["ramGb"]
    host.MODEL = host.pick_model(threads, profile["ramGb"])
    host.WHISPER_THREADS = max(2, threads // 3)
    host.OCR_THREADS = max(1, threads // 6)
    host.be_gentle()

    wanted = host.MODEL
    result = {"profile": name, "kind": kind, "threads": threads}

    peak = [tree_rss()]
    stop = threading.Event()

    def watch():
        while not stop.wait(0.2):
            peak[0] = max(peak[0], tree_rss())

    threading.Thread(target=watch, daemon=True).start()
    cpu_before = sum(psutil.Process().cpu_times()[:2])
    began = time.time()

    if kind == "video":
        result["model_wanted"] = wanted
        fw = os.path.join(HOME, ".cache", "huggingface", "hub", "models--Systran--faster-whisper-" + wanted)
        if not os.path.isdir(fw):
            host.engine = lambda: "openai-whisper"
        if host.engine() == "openai-whisper" and not os.path.exists(os.path.join(HOME, ".cache", "whisper", wanted + ".pt")):
            # Run with a model that is here, and say so.
            host.MODEL = "small"
        host.judge_speed = lambda *a: None
        host.get_model()
        result["model_used"] = host.MODEL
        result["engine"] = host.engine()
        result["load_s"] = round(time.time() - began, 1)
        audio_s = len(host.load_audio(path)) / host.SAMPLE_RATE
        t = time.time()
        text = host.whisper_text(path, "sim", 0)
        took = time.time() - t
        result.update(audio_s=round(audio_s), work_s=round(took, 1),
                      speed_x=round(audio_s / took, 1), words=len(text.split()),
                      threads_used=host.WHISPER_THREADS)
    else:
        host.get_reader()
        result["load_s"] = round(time.time() - began, 1)
        t = time.time()
        text = host.ocr_image(path)
        result.update(work_s=round(time.time() - t, 1), words=len(text.split()), threads_used=host.OCR_THREADS)

    wall = time.time() - began
    stop.set()
    cpu = sum(psutil.Process().cpu_times()[:2]) - cpu_before
    result["cpu_cores_busy"] = round(cpu / wall, 1)
    result["peak_ram_mb"] = round(max(peak[0], tree_rss()) / 1048576)
    print("SIM " + json.dumps(result), file=sys.__stdout__, flush=True)


if __name__ == "__main__":
    main()
