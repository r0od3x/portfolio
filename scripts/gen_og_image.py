"""Makes public/og-image.png (1200x630), the preview shown by LinkedIn, Slack, X.

Open the site at 1200x630, wait for the name to land, take a screenshot, then:

    python scripts/gen_og_image.py screenshot.png   (requires: pip install pillow)
"""
import sys
from pathlib import Path

from PIL import Image, ImageOps

OUT = Path(__file__).resolve().parent.parent / "public" / "og-image.png"
shot = Image.open(sys.argv[1]).convert("RGB")
image = ImageOps.fit(shot, (1200, 630), Image.LANCZOS).quantize(256, dither=Image.Dither.NONE)
image.save(OUT, optimize=True)
print(f"wrote {OUT}")
