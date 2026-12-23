import type { Scene } from '../../club/types';
import { radiusOf } from '../../sim/biobuzz';
import { ROBOT_CM } from '../../sim/field';
import type { SimFrame } from '../../sim/simulation';
import type { StageView } from './stage';

/* The field from above, drawn from pictures of the 3D models. Used while 3D loads, on phones, and
   anywhere 3D would be slow. */

const FIELD = 365.76;
/** The robot pictures show this many centimetres across, so parts that stick out are not cut. */
const ROBOT_PICTURE = 60;

const pictures = new Map<string, HTMLImageElement>();
function picture(name: string, onLoad: () => void): HTMLImageElement | null {
  let img = pictures.get(name);
  if (!img) {
    img = new Image();
    img.src = `${import.meta.env.BASE_URL}art/${name}.webp`;
    pictures.set(name, img);
  }
  if (img.complete) return img.naturalWidth ? img : null;
  img.addEventListener('load', onLoad, { once: true });
  return null;
}

export function createField2d(host: HTMLElement, scene: Scene): StageView {
  const canvas = document.createElement('canvas');
  canvas.className = 'field-flat';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  let last: [SimFrame, { x: number; y: number }[]] | null = null;
  let queued = 0;
  let zoneOn = true;
  let zoneFar = false;

  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const again = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; if (last) paint(...last); }); };

  function paint(frame: SimFrame, path: { x: number; y: number }[]): void {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const side = Math.min(w, h);
    const k = side / FIELD;
    ctx.setTransform(dpr, 0, 0, dpr, ((w - side) / 2) * dpr, ((h - side) / 2) * dpr);
    ctx.clearRect(-w, -h, w * 3, h * 3);
    const X = (x: number) => x * k;
    const Y = (y: number) => side - y * k;

    const floor = picture(`top-field-${scene.field}`, again);
    if (floor) ctx.drawImage(floor, 0, 0, side, side);
    else { ctx.fillStyle = token('--line-strong'); ctx.fillRect(0, 0, side, side); }

    if (scene.zone && zoneOn) {
      const z = zoneFar ? { ...scene.zone, y0: FIELD - scene.zone.y1, y1: FIELD - scene.zone.y0 } : scene.zone;
      ctx.strokeStyle = token('--field-mark');
      ctx.lineWidth = Math.max(3, 4 * k);
      ctx.strokeRect(X(z.x0) + ctx.lineWidth / 2, Y(z.y1) + ctx.lineWidth / 2, (z.x1 - z.x0) * k - ctx.lineWidth, (z.y1 - z.y0) * k - ctx.lineWidth);
    }

    if (path.length > 1) {
      ctx.beginPath();
      path.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
      ctx.strokeStyle = token('--field-mark');
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    const ball = (p: { kind: 'pollen' | 'nectarRed' | 'nectarBlue'; x: number; y: number; z: number }) => {
      // Higher balls are nearer the eye, so they look a little bigger and drop their shadow further away.
      const grow = 1 + p.z / 260;
      const r = Math.max(2.5, radiusOf(p.kind) * k * grow);
      ctx.beginPath();
      ctx.arc(X(p.x) + p.z * k * 0.08, Y(p.y) + p.z * k * 0.1, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgb(0 0 0 / 0.3)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(X(p.x), Y(p.y), r, 0, Math.PI * 2);
      ctx.fillStyle = token(p.kind === 'pollen' ? '--piece-pollen' : p.kind === 'nectarRed' ? '--piece-red' : '--piece-blue');
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgb(0 0 0 / 0.45)';
      ctx.stroke();
    };
    const pieces = frame.game?.pieces.filter((p) => !p.held) ?? [];
    pieces.filter((p) => p.z < 60).forEach(ball);

    ctx.save();
    ctx.translate(X(frame.x), Y(frame.y));
    ctx.rotate((-frame.headingDeg * Math.PI) / 180);
    const robot = picture(`top-robot-${scene.robot === 'club' ? 'club' : 'tank'}`, again);
    if (robot) ctx.drawImage(robot, (-ROBOT_PICTURE / 2) * k, (-ROBOT_PICTURE / 2) * k, ROBOT_PICTURE * k, ROBOT_PICTURE * k);
    else {
      ctx.fillStyle = token('--sky-2');
      ctx.fillRect((-ROBOT_CM / 2) * k, (-ROBOT_CM / 2) * k, ROBOT_CM * k, ROBOT_CM * k);
      ctx.fillStyle = token('--flare');
      ctx.fillRect((-ROBOT_CM / 2) * k, (-ROBOT_CM / 2) * k, ROBOT_CM * k, 5 * k);
    }
    ctx.restore();

    if (frame.game) {
      for (const who of ['red', 'blue'] as const) {
        const { angle } = frame.game.hives[who];
        const img = picture(`top-hive-${who}-${angle >= 0 ? 'audience' : 'far'}`, again);
        if (img) ctx.drawImage(img, 0, 0, side, side);
      }
      pieces.filter((p) => p.z >= 60).forEach(ball);
    }
  }

  // Paint at once: setting the canvas size clears it, and playback already asks once a frame.
  const now = () => { if (last) paint(...last); };
  const resize = new ResizeObserver(now);
  resize.observe(host);
  addEventListener('nebula:appearance', again);

  return {
    is3d: false,
    show(frame, path) { last = [frame, path]; now(); },
    showZone(on, far = false) { zoneOn = on; zoneFar = far; now(); },
    setView() { /* There is one flat view. */ },
    destroy() { cancelAnimationFrame(queued); resize.disconnect(); removeEventListener('nebula:appearance', again); canvas.remove(); },
  };
}
