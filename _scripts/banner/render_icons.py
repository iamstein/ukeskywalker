# /// script
# requires-python = ">=3.11"
# dependencies = ["moderngl", "numpy", "scipy", "pillow"]
# ///
"""Render the small icons from the same 3D ukulele as the home page picture.

Run: uv run _scripts/banner/render_icons.py
An optional argument writes them to another folder.

assets/favicon-uke.png  browser tab: the ukulele on a transparent background
assets/logo-uke.png     menu bar: the ukulele on a black circle with white stars

The neck is shorter and wider and the strings thicker than in the big picture,
so that the four colors still show at small sizes.
"""
import math
import sys
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G

HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parents[1] / "assets"
N, SS, AA = 256, 4, 6
NECK_WIDTH, NECK_LENGTH, STRINGS = 1.6, 0.56, 3.6

yaw, el = math.radians(74), math.radians(44)
D = np.array([math.sin(yaw) * math.cos(el), math.sin(el), -math.cos(yaw) * math.cos(el)])

ctx = moderngl.create_standalone_context(require=410)
prog = ctx.program(
    vertex_shader="#version 410\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}",
    fragment_shader=(HERE / "uke.frag").read_text(),
)
quad = ctx.buffer(np.array([-1, -1, 3, -1, -1, 3], "f4").tobytes())
va = ctx.vertex_array(prog, [(quad, "2f", "a")])
w = N * SS
tex = [ctx.texture((w, w), 4, dtype="f4") for _ in range(2)]
fbo = ctx.framebuffer(tex)


def put(name, value):
    if name in prog:
        prog[name].value = value


def ukulele(half_width, shift):
    """Color, glow and coverage, moved by `shift`, with `half_width` units from center to edge."""
    fbo.use()
    put("res", (w, w))
    put("D", tuple(D))
    put("N0", (-0.28, 0.50, 0.82))
    put("C", tuple(-D * 0.10 + np.array([shift[0], shift[1], -11.0])))
    put("tanh_", half_width / 11.0)
    put("NK", NECK_WIDTH)
    put("YS", NECK_LENGTH)
    put("ST", STRINGS)
    acc = [0, 0]
    for i in range(AA):
        put("jit", ((i + 0.5) / AA - 0.5, ((i * 0.618) % 1) - 0.5))
        for y in range(0, w, 64):  # strips, so the graphics chip is never busy for long
            fbo.scissor = (0, y, w, 64)
            va.render()
            ctx.finish()
        fbo.scissor = None
        for j in (0, 1):
            a = np.frombuffer(tex[j].read(), "f4").reshape(w, w, 4)[::-1]
            acc[j] = acc[j] + np.nan_to_num(np.minimum(a, 60)) / AA
    u, g = (a.reshape(N, SS, N, SS, 4).mean((1, 3)) for a in acc)
    metal = u[..., :3] * (1 - 0.92 * g[..., 3:]) * 0.85  # the strings hide the metal behind them
    return metal, g[..., :3], u[..., 3]


def tone(x):
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1) ** (1 / 2.2)


def save(rgb, alpha, name):
    out = np.dstack([rgb, alpha])
    Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype("u1"), "RGBA").save(OUT / name, optimize=True)


# find the middle of the ukulele, and how far it reaches from there
VIEW = 2.6
_, _, a = ukulele(VIEW, (0, 0))
rows, cols = np.nonzero(a > 0.3)
unit = 2 * VIEW / N
cx, cy = (cols.min() + cols.max() + 1) / 2, (rows.min() + rows.max() + 1) / 2
middle = (-(cx - N / 2) * unit, (cy - N / 2) * unit)
half_box = max(np.ptp(cols), np.ptp(rows)) / 2 * unit
radius = np.hypot(cols + 0.5 - cx, rows + 0.5 - cy).max() * unit

# browser tab: light only where it lies on the ukulele, plus a little engine glow outside it
u, g, a = ukulele(half_box * 1.03, middle)
lum = g.max(-1)
halo = np.clip(lum * 0.9, 0, 0.55) * (1 - a)
alpha = a + halo
tint = tone(1.5 * g / np.maximum(lum, 1e-4)[..., None])
body = tone((u + g * a[..., None]) / np.maximum(a, 1e-3)[..., None] * 1.25)
save((body * a[..., None] + tint * halo[..., None]) / np.maximum(alpha, 1e-3)[..., None], alpha, "favicon-uke.png")

# menu bar: black circle with stars
u, g, a = ukulele(radius * 1.07, middle)
yy, xx = np.mgrid[0:N, 0:N] + 0.5
sky = np.zeros((N, N, 3)) + np.array([0.0016, 0.0018, 0.0028])
for x, y, r in [(60, 62, 4.6), (104, 32, 3.4), (88, 96, 3), (34, 112, 3), (200, 160, 4.6), (226, 122, 3), (170, 212, 3.8), (210, 196, 2.6)]:
    sky += 3.0 * np.exp(-(((xx - x) ** 2 + (yy - y) ** 2) / (r * 0.8) ** 2) ** 1.5)[..., None]
img = sky * (1 - a[..., None]) + u + g
img += 0.05 * np.stack([G(g[..., i], 8) for i in range(3)], -1)
save(tone(img * 1.2), np.clip(127.5 - np.hypot(xx - N / 2, yy - N / 2), 0, 1), "logo-uke.png")
