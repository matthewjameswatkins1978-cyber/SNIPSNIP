"""Prepare Chrome Web Store promotional assets and extension icons from store-assets/snipsnip-artwork-source.jpeg."""
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "store-assets" / "snipsnip-artwork-source.jpeg"
STORE_DIR = ROOT / "store-assets"
ICONS_DIR = ROOT / "icons"


def main() -> None:
    if not SRC.exists():
        raise FileNotFoundError(f"Missing artwork source: {SRC}")

    with Image.open(SRC) as im:
        rgb = im.convert("RGB")
        w, h = rgb.size  # 1344 x 756

        # 1. Marquee promo tile (1400x560) — fit with dark background padding or gentle crop
        marquee = ImageOps.fit(rgb, (1400, 560), method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
        marquee.save(STORE_DIR / "marquee-1400x560.png", format="PNG", optimize=True)

        # 2. Small promo tile (440x280)
        small_promo = ImageOps.fit(rgb, (440, 280), method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
        small_promo.save(STORE_DIR / "small-promo-440x280.png", format="PNG", optimize=True)

        # 3. Store screenshot (1280x800)
        screenshot = ImageOps.pad(rgb, (1280, 800), method=Image.Resampling.LANCZOS, color=(20, 23, 27))
        screenshot.save(STORE_DIR / "store-hero-1280x800.png", format="PNG", optimize=True)

        # 4. Crop the scissors + browser crop emblem on the right side for square icons
        # Source is 1344x756; the window+scissors emblem spans roughly x=[700..1240], y=[135..675] (540x540 square)
        crop_box = (int(w * 0.52), int(h * 0.17), int(w * 0.92), int(h * 0.89))
        # Make exact square around center of crop_box
        cx = (crop_box[0] + crop_box[2]) // 2
        cy = (crop_box[1] + crop_box[3]) // 2
        half = min(crop_box[2] - crop_box[0], crop_box[3] - crop_box[1]) // 2
        square = rgb.crop((cx - half, cy - half, cx + half, cy + half)).convert("RGBA")

        for size in (16, 32, 48, 128):
            out = ICONS_DIR / f"icon-{size}.png"
            resized = square.resize((size, size), Image.Resampling.LANCZOS)
            # Quantize to 256-color adaptive palette for crisp small size (<12KB total across all 4 icons)
            quant = resized.quantize(colors=128, method=Image.Quantize.FASTOCTREE)
            quant.save(out, format="PNG", optimize=True)
            print(f"Saved {out.relative_to(ROOT)}: {size}x{size} ({out.stat().st_size} bytes)")

        (ICONS_DIR / "icon-128.png").write_bytes((ICONS_DIR / "icon-128.png").read_bytes())
        square.resize((128, 128), Image.Resampling.LANCZOS).save(
            STORE_DIR / "store-icon-128.png", format="PNG", optimize=True
        )
        print("Prepared store-assets/ promotional images.")


if __name__ == "__main__":
    main()
