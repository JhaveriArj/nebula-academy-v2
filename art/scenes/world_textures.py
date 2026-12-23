"""Pictures the home world wears: moon dust, worn metal, the starry sky and the planet.
All made from filtered noise with numpy, so nothing is borrowed. src/ui/three/weather.ts uses them."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake import *
import numpy as np

rng = np.random.default_rng(42)


def band(n, lo, hi, m=None):
    """Seamless noise with details between lo and hi waves across the picture."""
    m = m or n
    fx, fy = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(m) * m)
    r = np.hypot(fx, fy)
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((m, n))) * ((r >= lo) & (r <= hi)) / np.maximum(r, 1) ** 1.0).real
    return (a - a.mean()) / a.std()


def normal(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    L = np.sqrt(dx * dx + dy * dy + 1)
    return -dx / L * 0.5 + 0.5, -dy / L * 0.5 + 0.5


def save(name, chans, q=88, sharp=True):
    h, w = chans[0].shape
    px = np.ones((h, w, 4), 'f4')
    for i, c in enumerate(chans):
        px[..., i] = np.clip(c, 0, 1)
    im = bpy.data.images.new(name, w, h, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(px.ravel())
    png = path('art/renders', name + '.png')
    im.filepath_raw, im.file_format = png, 'PNG'
    im.save()
    cweb(png, path('public/3d', name + '.webp'), q)


def craters(n, count, small, big):
    """Bowls with raised rims, more small ones than large, wrapping at the edges."""
    y, x = np.mgrid[0:n, 0:n]
    h = np.zeros((n, n))
    for _ in range(count):
        r = small * (big / small) ** (rng.random() ** 3.2)
        cx, cy = rng.random(2) * n
        dx, dy = (x - cx + n / 2) % n - n / 2, (y - cy + n / 2) % n - n / 2
        d = np.hypot(dx, dy) / r
        soft = rng.uniform(0.35, 1)
        h += soft * r * np.where(d < 1, -0.32 * (1 - d * d), 0) + soft * r * 0.11 * np.exp(-((d - 1.05) / 0.20) ** 2)
    return h


def moon():
    n = 1024
    pebble = np.maximum(band(n, 60, 150) - 1.5, 0) * 1.7
    h = craters(n, 330, 3.0, 46) + band(n, 2, 24) * 1.7 + band(n, 30, 180) * 0.42 + band(n, 180, 420) * 0.20 + pebble
    nx, ny = normal(h, 0.52)
    tone = 0.5 + 0.055 * band(n, 2, 14) + 0.05 * band(n, 40, 300) - 0.05 * np.clip(-h / 6, 0, 1) + 0.06 * np.clip(pebble, 0, 1)
    save('ground', (nx, ny, tone), 86)


def worn():
    """Painted metal: fine scratches, smudges and small dents. Blue is how rough it is."""
    n = 512
    fx, fy = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)

    def lines(angle, keep):
        u, v = fx * math.cos(angle) + fy * math.sin(angle), -fx * math.sin(angle) + fy * math.cos(angle)
        a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * np.exp(-(u / 4) ** 2) * (np.abs(v) > 20) * np.exp(-(v / 200) ** 2)).real
        return np.maximum(a / a.std() - keep, 0)
    scratch = lines(0.3, 2.1) + lines(-1.0, 2.3) + lines(1.4, 2.4)
    smudge = band(n, 1, 7)
    h = -scratch * 0.8 + band(n, 3, 10) * 0.7 + band(n, 80, 220) * 0.10
    nx, ny = normal(h, 0.30)
    save('worn', (nx, ny, 0.5 + 0.13 * smudge + 0.06 * band(n, 10, 60) - 0.16 * np.clip(scratch, 0, 1)), 84)


def sky():
    """A panorama of deep space: a faint river of light with dust lanes. The site draws the stars."""
    w, h = 2048, 1024
    lon, lat = np.meshgrid((np.arange(w) + .5) / w * 2 * np.pi, (np.arange(h) + .5) / h * np.pi - np.pi / 2)
    P = np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], -1).astype('f4')
    N = np.array([0.52, -0.30, 0.80]); N /= np.linalg.norm(N)
    d = P @ N
    from mathutils import noise as mn
    # noise on the ball itself, so the picture has no seam or pinched poles
    s = 4
    small = P[::s, ::s].reshape(-1, 3)
    def fog(scale, seed, octaves=5):
        a = np.array([mn.fractal(Vector((float(x) * scale + seed, float(y) * scale, float(z) * scale)), 1.0, 2.0, octaves) for x, y, z in small]).reshape(h // s, w // s)
        yy, xx = np.arange(h) / s, np.arange(w) / s
        y0, x0 = np.floor(yy).astype(int), np.floor(xx).astype(int)
        fy, fx = (yy - y0)[:, None], (xx - x0)[None, :]
        y1, x1 = np.minimum(y0 + 1, h // s - 1), (x0 + 1) % (w // s)
        y0 = np.minimum(y0, h // s - 1)
        g = lambda i, j: a[np.ix_(i, j)]
        return g(y0, x0) * (1 - fy) * (1 - fx) + g(y1, x0) * fy * (1 - fx) + g(y0, x1) * (1 - fy) * fx + g(y1, x1) * fy * fx
    a, b, c = fog(2.2, 0), fog(4.5, 7), fog(1.3, 19)
    river = np.exp(-((d + 0.10 * a) / 0.20) ** 2) * np.clip(0.62 + 0.8 * b, 0, 1.5)
    lane = np.exp(-((d + 0.06 * b + 0.02) / 0.05) ** 2) * np.clip(0.4 + 1.2 * a, 0, 1)
    glow = river * (1 - 0.75 * lane)
    veil = np.clip(c, 0, 1) ** 1.5
    col = np.array([0.0030, 0.0042, 0.0085])[None, None] + glow[..., None] * np.array([0.030, 0.027, 0.034]) + veil[..., None] * np.array([0.004, 0.009, 0.020])
    col += (glow * np.clip(b, 0, 1))[..., None] * np.array([0.030, 0.012, 0.004])
    col = np.clip(col, 0, 1)
    col = np.where(col <= 0.0031308, col * 12.92, 1.055 * np.power(np.maximum(col, 1e-6), 1 / 2.4) - 0.055)
    col += rng.normal(0, 0.0022, col.shape)      # a little noise hides banding in the dark
    save('sky', (col[..., 0], col[..., 1], col[..., 2]), 94)


def planet():
    """A banded blue-green giant with storms. Alpha-free; shading is done live."""
    w, h = 1024, 512
    from mathutils import noise as mn
    s = 2
    out = np.zeros((h // s, w // s, 3), 'f4')
    stops = [(0, '#1C3A4E'), (.18, '#2F6A7C'), (.34, '#79A9A8'), (.46, '#D9C39A'), (.55, '#C98A55'), (.66, '#5F98A0'), (.82, '#2A5B73'), (1, '#16303F')]
    ks, cs = np.array([k for k, _ in stops]), np.array([lin(c) for _, c in stops])
    for j in range(h // s):
        la = (j + .5) / (h // s) * math.pi - math.pi / 2
        for i in range(w // s):
            lo = (i + .5) / (w // s) * math.tau
            p = Vector((math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)))
            q = Vector((p.x * 1.6, p.y * 1.6, p.z * 7))
            warp = mn.fractal(q * 1.1, 1, 2, 4)
            fine = mn.fractal(Vector((p.x * 3.5 + warp, p.y * 3.5, p.z * 26 + warp * 1.6)), 1, 2, 4)
            v = 0.5 + 0.5 * math.sin(la * 1.05) + 0.045 * warp + 0.035 * fine
            v = min(1, max(0, v))
            c = [np.interp(v, ks, cs[:, a]) for a in range(3)]
            m = 1 + 0.30 * fine
            out[j, i] = [min(1, max(0, a * m)) for a in c]
    out = np.where(out <= 0.0031308, out * 12.92, 1.055 * np.power(np.maximum(out, 1e-6), 1 / 2.4) - 0.055).repeat(s, 0).repeat(s, 1)
    out = (out + np.roll(out, 1, 0) + np.roll(out, 1, 1) + np.roll(np.roll(out, 1, 0), 1, 1)) / 4
    save('planet', tuple(out[..., a] for a in range(3)), 84)


def cloth():
    """Woven suit fabric: threads over and under, with soft creases."""
    n = 256
    y, x = np.mgrid[0:n, 0:n] / n * math.tau * 16
    over = np.sign(np.sin(x / 2) * np.sin(y / 2))
    h = np.where(over > 0, np.abs(np.sin(x)), np.abs(np.sin(y))) * 1.5 + band(n, 1, 5) * 1.6 + band(n, 40, 110) * 0.12
    nx, ny = normal(h, 0.5)
    save('cloth', (nx, ny, 0.5 + 0.10 * (np.clip(h, -2, 2) - h.mean()) + 0.04 * band(n, 1, 6)), 84)


reset()
for f in (moon, worn, cloth, planet, sky):
    if not ONLY or f.__name__ in ONLY:
        f()
