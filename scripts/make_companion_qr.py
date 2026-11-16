#!/usr/bin/env python3
"""Make the print QR for the back cover of the book.

Kept as a script rather than an ad-hoc command because the printed code is the
only way a reader reaches the companion app: if it cannot be regenerated with the
same settings, it cannot be re-checked after a crash or a page-count change.

Two rules that are not optional for print:
  * error correction H, because a printed code gets scuffed and ink spreads;
  * a 4-module quiet zone, because phone cameras need the white border to find
    the code at all, and the barcode keep-out on the back panel already eats the
    bottom-right corner.

Usage:
    python scripts/make_companion_qr.py
    python scripts/make_companion_qr.py --url https://indigos-cosmic.vercel.app/compass
"""
import argparse
import sys

import qrcode
from qrcode.constants import ERROR_CORRECT_H


def build(url, out, target_in, border, dpi):
    # Sized by box_size against the intended printed width, so the file arrives at
    # the cover already correct and nothing has to resample it. Rescaling a code to
    # an arbitrary pixel count gives modules of uneven width, which is a common
    # reason a printed code will not lock on a phone camera.
    probe = qrcode.QRCode(error_correction=ERROR_CORRECT_H, border=border, box_size=1)
    probe.add_data(url)
    probe.make(fit=True)
    cells = probe.modules_count + 2 * border
    box = max(1, int(round(target_in * dpi / cells)))
    qr = qrcode.QRCode(error_correction=ERROR_CORRECT_H, border=border, box_size=box)
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
    img.save(out)
    side_in = img.size[0] / float(dpi)
    print(f"url        : {url}")
    print(f"file       : {out}  {img.size[0]}x{img.size[1]} px  = {side_in:.3f} in at {dpi} DPI")
    print(f"modules    : {probe.modules_count} + {2 * border} quiet zone  ->  {cells} cells of {box} px, even widths")
    print(f"cell size  : {box / float(dpi):.4f} in  (print floor is about 0.012 in)")
    print(f"ecc        : H (30% recovery), border {border} modules")
    if abs(side_in - target_in) > 0.18 * target_in:
        print(f"NOTE       : {side_in:.3f} in is more than 18% off the requested "
              f"{target_in:.2f} in - the module count does not divide it evenly")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="https://indigos-cosmic.vercel.app/archetypes")
    ap.add_argument("--out", default="output/covers/qr_companion.png")
    ap.add_argument("--in", dest="inches", type=float, default=0.95,
                    help="printed width in inches; must match --back-qr-in on the cover")
    ap.add_argument("--dpi", type=int, default=300)
    ap.add_argument("--border", type=int, default=4)
    a = ap.parse_args()
    if a.border < 4:
        print("refusing a quiet zone under 4 modules - it will fail on paper", file=sys.stderr)
        sys.exit(2)
    sys.exit(build(a.url, a.out, a.inches, a.border, a.dpi))
