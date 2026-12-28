#!/usr/bin/env python3
"""Programmatically generate original PNG icons for Research Desk PWA.

Uses only Python standard library (math, struct, zlib) — zero external dependencies.
Generates:
  - icons/icon-192.png (192x192, purpose: any)
  - icons/icon-512.png (512x512, purpose: any)
  - icons/icon-192-maskable.png (192x192, purpose: maskable, inner safe zone <= 72%)
  - icons/icon-512-maskable.png (512x512, purpose: maskable, inner safe zone <= 72%)
  - icons/apple-touch-icon.png (180x180, opaque full-bleed background)
"""
import math
import os
import struct
import zlib


def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else (hi if v > hi else v)


def lerp(a, b, t):
    return a + (b - a) * t


def blend(bg, fg, alpha):
    a = clamp(alpha)
    return (
        lerp(bg[0], fg[0], a),
        lerp(bg[1], fg[1], a),
        lerp(bg[2], fg[2], a),
    )


def smoothstep(edge0, edge1, x):
    t = clamp((x - edge0) / (edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def sd_rounded_rect(px, py, hw, hh, r):
    qx = abs(px) - (hw - r)
    qy = abs(py) - (hh - r)
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    inside = min(max(qx, qy), 0.0)
    return outside + inside - r


def render_icon(size, maskable=False, opaque=False):
    # Palette matching Research Desk dark theme
    bg_top = (26.0, 32.0, 58.0)       # #1a203a
    bg_bot = (14.0, 18.0, 32.0)       # #0e1220
    ring_col = (182.0, 177.0, 255.0)  # #b6b1ff (brand)
    moon_hi = (196.0, 192.0, 255.0)   # soft lavender moon
    moon_lo = (131.0, 119.0, 231.0)   # #8377e7
    mint = (124.0, 226.0, 214.0)      # #7ce2d6 (brand2)
    card_col = (28.0, 36.0, 56.0)     # #1c2438
    card_edge = (78.0, 72.0, 106.0)   # #4e486a

    # Scale artwork down inside safe zone for maskable icons (W3C safe circle = 40% radius)
    scale = 0.72 if maskable else 0.90
    aa = 1.6 / size

    rows = []
    for y in range(size):
        row = bytearray(1 + size * 4)
        row[0] = 0  # PNG filter type None
        ny = (y + 0.5) / size * 2.0 - 1.0
        for x in range(size):
            nx = (x + 0.5) / size * 2.0 - 1.0

            # Base vertical + radial glow background
            gy = (ny + 1.0) * 0.5
            r = lerp(bg_top[0], bg_bot[0], gy)
            g = lerp(bg_top[1], bg_bot[1], gy)
            b = lerp(bg_top[2], bg_bot[2], gy)

            glow_d = math.hypot(nx - 0.35, ny + 0.45)
            glow = clamp(1.0 - glow_d / 1.35) ** 2 * 0.35
            col = blend((r, g, b), (60.0, 56.0, 118.0), glow)

            # Outer alpha mask (rounded square for 'any', full square for maskable/apple-touch)
            if maskable or opaque:
                alpha_out = 1.0
            else:
                d_box = sd_rounded_rect(nx, ny, 0.92, 0.92, 0.26)
                alpha_out = 1.0 - smoothstep(-aa, aa, d_box)

            # Artwork space
            ax = nx / scale
            ay = ny / scale

            # Subtle orbital ring
            d_ring = abs(math.hypot(ax, ay) - 0.68) - 0.018
            ring_a = (1.0 - smoothstep(-aa / scale, aa / scale, d_ring)) * 0.28
            col = blend(col, ring_col, ring_a)

            # Notebook / research card silhouette (bottom-left offset)
            d_card = sd_rounded_rect(ax + 0.08, ay - 0.08, 0.44, 0.50, 0.11)
            card_a = 1.0 - smoothstep(-aa / scale, aa / scale, d_card)
            col = blend(col, card_col, card_a)

            d_card_b = abs(d_card) - 0.018
            card_ba = 1.0 - smoothstep(-aa / scale, aa / scale, d_card_b)
            col = blend(col, card_edge, card_ba * 0.9)

            # Three clean notebook ruled lines inside card
            for idx, ly in enumerate((-0.14, 0.06, 0.26)):
                lw = 0.24 if idx < 2 else 0.16
                lx_center = -0.10 - (0.04 if idx == 2 else 0.0)
                d_line = sd_rounded_rect(ax - lx_center, ay - ly, lw, 0.028, 0.025)
                la = 1.0 - smoothstep(-aa / scale, aa / scale, d_line)
                line_col = mint if idx == 0 else (170.0, 182.0, 208.0)
                col = blend(col, line_col, la * (0.95 if idx == 0 else 0.65))

            # Crescent moon emblem (top-right)
            mx, my = ax - 0.28, ay + 0.28
            d_m1 = math.hypot(mx, my) - 0.27
            d_m2 = math.hypot(mx - 0.12, my + 0.08) - 0.22
            # Smooth intersection: inside m1 and outside m2
            m1_in = 1.0 - smoothstep(-aa / scale, aa / scale, d_m1)
            m2_out = smoothstep(-aa / scale, aa / scale, d_m2)
            moon_a = m1_in * m2_out
            mt = clamp((mx + my + 0.4) / 0.8)
            mcol = (
                lerp(moon_hi[0], moon_lo[0], mt),
                lerp(moon_hi[1], moon_lo[1], mt),
                lerp(moon_hi[2], moon_lo[2], mt),
            )
            col = blend(col, mcol, moon_a)

            # Small mint accent star dot
            d_dot = math.hypot(ax - 0.46, ay - 0.24) - 0.055
            dot_a = 1.0 - smoothstep(-aa / scale, aa / scale, d_dot)
            col = blend(col, mint, dot_a)

            idx4 = 1 + x * 4
            row[idx4] = int(clamp(col[0], 0, 255))
            row[idx4 + 1] = int(clamp(col[1], 0, 255))
            row[idx4 + 2] = int(clamp(col[2], 0, 255))
            row[idx4 + 3] = int(clamp(alpha_out * 255.0, 0, 255))
        rows.append(bytes(row))

    return encode_png(size, size, b"".join(rows))


def png_chunk(chunk_type, data):
    chunk = chunk_type + data
    crc = zlib.crc32(chunk) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk + struct.pack(">I", crc)


def encode_png(width, height, raw_scanlines):
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)  # 8-bit RGBA
    idat = zlib.compress(raw_scanlines, level=9)
    return sig + png_chunk(b"IHDR", ihdr) + png_chunk(b"IDAT", idat) + png_chunk(b"IEND", b"")


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = os.path.join(root, "icons")
    os.makedirs(out_dir, exist_ok=True)
    specs = [
        ("icon-192.png", 192, False, False),
        ("icon-512.png", 512, False, False),
        ("icon-192-maskable.png", 192, True, True),
        ("icon-512-maskable.png", 512, True, True),
        ("apple-touch-icon.png", 180, False, True),
    ]
    for name, size, maskable, opaque in specs:
        data = render_icon(size, maskable=maskable, opaque=opaque)
        path = os.path.join(out_dir, name)
        with open(path, "wb") as f:
            f.write(data)
        print(f"WROTE {name}: {size}x{size}, {len(data)} bytes")


if __name__ == "__main__":
    main()
