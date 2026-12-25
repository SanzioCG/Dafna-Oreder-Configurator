"""
Materials. A board's decor is, in this order: a photo of that name in the textures folder, the
photo the site has for it, its catalogue colour.

A photo's file name says all the renderer needs:  "<name> <width>x<height>[ <surface>].jpg"
    Orex Karini 1142x1309.jpg          the photo shows 1142 x 1309 mm of board, grain upwards
    Antratsit 600x600 yaltiroq.jpg     surface: mat | relyef (default) | yaltiroq
"""

import re
from pathlib import Path

import bpy

PHOTO_NAME = re.compile(
    r"^(?P<name>.+?)[ _-]+(?P<w>\d+)\s*[xх*]\s*(?P<h>\d+)(?:\s*mm)?(?:[ _-]+(?P<surface>mat|relyef|yaltiroq))?$",
    re.IGNORECASE,
)
# roughness, how deep the photo's pattern is pressed into the board
SURFACES = {"mat": (0.62, 0.0), "relyef": (0.5, 0.12), "yaltiroq": (0.08, 0.0)}


class MaterialError(Exception):
    """A mistake in a material, shown to the person as it is."""


def key_of(name):
    return re.sub(r"[\s_-]+", " ", name).strip().lower()


def linear(color):
    channels = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels), 1)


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


class Library:
    def __init__(self, palette, photos, site_public):
        self.palette, self.photos, self.site_public = palette, photos, Path(site_public)
        self.made = {}

    # ---- decors

    def decor(self, name):
        """What a decor looks like: {file, size, surface} or {color}."""
        photo = self.photos.get(key_of(name))
        if photo:
            return photo
        known = self.palette.get(name)
        if not known:
            have = ", ".join(sorted(p["name"] for p in self.photos.values())) or "hali yo'q"
            raise MaterialError(
                f'"{name}" materiali topilmadi. Teksturalar papkasidagilar: {have}. '
                "Yoki katalogdagi material kodini yozing."
            )
        if known["photo"]:
            shown = known["photo"]
            return {
                "file": self.site_public / shown["url"].lstrip("/"),
                "size": (shown["widthMm"], shown["heightMm"]),
                "surface": "relyef",
            }
        return {"color": known["color"]}

    def board(self, name, part="face"):
        """`part`: face | band | raw | joint. UVs of a board are in mm."""
        key = ("board", key_of(name), part)
        if key in self.made:
            return self.made[key]
        decor = self.decor(name)
        shade = {"face": 1, "band": 0.93, "raw": 0.72, "joint": 0.42}[part]
        roughness, relief = SURFACES[decor.get("surface", "mat")]
        if "color" in decor:
            roughness = 0.5
        if part == "band":
            roughness = max(0.06, roughness - 0.1)
        material = self._new(f"{name} {part}", "#ffffff", roughness)
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = nodes["Principled BSDF"]
        shader.inputs["Specular IOR Level"].default_value = 0.42
        if "color" in decor:
            r, g, b, _ = linear(decor["color"])
            shader.inputs["Base Color"].default_value = (r * shade, g * shade, b * shade, 1)
            self._grain(material, scale=900, strength=0.08, distance=0.0004)
        else:
            mapping = nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (1 / decor["size"][0], 1 / decor["size"][1], 1)
            photo = nodes.new("ShaderNodeTexImage")
            photo.image = bpy.data.images.load(str(decor["file"]), check_existing=True)
            photo.interpolation = "Cubic"
            tone = nodes.new("ShaderNodeHueSaturation")
            tone.inputs["Value"].default_value = shade
            links.new(nodes.new("ShaderNodeUVMap").outputs[0], mapping.inputs[0])
            links.new(mapping.outputs[0], photo.inputs[0])
            links.new(photo.outputs[0], tone.inputs["Color"])
            links.new(tone.outputs[0], shader.inputs["Base Color"])
            if relief:
                bump = nodes.new("ShaderNodeBump")
                bump.inputs["Strength"].default_value = relief
                bump.inputs["Distance"].default_value = 0.0006
                grey = nodes.new("ShaderNodeRGBToBW")
                links.new(photo.outputs[0], grey.inputs[0])
                links.new(grey.outputs[0], bump.inputs["Height"])
                links.new(bump.outputs[0], shader.inputs["Normal"])
        self.made[key] = material
        return material

    # ---- everything else

    def plain(self, color, roughness=0.5, metallic=0.0, **inputs):
        """A one-colour material; `inputs` are the shader's own, `Sheen_Weight=0.4`."""
        key = ("plain", color, roughness, metallic, tuple(sorted(inputs.items())))
        if key not in self.made:
            material = self._new(f"plain {color}", color, roughness, metallic)
            for name, value in inputs.items():
                material.node_tree.nodes["Principled BSDF"].inputs[
                    name.replace("_", " ")
                ].default_value = value
            self.made[key] = material
        return self.made[key]

    def rough(self, color, roughness, scale, strength, distance, **inputs):
        """A one-colour material with a fine relief: plaster, cloth, leather, carpet."""
        key = ("rough", color, roughness, scale, strength, distance)
        if key not in self.made:
            material = self._new(f"rough {color}", color, roughness)
            for name, value in inputs.items():
                material.node_tree.nodes["Principled BSDF"].inputs[
                    name.replace("_", " ")
                ].default_value = value
            self._grain(material, scale, strength, distance)
            self.made[key] = material
        return self.made[key]

    def wall(self, color):
        return self.rough(color, 0.9, 180, 0.12, 0.001)

    def glow(self, color, strength):
        """Lights its surroundings: a lamp, a LED strip, a screen."""
        key = ("glow", color, strength)
        if key not in self.made:
            material = self._new(f"glow {color}", "#000000", 0.5)
            shader = material.node_tree.nodes["Principled BSDF"]
            shader.inputs["Emission Color"].default_value = linear(color)
            shader.inputs["Emission Strength"].default_value = strength
            self.made[key] = material
        return self.made[key]

    def _new(self, name, color, roughness, metallic=0.0):
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value = linear(color)
        shader.inputs["Roughness"].default_value = roughness
        shader.inputs["Metallic"].default_value = metallic
        return material

    def _grain(self, material, scale, strength, distance):
        nodes, links = material.node_tree.nodes, material.node_tree.links
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = 4
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = distance
        links.new(nodes.new("ShaderNodeNewGeometry").outputs["Position"], noise.inputs[0])
        links.new(noise.outputs[0], bump.inputs["Height"])
        links.new(bump.outputs[0], nodes["Principled BSDF"].inputs["Normal"])
