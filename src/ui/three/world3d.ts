import * as THREE from 'three';
import { createPainter, dispose, fit, makeRenderer, model, shadows, studio, sun } from './base';
import { dress, loadGrain } from './materials';

/* The flight behind the home page: one camera moving through one place, from the hangar (0) past
   ten lessons to the station (10). Scrolling is the throttle. */

export interface World {
  /** 0 is the hangar, 1 to 10 are the lessons. */
  goTo(place: number): void;
  act(clip: 'idle' | 'point' | 'think' | 'confused' | 'wave' | 'celebrate'): void;
  destroy(): void;
}

export async function createWorld(host: HTMLElement, onGiveUp: () => void): Promise<World> {
  const renderer = makeRenderer(host);
  const grain = await loadGrain(renderer);
  const [place, mascot, robot, light] = await Promise.all([
    model('path-world'), model('mascot'), model('robot-hero').then((g) => dress(g, 'robot-hero', renderer, grain)), studio(renderer)]);
  renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--sky').trim());
  scene.environment = light;
  scene.environmentIntensity = 0.45;
  scene.add(place.scene);
  shadows(place.scene);

  const spot = (name: string) => {
    const o = place.scene.getObjectByName(name);
    if (!o) throw new Error(`path-world.glb has no ${name}`);
    return o;
  };
  const put = (thing: THREE.Object3D, name: string) => {
    const s = spot(name);
    s.updateWorldMatrix(true, false);
    s.matrixWorld.decompose(thing.position, thing.quaternion, thing.scale);
    scene.add(thing);
  };
  shadows(mascot.scene);
  put(mascot.scene, 'mascot_spot');
  put(robot.scene, 'robot_spot');

  /* Light travels with the camera, so shadows stay sharp wherever the flight is. */
  const key = sun(7, 3.4);
  const offset = key.position.clone();
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0x8fb0e8, 0.35);
  fill.position.set(6, 2, -5);
  scene.add(fill);

  // The suit is navy on a dark ground, so the mascot gets a lamp of its own, up and to camera left.
  const lamp = new THREE.PointLight(0xfff1e0, 14, 6, 1.6);
  lamp.position.copy(mascot.scene.position).lerp(spot('cam_00').getWorldPosition(new THREE.Vector3()), 0.42).add(new THREE.Vector3(-0.5, 0.9, 0));
  scene.add(lamp);

  const world = (name: string) => spot(name).getWorldPosition(new THREE.Vector3());
  const two = (n: number) => String(n).padStart(2, '0');
  const stops = Array.from({ length: 11 }, (_, n) => n);
  const eyes = new THREE.CatmullRomCurve3(stops.map((n) => world(`cam_${two(n)}`)), false, 'centripetal');
  const looks = new THREE.CatmullRomCurve3(stops.map((n) => world(`look_${two(n)}`)), false, 'centripetal');

  const mixer = new THREE.AnimationMixer(mascot.scene);
  const clips = new Map(mascot.animations.map((c) => [c.name, mixer.clipAction(c)]));
  let playing = clips.get('idle');
  playing?.play();
  const act: World['act'] = (name) => {
    const next = clips.get(name);
    if (!next || next === playing) return;
    next.reset().play();
    if (name !== 'idle') { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; }
    if (playing) next.crossFadeFrom(playing, 0.25, false);
    playing = next;
  };
  mixer.addEventListener('finished', () => act('idle'));

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 900);
  const painter = createPainter(renderer, scene, camera, onGiveUp);
  let want = 0;
  let now = 0;
  let last = 0;
  let raf = 0;
  let seen = true;
  let gone = false;

  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  function frame(t: number): void {
    raf = 0;
    if (gone || document.hidden || !seen) return;
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    now += (want - now) * (1 - Math.exp(-dt * 4.5));
    eyes.getPoint(now / 10, eye);
    looks.getPoint(now / 10, look);
    camera.position.copy(eye);
    camera.lookAt(look);
    key.target.position.copy(look);
    key.position.copy(look).add(offset);
    if (now < 1) mixer.update(dt);
    painter.draw();
    raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf && !gone && !document.hidden && seen) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const unfit = fit(host, (w, h) => {
    painter.resize(w, h);
    camera.aspect = w / h;
    // Narrow windows see less to each side, so widen the lens to keep the subject in.
    camera.fov = 38 * Math.min(1.5, Math.max(1, 1.6 / camera.aspect));
    camera.updateProjectionMatrix();
    painter.draw();
    wake();
  });
  document.addEventListener('visibilitychange', wake);
  const near = new IntersectionObserver(([e]) => { seen = e!.isIntersecting; wake(); });
  near.observe(host);
  // Send every model to the graphics card now, so nothing hitches the first time it comes into view.
  await renderer.compileAsync(scene, camera);
  const culled: THREE.Object3D[] = [];
  scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
  renderer.render(scene, camera);
  for (const o of culled) o.frustumCulled = true;
  wake();

  return {
    goTo(n) { want = Math.max(0, Math.min(10, n)); wake(); },
    act,
    destroy() { gone = true; cancelAnimationFrame(raf); unfit(); near.disconnect(); document.removeEventListener('visibilitychange', wake); dispose(scene, renderer); },
  };
}
