import * as THREE from "three";
import { FOV } from "./helix";
import { makeGovernor } from "./governor";
import { roomTime, signal, themeRoom, uploadOne } from "./rooms";
import * as S from "./shaders";

// A write-up as a walk into its project's room, in three parts. Going in plays by itself: from the very frame the film
// leaves an open project on, the demo swings away like a door and the camera walks through it to the first words. From
// there the scroll is the walk: so far scrolled is so far down the room, with no stops, and each passage of real text
// comes up out of the dark, reads for a while and goes past, until the contact at the end. Leaving plays by itself too,
// from anywhere, in one move with no stop: the words go as the camera is drawn back, the demo shuts in front of it as it
// clears the doorway, and it is still moving when the film takes over and closes the project into the drum, a second in all.
// Over the film it draws with the film's own renderer, so the two meet on one frame; on a page of its own it brings one.

const REST = 1.4; // room units from the camera to the shut demo, as in the film
const FIRST = -2.8, STRIDE = 2.8; // where the camera reads the first passage, and how much further each next one is
const NEAR = 0.15; // the walk begins and ends this far short of a passage's middle
const ENTER = 1.85, AJAR = 98; // seconds, and how far the door opens (degrees)
// Leaving: the words fade over FADE while the camera starts back; it reaches the doorway (DOOR) at BACK seconds, then
// crosses to the film's frame at one speed over SHUT while the door swings shut, and the film's close takes the rest
const FADE = 0.15, BACK = 0.4, SHUT = 0.25, DOOR = 0.05, OUT = (REST - DOOR) / SHUT;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Going in, `t` seconds after the door starts to move: how far the door is open, and how far the camera has come (0..1).
// The door is pushed: it swings at once and slows as it opens. The camera sets off with it, so nothing waits.
export const doorAt = (t: number) => 1 - (1 - clamp(t)) ** 2.2;
export const inAt = (t: number) => smooth(0.06, ENTER, t);
export const START = FIRST + NEAR;
export const enterZ = (t: number) => REST + (START - REST) * inAt(t);
export const passage = (i: number) => FIRST - i * STRIDE;
// A passage, with the camera `u` units short of its middle: how clearly it shows, and how large. It nears quickly, holds
// close to its own size while it is read, and grows a little as it goes by.
export const shown = (u: number) => smooth(1.4, 0.85, u) * smooth(-1.25, -0.8, u);
export const sized = (u: number) => {
  const t = Math.max(0, (u + 0.8) / 2.2);
  return (1.07 / (1 + 0.6 * t ** 1.6)) * (1 + 0.3 * Math.max(0, -0.8 - u));
};
// Leaving from depth z, `t` seconds in: where the camera is, and how far open the door is (as a share of how far it was).
// Out to the doorway it eases off from rest and arrives at OUT, the speed it then keeps to the film's frame: a cubic with
// no start speed and OUT as its end speed, never past the doorway. Already out of the doorway, it goes straight on.
export function leaveAt(z: number, t: number) {
  const fromDoor = z >= DOOR, d = DOOR - z, x = clamp(t / BACK), m = Math.min(OUT * BACK, 3 * d);
  const cam = fromDoor || t >= BACK ? Math.min(REST, (fromDoor ? z : DOOR) + OUT * (t - (fromDoor ? 0 : BACK))) : z + (3 * x * x - 2 * x ** 3) * d + (x ** 3 - x * x) * m;
  const from = Math.max(z, DOOR), shut = from >= REST ? 1 : clamp((cam - from) / (REST - from));
  return { cam, door: 1 - shut * shut, done: cam >= REST };
}

export function selfCheck() {
  console.assert(enterZ(0) === REST && Math.abs(enterZ(ENTER) - START) < 1e-9, "goes in from the film's frame to the first words");
  for (let t = 0; t < ENTER; t += 0.01) {
    // Straight ahead the door's leaf crosses the way until it is 60 degrees open; its reach there is tan(angle) of half a door
    const a = doorAt(t) * AJAR, reach = a < 60 ? -0.84 * Math.tan((a * Math.PI) / 180) : -9;
    console.assert(enterZ(t) > reach + 0.1, `the door is out of the way at ${t.toFixed(2)} s`);
  }
  // Leaving: one move, never backwards or still, out by a second (the film's close is the last third), the door shut on arrival
  for (const z of [START - 6 * STRIDE, START, -0.5, DOOR, 1]) {
    let was = z, t = 0;
    for (; !leaveAt(z, t).done && t < 1; t += 1 / 120) {
      const { cam } = leaveAt(z, t + 1 / 120);
      console.assert(cam > was || t === 0, `leaving from ${z} keeps moving at ${t.toFixed(3)} s`);
      was = cam;
    }
    console.assert(t <= BACK + SHUT + 1e-6 && leaveAt(z, t).door === 0, `leaving from ${z} is out with the door shut`);
  }
  console.assert(shown(NEAR) === 1 && shown(-STRIDE + NEAR) === 0, "the first passage is clear at the start and gone by the second");
  for (let u = 0; u < STRIDE; u += 0.02) console.assert(Math.min(shown(u), shown(u - STRIDE)) < 0.05, "one passage at a time");
}

export type Film = { renderer: THREE.WebGLRenderer; ratio: number; video: HTMLVideoElement | null };
export type Walk = ReturnType<typeof makeWalk>;

// `film`: the film to take over from, if this walk lies over it. `lost` is called if the picture cannot go on.
export function makeWalk(root: HTMLElement, slug: string, lost: () => void, film?: Film) {
  const DEV = import.meta.env.DEV;
  if (DEV) selfCheck();
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const layer = $(".layer"), screen = $(".screen"), track = $(".track"), cue = $(".cue"), own = $<HTMLCanvasElement>("canvas");
  const passages = [...root.querySelectorAll<HTMLElement>(".stop")], shades = [...root.querySelectorAll<HTMLElement>(".side")];
  // The film's own video carries on as the door, on the same frame
  let video = $<HTMLVideoElement>("video");
  if (film?.video) {
    film.video.setAttribute("aria-label", video.getAttribute("aria-label")!);
    video.replaceWith(film.video);
    video = film.video;
  }

  THREE.ColorManagement.enabled = false;
  let renderer: THREE.WebGLRenderer;
  if (film) {
    renderer = film.renderer;
    own.remove();
  } else {
    renderer = new THREE.WebGLRenderer({ canvas: own, antialias: false });
    if (!renderer.getContext().getExtension("EXT_color_buffer_float")) throw new Error("no float targets");
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100);
  const content = new THREE.Group();
  scene.add(content);
  themeRoom(slug, scene, content, true);
  // Nothing that throws a shadow moves: each map is drawn once
  scene.traverse((o) => {
    const s = (o as THREE.SpotLight).shadow;
    if (s) (s.autoUpdate = false), (s.needsUpdate = true);
  });
  const glow = scene.getObjectByName("glow") as THREE.PointLight, glowAt = glow.intensity, glowZ = glow.position.z - REST;
  const answer = slug === "revora" ? makeAnswer(root, scene) : null;

  const drawn = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  // The film's own finish, as it is over an open project: no lens, no moving air
  const finish = {
    scene: { value: drawn.texture }, flow: { value: null }, view: { value: new THREE.Vector2(1, 1) }, fsize: { value: new THREE.Vector2(1, 1) },
    push: { value: 0 }, wave: { value: 0 }, barrel: { value: 0 }, grain: { value: 0.05 }, frame: { value: 0 }, vignette: { value: 0.5 }, phone: { value: 0 },
    colour: { value: 0 }, tint: { value: new THREE.Vector4() }, tintR: { value: 0 }, tints: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, tintsM: { value: [0, 0, 0] },
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: finish, vertexShader: S.FILM_V, fragmentShader: S.FILM_F, depthTest: false }));
  quad.frustumCulled = false;
  const out = new THREE.Scene().add(quad);

  let vw = 0, vh = 0, phone = false, persp = 1, governor = makeGovernor(1), ratio = 0;
  function pixels(r: number) {
    ratio = r;
    renderer.setPixelRatio(r);
    renderer.setSize(vw, vh, false);
    drawn.setSize(Math.round(vw * r), Math.round(vh * r));
  }
  function measure() {
    const w = root.clientWidth, h = root.clientHeight;
    if (w === vw && h === vh) return;
    const at = vh ? root.scrollTop / vh : 0, first = !vh;
    vw = w;
    vh = h;
    phone = vw < 768;
    persp = vh / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    track.style.height = `${passages.length * vh}px`; // a screen of scroll from each passage to the next
    if (!first) root.scrollTop = at * vh;
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    finish.view.value.set(vw, vh);
    finish.phone.value = phone ? 1 : 0;
    layer.style.perspective = `${persp.toFixed(1)}px`;
    // Where the film hangs an open project's demo; its hinge is its left edge
    const hv = phone ? ((vw - 32) * 9) / 16 : Math.min(vh * 0.5, (vw * 0.39 * 9) / 16), cy = vh * (phone ? 0.4 : 0.465);
    Object.assign(screen.style, { width: `${(hv * 16) / 9}px`, height: `${hv}px`, left: `${vw / 2 - (hv * 8) / 9}px`, top: `${cy - hv / 2}px` });
    const most = Math.min(devicePixelRatio || 1, phone ? 1.75 : 1.6), start = film ? film.ratio : phone ? Math.min(most, 1.25) : most;
    governor = makeGovernor(Math.max(most, start), start);
    if (film && first) {
      ratio = start;
      drawn.setSize(Math.round(vw * start), Math.round(vh * start)); // the film's canvas is this size already
    } else pixels(start);
  }

  /* ── Each frame ── */

  const pointer = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  const onPointer = (e: PointerEvent) => e.pointerType !== "touch" && ((pointer.x = e.clientX / vw - 0.5), (pointer.y = e.clientY / vh - 0.5));
  let live = true, raf = 0, last = 0, time = 0, late = false, wasY = -1;
  let clock = 0, v = 0, cam = REST, ajar = 0; // seconds since the door moved; the scroll in screens, damped; the camera; the door
  // Leaving: seconds gone, where from, and how far the door was open
  let leaving: { t: number; z: number; ajar: number; done: () => void } | null = null;

  function move(dt: number) {
    if (!leaving) {
      clock += dt;
      const to = clamp(root.scrollTop / vh, 0, passages.length - 1);
      v += (to - v) * (1 - Math.exp(-dt * 9)); // a wheel's steps run together
      cam = enterZ(clock) - v * STRIDE * inAt(clock);
      ajar = doorAt(clock);
      return 1;
    }
    const l = leaving, at = leaveAt(l.z, (l.t += dt));
    cam = at.cam;
    ajar = l.ajar * at.door;
    if (at.done) l.done(); // on the film's frame, still moving: the film carries on back
    return 1 - smooth(0, FADE, l.t);
  }

  function draw(dt: number) {
    const words = move(dt), k = 1 - Math.exp(-dt * 4), free = leaving ? 0 : inAt(clock);
    look.x += (pointer.x * 0.14 * free - look.x) * (leaving ? 1 - Math.exp(-dt * 9) : k);
    look.y += (pointer.y * 0.08 * free - look.y) * (leaving ? 1 - Math.exp(-dt * 9) : k);
    camera.position.set(0, 0, cam);
    camera.rotation.set(-look.y, -look.x, 0, "YXZ");
    glow.position.z = cam + glowZ; // the light that was the demo's comes along
    roomTime.value = film ? roomTime.value + dt : time;
    time += dt;
    glow.intensity = glowAt * (answer?.step(dt, cam) ?? 1);
    scene.userData.follow?.(cam, smooth(REST, -1.2, cam));

    // The page's side of it: the words and the door turn and move with the room
    layer.style.transform = `translate3d(${(-look.x * persp).toFixed(2)}px, ${(-look.y * persp).toFixed(2)}px, 0)`;
    const unit = persp / REST, wide = screen.offsetWidth / unit;
    screen.style.transform = `translate3d(0, 0, ${((REST - cam) * unit).toFixed(2)}px) rotateY(${(AJAR * ajar).toFixed(3)}deg)`;
    const behind = cam < 0.2 - wide;
    if (behind !== (screen.style.visibility === "hidden")) {
      screen.style.visibility = behind ? "hidden" : "visible";
      behind ? video.pause() : video.play().catch(() => {}); // it waits behind for the way back
    }
    const dark = [0, 0, 0];
    passages.forEach((s, i) => {
      const u = cam - passage(i), o = shown(u) * words;
      s.style.opacity = o.toFixed(3);
      s.style.transform = o ? `scale(${sized(u).toFixed(4)})` : "";
      s.classList.toggle("off", o < 0.6);
      dark[s.classList.contains("mid") ? 2 : s.classList.contains("right") && !phone ? 1 : 0] += o;
    });
    shades.forEach((s, i) => (s.style.opacity = dark[i].toFixed(3)));
    cue.style.opacity = (smooth(ENTER, ENTER + 0.6, clock) * (1 - smooth(0.05, 0.3, v)) * words).toFixed(3);

    finish.frame.value = Math.floor(time * 30) % 9;
    renderer.setRenderTarget(drawn);
    renderer.setClearColor(0x000000, 1);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(out, camera);
  }
  // Was this frame still being drawn 15 ms after it began?
  function timeDraw(began: number) {
    const gl = renderer.getContext() as WebGL2RenderingContext, sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) setTimeout(() => ((late = gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED), gl.deleteSync(sync)), Math.max(0, 15 - (performance.now() - began)));
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const ms = now - last, began = performance.now(), y = root.scrollTop;
    last = now;
    draw(Math.min(ms, 50) / 1000);
    if (!live) return;
    if (y === wasY && !leaving && clock > ENTER && !answer?.busy()) {
      if (ms > 18.2) timeDraw(began);
      const r = governor.frame(ms, late);
      late = false;
      if (r !== ratio) pixels(r);
    } else governor.reset();
    wasY = y;
  }

  const goTo = (at: number) => root.scrollTo({ top: at * vh, behavior: "instant" });
  // A key that lands on something further on walks there
  root.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement, i = passages.findIndex((s) => s.contains(el));
    if (i >= 0 && el.matches(":focus-visible")) goTo(i);
  });

  function stop() {
    if (!live) return;
    live = false;
    cancelAnimationFrame(raf);
    removeEventListener("resize", measure);
    removeEventListener("pointermove", onPointer);
    signal.at.value = 1e3;
    signal.all.value = 0;
    scene.traverse((o) => {
      const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      m.geometry?.dispose();
      m.material?.dispose?.();
      (o as THREE.SpotLight).shadow?.dispose();
    });
    quad.geometry.dispose();
    quad.material.dispose();
    drawn.dispose();
    if (!film) renderer.dispose();
  }
  renderer.domElement.addEventListener("webglcontextlost", () => live && (stop(), lost()), { once: true });
  addEventListener("resize", measure);
  addEventListener("pointermove", onPointer, { passive: true });
  measure();

  // The room compiled and dressed, and the demo ready to show. Nothing moves yet, so its pictures go up all at once.
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const ready = Promise.all([renderer.compileAsync(scene, camera), saving ? null : scene.userData.wake()]).then(() => {
    while (uploadOne(renderer));
  });

  return {
    ready,
    // Takes the screen over and starts to go in
    begin() {
      if (!live) return;
      video.play().catch(() => {});
      draw(0);
      root.classList.add("ready");
      raf = requestAnimationFrame((now) => ((last = now), frame(now)));
    },
    // Back out and the door shut; resolves on the film's own frame. The picture then stands still until `stop`.
    leave: () =>
      new Promise<void>((done) => {
        if (leaving || !live) return;
        root.classList.add("leaving");
        leaving = { t: 0, z: cam, ajar, done: () => (cancelAnimationFrame(raf), done()) };
      }),
    stop,
    end: () => goTo(passages.length - 1),
    size: () => ({ vw, vh, ratio }),
    // For checking single frames by hand
    dev: DEV ? { draw, hold: () => cancelAnimationFrame(raf), jump: (x: number) => (goTo(x), (clock = 9), (v = x), draw(1 / 60)), at: () => ({ cam, ajar, v, clock, leaving: leaving?.t }), pixels, renderer } : null,
  };
}

/* ── Revora: what the visitor asks of the database ── */

// A request runs down the aisle as light. Accepted, it goes the whole way and every light comes up for a moment;
// refused, it is thrown back and the room goes dark before it recovers.
function makeAnswer(root: HTMLElement, scene: THREE.Scene) {
  const strip = scene.getObjectByName("strip") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, far = scene.getObjectByName("far") as THREE.PointLight;
  const stripAt = strip.material.color.r, farAt = far.intensity, farZ = far.position.z - REST;
  // A request on its way: a bright length of the ceiling strip, and the light it throws on the racks it passes
  const carry = new THREE.PointLight(0xffffff, 0, 7, 1.2), spark = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 1.6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
  spark.position.y = strip.position.y - 0.02;
  spark.visible = false;
  scene.add(carry, spark);
  let ask: { refused: boolean; t: number } | null = null;
  const replies = [...root.querySelectorAll<HTMLElement>("[data-reply]")], asks = [...root.querySelectorAll<HTMLButtonElement>("[data-ask]")];
  asks.forEach((b) =>
    b.addEventListener("click", () => {
      ask = { refused: b.dataset.ask === "refused", t: 0 };
      asks.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      replies.forEach((r) => (r.hidden = r.dataset.reply !== b.dataset.ask));
    }),
  );
  return {
    busy: () => !!ask,
    // Returns how lit the room is, 1 at rest
    step(dt: number, cam: number) {
      let z = 1e3, all = 0;
      if (ask) {
        const t = (ask.t += dt);
        if (ask.refused) {
          z = t < 0.55 ? cam - 1 - 7 * smooth(0, 0.55, t) : t < 0.9 ? cam - 8 + 9 * smooth(0.55, 0.9, t) : 1e3;
          all = -smooth(0.55, 0.8, t) * (1 - smooth(1.7, 2.6, t));
        } else {
          z = t < 1.1 ? cam - 1 - 16 * smooth(0, 1.1, t) : 1e3;
          all = smooth(0.8, 1.3, t) * (1 - smooth(1.9, 2.8, t));
        }
        if (t > 2.9) ask = null;
      }
      signal.at.value = z;
      signal.all.value = all;
      spark.visible = z < 1e3;
      spark.position.z = carry.position.z = spark.visible ? z : 0;
      carry.intensity = spark.visible ? 45 : 0;
      carry.position.y = 0.7;
      const lit = all < 0 ? 1 + all * 0.92 : 1 + all * 0.6;
      strip.material.color.setScalar(stripAt * lit);
      far.intensity = farAt * lit;
      far.position.z = cam + farZ;
      return lit;
    },
  };
}
