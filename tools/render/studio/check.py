"""Looks at a texture photo before it is used: enough pixels, no seam, evenly lit."""

import numpy as np
from PIL import Image

MIN_PIXELS_PER_MM = 1.2


def look_at(photo):
    """The photo's faults in plain words, [] when it is good."""
    image = Image.open(photo["file"]).convert("L")
    width_mm, height_mm = photo["size"]
    faults = []
    sharp = min(image.width / width_mm, image.height / height_mm)
    if sharp < MIN_PIXELS_PER_MM:
        need = round(width_mm * 1.5), round(height_mm * 1.5)
        faults.append(
            f"piksel kam ({image.width}x{image.height}), yaqindan xira chiqadi; kamida {need[0]}x{need[1]} kerak"
        )
    # mm and pixels must agree in shape, or the pattern comes out stretched
    stretch = (image.width / image.height) / (width_mm / height_mm)
    if not 0.93 < stretch < 1.07:
        faults.append("rasm nisbati nomdagi mm o'lchamga mos emas, naqsh cho'zilib chiqadi")
    grey = np.asarray(image.resize((512, 512), Image.BOX), dtype=np.float32)
    for name, first, last, steps in (
        ("chap-o'ng", grey[:, 0], grey[:, -1], np.abs(np.diff(grey, axis=1)).mean(axis=0)),
        ("tepa-past", grey[0], grey[-1], np.abs(np.diff(grey, axis=0)).mean(axis=1)),
    ):
        # where the photo meets itself the step must be no bigger than its own biggest steps
        if np.abs(first - last).mean() > 1.5 * np.percentile(steps, 98) + 2:
            faults.append(f"{name} choki ko'rinadi, takrorlanganda chiziq bo'lib qoladi")
    parts = np.asarray(image.resize((3, 3), Image.BOX), dtype=np.float32)
    for name, halves in (("chapdan o'ngga", parts.mean(axis=0)), ("tepadan pastga", parts.mean(axis=1))):
        if abs(halves[0] - halves[2]) > 0.12 * parts.mean() + 2:
            faults.append(f"yorug'lik notekis ({name} o'zgaradi), takrorlanganda dog' bo'ladi")
    return faults
