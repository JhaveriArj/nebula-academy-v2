import * as THREE from 'three';
import { createPainter, dispose, drawn, fit, makeRenderer, model, shadows, studio, sun } from './base';
import { dress, loadGrain, loadPicture } from './materials';
import { makePlanet, makeStars, visorGlass, weather, type Surface } from './weather';

/* The flight behind the home page: one camera moving through one place, from the hangar (0) past
   ten lessons to the station (10). Scrolling is the throttle. */

export interface World {
  /** 0 is the hangar, 1 to 10 are the lessons. */
  goTo(place: number): void;
  /** Lets the first frame go. Until then it matches the picture shown while loading. */
  begin(): void;
  act(clip: 'idle' | 'point' | 'think' | 'confused' | 'wave' | 'celebrate'): void;
  destroy(): void;
}

export async function createWorld(host: HTMLElement, onGiveUp: () => void): Promise<World> {
  const renderer = makeRenderer(host);
  const grain = await loadGrain(renderer);
  const [place, mascot, robot, light, ground, worn, cloth, sky, planetMap] = await Promise.all([
    model('path-world'), model('mascot'), model('robot-hero').then((g) => dress(g, 'robot-hero', renderer, grain)), studio(renderer),
    loadPicture('ground'), loadPicture('worn'), loadPicture('cloth'), loadPicture('sky'), loadPicture('planet')]);
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  sky.colorSpace = planetMap.colorSpace = THREE.SRGBColorSpace;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.backgroundIntensity = 1.7;
  scene.add(makeStars(4200, Math.min(2, window.devicePixelRatio || 1)));
  scene.fog = new THREE.FogExp2(0x141a26, 0.0052);
  scene.environment = light;
  scene.environmentIntensity = 0.30;
  scene.add(place.scene);
  shadows(place.scene);

  /* Real surfaces instead of flat colour. */
  for (const t of [ground, worn, cloth]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  const dust: Surface = { map: ground, size: 5.5, bump: 1.0, tone: 0.9, rough: 0 };
  const stone: Surface = { map: ground, size: 1.7, bump: 0.75, tone: 0.8, rough: 0 };
  const metal: Surface = { map: worn, size: 1.3, bump: 0.26, tone: 0.34, rough: 0.34 };
  const suit: Surface = { map: cloth, size: 0.075, bump: 0.42, tone: 0.5, rough: 0.2 };
  const done = new Set<THREE.Material>();
  place.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (done.has(m) || m.transparent || m.emissiveIntensity > 1) return;
    done.add(m);
    if (m.name === 'dust') m.color.set(0x8b8278);
    if (m.name === 'rock') m.color.set(0x6d6258);
    weather(m, m.name === 'dust' ? dust : m.name === 'rock' ? stone : metal);
  });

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
  mascot.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.name === 'glass') o.material = visorGlass();
    if (['violet', 'navy', 'joint', 'pink'].includes(m.name)) weather(m, suit, true);
  });
  const launcher = robot.scene.clone();
  put(launcher, 'launch_spot');

  /* Light travels with the camera, so shadows stay sharp wherever the flight is. */
  const key = sun(7, 4.3, 0xffdfba);
  const offset = key.position.clone();
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0x6c9cff, 0.55);
  fill.position.set(6, 2, 5);
  const rim = new THREE.DirectionalLight(0xffa070, 0.18);
  rim.position.set(5, 2.5, -6);
  scene.add(fill, rim, new THREE.HemisphereLight(0x5f7fb8, 0x3a2f28, 0.42));

  const planet = makePlanet(planetMap, 112, offset);
  planet.position.set(455, 165, -640);
  planet.rotation.set(0.25, 0.6, 0.32);
  scene.add(planet);

  // Workshop light: a warm pool on the wall by the words, and one on the robot.
  const wall = new THREE.PointLight(0xffc48a, 1.6, 3.2, 1.8);
  wall.position.set(-0.7, 1.66, 0.75);
  const show = new THREE.SpotLight(0xffe6cc, 22, 7, 0.42, 0.7, 1.6);
  show.position.set(-0.2, 2.6, 2.4);
  show.target = robot.scene;
  const edge = new THREE.PointLight(0xff7a35, 3.2, 3, 1.8);
  edge.position.set(1.75, 1.15, -0.1);
  scene.add(wall, show, edge);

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
  let held = true;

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
    if (now < 1 && !held) mixer.update(dt);
    painter.draw();
    if (!held || now !== want) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf && !gone && !document.hidden && seen) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const unfit = fit(host, (w, h) => {
    painter.resize(w, h);
    camera.aspect = w / h;
    // Narrow windows see less to each side, so widen the lens to keep the subject in.
    // By width, so a picture cropped the same way lines up with it.
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) * Math.max(1, 1.6 / camera.aspect)));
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
  mixer.update(0);
  frame(performance.now());
  painter.draw();
  await drawn(renderer);

  /* The rest of the models come after the first view is up: nobody sees them until they scroll. */
  const rest = () => void Promise.all([
    model('robot-tank').then((g) => dress(g, 'robot-tank', renderer, grain)),
    model('field-biobuzz').then((g) => dress(g, 'field-biobuzz', renderer, grain, 'floor-biobuzz')),
  ]).then(([tank, field]) => {
    if (gone) return;
    put(tank.scene, 'tank_spot');
    const target = field.scene.getObjectByName('hive_red')!.clone();
    put(field.scene, 'deck_spot');
    for (const [name, tilt] of [['hive_red', -30], ['hive_blue', 30]] as const) field.scene.getObjectByName(name)!.rotation.x = THREE.MathUtils.degToRad(tilt);
    put(target, 'hive_spot');
    target.rotateX(THREE.MathUtils.degToRad(-30));
    wake();
  }).catch(() => undefined); // Those stops are still there without them.

  return {
    goTo(n) { want = Math.max(0, Math.min(10, n)); wake(); },
    begin() { if (!held) return; held = false; wake(); rest(); },
    act,
    destroy() { gone = true; cancelAnimationFrame(raf); unfit(); near.disconnect(); document.removeEventListener('visibilitychange', wake); dispose(scene, renderer); },
  };
}
