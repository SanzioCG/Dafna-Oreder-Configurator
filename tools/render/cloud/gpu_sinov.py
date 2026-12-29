"""
Draws one picture on the graphics cards Modal rents and says how long each took. The staff page is not
touched and nothing is left running.

    modal run cloud/gpu_sinov.py
"""

import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import modal

from modal_app import draw_image

app = modal.App("dafna-render-gpu-sinov")
# Modal's prices per second (modal.com/pricing, 2026-12-26)
CARDS = {"L4": 0.000206, "A10": 0.000275, "L40S": 0.000553}
CORE, GIB = 0.0000131, 0.00000222
CORES, MEMORY = 4, 8
JOB = {
    "scene": "ofis",
    "items": [
        {"model": "modest-office", "params": {"width": 800}},
        {"model": "modest-office-open", "params": {"width": 800}},
        {"model": "modest-workdesk-2", "params": {"width": 1600, "depth": 700}},
    ],
}
# "all" lets the card's own ray tracing (OptiX) into the container, not only CUDA
wishes = {"NVIDIA_DRIVER_CAPABILITIES": "all", "DAFNA_THREADS": str(2 * CORES)}
image = draw_image.add_local_python_source("modal_app")


@app.function(
    image=image, env=wishes, cpu=(CORES, CORES), memory=MEMORY * 1024, timeout=15 * 60, max_containers=1
)
def draw():
    device = subprocess.run(
        [
            sys.executable,
            "-c",
            "from studio.core import compute_device as d; import bpy; k = d();"
            "print('Qurilma:', k, bpy.context.preferences.addons['cycles'].preferences.compute_device_type)",
        ],
        cwd="/app/render",
        capture_output=True,
        text=True,
    )
    seconds, picture = [], b""
    with tempfile.TemporaryDirectory() as folder:
        job = Path(folder) / "ofis.json"
        job.write_text(json.dumps(JOB), encoding="utf-8")
        for turn in ("birinchi", "ikkinchi"):  # the second one finds the card warmed up
            out = Path(folder) / turn
            started = time.time()
            run = subprocess.run(
                [sys.executable, "/app/render/render.py", str(job), "--out", str(out), "--textures", folder],
                capture_output=True,
                text=True,
            )
            if run.returncode:
                raise RuntimeError(run.stdout[-1000:] + run.stderr[-3000:])
            seconds.append(time.time() - started)
            picture = next(out.glob("*.png")).read_bytes()
    told = [line for line in device.stdout.splitlines() if line.startswith("Qurilma:")]
    return (told or [device.stderr[-500:]])[-1], seconds, picture


@app.local_entrypoint()
def main():
    folder = Path(__file__).resolve().parent / "dist/gpu-sinov"
    folder.mkdir(parents=True, exist_ok=True)
    for card, price in CARDS.items():
        asked = time.time()
        try:
            device, (first, second), picture = draw.with_options(gpu=card).remote()
        except Exception as e:  # one card may be refused or busy: the others still tell
            print(f"{card}: chiqmadi ({type(e).__name__}: {str(e)[:300]})")
            continue
        (folder / f"{card}.png").write_bytes(picture)
        cents = 100 * second * (price + CORES * CORE + MEMORY * GIB)
        print(
            f"{card}: {device}; birinchi {first:.1f} s, ikkinchi {second:.1f} s, "
            f"kutish bilan jami {time.time() - asked:.0f} s; bir rasm {cents:.2f} sent"
        )
