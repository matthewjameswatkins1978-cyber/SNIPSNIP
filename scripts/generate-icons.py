"""Generate crisp PNG toolbar icons for SNIPSNIP using 4x supersampled Pillow rendering."""
from pathlib import Path
from PIL import Image, ImageDraw

COBALT = (30, 78, 140, 255)
COBALT_BORDER = (23, 62, 112, 255)
IVORY = (247, 244, 236, 255)
IVORY_MUTED = (237, 231, 217, 255)
IVORY_FAINT = (237, 231, 217, 170)
RUST = (184, 74, 39, 255)
CHARCOAL = (31, 35, 40, 255)

SIZES = (16, 32, 48, 128)


def render_icon(size: int) -> Image.Image:
    scale = 4
    dim = size * scale
    img = Image.new("RGBA", (dim, dim), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    def s(val: float) -> float:
        return val * dim / 128.0

    # Rounded cobalt tile
    pad = s(4)
    radius = s(26)
    draw.rounded_rectangle(
        [pad, pad, dim - pad, dim - pad],
        radius=radius,
        fill=COBALT,
        outline=COBALT_BORDER,
        width=max(1, round(s(3))),
    )

    # Subtle crop corner ticks (skip at 16px for maximum clarity)
    if size >= 32:
        cw = max(2, round(s(4)))
        draw.line([(s(24), s(34)), (s(24), s(24)), (s(34), s(24))], fill=IVORY_FAINT, width=cw)
        draw.line([(s(94), s(24)), (s(104), s(24)), (s(104), s(34))], fill=IVORY_FAINT, width=cw)
        draw.line([(s(24), s(94)), (s(24), s(104)), (s(34), s(104))], fill=IVORY_FAINT, width=cw)

    # Dashed snip line to the right of pivot
    dash_w = max(2, round(s(4.5)))
    for x0, x1 in ((72, 82), (89, 101)):
        draw.line([(s(x0), s(64)), (s(x1), s(64))], fill=IVORY, width=dash_w)

    # Scissor blades (drawn as crisp polygons)
    draw.polygon(
        [(s(48), s(70)), (s(99), s(34)), (s(104), s(40)), (s(58), s(72))],
        fill=IVORY,
    )
    draw.polygon(
        [(s(48), s(58)), (s(99), s(94)), (s(104), s(88)), (s(58), s(56))],
        fill=IVORY_MUTED,
    )

    # Handle stems
    stem_w = max(2, round(s(6.5)))
    draw.line([(s(46), s(51)), (s(59), s(64))], fill=RUST, width=stem_w)
    draw.line([(s(46), s(77)), (s(59), s(64))], fill=RUST, width=stem_w)

    # Circular rust handles
    ring_w = max(2, round(s(8)))
    for cy in (43, 85):
        cx = 37
        r = 14
        draw.ellipse(
            [s(cx - r), s(cy - r), s(cx + r), s(cy + r)],
            outline=RUST,
            width=ring_w,
        )

    # Charcoal pivot screw with ivory center
    pr = s(5.5)
    draw.ellipse([s(60) - pr, s(64) - pr, s(60) + pr, s(64) + pr], fill=CHARCOAL)
    ir = s(2.2)
    draw.ellipse([s(60) - ir, s(64) - ir, s(60) + ir, s(64) + ir], fill=IVORY)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    icons_dir = Path(__file__).resolve().parent.parent / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        out_path = icons_dir / f"icon-{size}.png"
        icon = render_icon(size)
        icon.save(out_path, format="PNG", optimize=True)
        with Image.open(out_path) as check:
            assert check.size == (size, size), f"{out_path} has size {check.size}"
        print(f"Generated {out_path.name}: {size}x{size} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
