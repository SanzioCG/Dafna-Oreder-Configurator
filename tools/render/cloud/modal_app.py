"""
The render engine on Modal: a page for the staff and a worker that draws. Both cost only while they
run. See README.md, "Bulut".

    node geometry.mjs --bundle cloud/dist/geometry.mjs
    modal deploy cloud/modal_app.py
"""

import json
import os
import sys
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
CORES = 8  # physical ones, two threads each

app = modal.App("dafna-render")
volume = modal.Volume.from_name("dafna-render", create_if_missing=True)
# made by hand on modal.com, so that the password is in no file: Secrets > custom-secret > PASSWORD
password = modal.Secret.from_name("custom-secret", required_keys=["PASSWORD"])

python = modal.Image.debian_slim(python_version="3.13")
common = {"/data": volume}


def with_code(image):
    render = HERE.parent
    image = image.env(
        {
            "DAFNA_GEOMETRY": "/app/geometry.mjs",
            "DAFNA_SITE_PUBLIC": "/app/public",
            "DAFNA_THREADS": str(2 * CORES),
        }
    )
    if modal.is_local():
        public = render / "../../apps/web/public"
        image = (
            image.add_local_file(HERE / "dist/geometry.mjs", "/app/geometry.mjs", copy=True)
            .run_commands("node /app/geometry.mjs --catalog /app/catalog.json")
            .add_local_file(HERE / "dist/spin.js", "/app/render/cloud/dist/spin.js")
            .add_local_dir(public / "textures", "/app/public/textures")
            .add_local_dir(public / "brand", "/app/public/brand")
            .add_local_dir(render / "studio", "/app/render/studio", ignore=["**/__pycache__"])
            .add_local_dir(render / "assets", "/app/render/assets")
            .add_local_file(render / "render.py", "/app/render/render.py")
        )
        image = image.add_local_dir(HERE / "scenes", "/app/render/cloud/scenes")
        for name in ("service.py", "models.py", "page.html"):
            image = image.add_local_file(HERE / name, f"/app/render/cloud/{name}")
    return image


page_image = with_code(python.pip_install("fastapi==0.168.4", "Pillow==13.0.0", "numpy==2.5.5", "trimesh==5.2.6", "nodejs-wheel==24.19.0"))
draw_image = with_code(
    python.apt_install(
        "libx11-6", "libxi6", "libxxf86vm1", "libxfixes3", "libxrender1", "libxkbcommon0", "libsm6", "libice6",
        "libgl1", "libegl1", "libgomp1",
    ).pip_install("bpy==5.2.3", "fastapi==0.168.4", "Pillow==13.0.0", "numpy==2.5.5", "trimesh==5.2.6", "nodejs-wheel==24.19.0")
)


def service():
    sys.path.insert(0, "/app/render/cloud")
    import service

    return service


# at most two pictures at a time: the month's cost has a ceiling
@app.function(
    image=draw_image, volumes=common, cpu=(CORES, CORES), memory=8192, timeout=45 * 60, max_containers=2,
    scaledown_window=60,
)
def draw(id: str):
    s = service()
    volume.reload()
    s.draw(s.Files("/data", volume.reload, volume.commit), id)


# one page server: it counts the wrong passwords
@app.function(
    image=page_image, volumes=common, secrets=[password], cpu=0.25, memory=1024, max_containers=1,
    scaledown_window=120,
)
@modal.concurrent(max_inputs=50)
@modal.asgi_app(label="dafna-render")
def page():
    s = service()
    catalog = json.loads(Path("/app/catalog.json").read_text(encoding="utf-8"))
    files = s.Files("/data", volume.reload, volume.commit)
    return s.make_app(files, catalog, os.environ["PASSWORD"], draw.spawn)
