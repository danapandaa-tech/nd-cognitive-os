#!/usr/bin/env python3
"""Build print-ready KDP covers at a true 300 DPI from any source art.

Why this exists: a cover exported from a web design tool as a 380x600 PNG
carries ~72 DPI metadata, but KDP computes resolution from *pixels divided by
printed inches*. At a 6x9 trim that file is 63 DPI - no amount of "setting the
DPI" or upscaling turns it into a 300 DPI print file, it only makes a blurry
file bigger. The fix is to compose at the final pixel dimensions and render the
typography at that size, so text is sharp whatever the background looks like.

Spine width uses KDP's white-paper factor: pages x 0.00225148 in.

Usage
  python kdp_cover.py inspect  --art cover.png --trim 6x9
  python kdp_cover.py build    --art bg.jpg --title "TITLE" --subtitle "..." \
                               --author "NAME" --pages 124 --trim 6x9 \
                               --outdir OUT [--no-bleed] [--spine-text "TITLE -- AUTHOR"]
  python kdp_cover.py build ... --back-heading "A QUESTION." \
                               --back-text blurb.txt --back-tag "Astrology  Psyche"
  python kdp_cover.py build --art front_with_title.jpg --front-final \
                            --back-text blurb.txt --pages 222 --trim 6x9

--front-final is for artwork that already has its own lettering: the art is
placed on the front panel untouched, and the back and spine are graded from the
colour at the seam so the wrap reads as one designed object.

Back-cover copy is typeset here rather than left to a cover builder that turns
long text into noise: --back-text takes a .txt file (paragraphs split on blank
lines) or literal text, is auto-fitted between --back-pt and 7.5pt, and stops
above the barcode keep-out so nothing sits under KDP's barcode.

--back-qr drops a QR image into the back panel flow. Its height is reserved
before the body text is auto-fitted, so the copy shrinks to make room for it
instead of colliding with it, and the placed rectangle is printed so the code
can be cropped out of the finished file and verified with a real decoder.
"""

import argparse
import os
import re
import sys

from math import gcd

from PIL import Image, ImageDraw, ImageFont

# Pillow 12 loads codec plugins lazily, and its PDF writer reaches straight into
# Image.SAVE["JPEG"] - so exporting the print PDF without this raises KeyError:
# 'JPEG' even though JPEG support is installed. Register the plugins up front.
Image.init()

KDP_TARGET_DPI = 300
BLEED = 0.125          # inches, each side (KDP standard)
WHITE_PAPER_IN_PER_PAGE = 0.00225148
TEXT_SAFE = 0.25      # inches of keep-out from trim edges
BACK_INSET = 0.6      # side margin of the back panel; wider than the trim minimum
QR_MIN_IN = 0.75      # below this a printed code stops locking reliably on phones
BACK_LINE_H = 1.5     # leading for back-panel body copy
BACK_PARA_GAP = 1.8   # space between back-panel paragraphs, in body sizes
BARCODE_H_IN = 1.2     # KDP's barcode is 1.2 x 2.0 in on the back panel
BARCODE_W_IN = 2.0
BARCODE_KEEP = 0.25    # quiet zone around it
MIN_BACK_PT = 7.5      # auto-fit stops here and reports the overflow
FONT_CANDIDATES = [
    r"C:\Windows\Fonts\georgiab.ttf",
    r"C:\Windows\Fonts\georgia.ttf",
    r"C:\Windows\Fonts\ariblk.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\arial.ttf",
]
EBOOK_MAX_H, EBOOK_MAX_W = 2560, 1600   # KDP's recommended ebook cover size


def dpi(im):
    d = im.info.get("dpi")
    return (round(float(d[0]), 1), round(float(d[1]), 1)) if d else None


def parse_trim(s):
    w, h = s.lower().split("x")
    return float(w), float(h)


def font(size_px):
    for path in FONT_CANDIDATES:
        if os.path.isfile(path):
            try:
                return ImageFont.truetype(path, size_px)
            except OSError:
                continue
    return ImageFont.load_default()


def cover_px(trim_w, trim_h, pages, bleed=True):
    spine = pages * WHITE_PAPER_IN_PER_PAGE
    w_in = (2 * trim_w + spine) + (2 * BLEED if bleed else 0)
    h_in = trim_h + (2 * BLEED if bleed else 0)
    return w_in, h_in, spine


def cmd_inspect(a):
    with Image.open(a.art) as im:
        w, h = im.size
        tw, th = parse_trim(a.trim)
        print(f"file            : {a.art}")
        print(f"pixels          : {w} x {h}   ratio H/W = {h / w:.3f}")
        print(f"dpi metadata    : {dpi(im)}   (metadata is cosmetic)")
        print(f"effective at {tw}x{th}in print : {w / tw:.0f} x {h / th:.0f} DPI")
        print(f"KDP requirement : >= {KDP_TARGET_DPI} DPI")
        need_w, need_h = int(round(tw * KDP_TARGET_DPI)), int(round(th * KDP_TARGET_DPI))
        print(f"pixels needed   : {need_w} x {need_h}  ->  you are short by "
              f"{need_w / w:.1f}x horizontally, {need_h / h:.1f}x vertically")
        verdict = "PASS" if (w / tw >= 300 and h / th >= 300) else "FAIL"
        print(f"verdict         : {verdict}")
        if verdict == "FAIL":
            print("   Upscaling cannot recover detail that was never captured. Rebuild the")
            print("   cover at final pixel size (this tool) and render text on top.")
        return 0


def fill_background(art_path, canvas, cover_w_in, cover_h_in, dpi_v):
    """Paste art scaled to cover the whole canvas; front panel gets priority."""
    with Image.open(art_path) as im:
        im = im.convert("RGB")
        target_w, target_h = canvas.size
        scale = max(target_w / im.width, target_h / im.height)
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
        left = (im.width - target_w) // 2
        top = (im.height - target_h) // 2
        canvas.paste(im.crop((left, top, left + target_w, top + target_h)), (0, 0))


def scrim(canvas, x0, x1, alpha):
    """Darken the front panel so type stays readable over any artwork."""
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    d.rectangle([x0, 0, x1, canvas.height], fill=(0, 0, 0, alpha))
    return Image.alpha_composite(canvas.convert("RGBA"), overlay)


def wrap_lines(draw, text, fnt, max_w):
    """Greedy word wrap into lines that fit max_w. Hyphens may break a line."""
    lines, cur = [], ""
    for wd in text.split():
        trial = (cur + " " + wd).strip()
        if draw.textlength(trial, font=fnt) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = wd
    if cur:
        lines.append(cur)
    return lines


def load_text(value):
    """Read --back-text: a .txt path if it exists, otherwise the literal copy."""
    if value and os.path.isfile(value):
        with open(value, "r", encoding="utf-8-sig") as fh:
            return fh.read()
    return value


def qr_metrics(img):
    """Return (module count, source module width) for a QR image, or (0, 0)."""
    g = img.convert("L")
    px = g.load()
    y = g.height // 2
    runs, cur, n = [], px[0, y] > 128, 1
    for x in range(1, g.width):
        light = px[x, y] > 128
        if light == cur:
            n += 1
        else:
            runs.append(n)
            cur, n = light, 1
    runs.append(n)
    cell = 0
    for r in runs:
        cell = gcd(cell, r)
    # A real code is 21 to 177 modules square. If the run GCD comes out at 1 px, or
    # the implied count leaves that range, the image was already resampled to uneven
    # modules and there is nothing to snap to - say so instead of trusting garbage.
    if cell < 2:
        return 0, 0
    cells = g.width // cell
    if not 21 <= cells <= 177 or g.width % cell:
        return 0, 0
    return cells, cell


def qr_print_px(img, want_px, min_px):
    """Printed width in pixels, chosen so modules stay even and the code stays scannable.

    A printed code whose modules have uneven edges is a frequent reason a phone
    camera will not lock on it, and rescaling to an arbitrary pixel count is
    exactly what produces uneven edges. Prefer the source as-is when it is already
    near the requested size; otherwise pick a whole-number scale that lands nearest
    to want_px without dropping under min_px. Only if no such scale exists does the
    image get resampled, and that is reported rather than hidden.
    Returns (pixels, note).
    """
    cells, src_cell = qr_metrics(img)
    if not cells:
        return int(want_px), "module grid not detectable - resampled, check it scans"
    native = cells * src_cell
    if abs(native - want_px) <= 0.18 * want_px and native >= min_px:
        return native, f"used as-is: {cells} modules x {src_cell} px"
    best, best_err = None, None
    for k in range(1, 64):
        exact = (k <= src_cell and src_cell % k == 0) or (k >= src_cell and k % src_cell == 0)
        size = cells * k
        if not exact or size < min_px:
            continue
        err = abs(size - want_px)
        if best_err is None or err < best_err:
            best, best_err = k, err
    if best is not None:
        return cells * best, f"{cells} modules x {best} px (source module {src_cell} px)"
    return int(want_px), ("no whole-number scale fits - resampled unevenly, "
                          "re-generate the QR at this print size")


def draw_wrapped(draw, text, fnt, x0, x1, y, fill, align="center", line_h=1.22):
    """Simple greedy word wrap inside [x0,x1]; returns the y after the last line."""
    for ln in wrap_lines(draw, text, fnt, x1 - x0):
        w = draw.textlength(ln, font=fnt)
        x = x0 + ((x1 - x0 - w) // 2 if align == "center" else 0)
        draw.text((x, y), ln, font=fnt, fill=fill)
        y += int(fnt.size * line_h)
    return y


def place_front_art(canvas, art_path, front_x0, front_x1, bleed_px, H):
    """Scale art to cover the FRONT PANEL ONLY and paste it there.

    Use this when the artwork already carries its own title and author: the art
    must not be re-typeset over, and it must not be stretched across the spread.
    Returns the average colour at the top and bottom of the seam edge, which is
    what the back panel is graded from.
    """
    with Image.open(art_path) as im:
        im = im.convert("RGB")
        nw, nh = im.size
        pw, ph = front_x1 - front_x0, H - 2 * bleed_px
        scale = max(pw / nw, ph / nh)
        if scale > 1.02:
            print(f"WARNING: front art upscaled {scale:.2f}x to fill the panel - native "
                  f"{nw}x{nh} px, the panel needs {pw}x{ph} px for a true 300 DPI. "
                  f"Print will read soft; re-export the artwork larger.")
        im = im.resize((round(nw * scale), round(nh * scale)), Image.LANCZOS)
        left = (im.width - pw) // 2
        top = (im.height - ph) // 2
        canvas.paste(im.crop((left, top, left + pw, top + ph)), (front_x0, bleed_px))
    seam = front_x0 + 3
    band = max(1, int(0.06 * H))
    def avg(y0, y1):
        px = [canvas.getpixel((seam, y)) for y in range(y0, y1, 7)]
        return tuple(round(sum(c[i] for c in px) / len(px)) for i in range(3))
    return avg(bleed_px, bleed_px + band), avg(H - bleed_px - band, H - bleed_px), scale


def grade_panels(canvas, x0, x1, top_rgb, bot_rgb):
    """Paint a vertical gradient over [x0,x1) taken from the front art's edge."""
    d = ImageDraw.Draw(canvas)
    h = canvas.height
    for y in range(h):
        t = y / max(1, h - 1)
        col = tuple(int(a + (b - a) * t) for a, b in zip(top_rgb, bot_rgb))
        d.line([(x0, y), (x1, y)], fill=col)


def render_back(canvas, a, ink, dpi_v, bleed_px, back_x0, back_x1, H, back_scrim):
    """Typeset the back panel: heading, paragraphs, optional QR block, tag line.

    Body copy is auto-fitted: it starts at --back-pt-max and steps down until it
    fills --back-fill of the text zone, so a short blurb reads like a designed
    page instead of a small block at the top. If it still overflows at MIN_BACK_PT
    the copy is too long for the trim, and that is reported rather than clipped.
    """
    raw = load_text(a.back_text) or ""
    # A line holding only "---" separates the tag line from the body copy, so the
    # typography can live in one UTF-8 file instead of surviving shell quoting.
    parts = re.split(r"\n\s*---\s*\n", raw, maxsplit=1)
    file_tag = parts[1].strip() if len(parts) > 1 else ""
    paras = [p.strip() for p in parts[0].replace("\r", "").split("\n\n") if p.strip()]
    heading = (a.back_heading or "").strip()
    tag = (file_tag or a.back_tag or "").strip()

    pad = int(round(TEXT_SAFE * dpi_v))
    # The trim minimum is 0.25 in, but a 6 in panel set that wide gives a ~5.5 in
    # measure and the lines look like they run off the edge. The back panel gets its
    # own, wider inset so the copy sits as a column instead of edge to edge.
    side = max(pad, int(round(BACK_INSET * dpi_v)))
    x0, x1 = back_x0 + side, back_x1 - side
    y_top = int(round(H * 0.085))
    y_bottom = H - bleed_px - pad - int(round((BARCODE_H_IN + 2 * BARCODE_KEEP) * dpi_v))

    if back_scrim:
        canvas = scrim(canvas, back_x0, back_x1, back_scrim).convert("RGB")
    meas = ImageDraw.Draw(canvas)

    # The QR is a fixed physical size - a code printed smaller than about 1 inch
    # stops being reliably readable by phone cameras, so it must not be scaled
    # with the body text. Its square is prepared once, outside the fit loop.
    qr_img, qr_box = None, None
    qr_note = ""
    qr_cap = (a.back_qr_caption or "").strip()
    if a.back_qr:
        qr_img = Image.open(a.back_qr).convert("RGB")
        side = min(qr_img.size)
        if qr_img.size != (side, side):
            cx, cy = (s // 2 for s in qr_img.size)
            qr_img = qr_img.crop((cx - side // 2, cy - side // 2,
                                  cx - side // 2 + side, cy - side // 2 + side))
        qr_px = int(round(max(0.5, float(a.back_qr_in)) * dpi_v))
        snapped, note = qr_print_px(qr_img, qr_px, int(round(QR_MIN_IN * dpi_v)))
        if snapped != qr_img.width:
            mode = Image.LANCZOS if "resampled" in note else Image.NEAREST
            qr_img = qr_img.resize((snapped, snapped), mode)
        else:
            note = note + ", no resample"
        qr_px, qr_note = snapped, note

    pt = float(a.back_pt_max)
    cap_px = 1
    avail = y_bottom - y_top
    target = min(0.95, max(0.3, a.back_fill)) * avail
    blocks, tag_h, needed = [], 0, 0
    while True:
        body_px = max(1, int(round(pt * dpi_v / 72)))
        head_px = int(body_px * 1.42)
        tag_px = max(1, int(body_px * 0.92))
        blocks, needed = [], int(body_px * 1.15)
        if heading:
            lines = wrap_lines(meas, heading, font(head_px), x1 - x0)
            blocks.append(("head", heading, head_px, lines))
            needed += len(lines) * int(head_px * 1.16)
        for p in paras:
            lines = wrap_lines(meas, p, font(body_px), x1 - x0)
            blocks.append(("body", p, body_px, lines))
            needed += len(lines) * int(body_px * BACK_LINE_H) + int(body_px * BACK_PARA_GAP)
        if qr_img is not None:
            cap_px = max(1, int(body_px * 0.86))
            cap_lines = wrap_lines(meas, qr_cap, font(cap_px), x1 - x0) if qr_cap else []
            blocks.append(("qr", qr_cap, qr_img.height, cap_lines))
            needed += qr_img.height + len(cap_lines) * int(cap_px * 1.28) + int(body_px * 1.0)
        tag_h = 0
        if tag:
            lines = wrap_lines(meas, tag, font(tag_px), x1 - x0)
            blocks.append(("tag", tag, tag_px, lines))
            tag_h = len(lines) * int(tag_px * 1.3)
            needed += tag_h
        if needed <= target or pt <= MIN_BACK_PT:
            break
        pt -= 0.25

    # A short blurb in a tall zone looks top-heavy with a void under it, so the
    # leftover whitespace is spent deliberately: "spread" grows the gaps between
    # blocks (capped, or the leading falls apart) and centres what remains,
    # "center" keeps the leading tight and floats the block, "top" is the old
    # behaviour.
    d = ImageDraw.Draw(canvas)
    nontag = [i for i, b in enumerate(blocks) if b[0] != "tag"]
    content_h = needed - tag_h
    tag_room = tag_h + int(body_px * 0.9)
    slack = max(0, (y_bottom - y_top) - tag_room - content_h)
    extra = top_pad = 0
    if slack and a.back_valign in ("spread", "center"):
        if a.back_valign == "spread" and len(nontag) > 1:
            extra = min(slack // (len(nontag) - 1), int(body_px * 2.6))
        top_pad = max(0, (slack - extra * max(0, len(nontag) - 1))) // 2
    y = y_top + top_pad
    last_nt = nontag[-1] if nontag else -1
    for i, (kind, text, size, lines) in enumerate(blocks):
        if kind == "tag":
            y = y_bottom - tag_h
        if kind == "qr":
            qx = ((x0 + x1) // 2) - size // 2
            canvas.paste(qr_img, (qx, y))
            qr_box = (qx, y, qx + size, y + size)
            y += size
            if text:
                y = draw_wrapped(d, text, font(cap_px), x0, x1, y, ink,
                                 align="center", line_h=1.28)
            y += int(body_px * 1.0)
            if i != last_nt:
                y += extra
            continue
        align = "left" if kind == "body" else "center"
        # Same two constants the fit loop reserved against; if these ever disagreed,
        # the autofit would size the page for gaps it never draws, which is what made
        # the panel read as cramped.
        lh = BACK_LINE_H if kind == "body" else (1.16 if kind == "head" else 1.3)
        y = draw_wrapped(d, text, font(size), x0, x1, y, ink, align=align, line_h=lh)
        if kind != "tag":
            y += int(size * (1.15 if kind == "head" else BACK_PARA_GAP))
            if i != last_nt:
                y += extra

    if needed > avail:
        over = (needed - avail) / float(dpi_v)
        print(f"WARNING: back copy overflows the text zone by {over:.2f} in at "
              f"{MIN_BACK_PT}pt - shorten it or widen the trim.")
    print(f"back copy       : {pt:.2f}pt body, {len(paras)} paragraph(s), "
          f"{needed / float(dpi_v):.2f} in used of the {avail / float(dpi_v):.2f} in text zone "
          f"(barcode keep-out excluded)")
    if qr_box:
        print("qr placed       : x %.3f-%.3f in, y %.3f-%.3f in (from canvas edges)"
              % (qr_box[0] / dpi_v, qr_box[2] / dpi_v, qr_box[1] / dpi_v, qr_box[3] / dpi_v))
        print("qr px rect      : %d %d %d %d" % qr_box)
        if qr_note:
            print("qr grid         : %s" % qr_note)
    return canvas


def draw_guides(canvas, dpi_v, bleed_px, back_x1, spine_x1, W, H):
    """Proofing overlay: trim, panel seams, text keep-out, barcode zone."""
    d = ImageDraw.Draw(canvas)
    red, cyan = (255, 60, 60), (60, 220, 220)
    d.rectangle([bleed_px, bleed_px, W - bleed_px - 1, H - bleed_px - 1], outline=red, width=3)
    for x in (back_x1, spine_x1):
        d.line([x, bleed_px, x, H - bleed_px], fill=cyan, width=2)
    pad = int(round(TEXT_SAFE * dpi_v))
    x0, x1 = bleed_px + pad, back_x1 - pad
    y_top = int(round(H * 0.085))
    y_bottom = H - bleed_px - pad - int(round((BARCODE_H_IN + 2 * BARCODE_KEEP) * dpi_v))
    d.rectangle([x0, y_top, x1, y_bottom], outline=(120, 255, 120), width=2)
    bw, bh = int(round(BARCODE_W_IN * dpi_v)), int(round(BARCODE_H_IN * dpi_v))
    d.rectangle([x1 - bw, H - bleed_px - pad - bh, x1, H - bleed_px - pad],
                outline=(255, 200, 60), width=2)


def cmd_build(a):
    tw, th = parse_trim(a.trim)
    w_in, h_in, spine = cover_px(tw, th, a.pages, bleed=not a.no_bleed)
    W, H = int(round(w_in * a.dpi)), int(round(h_in * a.dpi))
    bleed_px = int(round(BLEED * a.dpi)) if not a.no_bleed else 0
    panel = int(round(tw * a.dpi))
    spine_px = int(round(spine * a.dpi))
    back_x0, back_x1 = bleed_px, bleed_px + panel
    spine_x0, spine_x1 = back_x1, back_x1 + spine_px
    front_x0, front_x1 = spine_x1, spine_x1 + panel
    outdir = a.outdir or os.path.dirname(os.path.abspath(a.art)) or "."
    os.makedirs(outdir, exist_ok=True)
    # --out used to win outright, so a bare filename silently dropped --outdir and
    # wrote the cover into whatever the current directory happened to be. A name
    # with no path component is now resolved against outdir.
    name = a.out or f"cover_{tw:g}x{th:g}_{a.pages}p"
    base = name if os.path.dirname(name) else os.path.join(outdir, name)

    canvas = Image.new("RGB", (W, H), (18, 18, 22))
    if a.front_final and a.art:
        top_rgb, bot_rgb, art_scale = place_front_art(canvas, a.art, front_x0, front_x1, bleed_px, H)
        grade_panels(canvas, 0, spine_x1, top_rgb, bot_rgb)
    elif a.art:
        fill_background(a.art, canvas, w_in, h_in, a.dpi)
    if not (a.front_final and a.art):
        canvas = scrim(canvas, front_x0, front_x1, a.scrim).convert("RGB")
        if not a.no_bleed:
            canvas = scrim(canvas, back_x0, back_x1, max(0, a.scrim - 20)).convert("RGB")
    d = ImageDraw.Draw(canvas)

    # the scrim darkens the panel, so white type is the default
    ink = (20, 20, 24) if a.dark else (255, 255, 255)
    pad = int(round(TEXT_SAFE * a.dpi))
    if not a.front_final:
        title_px = min(int(a.title_in * a.dpi), int(0.16 * H))
        y = int(H * 0.16)
        y = draw_wrapped(d, a.title.upper(), font(title_px), front_x0 + pad, front_x1 - pad, y, ink)
        if a.subtitle:
            y += int(0.012 * a.dpi)
            y = draw_wrapped(d, a.subtitle, font(int(title_px * 0.42)),
                             front_x0 + pad, front_x1 - pad, y, ink, line_h=1.3)
        author_px = int(title_px * 0.46)
        draw_wrapped(d, a.author.upper(), font(author_px), front_x0 + pad, front_x1 - pad,
                     int(H * 0.80), ink)

    if a.back_text:
        bs = a.back_scrim
        if bs < 0:
            if a.front_final and a.art:
                bs = 0            # the graded panel is already the art's own dark
            else:
                bs = max(a.scrim, 110) if a.art else 0
        canvas = render_back(canvas, a, ink, a.dpi, bleed_px, back_x0, back_x1, H, bs)
        d = ImageDraw.Draw(canvas)

    # spine: keep the artwork running through it, just darkened for legibility
    if spine_px >= 60 and a.spine_text:
        canvas = scrim(canvas, spine_x0, spine_x1, 150).convert("RGB")
        d = ImageDraw.Draw(canvas)
        fsp = font(max(18, int(0.045 * a.dpi)))
        box = d.textbbox((0, 0), a.spine_text, font=fsp)
        txt_w, txt_h = box[2] - box[0], box[3] - box[1]
        tmp = Image.new("RGBA", (txt_w + 20, txt_h + 20), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).text((10, 10), a.spine_text, font=fsp, fill=(255, 255, 255, 255))
        rot = tmp.rotate(-90, expand=True)
        canvas.paste(rot, (spine_x0 + (spine_px - rot.width) // 2, (H - rot.height) // 2), rot)

    if a.guides:
        draw_guides(canvas, a.dpi, bleed_px, back_x1, spine_x1, W, H)

    png = f"{base}.png"
    canvas.save(png, dpi=(a.dpi, a.dpi))
    pdf = f"{base}.pdf"
    canvas.save(pdf, resolution=float(a.dpi))

    if a.ebook:
        eb_h, eb_w = EBOOK_MAX_H, EBOOK_MAX_W
        eb = canvas.crop((front_x0, bleed_px, front_x1, H - bleed_px))
        # scale to *cover* the frame, then centre-crop: no letterbox bars
        scale = max(eb_w / eb.width, eb_h / eb.height)
        eb = eb.resize((int(eb.width * scale), int(eb.height * scale)), Image.LANCZOS)
        left = (eb.width - eb_w) // 2
        top = (eb.height - eb_h) // 2
        eb = eb.crop((left, top, left + eb_w, top + eb_h))
        ebp = f"{base}_ebook.jpg"
        eb.save(ebp, quality=92, dpi=(72, 72), subsampling=0)
        print(f"ebook cover     : {ebp}  {eb.size[0]}x{eb.size[1]}")

    eff = round(W / w_in), round(H / h_in)
    print(f"full wrap       : {png}")
    print(f"                  {W} x {H} px  =  {w_in:.3f} x {h_in:.3f} in")
    if a.front_final and a.art:
        print(f"                  canvas {eff[0]} DPI, but the front art is effectively "
              f"{eff[0] / art_scale:.0f} DPI - the canvas passes, the detail does not")
    print(f"                  spine {spine:.3f} in ({a.pages} pages x {WHITE_PAPER_IN_PER_PAGE})")
    print(f"                  panels: back x{back_x0}-{back_x1}  spine x{spine_x0}-{spine_x1}  front x{front_x0}-{front_x1}")
    print(f"                  effective {eff[0]} x {eff[1]} DPI  ->  {'PASS' if min(eff) >= 300 else 'FAIL'}")
    print(f"pdf (preferred)   : {pdf}")
    print("\nCheck before upload: keep-out of "
          f"{TEXT_SAFE}in ({pad}px) from every trim edge, and no text crossing the spine lines.")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    i = sub.add_parser("inspect", help="report a file's effective DPI at a print size")
    i.add_argument("--art", required=True)
    i.add_argument("--trim", default="6x9")
    i.set_defaults(fn=cmd_inspect)

    b = sub.add_parser("build", help="compose a 300 DPI wrap (+ ebook) cover")
    b.add_argument("--art", help="background image; omit for a flat dark canvas")
    b.add_argument("--title", required=True)
    b.add_argument("--subtitle", default="")
    b.add_argument("--author", required=True)
    b.add_argument("--pages", type=int, required=True, help="final page count of the interior PDF")
    b.add_argument("--trim", default="6x9")
    b.add_argument("--dpi", type=int, default=300)
    b.add_argument("--outdir")
    b.add_argument("--out")
    b.add_argument("--spine-text", default="")
    b.add_argument("--title-in", type=float, default=0.55, help="title cap height in inches")
    b.add_argument("--scrim", type=int, default=90, help="0-200 darkening behind front text")
    b.add_argument("--dark", action="store_true", help="dark text (for light art)")
    b.add_argument("--back-text", help="path to a .txt (or literal copy) for the back panel; "
                                       "a '---' line separates the tag from the body")
    b.add_argument("--back-heading", default="", help="short line above the back copy")
    b.add_argument("--back-tag", default="", help="centred line at the bottom of the text zone")
    b.add_argument("--back-pt", type=float, default=10.5, help=argparse.SUPPRESS)
    b.add_argument("--back-pt-max", type=float, default=12.0, help="largest back body size in points")
    b.add_argument("--back-fill", type=float, default=0.8, help="share of the back text zone to fill")
    b.add_argument("--back-valign", default="spread", choices=("spread", "center", "top"),
                   help="how the back panel spends leftover vertical space")
    b.add_argument("--back-scrim", type=int, default=-1, help="-1 = auto, 0 = none")
    b.add_argument("--back-qr", help="QR image to place in the back panel flow")
    b.add_argument("--back-qr-in", type=float, default=0.95,
                   help="printed width of the QR in inches (default 0.95)")
    b.add_argument("--back-qr-caption", default="",
                   help="line set under the QR; keep it short, it is also the type-in path")
    b.add_argument("--front-final", action="store_true",
                   help="art already carries title/author: place it on the front panel only "
                        "and grade the back and spine from its edge colours")
    b.add_argument("--guides", action="store_true", help="draw proof guides (do not upload)")
    b.add_argument("--no-bleed", action="store_true")
    b.add_argument("--ebook", action="store_true", help="also export a 1600x2560 jpg")
    b.set_defaults(fn=cmd_build)

    a = p.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    sys.exit(main())
