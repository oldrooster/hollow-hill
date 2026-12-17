"""Turns raw material images into seamless detail maps for the game.

    python3 tools/prepare_textures.py <folder of raw images> src/textures

Each result is the image divided by its own average colour, stored so that mid-grey (128) means
"no change". The game multiplies these over its own palette, which is why one grass texture
works in every season.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

# name: (output size, how much colour variation to keep, contrast)
MATERIALS = {
    "grass": (1024, 0.2, 0.42), "dirt": (1024, 0.4, 0.6), "rock": (1024, 0.5, 0.75), "sand": (1024, 0.5, 1.2),
    "snow": (1024, 0.2, 1.3), "wood": (1024, 0.4, 1.1), "cloth": (512, 0.1, 0.7), "leather": (512, 0.3, 0.6),
}


def seam(a, axis):
    """Jump across the wrap-around edge, relative to a typical jump between neighbouring rows."""
    edge = np.abs(np.take(a, 0, axis) - np.take(a, -1, axis)).mean()
    return edge / np.abs(np.diff(a, axis=axis)).mean()


def close_seams(a):
    """Cross-fades the borders into a half-shifted copy, whose own edges meet in the middle."""
    n = a.shape[0]
    d = np.minimum(np.arange(n), n - 1 - np.arange(n)) / n
    w = np.clip((np.minimum.outer(d, d) - 0.01) / 0.13, 0, 1)
    w = (w * w * (3 - 2 * w))[..., None]
    mean = a.mean((0, 1))
    shifted = np.roll(a, (n // 2, n // 2), (0, 1))
    return mean + ((a - mean) * w + (shifted - mean) * (1 - w)) / np.sqrt(w**2 + (1 - w) ** 2)


def main(src, dst):
    for name, (size, chroma, contrast) in MATERIALS.items():
        path = next(Path(src).glob(f"{name}.*"))
        a = np.asarray(Image.open(path).convert("RGB"), np.float32) / 255
        a = a ** 2.2
        a = a / gaussian_filter(a, (a.shape[0] / 12, a.shape[0] / 12, 0), mode="wrap")  # even out broad light and dark areas
        before = max(seam(a, 0), seam(a, 1))
        if before > 1.35:
            a = close_seams(a)
        grey = a.mean(2, keepdims=True)
        a = 1 + (grey - 1) * contrast + (a - grey) * chroma
        a = a / a.mean((0, 1))
        img = Image.fromarray((np.clip(a * 0.5, 0, 1) * 255).round().astype(np.uint8))
        img = img.resize((size, size), Image.LANCZOS)
        out = Path(dst) / f"{name}.webp"
        img.save(out, quality=80, method=6)
        print(f"{name:8} seam {before:.2f} -> {max(seam(a, 0), seam(a, 1)):.2f}  {out.stat().st_size // 1024} KB  std {a.std():.2f}")


main(*sys.argv[1:3])
