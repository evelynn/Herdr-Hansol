# MOSSES colour themes: tint the deep-space source (space.jpg, tools/mosses-assets.py) for each theme.
# 2026-12-10: a space picture whose colours suit the theme, not a pattern (the backdrop must stay quiet behind the screen).
#   python -X utf8 hansol/tools/mosses-themes.py        (keys and hues: mods/hansol/mosses-model.js THEMES)
import os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "mods", "hansol", "mosses")
# key: (hue of the nebula in degrees, saturation x, hue of the bright accent wisps)  -- the same hues as THEMES tone / neon
THEMES = {
    "nuxt": (0, 0, 155),
    "linear": (235, 0.2, 234),
    "langchain": (217, 0.65, 206),
    "sentry": (267, 0.72, 77),
    "storybook": (232, 0.7, 340),
    "raycast": (0, 0.06, 0),
}

src = Image.open(os.path.join(OUT, "space.jpg")).convert("RGB")
hsv = np.asarray(src.convert("HSV"), np.float32)
H0 = hsv[..., 0] * 360 / 255
for key, (hue, sat, acc) in THEMES.items():
    h = hsv.copy()
    # the blue body of the nebula (about 200-250 degrees) to the theme's hue; the cyan wisps (160-200) to the accent's
    nh = np.where(H0 < 200, acc + (H0 - 180) * 0.5, hue + (H0 - 220) * 0.6) % 360
    h[..., 0] = nh * 255 / 360
    h[..., 1] = np.clip(hsv[..., 1] * sat, 0, 255)
    Image.fromarray(h.astype(np.uint8), "HSV").convert("RGB").save(os.path.join(OUT, f"bg-{key}.jpg"), quality=90)
    print("ok", key)
