"""
Materials. A board's decor is, in this order: a photo of its name in the textures folder, the
photo the site has for it (from /manager or built in), its catalogue colour. How a photo's name is
read: photos.py. A board of the catalogue is asked for by its id, a photo by its own name.
"""

from pathlib import Path

import bpy

from .photos import key_of, photo_of

# roughness, how deep the photo's pattern is pressed into the board
SURFACES = {"mat": (0.62, 0.0), "relyef": (0.46, 0.4), "yaltiroq": (0.08, 0.0)}

WHOLE_PHOTO = 900  # mm: a photo this wide covers a door without repeating


class MaterialError(Exception):
    """A mistake in a material, shown to the person as it is."""


def linear(color):
    channels = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels), 1)


class Library:
    def __init__(self, palette, photos, site_public):
        self.palette, self.photos, self.site_public = palette, photos, Path(site_public)
        self.made = {}

    # ---- decors

    def decor(self, name):
        """What a decor looks like: {file, size, surface} or {color}."""
        photo = photo_of(name, self.palette, self.photos)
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
                "file": shown.get("file") or self.site_public / shown["url"].lstrip("/"),
                "size": (shown["widthMm"], shown["heightMm"]),
                "surface": "relyef" if known["wood"] else "mat",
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
            roughness = 0.38
        if part == "band":
            roughness = max(0.06, roughness - 0.1)
        material = self._new(f"{name} {part}", "#ffffff", roughness)
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = nodes["Principled BSDF"]
        shader.inputs["Specular IOR Level"].default_value = 0.42
        if "color" in decor:
            r, g, b, _ = linear(decor["color"])
            shader.inputs["Base Color"].default_value = (r * shade, g * shade, b * shade, 1)
            # the pearl of a one-colour board: soft dimples a couple of millimetres wide
            self._grain(material, scale=420, strength=0.22, distance=0.0005)
        else:
            shown = self._photo(material, decor)
            tone = nodes.new("ShaderNodeHueSaturation")
            tone.inputs["Value"].default_value = shade
            links.new(shown, tone.inputs["Color"])
            links.new(tone.outputs[0], shader.inputs["Base Color"])
            if relief:
                self._pores(material, shown, roughness, relief)
        self.made[key] = material
        return material

    def _photo(self, material, decor):
        """
        The photo at its true size. One smaller than a door would repeat like wallpaper: there two
        places of it (one mirrored) take turns in streaks along the grain, never twice the same.
        """
        nodes, links = material.node_tree.nodes, material.node_tree.links
        place = nodes.new("ShaderNodeUVMap").outputs[0]
        image = bpy.data.images.load(str(decor["file"]), check_existing=True)
        width, height = decor["size"]

        def shown(across, along, side=1):
            mapping = nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (side / width, 1 / height, 1)
            mapping.inputs["Location"].default_value = (across, along, 0)
            photo = nodes.new("ShaderNodeTexImage")
            photo.image, photo.interpolation = image, "Cubic"
            links.new(place, mapping.inputs[0])
            links.new(mapping.outputs[0], photo.inputs[0])
            return photo.outputs[0]

        if width >= WHOLE_PHOTO or decor.get("surface") != "relyef":
            return shown(0, 0)
        streaks = nodes.new("ShaderNodeMapping")
        streaks.inputs["Scale"].default_value = (1.3 / width, 0.35 / height, 1)
        links.new(place, streaks.inputs[0])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 1
        noise.inputs["Detail"].default_value = 3
        links.new(streaks.outputs[0], noise.inputs[0])
        turn = nodes.new("ShaderNodeMapRange")
        turn.interpolation_type = "SMOOTHSTEP"
        turn.inputs["From Min"].default_value, turn.inputs["From Max"].default_value = 0.46, 0.54
        links.new(noise.outputs[0], turn.inputs[0])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        links.new(turn.outputs[0], mix.inputs["Factor"])
        links.new(shown(0, 0), mix.inputs[6])
        links.new(shown(0.37, 0.43, -1), mix.inputs[7])
        return mix.outputs[2]

    def _pores(self, material, shown, roughness, relief):
        """
        Wood to the touch: the photo's dark grain lies deeper and shines less, and pores finer than
        the photo can show run along the grain. Colours stay the photo's own.
        """
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = nodes["Principled BSDF"]
        grey = nodes.new("ShaderNodeRGBToBW")
        links.new(shown, grey.inputs[0])
        stretch = nodes.new("ShaderNodeMapping")  # mm: a pore is thin across and long along the grain
        stretch.inputs["Scale"].default_value = (0.7, 0.03, 1)
        links.new(nodes.new("ShaderNodeUVMap").outputs[0], stretch.inputs[0])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 1
        noise.inputs["Detail"].default_value = 2
        links.new(stretch.outputs[0], noise.inputs[0])
        pore = nodes.new("ShaderNodeMapRange")
        for name, value in (("From Min", 0.36), ("From Max", 0.5), ("To Min", 0), ("To Max", 0.3)):
            pore.inputs[name].default_value = value
        links.new(noise.outputs[0], pore.inputs[0])
        height = nodes.new("ShaderNodeMath")
        links.new(grey.outputs[0], height.inputs[0])
        links.new(pore.outputs[0], height.inputs[1])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = relief
        bump.inputs["Distance"].default_value = 0.0006
        links.new(height.outputs[0], bump.inputs["Height"])
        links.new(bump.outputs[0], shader.inputs["Normal"])
        shine = nodes.new("ShaderNodeMapRange")
        for name, value in (
            ("From Min", 0.05), ("From Max", 0.8), ("To Min", roughness + 0.14), ("To Max", roughness - 0.1),
        ):
            shine.inputs[name].default_value = value
        links.new(height.outputs[0], shine.inputs[0])
        links.new(shine.outputs[0], shader.inputs["Roughness"])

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
