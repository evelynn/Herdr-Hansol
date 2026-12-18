# Generate pre-rotated SVG copies (72 slots, 5 deg apart) for MOSSES stepped turns.
#   python -X utf8 hansol/tools/mosses-turns.py
# Output: hansol/mods/hansol/mosses/turn/<name>-<00..71>.svg (deterministic for identical input).
import os
import re

TARGETS = [
    "carrier-comet",
    "carrier-needles",
    "carrier-moons",
    "carrier-north",
    "carrier-south",
    "ring-seg",
    "arc-work",
    "arc-shell",
]

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "mods", "hansol", "mosses")
OUT = os.path.join(ROOT, "turn")


def fmt_num(v: float) -> str:
    return str(int(v)) if v == int(v) else f"{v:g}"


def viewbox_center(svg_text: str) -> tuple[str, str]:
    m = re.search(r'viewBox="([^"]+)"', svg_text)
    if not m:
        raise ValueError("Missing viewBox attribute")
    parts = [float(x) for x in re.split(r"[\s,]+", m.group(1).strip()) if x]
    if len(parts) != 4:
        raise ValueError(f"Unexpected viewBox: {m.group(1)!r}")
    vx, vy, vw, vh = parts
    return fmt_num(vx + vw / 2.0), fmt_num(vy + vh / 2.0)


def build_turns() -> int:
    os.makedirs(OUT, exist_ok=True)
    count = 0
    for name in TARGETS:
        src = os.path.join(ROOT, f"{name}.svg")
        with open(src, "r", encoding="utf-8") as f:
            text = f.read()
        open_m = re.search(r"<svg\b[^>]*>", text)
        close_idx = text.rfind("</svg>")
        if not open_m or close_idx < 0:
            raise ValueError(f"Malformed SVG: {src}")
        cx, cy = viewbox_center(open_m.group(0))
        head = text[:open_m.end()]
        inner = text[open_m.end():close_idx]
        tail = text[close_idx:]
        for i in range(72):
            deg = i * 5
            out_text = f'{head}<g transform="rotate({deg} {cx} {cy})">{inner}</g>{tail}'
            dst = os.path.join(OUT, f"{name}-{i:02d}.svg")
            with open(dst, "w", encoding="utf-8", newline="\n") as f:
                f.write(out_text)
            count += 1
    return count


if __name__ == "__main__":
    n = build_turns()
    print(f"Generated {n} rotated SVGs in {OUT}")
