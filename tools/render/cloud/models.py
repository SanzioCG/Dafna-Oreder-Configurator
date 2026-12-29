"""The staff's own 3D models: a GLB file each, and what the page and the engine know about it."""

import io
import json
import re
import time
import uuid

import trimesh
from fastapi import HTTPException

KINDS = ("desk", "wardrobe", "pedestal", "other")
NAME = re.compile(r"^[\w][\w .,()#/+-]{0,78}[\w)]$")
MOST_TRIANGLES = 3_000_000


def models_in(files):
    found = [json.loads(f.read_text(encoding="utf-8")) for f in files.models.glob("*.json")]
    return sorted(found, key=lambda m: m["name"].lower())


def add_model(files, name, kind, height, data):
    """`height` in mm sets the scale: files come in mm, cm, inches or metres."""
    name = " ".join(name.split())
    if not NAME.match(name):
        raise HTTPException(400, "Nomida faqat harf, raqam va . , - + / # ( ) bo'lsin")
    if kind not in KINDS or not 50 <= height <= 4000:
        raise HTTPException(400, "Turi va balandligini to'g'ri kiriting (50–4000 mm)")
    if data[:4] != b"glTF":
        raise HTTPException(400, "Bu GLB fayl emas. 3D dasturingizdan GLB qilib saqlang")
    try:
        head = json.loads(data[20 : 20 + int.from_bytes(data[12:16], "little")])
    except ValueError:
        raise HTTPException(400, "Fayl buzilgan, qayta saqlab ko'ring") from None
    needs = set(head.get("extensionsRequired", []))
    if needs & {"KHR_draco_mesh_compression", "EXT_meshopt_compression"}:
        raise HTTPException(400, "Fayl siqilgan (Draco). Siqishni o'chirib, qayta saqlang")
    inside = [*head.get("buffers", []), *head.get("images", [])]
    if any(not one.get("uri", "data:").startswith("data:") for one in inside):
        raise HTTPException(400, "Fayl boshqa fayllarga bog'langan. Hammasini bitta GLB qilib saqlang")
    try:
        shape = trimesh.load_scene(io.BytesIO(data), file_type="glb")
        bounds, triangles = shape.bounds, sum(len(g.faces) for g in shape.geometry.values())
    except Exception:
        raise HTTPException(400, "Fayl ochilmadi, qayta saqlab ko'ring") from None
    if bounds is None or not triangles or bounds[1][1] - bounds[0][1] <= 0:
        raise HTTPException(400, "Faylda 3D shakl yo'q")
    if triangles > MOST_TRIANGLES:
        raise HTTPException(400, f"Model juda og'ir: {triangles:,} uchburchak, 3 milliongacha bo'lsin")
    scale = height / 1000 / float(bounds[1][1] - bounds[0][1])
    wide, high, deep = (round(float(b - a) * scale * 1000) for a, b in zip(*bounds))
    if max(wide, deep) > 8000:
        raise HTTPException(400, f"Eni {wide}, chuqurligi {deep} mm chiqdi. Balandlikni tekshiring")
    about = {"id": uuid.uuid4().hex, "name": name, "kind": kind, "added": time.time()}
    about.update(size=[wide, high, deep], turn=0, scale=scale)
    (files.models / f"{about['id']}.glb").write_bytes(data)
    write(files, about)
    return about


def write(files, about):
    (files.models / f"{about['id']}.json").write_text(json.dumps(about, ensure_ascii=False), encoding="utf-8")
    files.save()


def change_model(files, id, turn=False, hide=False):
    """Turned a quarter, so that its front looks forward, or taken off the page's list."""
    about = next((m for m in models_in(files) if m["id"] == id), None)
    if not about:
        raise HTTPException(404, "Model topilmadi")
    if turn:
        wide, high, deep = about["size"]
        about.update(turn=(about["turn"] + 90) % 360, size=[deep, high, wide])
    if hide:
        about["hidden"] = True  # its file stays: pictures made of it can be asked again
    write(files, about)
