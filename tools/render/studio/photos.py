"""
The textures folder. A photo's file name says all the renderer needs:  "<name> <width>x<height>[ <surface>].jpg"
    Orex Karini 1142x1309.jpg          the photo shows 1142 x 1309 mm of board, grain upwards
    Antratsit 600x600 yaltiroq.jpg     surface: mat | relyef (default) | yaltiroq
"""

import re
from pathlib import Path

PHOTO_NAME = re.compile(
    r"^(?P<name>.+?)[ _-]+(?P<w>\d+)\s*[xх*]\s*(?P<h>\d+)(?:\s*mm)?(?:[ _-]+(?P<surface>mat|relyef|yaltiroq))?$",
    re.IGNORECASE,
)


def key_of(name):
    return re.sub(r"[\s_-]+", " ", name).strip().lower()


def photo_of(name, palette, photos):
    """The folder's photo of a decor: asked for by the photo's name or by the id of a catalogue board."""
    return photos.get(key_of(name)) or photos.get(key_of(palette.get(name, {}).get("name", "")))


def photos_in(folder):
    """{key: photo} of a textures folder; a picture with a name we cannot read is an error."""
    found, bad = {}, []
    for file in sorted(Path(folder).glob("*")) if folder else []:
        if file.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
            continue
        match = PHOTO_NAME.match(file.stem)
        if not match:
            bad.append(file.name)
            continue
        found[key_of(match["name"])] = {
            "name": match["name"],
            "file": file,
            "size": (int(match["w"]), int(match["h"])),
            "surface": (match["surface"] or "relyef").lower(),
        }
    return found, bad
