"""What is outside the arena's dome: the nebula and the ringed planet. Our own work, painted by a shader that
walks through real depth: gas that gives off light, dust that hides it, and young stars that light both.

  public/3d/space.webp        8192 wide, the whole sky, in the same shape as a world map
  public/3d/space-small.webp  4096 wide, for the lighter mode
  public/3d/planet.webp       the planet and its rings, cut out, for a card far outside the dome

Sharp stars are not in these pictures. src/ui/arena/space.ts draws them as points, so they are crisp at any size.
Directions are the site's: x red to blue, y up, z toward the audience side. content/arena/station.json holds them."""
import json
import os
import subprocess
import sys

import bpy
import gpu
import numpy as np
from gpu_extras.batch import batch_for_shader

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
path = lambda p: os.path.join(HERE, p)
DRAFT = '--draft' in sys.argv
S = json.load(open(path('content/arena/station.json')))['space']
gpu.init()

NOISE = '''
float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
const mat3 TURN = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
float fbm(vec3 p, int n) { float a = 0.5, s = 0.0; for (int i = 0; i < n; i++) { s += a * noise(p); p = TURN * p * 2.03 + vec3(17.1, 9.2, 5.7); a *= 0.5; } return s; }
float ridge(vec3 p, int n) { float a = 0.5, s = 0.0, w = 1.0; for (int i = 0; i < n; i++) { float v = 1.0 - abs(noise(p) * 2.0 - 1.0); v *= v; s += a * v * w; w = clamp(v * 1.8, 0.0, 1.0); p = TURN * p * 2.07 + vec3(3.1, 7.7, 1.3); a *= 0.52; } return s; }
'''

SKY = NOISE + '''
vec3 lampAt(int i) { return i == 0 ? normalize(heart) * 3.5 : i == 1 ? normalize(second) * 3.2 : normalize(third) * 4.0; }
vec3 lampHue(int i) { return i == 0 ? vec3(1.0, 0.42, 0.13) : i == 1 ? vec3(1.0, 0.34, 0.42) : vec3(0.40, 0.55, 1.0); }
// Three big shapes: a river round the sky, and a bright bay round each young star.
float river(vec3 d, float w) { return exp(-pow((dot(d, normalize(side)) - 0.03 + w * 0.55) * 1.75, 2.0)); }
float bays(vec3 d) { float s = 0.0; for (int k = 0; k < 3; k++) s += exp(-pow(acos(clamp(dot(d, normalize(lampAt(k))), -1.0, 1.0)) * (k == 0 ? 1.25 : 1.7), 2.0)); return s; }
// x: thick dust, with hard folded edges, like smoke with light behind it. y: thin gas, that shines by itself.
vec2 gas(vec3 p, int n) {
  vec3 warp = vec3(fbm(p * 1.1 + 3.0, 4), fbm(p * 1.1 + 13.0, 4), fbm(p * 1.1 + 29.0, 4)) - 0.47;
  vec3 d = normalize(p), q = p + warp * 0.95;
  float flow = river(d, warp.x), near = bays(d);
  float big = fbm(q * 1.05 + 40.0, 4);
  float billow = 0.0, a = 0.5; vec3 b = q * 2.7 + 9.0;
  for (int i = 0; i < n; i++) { billow += a * abs(noise(b) * 2.0 - 1.0); b = TURN * b * 2.05 + vec3(2.3, 5.1, 8.7); a *= 0.63; }
  float hole = smoothstep(0.62, 0.12, near);
  float dust = smoothstep(0.0, 0.085, big + flow * 0.16 - 0.505 - billow * 0.27 + hole * 0.03 + 0.02);
  float strand = ridge(q * 1.5 + 5.0, n);
  float thin = smoothstep(0.30, 0.95, strand + flow * 0.22) * (0.20 + flow * 0.75 + near * 0.55) * smoothstep(0.26, 0.56, big + flow * 0.12 + near * 0.05);
  // The young stars have blown the gas away around themselves, so their light gets out.
  float bubble = 1.0; for (int k = 0; k < 3; k++) bubble *= smoothstep(0.30, 1.05, length(p + warp * 0.8 - lampAt(k) * 0.93) / (k == 0 ? 1.15 : 0.85));
  // Away from the river it thins out to clear dark sky.
  float poles = smoothstep(0.03, 0.42, flow * 1.1 + near * 0.35 + (big - 0.5) * 1.1);
  return vec2(dust * (0.12 + 0.88 * flow) * bubble, thin * (0.45 + 0.55 * bubble)) * poles;
}
void main() {
  vec2 uv = (gl_FragCoord.xy + corner) / size;
  float a = (uv.x - 0.5) * 6.2831853, e = (uv.y - 0.5) * 3.14159265;
  vec3 d = vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e));
  vec3 light = vec3(0.0); float through = 1.0;
  const int N = STEPS; float h = 4.0 / float(N), t = 2.0 + hash(vec3(gl_FragCoord.xy + corner, 3.0)) * h;
  for (int i = 0; i < N && through > 0.015; i++, t += h) {
    vec3 p = d * t; vec2 g = gas(p, OCT);
    if (g.x + g.y < 0.004) continue;
    float mixer = fbm(p * 0.8 + 90.0, 3);
    vec3 thin = mix(vec3(0.10, 0.16, 1.0), vec3(0.44, 0.10, 0.95), smoothstep(0.36, 0.54, mixer));
    thin = mix(thin, vec3(0.03, 0.42, 0.80), smoothstep(0.53, 0.66, mixer) * 0.7);
    thin = mix(thin, vec3(0.98, 0.16, 0.44), smoothstep(0.42, 0.26, mixer) * 0.75);
    vec3 lit = vec3(0.0); float open = 0.0;
    for (int k = 0; k < 3; k++) {
      vec3 to = lampAt(k) - p; float far = length(to); to /= far;
      float block = 0.0; for (int s = 1; s <= 6; s++) block += gas(p + to * min(far, 0.8) * float(s) * float(s) / 36.0, 4).x * float(s) / 21.0;
      float in_ = exp(-block * 7.0) / (0.05 + far * far * 1.05);
      lit += lampHue(k) * in_ * (k == 0 ? 2.3 : 1.1); open += in_;
    }
    // Dust shows its lit side. Where it is thin and in the light, its skin burns brighter.
    vec3 skin = lit * g.x * (0.55 + 2.4 * (1.0 - g.x));
    light += through * (skin * 5.2 + thin * g.y * (0.75 + 1.8 * open) * 0.75) * h;
    through *= exp(-(g.x * 7.5 + g.y * 0.35) * h);
  }
  vec3 dn = d; float flow = river(d, 0.0), near = bays(d);
  vec3 back = mix(vec3(0.0025, 0.003, 0.010), vec3(0.012, 0.008, 0.040), flow);
  back += (vec3(0.07, 0.035, 0.26) * near * 0.55 + vec3(0.02, 0.03, 0.12) * flow) * (0.5 + fbm(d * 2.2 + 3.0, 5));
  float milk = flow * smoothstep(0.35, 0.75, fbm(d * 3.0 + 7.0, 6));
  back += vec3(0.05, 0.045, 0.085) * milk;
  light += back * through;
  for (int k = 0; k < 3; k++) { float off = acos(clamp(dot(d, normalize(lampAt(k))), -1.0, 1.0)); light += lampHue(k) * (0.0011 / (off * off + 0.0016)) * 0.30 * through; }
  // Fine threads and folds, finer than the walk through the gas can find.
  vec3 fw = vec3(fbm(d * 6.0 + 3.0, 5), fbm(d * 6.0 + 13.0, 5), fbm(d * 6.0 + 29.0, 5)) - 0.47;
  float folds = ridge(d * 7.0 + fw * 3.2, 8), hair = ridge(d * 19.0 + fw * 7.0 + 40.0, 7);
  light *= clamp(0.34 + folds * 0.95 + hair * 0.42, 0.25, 1.9);
  // Deep places go to black, so the bright ones have somewhere to stand out from.
  float l = max(light.r, max(light.g, light.b)); light *= smoothstep(-0.03, 0.42, l) * 1.35;
  colorOut = vec4(light * glow, 1.0);
}'''

PLANET = NOISE + '''
// A gas giant with a lit edge. The picture is flat on to it: x right, y up, z toward the eye, and it is 1 across the middle.
const float R = 1.0;
float ringAt(float r) {
  if (r < 1.28 || r > 2.35) return 0.0;
  float a = smoothstep(1.28, 1.34, r) * smoothstep(2.35, 2.31, r);
  float lines = 0.45 + 0.55 * fbm(vec3(r * 34.0, 1.0, 2.0), 5) + 0.35 * (noise(vec3(r * 150.0, 5.0, 1.0)) - 0.5) + 0.2 * (noise(vec3(r * 420.0, 9.0, 1.0)) - 0.5);
  float gaps = (1.0 - 0.93 * exp(-pow((r - 1.95) / 0.030, 2.0))) * (1.0 - 0.75 * exp(-pow((r - 1.60) / 0.012, 2.0))) * (1.0 - 0.8 * exp(-pow((r - 2.20) / 0.010, 2.0)));
  float inner = mix(0.28, 1.0, smoothstep(1.34, 1.62, r));
  return a * clamp(lines, 0.0, 1.0) * gaps * inner;
}
void main() {
  vec4 sum = vec4(0.0);
  vec3 L = normalize(sun), up = normalize(axis);
  for (int sx = 0; sx < 3; sx++) for (int sy = 0; sy < 3; sy++) {
    vec2 uv = (gl_FragCoord.xy + corner + vec2(sx, sy) / 3.0) / size * 2.0 - 1.0; vec2 p = uv * 2.42;
    vec3 col = vec3(0.0); float alpha = 0.0;
    float r2 = dot(p, p);
    if (r2 < R * R) {
      vec3 n = vec3(p, sqrt(R * R - r2));
      float lat = dot(n, up); vec3 ea = normalize(cross(vec3(0.0, 0.0, 1.0), up)), no = cross(up, ea);
      float lon = atan(dot(n, ea), dot(n, no));
      vec3 q = vec3(cos(lon) * sqrt(max(0.0, 1.0 - lat * lat)), lat, sin(lon) * sqrt(max(0.0, 1.0 - lat * lat)));
      // Bands that slide past each other, with curls along their edges.
      float w1 = fbm(q * vec3(3.2, 9.0, 3.2) + 4.0, 6) - 0.5, w2 = fbm(q * vec3(9.0, 22.0, 9.0) + 24.0 + w1 * 2.0, 6) - 0.5;
      float y = lat + w1 * 0.075 + w2 * 0.032;
      float b = fbm(vec3(y * 7.5, 2.0, 1.0), 4), b2 = fbm(vec3(y * 26.0, 6.0, 1.0), 3), curl = fbm(q * vec3(14.0, 46.0, 14.0) + w2 * 5.0, 5);
      vec3 c = mix(vec3(0.60, 0.26, 0.115), vec3(0.93, 0.66, 0.42), smoothstep(0.32, 0.62, b));
      c = mix(c, vec3(0.36, 0.13, 0.13), smoothstep(0.52, 0.72, b2) * 0.55);
      c = mix(c, vec3(1.0, 0.84, 0.66), smoothstep(0.50, 0.75, curl) * 0.34);
      vec2 eye = vec2(lon - 0.55, (lat + 0.27) * 2.1); float storm = exp(-dot(eye, eye) * 26.0); c = mix(c, vec3(0.80, 0.30, 0.17) * (0.7 + 0.6 * curl), storm * 0.8);
      float ndl = dot(n, L), day = smoothstep(-0.07, 0.30, ndl) * max(0.0, ndl * 0.92 + 0.08);
      // The rings' shadow falls across it.
      float hit = -dot(n, up) / dot(L, up); if (hit > 0.0) { float rr = length(n + L * hit); day *= 1.0 - 0.82 * ringAt(rr); }
      float rim = 1.0 - n.z;
      col = c * day * 1.7;
      col += vec3(1.0, 0.50, 0.24) * pow(rim, 3.0) * smoothstep(-0.25, 0.55, ndl) * 1.15;
      col += vec3(0.95, 0.30, 0.16) * exp(-pow((ndl + 0.02) / 0.10, 2.0)) * 0.05;
      // The nebula lights its night side a little.
      col += c * vec3(0.16, 0.13, 0.42) * 0.085 * (0.4 + 0.6 * max(0.0, dot(n, normalize(vec3(0.8, 0.3, 0.5))))) + vec3(0.18, 0.14, 0.55) * pow(rim, 4.0) * 0.10;
      alpha = 1.0;
    } else {
      // The thin shine of its air, outside the edge.
      float h = sqrt(r2) - R; vec3 n = normalize(vec3(p, 0.0)); float s = smoothstep(-0.25, 0.7, dot(n, L));
      float air = exp(-h * 60.0) * 0.85 + exp(-h * 14.0) * 0.085; col = vec3(1.0, 0.46, 0.22) * air * s; alpha = clamp(air * s * 0.5, 0.0, 1.0);
    }
    // The rings are a flat sheet through its middle, seen at a slant.
    float z = -(p.x * up.x + p.y * up.y) / up.z; vec3 at = vec3(p, z); float r = length(at);
    bool front = z > 0.0 || r2 > R * R; float k = ringAt(r);
    if (k > 0.0 && front) {
      float shade = 1.0; float along = dot(at, L); vec3 off = at - L * along; if (along < 0.0) shade = smoothstep(0.985, 1.03, length(off));
      vec3 rc = mix(vec3(0.78, 0.56, 0.40), vec3(0.98, 0.86, 0.72), noise(vec3(r * 18.0, 3.0, 3.0))) * (0.72 * shade + 0.012);
      rc += vec3(0.10, 0.08, 0.24) * 0.05;
      float o = clamp(k * 0.92, 0.0, 0.96); col = mix(col, rc, o); alpha = alpha + (1.0 - alpha) * o;
    }
    sum += vec4(col, alpha);
  }
  colorOut = sum / 9.0;
}'''


def draw(source, w, h, uniforms, tile):
    """Runs a shader over a picture in small squares, so the chip is never busy for long."""
    info = gpu.types.GPUShaderCreateInfo()
    info.push_constant('VEC2', 'corner'); info.push_constant('VEC2', 'size')
    for k, v in uniforms.items():
        info.push_constant('VEC3' if hasattr(v, '__len__') else 'FLOAT', k)
    info.vertex_in(0, 'VEC2', 'pos'); info.fragment_out(0, 'VEC4', 'colorOut')
    info.vertex_source('void main() { gl_Position = vec4(pos, 0.0, 1.0); }'); info.fragment_source(source)
    shader = gpu.shader.create_from_info(info)
    quad = batch_for_shader(shader, 'TRIS', {'pos': [(-1, -1), (3, -1), (-1, 3)]})
    out = np.empty((h, w, 4), np.float32)
    off = gpu.types.GPUOffScreen(tile, tile, format='RGBA32F')
    for y in range(0, h, tile):
        for x in range(0, w, tile):
            with off.bind():
                shader.bind(); shader.uniform_float('corner', (x, y)); shader.uniform_float('size', (w, h))
                for k, v in uniforms.items():
                    shader.uniform_float(k, v)
                quad.draw(shader)
                buf = gpu.state.active_framebuffer_get().read_color(0, 0, tile, tile, 4, 0, 'FLOAT')
            buf.dimensions = tile * tile * 4
            part = np.array(buf, dtype=np.float32).reshape(tile, tile, 4)
            out[y:y + tile, x:x + tile] = part[:min(tile, h - y), :min(tile, w - x)]
    off.free()
    return out


def keep(a, name, q, alpha=False):
    """Linear light in a square root, as the site expects it. White in the file is S['white'] times white."""
    h, w = a.shape[:2]
    b = np.ones((h, w, 4), np.float32)
    b[..., :3] = np.sqrt(np.clip(a[..., :3] / S['white'], 0, 1))
    # A whisper of noise keeps long soft slopes from turning into steps.
    b[..., :3] += (np.random.default_rng(1).random((h, w, 1), np.float32) - 0.5) / 255
    if alpha:
        b[..., 3] = np.clip(a[..., 3], 0, 1)
    i = bpy.data.images.new(name, w, h, alpha=alpha); i.colorspace_settings.name = 'Non-Color'
    if alpha:
        i.alpha_mode = 'CHANNEL_PACKED'
    i.pixels.foreach_set(b.ravel()); p = path(f'art/renders/{name}.png'); i.file_format, i.filepath_raw = 'PNG', p; i.save()
    out = path(f'public/3d/{name}.webp')
    subprocess.run(['cwebp', '-quiet', '-q', str(q), '-m', '6', '-sharp_yuv', *(['-exact'] if alpha else []), p, '-o', out], check=True)
    print(name, w, os.path.getsize(out) // 1024, 'KB', flush=True)


def exr(a, name):
    h, w = a.shape[:2]
    i = bpy.data.images.new(name, w, h, float_buffer=True, alpha=True); i.pixels.foreach_set(a.astype(np.float32).ravel())
    i.file_format, i.filepath_raw = 'OPEN_EXR', path(f'art/renders/{name}.exr'); i.save()


if '--planet' not in sys.argv:
    w = 2048 if DRAFT else 8192
    sky = draw(SKY.replace('STEPS', '40' if DRAFT else '130').replace('OCT', '6' if DRAFT else '8'), w, w // 2, {k: S[k] for k in ('heart', 'side', 'second', 'third', 'glow')}, 128)
    print('sky light', np.percentile(sky[..., :3].max(-1), [5, 25, 50, 75, 95, 99.5]).round(3), flush=True)
    exr(sky, 'space')
    keep(sky, 'space', 74)
    k = 2
    keep(sky.reshape(w // 2 // k, k, w // k, k, 4).mean((1, 3)), 'space-small', 74)
if '--sky' not in sys.argv:
    w = 1024 if DRAFT else 2048
    p = draw(PLANET, w, w, {'sun': S['sun'], 'axis': S['axis']}, 128)
    exr(p, 'planet')
    keep(p, 'planet', 84, True)
