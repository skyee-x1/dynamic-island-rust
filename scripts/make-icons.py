#!/usr/bin/env python3
"""Generate the app icons (black pill + waveform + focus dot).

Stdlib only, so the GitHub Actions Windows runner can run it as-is and the
repository stays free of binary files. Run before `tauri build`:
    python scripts/make-icons.py
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src-tauri" / "icons"
S = 512  # base canvas


def rounded_rect(x, y, x0, y0, x1, y1, r):
    """Signed distance to a rounded rectangle (negative = inside)."""
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    dx, dy = x - cx, y - cy
    return (dx * dx + dy * dy) ** 0.5 - r if (dx or dy) else -r


def pixel(x, y):
    # black pill
    d = rounded_rect(x, y, 36, 156, 476, 356, 100)
    if d > 2:
        return (0, 0, 0, 0)
    if d > -2:  # soft rim
        a = int(255 * (2 - d) / 4)
        return (40, 40, 46, a)
    # waveform bars
    bars = [((94, 234, 212), 56), ((96, 165, 250), 104),
            ((192, 132, 252), 76), ((244, 114, 182), 124)]
    bx = 150
    for (r, g, b), h in bars:
        if rounded_rect(x, y, bx, 256 - h // 2, bx + 26, 256 + h // 2, 13) <= 0:
            return (r, g, b, 255)
        bx += 48
    # focus dot
    if (x - 396) ** 2 + (y - 256) ** 2 <= 24 ** 2:
        return (52, 211, 153, 255)
    return (0, 0, 0, 255)


def render(size):
    """Render at `size` by box-downscaling the 512 base."""
    base = [[pixel(x, y) for x in range(S)] for y in range(S)]
    if size == S:
        return base
    step = S // size
    out = []
    for oy in range(size):
        row = []
        for ox in range(size):
            acc = [0, 0, 0, 0]
            for yy in range(oy * step, (oy + 1) * step):
                for xx in range(ox * step, (ox + 1) * step):
                    p = base[yy][xx]
                    for i in range(4):
                        acc[i] += p[i]
            n = step * step
            row.append(tuple(v // n for v in acc))
        out.append(row)
    return out


def png_bytes(img):
    h, w = len(img), len(img[0])
    raw = b"".join(b"\x00" + b"".join(bytes(p) for p in row) for row in img)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b""))


def ico_bytes(pngs):
    """ICO container embedding PNG images: list of (size, png)."""
    header = struct.pack("<HHH", 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries, blobs = b"", b""
    for size, png in pngs:
        entries += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0,
                               1, 32, len(png), offset)
        blobs += png
        offset += len(png)
    return header + entries + blobs


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cache = {}
    def get(size):
        if size not in cache:
            cache[size] = png_bytes(render(size))
        return cache[size]

    (OUT / "icon.png").write_bytes(get(512))
    (OUT / "32x32.png").write_bytes(get(32))
    (OUT / "128x128.png").write_bytes(get(128))
    (OUT / "128x128@2x.png").write_bytes(get(256))
    (OUT / "icon.ico").write_bytes(
        ico_bytes([(s, get(s)) for s in (16, 32, 48, 64, 128, 256)]))
    print(f"icons written to {OUT}")


if __name__ == "__main__":
    main()
