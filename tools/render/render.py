"""
Photoreal pictures of Dafna's furniture for price offers (ADR-047).

    python render.py job.json                 the picture of a job, into out/
    python render.py job.json --draft         small and quick, to look at the layout
    python render.py --check                  looks at the photos in the textures folder

The job says what is in the picture; see README.md and examples/. The same job with the same
textures is drawn once: the second time the finished picture is given at once.
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
# the cloud has the bundled geometry and the site's pictures instead of the whole repository
SITE_PUBLIC = Path(os.environ.get("DAFNA_SITE_PUBLIC", HERE / "../../apps/web/public"))
GEOMETRY = os.environ.get("DAFNA_GEOMETRY", str(HERE / "geometry.mjs"))
SIZES = {"dafna": (1600, 1200), "oq-fon": (1600, 1200), "ofis": (1920, 1200), "kabinet": (1920, 1200), "resepshn": (1920, 1200)}
STUDIO = ("dafna", "oq-fon")
DOORS = ("closed", "open", "hidden")
# light paths per pixel: with the denoiser 64 look the same and take four times as long (ADR-047)
SAMPLES = 16
EXPOSURE = {"dafna": 0.2, "oq-fon": 0.0, "ofis": 0.1, "kabinet": 0.5, "resepshn": -0.1}


class JobError(Exception):
    """A mistake in the job, shown to the person as it is."""


def read_job(path):
    try:
        job = json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise JobError(f"{path} fayli topilmadi") from None
    except json.JSONDecodeError as e:
        raise JobError(f"{path}: {e.lineno}-qatorda yozuv xatosi ({e.msg})") from None
    if job.get("scene") not in SIZES:
        raise JobError(f'"scene" shulardan biri bo\'lishi kerak: {", ".join(SIZES)}')
    unknown = set(job) - {"scene", "items", "material", "front", "top", "size", "reception", "turn", "height", "doors"}
    if unknown:
        raise JobError(f"Tanish bo'lmagan so'z: {', '.join(sorted(unknown))}")
    if not job.get("items") and job["scene"] != "resepshn":
        raise JobError('"items" ichida kamida bitta mebel bo\'lishi kerak')
    if any(key in job for key in ("turn", "height", "doors")) and job["scene"] not in STUDIO:
        raise JobError('"turn", "height" va "doors" faqat studiya sahnalarida ishlaydi')
    for key, low, high in (("turn", -180, 180), ("height", 0, 60)):
        value = job.get(key, 0)
        if type(value) not in (int, float) or not low <= value <= high:
            raise JobError(f'"{key}" {low} dan {high} gacha son bo\'ladi')
    if job.get("doors", "closed") not in DOORS:
        raise JobError(f'"doors" shulardan biri bo\'ladi: {", ".join(DOORS)}')
    return job


def pieces_of(job, models, catalog=None):
    """Every piece of the job: the site's 3D model, a B2B one, or a file the staff added (`own`)."""
    wanted = [{**item, "doors": job.get("doors")} for item in job.get("items", [])]
    for item in wanted:
        for key in ("material", "front", "top"):
            if job.get(key):
                item.setdefault(key, job[key])
    model = geometry({"items": [i for i in wanted if "own" not in i], "catalog": catalog})
    drawn = iter(model["pieces"])
    model["pieces"] = [own_piece(i["own"], Path(models)) if "own" in i else next(drawn) for i in wanted]
    return model


def own_piece(name, folder):
    about = folder / f"{name}.json"
    if Path(name).name != name or not about.exists():
        raise JobError(f"{name} modeli topilmadi")
    about = json.loads(about.read_text(encoding="utf-8"))
    file = folder / f"{name}.glb"
    return {
        **{key: about[key] for key in ("kind", "size", "turn", "scale")},
        "model": name,
        "boxes": [],
        "file": str(file),
        "digest": hashlib.sha256(file.read_bytes()).hexdigest(),
    }


def geometry(job):
    """The site's 3D model of its products (geometry.tsx)."""
    node = shutil.which("node")
    if not node:
        raise JobError("Node.js topilmadi (20 yoki yangiroq versiyasi kerak)")
    with tempfile.TemporaryDirectory() as folder:
        out, asked = Path(folder) / "geometry.json", Path(folder) / "job.json"
        asked.write_text(json.dumps(job), encoding="utf-8")
        run = subprocess.run(
            [node, GEOMETRY, str(asked), str(out)],
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        if run.returncode == 2:
            raise JobError(run.stderr.strip().splitlines()[-1])
        if run.returncode != 0:
            raise RuntimeError(run.stderr)
        return json.loads(out.read_text(encoding="utf-8"))


def fingerprint(job, model, photos, size, samples):
    """Everything the picture depends on: the job, the 3D model, the photos, this program."""
    digest = hashlib.sha256()
    digest.update(json.dumps([job, model, size, samples], sort_keys=True).encode())
    for file in sorted([HERE / "render.py", *HERE.glob("studio/*.py"), *HERE.glob("assets/*")]):
        digest.update(file.read_bytes())
    for key in sorted(photos):
        photo = photos[key]
        digest.update(f"{key}{photo['size']}{photo['surface']}".encode())
        digest.update(photo["file"].read_bytes())
    return digest.hexdigest()[:16]


def used_photos(job, model, photos, site):
    """
    The photos of the decors in the picture, the only ones it depends on. One kept on the site is
    fetched into the folder `site`; without it the board is drawn in its colour.
    """
    from studio.photos import key_of, photo_of
    from studio.site import live_photo

    palette = model["palette"]
    wanted = {job.get("material"), job.get("front"), job.get("top"), *job.get("reception", {}).values()}
    for item, piece in zip(job.get("items", []), model["pieces"]):
        wanted |= {item.get("material"), item.get("front"), item.get("top"), piece.get("decor")}
        wanted |= {b.get("material") for b in piece["boxes"]} | set((piece.get("decors") or {}).values())
    used, missing = {}, []
    for name in sorted(w for w in wanted if isinstance(w, str)):
        photo = photo_of(name, palette, photos)
        if photo:
            used[key_of(photo["name"])] = photo
            continue
        shown = palette.get(name, {}).get("photo")
        if not shown or not shown["url"].startswith("https:"):
            continue
        file = live_photo(site, shown["url"])
        if file:
            shown["file"] = str(file)
        else:
            palette[name]["photo"] = None
            missing.append(palette[name]["name"])
    # what the other boards of the catalogue look like changes nothing here
    model["palette"] = {name: palette[name] for name in wanted if name in palette}
    return used, missing


def draw(job, model, photos, size, samples, target):
    import bpy

    from studio import core
    from studio.materials import Library
    from studio.props import Props
    from studio.rooms import SCENES, Item, Studio

    core.reset()
    library = Library(model["palette"], photos, SITE_PUBLIC)
    core.settings(size, samples, EXPOSURE[job["scene"]])
    items = [
        Item(
            piece,
            wish.get("material", job.get("material")),
            wish.get("front", job.get("front")),
        )
        for wish, piece in zip(job.get("items", []), model["pieces"])
    ]
    assets = {
        "floor": HERE / "assets/floor.jpg",
        "sky": Path(bpy.utils.resource_path("LOCAL")) / "datafiles/studiolights/world/city.exr",
        "studio": HERE / "assets/studio.exr",
        "logo": SITE_PUBLIC / "brand/dafna-wordmark.svg",
    }
    SCENES[job["scene"]](Studio(library, Props(library), items, job, assets))
    scene = bpy.context.scene
    scene.render.filepath = str(target)
    bpy.ops.render.render(write_still=True)
    if job["scene"] in STUDIO:
        cut_out(scene, target, job["scene"] == "oq-fon")


def clear_name(file):
    """The same picture without its background, beside it."""
    return file.with_name(f"{file.stem}-fonsiz.png")


def cut_out(scene, target, white):
    """
    The studio picture once more as a PNG of the furniture alone, without a background or a shadow, from
    the same render: a short pass gives its outline, another the backdrop that shows at its soft edge.
    """
    import bpy
    import numpy as np
    from PIL import Image

    def pixels(file):
        return np.asarray(Image.open(file).convert("RGBA"), dtype=np.float32) / 255

    def again(name, samples, hide, part=100):
        file = target.with_name(f"_{name}_{target.name}")
        hidden = [o for o in scene.objects if o.type == "MESH" and not o.hide_render and hide(o)]
        for o in hidden:
            o.hide_render = True
        scene.cycles.samples, scene.render.resolution_percentage = samples, part
        scene.render.filepath = str(file)
        bpy.ops.render.render(write_still=True)
        scene.render.resolution_percentage = 100
        for o in hidden:
            o.hide_render = False
        return file

    def backdrop(o):
        return o.name.startswith("cove") or o.is_shadow_catcher

    whole = pixels(target)
    if not white:
        # the backdrop alone is smooth: a quarter of the size is enough
        file = again("fon", 16, lambda o: not backdrop(o), 25)
        size = (whole.shape[1], whole.shape[0])
        plate = np.asarray(Image.open(file).convert("RGB").resize(size, Image.BICUBIC), dtype=np.float32) / 255
        file.unlink()
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.cycles.max_bounces = 0
    file = again("shakl", 32, backdrop)
    own = pixels(file)[..., 3]
    file.unlink()
    if white:
        # the shadow is black: it adds nothing to the colour
        colour = whole[..., :3] * whole[..., 3:]
        on_white(target)
    else:
        colour = whole[..., :3] - plate * (1 - own)[..., None]
    out = np.dstack([np.clip(colour / np.maximum(own, 1e-3)[..., None], 0, 1), own])
    out[own == 0] = 0
    Image.fromarray((out * 255 + 0.5).astype(np.uint8), "RGBA").save(clear_name(target))


def on_white(file):
    from PIL import Image

    picture = Image.open(file).convert("RGBA")
    page = Image.new("RGBA", picture.size, "white")
    page.alpha_composite(picture)
    page.convert("RGB").save(file)


def check(folder):
    from studio.check import look_at
    from studio.photos import photos_in

    photos, bad = photos_in(folder)
    for name in bad:
        print(f"✗ {name}: nomida o'lcham yo'q. Shunday yozing: Orex Karini 1142x1309.jpg")
    for photo in photos.values():
        faults = look_at(photo)
        print(f"{'✗' if faults else '✓'} {photo['name']} ({photo['size'][0]}x{photo['size'][1]} mm, {photo['surface']})")
        for fault in faults:
            print(f"    {fault}")
    if not photos and not bad:
        print(f"{folder} papkasida rasm yo'q")


def main():
    parser = argparse.ArgumentParser(description="KP uchun fotoreal rasm")
    parser.add_argument("job", nargs="?", help="buyurtma fayli (.json)")
    parser.add_argument("--textures", default=HERE / "textures", help="plita rasmlari papkasi")
    parser.add_argument("--models", default=HERE / "models", help="o'z 3D modellar papkasi")
    parser.add_argument("--site", default=HERE / "site", help="saytdagi rang suratlari saqlanadigan papka")
    parser.add_argument("--out", default=HERE / "out", help="tayyor rasmlar papkasi")
    parser.add_argument("--draft", action="store_true", help="kichik va tez")
    parser.add_argument("--check", action="store_true", help="teksturalarni tekshirish")
    args = parser.parse_args()
    if args.check:
        check(args.textures)
        return
    if not args.job:
        parser.error("buyurtma faylini yozing yoki --check")

    from studio.check import look_at
    from studio.photos import photos_in
    from studio.site import live_catalog

    job = read_job(args.job)
    size, samples = job.get("size") or SIZES[job["scene"]], SAMPLES
    if args.draft:
        size, samples = [v // 2 for v in size], 16
    photos, bad = photos_in(args.textures)
    for name in bad:
        print(f"! {name} ishlatilmadi: nomida o'lcham yo'q")
    model = pieces_of(job, args.models, live_catalog(args.site))
    used, missing = used_photos(job, model, photos, args.site)
    for name in missing:
        print(f"! {name}: saytdagi surati ochilmadi, rangning o'zi bilan chiqdi")
    for photo in used.values():
        for fault in look_at(photo):
            print(f"! {photo['name']}: {fault}")

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    name = f"{Path(args.job).stem}-{fingerprint(job, model, used, size, samples)}.png"
    target = (out / name).resolve()
    if target.exists():
        print(f"Tayyor (avval chiqarilgan): {target}")
        return
    started = time.time()
    # under another name until it is whole: a stopped render never passes for a finished one
    partial = target.with_name(f"_{target.name}")
    draw(job, model, used, size, samples, partial)
    if clear_name(partial).exists():
        clear_name(partial).replace(clear_name(target))
        print(f"Fonsiz: {clear_name(target)}")
    partial.replace(target)
    print(f"Tayyor: {target} ({time.time() - started:.0f} soniya)")


if __name__ == "__main__":
    # Windows' console is not UTF-8 by default
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    try:
        main()
    except Exception as e:
        if type(e).__name__ not in ("JobError", "MaterialError"):
            raise
        sys.exit(f"Xato: {e}")
