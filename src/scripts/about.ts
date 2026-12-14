// The About page, a film in the same building as the home page's: down the stairwell, through an archive in daylight
// (Databases), past the works (Backends), up a building site (How I work) and over an exam hall (Education, Contact). All
// of it rides on the scroll itself, the words, the figures and the camera, always moving as it does; left alone, each room
// goes on drifting slowly by itself. The rooms change as the film's do, by a hard wipe that climbs from the bottom or by a turned window that opens in
// the middle. Beside the words the hero's points gather into a figure for each part. One pass gives it all the film's lens,
// grain and vignette.
import * as THREE from "three";
import Lenis from "lenis";
import { N, YAW, portrait, disks, graph } from "./hero";
import { makeStair } from "./stair";
import { makeArchive } from "./archive";
import { makeWorks, makeSite, makeDesks } from "./grounds";
import { ROLL } from "./ending";
import { FILM_V } from "./shaders";
import { makeGovernor, makeLateness, weak } from "./governor";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
// From rest to rest: slow away, slow in, with no sudden start or stop in its acceleration either
const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (t * 6 - 15) + 10); };
// Something with weight: it follows `to` by picking up speed and shedding it again, never starting or stopping at once
const weight = (rate: number) => ({
  at: 0, speed: 0,
  follow(to: number, dt: number) {
    const x = this.at - to, k = (this.speed + rate * x) * dt, e = Math.exp(-rate * dt);
    this.speed = (this.speed - rate * k) * e;
    return (this.at = to + (x + k) * e);
  },
});
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ── The figures: x, y, z within about 1 of the middle, then brightness ── */

type P = [number, number, number];
const from = (p: Float32Array, by: number, out: Float32Array<ArrayBuffer> = new Float32Array(N * 4)) => {
  for (let i = 0; i < N; i++) out.set([p[i * 3] / by, p[i * 3 + 1] / by, p[i * 3 + 2] / by, 0.8], i * 4);
  return out;
};
// Every figure deals its points out by height, so that a point stands as high in one as in the next: the order is random
// along the buffer (a phone draws only the first of them) but the same for all. `rank` is a point's height, 0 to 1
const rank = new Float32Array(N), deal = new Uint32Array(N).map((_, i) => i);
for (let i = N - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [deal[i], deal[j]] = [deal[j], deal[i]];
}
deal.forEach((slot, i) => (rank[slot] = i / (N - 1)));
function ranked(a: Float32Array<ArrayBuffer>) {
  const was = a.slice(), order = new Uint32Array(N).map((_, i) => i).sort((p, q) => was[p * 4 + 1] - was[q * 4 + 1]);
  order.forEach((from, i) => a.set(was.subarray(from * 4, from * 4 + 4), deal[i] * 4));
  return a;
}
// A drawing in lines: each takes points by its length
function wire(draw: (pen: ReturnType<typeof makePen>) => void) {
  const pen = makePen();
  draw(pen);
  const out = new Float32Array(N * 4), total = pen.parts.reduce((a, s) => a + s.len, 0);
  for (let i = 0; i < N; i++) {
    let t = Math.random() * total, k = 0;
    while (k < pen.parts.length - 1 && t > pen.parts[k].len) t -= pen.parts[k++].len;
    const [x, y, z] = pen.parts[k].at(Math.random());
    out.set([x + rand(-0.006, 0.006), y + rand(-0.006, 0.006), z + rand(-0.006, 0.006), pen.parts[k].b], i * 4);
  }
  return out;
}
function makePen() {
  const parts: { len: number; b: number; at: (u: number) => P }[] = [];
  const line = (b: number, ...ps: P[]) => {
    for (let i = 1; i < ps.length; i++) {
      const p = ps[i - 1], q = ps[i];
      parts.push({ len: Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), b, at: (u) => [0, 1, 2].map((j) => p[j] + (q[j] - p[j]) * u) as P });
    }
  };
  return {
    parts,
    line,
    // x, y: the left bottom corner
    rect: (x: number, y: number, w: number, h: number, z = 0, b = 0.9) => line(b, [x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], [x, y, z]),
    fill: (x: number, y: number, w: number, h: number, z = 0, len = 1, b = 0.6) => parts.push({ len, b, at: () => [x + Math.random() * w, y + Math.random() * h, z] }),
    ring: (c: P, rx: number, ry: number, flat = false, b = 0.9) =>
      parts.push({ len: Math.PI * (rx + ry), b, at: (u) => [c[0] + Math.cos(u * TAU) * rx, c[1] + (flat ? 0 : Math.sin(u * TAU) * ry), c[2] + (flat ? Math.sin(u * TAU) * ry : 0)] }),
    dot: (c: P, r: number, len = 0.4, b = 1) =>
      parts.push({ len, b, at: () => { const a = Math.random() * TAU, q = r * Math.sqrt(Math.random()); return [c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q, c[2]]; } }),
  };
}

// Requirements: the people who will run it, and what the system does for them (a use case diagram)
const useCases = () =>
  wire((p) => {
    const person = (x: number, y: number) => {
      p.ring([x, y + 0.3, 0.1], 0.1, 0.1);
      p.line(1, [x, y + 0.2, 0.1], [x, y - 0.12, 0.1], [x - 0.13, y - 0.36, 0.1]);
      p.line(1, [x, y - 0.12, 0.1], [x + 0.13, y - 0.36, 0.1]);
      p.line(1, [x - 0.17, y + 0.08, 0.1], [x + 0.17, y + 0.08, 0.1]);
    };
    person(-1.1, 0.25);
    person(1.1, -0.3);
    p.rect(-0.62, -0.95, 1.24, 1.9, -0.15, 0.6);
    for (const y of [0.6, 0, -0.6]) {
      p.ring([0, y, 0.15], 0.42, 0.18);
      p.line(0.5, [-0.18, y, 0.15], [0.18, y, 0.15]);
      p.line(0.5, [-0.9, 0.3, 0.1], [-0.42, y, 0.15]);
      if (y < 0.5) p.line(0.5, [0.9, -0.25, 0.1], [0.42, y, 0.15]);
    }
  });

// Model: tables and the keys between them (an ER diagram, crow's feet at the many end)
const tables = () =>
  wire((p) => {
    const t: [number, number, number, number, number][] = [
      [-1.2, 0.25, 0.68, 4, 0.1], [-0.22, 0.5, 0.62, 2, -0.15], [0.66, 0.05, 0.62, 5, 0.2], [-0.95, -0.9, 0.66, 3, -0.1], [0.02, -0.95, 0.6, 4, 0.15],
    ];
    const top = ([, y, , n]: (typeof t)[number]) => y + 0.16 + n * 0.12;
    for (const [x, y, w, n, z] of t) {
      const h = 0.16 + n * 0.12;
      p.rect(x, y, w, h, z);
      p.line(0.9, [x, y + n * 0.12, z], [x + w, y + n * 0.12, z]);
      p.fill(x, y + n * 0.12, w, 0.16, z, 0.5);
      for (let k = 0; k < n; k++) p.line(0.5, [x + 0.08, y + 0.07 + k * 0.12, z], [x + 0.08 + w * (0.4 + ((k * 3 + n) % 4) * 0.12), y + 0.07 + k * 0.12, z]);
    }
    const foot = (x: number, y: number, z: number, dx: number, dy: number) =>
      [-1, 1].forEach((s) => p.line(1, [x - dx * 0.09, y - dy * 0.09, z], [x + dy * 0.05 * s, y + dx * 0.05 * s, z]));
    const key = (a: P, b: P, dx: number, dy: number) => {
      const m = (a[0] + b[0]) / 2, n = (a[1] + b[1]) / 2;
      dx ? p.line(0.8, a, [m, a[1], a[2]], [m, b[1], b[2]], b) : p.line(0.8, a, [a[0], n, a[2]], [b[0], n, b[2]], b);
      foot(b[0], b[1], b[2], dx, dy);
    };
    key([-0.52, 0.65, 0.1], [-0.22, 0.65, -0.15], 1, 0);
    key([0.4, 0.7, -0.15], [0.66, 0.45, 0.2], 1, 0);
    key([-0.85, 0.25, 0.1], [-0.7, top(t[3]), -0.1], 0, -1);
    key([-0.29, -0.65, -0.1], [0.02, -0.65, 0.15], 1, 0);
    key([0.95, 0.05, 0.2], [0.42, top(t[4]), 0.15], 0, -1);
  });

// Build: the schema at the bottom, the backend on it, the interface on top
const layers = () =>
  wire((p) => {
    const W = 0.95, D = 0.62, plate = (y: number) => p.line(0.9, [-W, y, -D], [W, y, -D], [W, y, D], [-W, y, D], [-W, y, -D]);
    [-0.72, 0, 0.72].forEach(plate);
    for (const x of [-W, W]) for (const z of [-D, D]) for (let y = -0.72; y < 0.7; y += 0.12) p.line(0.5, [x, y, z], [x, y + 0.05, z]);
    for (const x of [-0.55, 0, 0.55]) for (const y of [-0.7, -0.6, -0.5]) p.ring([x, y, 0], 0.2, 0.2, true);
    const n: P[] = [[-0.6, 0, -0.3], [-0.15, 0, 0.3], [0.2, 0, -0.25], [0.65, 0, 0.2]];
    n.forEach((a, i) => (p.ring(a, 0.07, 0.07, true, 1), n.slice(i + 1).forEach((b) => p.line(0.7, a, b))));
    p.line(0.8, [-W, 0.72, -0.42], [W, 0.72, -0.42]);
    p.line(0.8, [-0.5, 0.72, -0.42], [-0.5, 0.72, D]);
    for (const x of [-0.35, 0.3]) p.line(0.8, [x, 0.72, -0.28], [x + 0.5, 0.72, -0.28], [x + 0.5, 0.72, 0.12], [x, 0.72, 0.12], [x, 0.72, -0.28]);
    for (const z of [0.26, 0.4]) p.line(0.7, [-0.35, 0.72, z], [0.6, 0.72, z]);
  });

// Test and ship: every check ticked, then the build goes out
const shipped = () =>
  wire((p) => {
    for (let k = 0; k < 5; k++) {
      const y = 0.66 - k * 0.33;
      p.rect(-1.2, y - 0.09, 0.18, 0.18, 0.1);
      p.line(1, [-1.16, y, 0.1], [-1.12, y - 0.05, 0.1], [-1.0, y + 0.12, 0.1]);
      p.line(0.6, [-0.92, y, 0.1], [-0.92 + 0.42 + ((k * 2) % 3) * 0.1, y, 0.1]);
    }
    p.line(0.8, [-0.22, 0, 0], [0.24, 0, 0]);
    p.line(1, [0.14, 0.08, 0], [0.24, 0, 0], [0.14, -0.08, 0]);
    const s = 0.34, c = 0.74, v = (x: number, y: number, z: number): P => [c + x * s, -0.2 + y * s, z * s];
    for (const z of [-1, 1]) p.line(1, v(-1, -1, z), v(1, -1, z), v(1, 1, z), v(-1, 1, z), v(-1, -1, z));
    for (const x of [-1, 1]) for (const y of [-1, 1]) p.line(1, v(x, y, -1), v(x, y, 1));
    p.line(1, [c, 0.28, 0], [c, 0.86, 0]);
    p.line(1, [c - 0.12, 0.72, 0], [c, 0.86, 0], [c + 0.12, 0.72, 0]);
  });

// The globe, turned to show both cities, and the way between them
const LON = 80, JEDDAH = [21.5, 39.2], MANILA = [14.6, 121];
const on = (lat: number, lon: number, r = 1): P => {
  const a = (lat * Math.PI) / 180, o = ((lon - LON) * Math.PI) / 180;
  return [Math.cos(a) * Math.sin(o) * r, Math.sin(a) * r, Math.cos(a) * Math.cos(o) * r];
};
const cities = [on(JEDDAH[0], JEDDAH[1]), on(MANILA[0], MANILA[1])];
const globe = () =>
  wire((p) => {
    for (let lat = -75; lat <= 75; lat += 15) p.ring([0, Math.sin((lat * Math.PI) / 180), 0], Math.cos((lat * Math.PI) / 180), Math.cos((lat * Math.PI) / 180), true, lat ? 0.4 : 0.65);
    for (let lon = 0; lon < 360; lon += 15) p.parts.push({ len: Math.PI, b: 0.4, at: (u) => on(u * 180 - 90, lon) });
    const [a, b] = cities.map((c) => new THREE.Vector3(...c)), gap = a.angleTo(b), v = new THREE.Vector3();
    p.parts.push({ len: 9, b: 1, at: (u) => v.copy(a).multiplyScalar(Math.sin((1 - u) * gap)).addScaledVector(b, Math.sin(u * gap)).divideScalar(Math.sin(gap)).multiplyScalar(1 + 0.16 * Math.sin(Math.PI * u)).toArray() as P });
    for (const c of cities) p.dot(c, 0.035, 2.5), p.ring(c, 0.08, 0.08);
  });

// No figure: the points loose over the whole screen
const dust = () => {
  const out = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) out.set([rand(-2.2, 2.2), rand(-1.4, 1.4), rand(-0.5, 0.5), rand(0.05, 0.4)], i * 4);
  return out;
};

/* ── The film ── */

type Pose = (t: number, px: number) => [number, number]; // how a figure stands: its turn about y and x, by time and pointer
const sway: Pose = (t, px) => [0.35 * Math.sin(t * 0.35) + px * 0.3, 0.08];

// Two rooms in one picture: the next one below a line that climbs, or inside a turned window that opens; then the lens
const FILM = `uniform sampler2D a, b; uniform vec4 sa, sb; uniform vec2 pocket; uniform vec4 spot; uniform float cross, open, angle, aspect, px, frame, barrel, phone; varying vec2 vUv;
  float hash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
  // s: the tone a room fades to behind its words, how much, and the side they stand on (-1 left, 1 right); on a phone, the foot
  // and it draws back to the same tone in a pocket round the figure (spot: its middle and reach; pocket: how much, in each room)
  vec3 room(sampler2D t, vec2 uv, vec4 s, float deep){
    float x=s.z<0.?vUv.x:1.-vUv.x, k=mix(smoothstep(.64,.36,x),smoothstep(.62,.46,vUv.y),phone);
    k=max(max(k*s.y,smoothstep(.84,.96,vUv.y)*.9),deep*smoothstep(1.35,.5,length((vUv-spot.xy)/spot.zw)));
    return mix(texture2D(t,uv).rgb,vec3(s.x),max(k,s.w));
  }
  void main(){
    vec2 p=vUv*2.-1., c=vec2(p.x*aspect,p.y);
    c=vec2(c.x-(1.-c.y*c.y)*barrel*c.x,c.y-(1.-c.x*c.x)*barrel*c.y);
    vec2 uv=vec2(c.x/aspect,c.y)*.5+.5;
    vec3 col=vUv.y<cross?room(b,uv,sb,pocket.y):room(a,uv,sa,pocket.x);
    if(open>0.){
      vec2 q=(vUv-.5)*vec2(aspect,1.); float s=sin(angle), o=cos(angle);
      q=vec2(o*q.x+s*q.y,-s*q.x+o*q.y);
      vec2 d=abs(q)-vec2(aspect,1.)*.625*open; float m=max(d.x,d.y);
      col=mix(col,room(b,uv,sb,pocket.y),smoothstep(px,-px,m));
      col+=(1.-smoothstep(0.,1.5*px,abs(m)))*(1.-open)*.55;
    }
    float l=dot(col,vec3(.333));
    col=vec3(l)+(hash(vec3(gl_FragCoord.xy,frame))-.5)*.07*(.45+l);
    gl_FragColor=vec4(col*(1.-.42*smoothstep(.5,1.55,length(p))*(1.-.6*l)),1.);
  }`;

export function makeAbout(canvas: HTMLCanvasElement) {
  const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  THREE.ColorManagement.enabled = false; // as the film's
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  let ratio = Math.min(devicePixelRatio || 1, weak ? 1.25 : 1.5);
  const governor = makeGovernor(ratio), late = makeLateness(renderer); // as sharp as the device can draw it (governor.ts)
  renderer.setPixelRatio(ratio);
  let vw = 0, vh = 0, seen = 0 /* the height left between a phone's bars */, phone = false, lean = 0, tilt = 0;
  let came = scrollY > innerHeight / 2 ? 9 : 0; // seconds since the film began; arriving further down it is already under way
  const reel = weight(14), leanW = weight(4), tiltW = weight(4); // where the film is, following the scroll (px); the view, following the pointer

  /* The rooms: each draws itself into a picture. `at` is how far into it the film is: 0 as it first
     shows, 1 at its first panel, and 1 more a panel */
  const stair = makeStair(), archive = makeArchive(), works = makeWorks(), site = makeSite(), desks = makeDesks();
  type Look = { at: number; time: number; dt: number };
  const shoot = (s: THREE.Scene, c: THREE.Camera, rt: THREE.WebGLRenderTarget) => (renderer.setRenderTarget(rt), renderer.render(s, c));
  // shade: the tone behind the words, how much of it, their side, and how much of it everywhere
  const rooms: Record<string, { draw: (o: Look, rt: THREE.WebGLRenderTarget) => void; shade: [number, number, number, number]; pocket: number; pale?: boolean; by: "wipe" | "window" }> = {
    well: {
      by: "wipe", shade: [0.01, 0.8, -1, 0], pocket: 0.85,
      draw: (o, rt) => {
        stair.size(vw, vh, phone ? 0 : 0.14, phone ? -0.2 : -0.02);
        // Arriving from black, the stair builds itself: a light far below winds up the spiral, the steps slide out after
        // it, and the camera turns with it until it fills the screen
        const away = still ? 0 : 1 - ease(came / 3.2);
        stair.update({ travel: 40 + o.time * 0.32 + o.at * 7 - away * 5, roll: o.time * 0.035 + o.at * 1.3 - away * 2.6, nx: lean, ny: tilt, front: away ? 19 - 25 * ease(came / 2.9 + 0.08) : undefined });
        shoot(stair.scene, stair.camera, rt);
      },
    },
    archive: { by: "wipe", shade: [0.93, 0.86, -1, 0], pocket: 0.8, pale: true, draw: (o, rt) => (archive.update(o.at * 9 + o.time * 0.45, 0.34 - o.at * 0.34, lean, tilt, o.time), shoot(archive.scene, archive.camera, rt)) },
    works: { by: "wipe", shade: [0.01, 0.86, -1, 0], pocket: 0.55, draw: (o, rt) => (works.update(40 + o.at * 4.2, o.time, 0.3 - o.at * 0.3, lean, tilt), shoot(works.scene, works.camera, rt)) },
    // Each panel is a stage of the building: the plan, the frame, the concrete, the lights
    site: { by: "window", shade: [0.01, 0.82, 1, 0], pocket: 0.6, draw: (o, rt) => (site.update(o.at - 1, o.time, lean, tilt), shoot(site.scene, site.camera, rt)) },
    desks: {
      by: "window", shade: [0.01, 0.93, -1, 0], pocket: 0.6,
      draw: (o, rt) => {
        desks.update(o.at * 6 + o.time * 0.3, o.time, o.dt, 0.14 - o.at * 0.14, lean, tilt, mouse.on ? [(mouse.x / vw) * 2 - 1, 1 - (mouse.y / vh) * 2] : null);
        shoot(desks.scene, desks.camera, rt);
      },
    },
  };

  // A phone has no room for the portrait beside the whole bio: its second half gets a panel of its own, under the same portrait
  if (innerWidth < 768) {
    const first = $(".beat"), rest = first.cloneNode(true) as HTMLElement, [, half] = first.querySelectorAll(".bio p");
    half.remove();
    rest.querySelector("h1")!.remove();
    rest.querySelector(".bio p")!.remove();
    first.after(rest);
    first.closest<HTMLElement>(".shot")!.style.setProperty("--n", "2");
  }

  /* The page: its rooms in order, and every panel with the figure beside it */
  const shots = [...document.querySelectorAll<HTMLElement>(".shot")].map((el) => ({ el, room: rooms[el.dataset.room!], panels: [...el.querySelectorAll<HTMLElement>(".beat")], first: 0 }));
  const roof = shots[shots.length - 1];
  let total = 0, step = 1; // panels in all, and the scroll from one to the next (px)
  for (const s of shots) (s.first = total), (total += s.panels.length);

  const stacked = disks().p, me = new THREE.BufferAttribute(ranked(from(stacked, 2.1)), 4);
  let ready = false;
  const meShape = portrait({ p: stacked, tag: new Uint8Array(N), t: new Float32Array(N), g: new Float32Array(N) }, () => {
    ranked(from(meShape.p, 2.6, me.array as Float32Array<ArrayBuffer>));
    me.needsUpdate = true;
    ready = true;
    if (still) draw(0);
  });
  setTimeout(() => (ready = true), 2500); // the portrait never came: the page goes on without it
  const buf = (a: Float32Array<ArrayBuffer>) => new THREE.BufferAttribute(ranked(a), 4);
  const figures: Record<string, { a: THREE.BufferAttribute; pose: Pose; wide?: number }> = {
    me: { a: me, pose: (_, px) => [YAW + px * 0.2, 0], wide: 1.6 },
    data: { a: buf(from(stacked, 2.1)), pose: (t) => [t * 0.25, 0.42] },
    web: { a: buf(from(graph().p, 2.1)), pose: (t) => [t * 0.18, 0.12] },
    cases: { a: buf(useCases()), pose: sway },
    tables: { a: buf(tables()), pose: sway },
    layers: { a: buf(layers()), pose: (t, px) => [0.5 + 0.2 * Math.sin(t * 0.3) + px * 0.25, 0.5] },
    shipped: { a: buf(shipped()), pose: sway },
    globe: { a: buf(globe()), pose: (t, px) => [0.06 * Math.sin(t * 0.3) + px * 0.12, 0.3] },
  };
  // One before the first panel and one after the last: the points loose over the whole screen
  const loose = { a: buf(dust()), pose: (() => [0, 0]) as Pose, side: 0, gain: 0.5, wide: 1 };
  const acts = [loose, ...shots.flatMap((s) => s.panels).map((el) => ({ wide: 2.5, gain: 1, ...figures[el.dataset.fig!], side: el.classList.contains("left") ? -1 : 1 })), loose];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", loose.a); // three wants one; the shader reads a and b
  geo.setAttribute("seed", new THREE.BufferAttribute(new Float32Array(N).map(() => Math.random()), 1));
  geo.setAttribute("rank", new THREE.BufferAttribute(rank, 1));
  const u = {
    view: { value: new THREE.Vector2() }, ptr: { value: new THREE.Vector3(-1e4, -1e4, 0) }, time: { value: 0 }, ratio: { value: ratio }, t: { value: 0 }, fade: { value: still ? 1 : 0 },
    oA: { value: new THREE.Vector4() }, oB: { value: new THREE.Vector4() }, rA: { value: new THREE.Vector2() }, rB: { value: new THREE.Vector2() }, ink: { value: new THREE.Vector3() }, inked: { value: 0 },
  };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthTest: false, depthWrite: false,
    // White adds to a dark room; in the pale one the points are ink, and cover
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `
    uniform float inked; uniform vec2 view; uniform vec3 ptr; uniform float time, ratio;
    attribute vec4 a, b; attribute float seed, rank;
    uniform float t, fade; uniform vec4 oA, oB; uniform vec2 rA, rB; // o: x, y, scale, gain
    varying float vB;
    vec3 stand(vec4 p, vec4 o, vec2 r) {
      float c = cos(r.x), s = sin(r.x), d = cos(r.y), e = sin(r.y);
      vec3 q = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
      q = vec3(q.x, q.y * d - q.z * e, q.y * e + q.z * d);
      return vec3(o.xy + vec2(q.x, -q.y) * o.z / (1.0 - q.z * 0.14), q.z);
    }
    void main() {
      // One figure becomes the next as clay on a wheel: a narrow waist climbs through it from the foot, spinning, the
      // points above it still the old figure, those below already the new
      float k = clamp((t * 1.45 - rank) / 0.45, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
      if (fade > 0.5) k = step(0.5, t); // reduced motion: one figure fades out, the next fades in
      vec3 A = stand(a, oA, rA), B = stand(b, oB, rB), q = mix(A, B, k);
      float air = sin(k * 3.14159), turn = seed * 47.0, deep = mix(oA.z, oB.z, k);
      vec2 m = vec2(q.x - mix(oA.x, oB.x, k), q.z * deep), w = vec2(cos(k * 6.28318), sin(k * 6.28318));
      m = vec2(m.x * w.x - m.y * w.y, m.x * w.y + m.y * w.x) * (1.0 - 0.86 * air) + vec2(cos(turn + k * 9.0), sin(turn + k * 9.0)) * air * deep * 0.07;
      q.x = mix(oA.x, oB.x, k) + m.x; q.z = m.y / deep;
      q.xy += vec2(sin(time * 0.6 + turn), cos(time * 0.5 + turn * 3.0)) * 0.8;
      vec2 d = q.xy - ptr.xy; float near = exp(-dot(d, d) / 9000.0) * ptr.z;
      q.xy += d / max(length(d), 1.0) * near * 11.0;
      vec2 f = mix(vec2(a.w * oA.w, a.x), vec2(b.w * oB.w, b.x), k);
      float sweep = exp(-pow((f.y - (mod(time * 0.55, 4.0) - 2.0)) * 4.0, 2.0)); // a light passing over the figure
      vB = f.x * (0.3 + 0.6 * smoothstep(-1.0, 0.8, q.z)) * (1.0 + 0.5 * sweep) + near * 0.4;
      if (fade > 0.5) vB *= abs(2.0 * t - 1.0);
      vB *= smoothstep(36.0, 96.0, q.y); // none under the header
      gl_Position = vec4(q.x / view.x * 2.0 - 1.0, 1.0 - q.y / view.y * 2.0, 0.0, 1.0);
      gl_PointSize = (1.8 + 0.8 * fract(seed * 13.7) + 0.6 * q.z) * ratio * (1.0 + 0.45 * inked);
    }`,
    // ink: whether the room above the wipe's line is pale, the one below it, and the line (px from the bottom)
    fragmentShader: `uniform vec3 ink; varying float vB;
    void main() { float k = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) * min(vB, 1.0), dark = gl_FragCoord.y < ink.z ? ink.y : ink.x; gl_FragColor = vec4(vec3(k * (1.0 - dark)), k * dark); }`,
  }));
  points.frustumCulled = false;

  const targets = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { samples: 4 }));
  const film = {
    a: { value: targets[0].texture }, b: { value: targets[1].texture }, sa: { value: new THREE.Vector4() }, sb: { value: new THREE.Vector4() },
    pocket: { value: new THREE.Vector2() }, spot: { value: new THREE.Vector4(0, 0, 1, 1) }, cross: { value: 0 }, open: { value: 0 }, angle: { value: 0 }, aspect: { value: 1 }, px: { value: 0.001 }, frame: { value: 0 }, barrel: { value: 0.075 }, phone: { value: 0 },
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: film, vertexShader: FILM_V, fragmentShader: FILM, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false;
  quad.renderOrder = -1;
  const scene = new THREE.Scene().add(quad, points), camera = new THREE.Camera();

  const lenis = still ? null : new Lenis({ lerp: 0.1, autoRaf: false, anchors: true });

  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, s = shots[0].el.offsetHeight / shots[0].panels.length;
    if (w === vw && h === vh && s === step) return; // a phone's bars come and go (the canvas is lvh): nothing to make again
    vw = w;
    vh = h;
    seen = $(".frame").clientHeight;
    phone = vw < 768;
    renderer.setSize(vw, vh, false);
    for (const rt of targets) rt.setSize(Math.round(vw * ratio), Math.round(vh * ratio));
    works.size(vw, vh, phone ? 0 : 0.14, phone ? -0.16 : 0);
    site.size(vw, vh, phone ? 0 : -0.16, phone ? -0.14 : 0.04);
    desks.size(vw, vh, phone ? 0 : 0.1, 0);
    archive.size(vw, vh, phone ? 0 : 0.14, phone ? -0.16 : 0);
    u.view.value.set(vw, vh);
    geo.setDrawRange(0, phone ? 12000 : N);
    film.aspect.value = vw / vh;
    film.px.value = 1 / vh;
    film.phone.value = phone ? 1 : 0;
    step = s;
    if (still) draw(0);
  };

  // Where the page is, counted in panels, evenly with the scroll. i is the room on screen, c how far the next has come
  // over it (0..1). Under reduced motion it rests at each panel and changes quickly between
  function where(y = reel.at) {
    const even = Math.min(total, Math.max(0, y / step)), k = Math.min(total - 1, Math.floor(even)), f = even - k;
    const i = shots.findLastIndex((s) => k >= s.first), s = shots[i], last = k === s.first + s.panels.length - 1;
    return { i, c: last && s !== roof ? Math.min(1, Math.max(0, (f - 0.12) / 0.76)) : 0, pos: still ? k + ease((f - 0.06) / 0.88) : even };
  }
  const stand = (k: number, o: THREE.Vector4, r: THREE.Vector2, time: number) => {
    const { side, pose, wide, gain, a } = acts[k], held = acts[k + Math.sign(v - k)]?.a === a; // the same figure over two panels stays where it is
    if (!side) o.set(vw / 2, vh / 2, Math.max(vw, vh) / 3, gain);
    else if (phone) o.set(vw / 2, seen * (k === total ? 0.29 : 0.31), Math.min((vw * 0.94) / wide, seen * 0.21), gain);
    else o.set(vw * (0.5 + side * 0.23), vh * 0.5, Math.min((vw * 0.43) / wide, vh * 0.37), gain);
    if (side && !still && !held) o.y += (k - v) * vh * 0.4; // it rides up with its words, a little behind them
    r.set(...pose(time, lean));
  };

  const places = [...document.querySelectorAll<HTMLElement>(".place")], bar = $(".bar"), root = document.documentElement;
  const mouse = { x: -1e4, y: -1e4, on: 0 };
  let v = 0, started = false;
  function draw(dt: number) {
    if (still || !started) reel.at = scrollY;
    else reel.follow(scrollY, dt);
    // Arriving at the top, the film rolls in from just before its first panel
    if (ready || still) (started ||= true), (came += dt);
    const now = where(), coming = still ? 0 : 1 - ease((came - 1.2) / 1.9); // the words and the portrait follow the stair
    loose.gain = 0.5 * (still ? 1 : smooth(0.8, 2, came));
    const next = now.c > 0 && now.i < shots.length - 1 ? shots[now.i + 1] : null, cur = shots[Math.max(0, now.i)], time = (u.time.value += dt);
    lean = leanW.follow(mouse.on ? (mouse.x / vw) * 2 - 1 : 0, dt);
    tilt = tiltW.follow(mouse.on ? (mouse.y / vh) * 2 - 1 : 0, dt);

    /* The rooms */
    const look = (s: (typeof shots)[number]): Look => ({ at: still ? (s.panels.length > 2 ? 1 + Math.min(s.panels.length - 1, Math.max(0, Math.round(now.pos) - s.first)) : 1) : now.pos - s.first + 1 - coming, time, dt });
    cur.room.draw(look(cur), targets[0]);
    if (next) next.room.draw(look(next), targets[1]);
    film.sa.value.set(...cur.room.shade);
    if (next) film.sb.value.set(...next.room.shade);
    if (now.i === shots.length - 1 && now.pos > total - 1) film.sa.value.w = 0.8 * smooth(0, 0.35, now.pos - total + 1); // behind the coursework and Contact
    const wipe = next?.room.by === "wipe", open = next && !wipe ? (still ? +(now.c > 0.5) : now.c) : 0;
    film.cross.value = wipe ? now.c : 0;
    film.open.value = open * open;
    film.angle.value = -ROLL * (1 - open);
    film.frame.value = still ? 0 : Math.floor(time * 30) % 9;
    u.ink.value.set(+!!cur.room.pale, +!!next?.room.pale, film.cross.value * vh * ratio);
    u.inked.value = film.cross.value > 0.5 ? u.ink.value.y : u.ink.value.x; // ink needs a larger dot to weigh as much as light

    /* The points */
    v = Math.max(0, now.pos + 1 - coming); // acts start one earlier, loose
    const i = Math.min(acts.length - 2, Math.floor(v));
    u.t.value = acts[i].a === acts[i + 1].a ? 0 : still ? v - i : Math.min(1, Math.max(0, (v - i - 0.14) / 0.72)); // whole while its words can be read
    geo.setAttribute("a", acts[i].a);
    geo.setAttribute("b", acts[i + 1].a);
    const p = u.ptr.value, kp = 1 - Math.exp(-dt * 12);
    if (p.z < 0.01) p.set(mouse.x, mouse.y, p.z); // coming in: from where it enters, not across the page
    p.x += (mouse.x - p.x) * kp;
    p.y += (mouse.y - p.y) * kp;
    p.z += (mouse.on - p.z) * kp;
    stand(i, u.oA.value, u.rA.value, time);
    stand(i + 1, u.oB.value, u.rB.value, time);
    // The pocket goes with the figure across the screen, and fills while the points are in flight
    const held = Math.abs(2 * u.t.value - 1), o2 = u.t.value < 0.5 ? u.oA.value : u.oB.value, whole = acts[u.t.value < 0.5 ? i : i + 1].side ? held : 0;
    film.spot.value.set(o2.x / vw, 1 - o2.y / vh, (o2.z * 1.15) / vw, (o2.z * 1.15) / vh);
    film.pocket.value.set(cur.room.pocket * whole, (next?.room.pocket ?? 0) * whole);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);

    /* The words: each panel goes up with the scroll, turning as a tile of the drum does only as it nears the edge; a wipe
       cuts them with the picture. The last room's words go up with the page, as what follows it is plain scroll */
    const line = `${(film.cross.value * 100).toFixed(2)}%`, gone = Math.max(0, scrollY - (total - 1) * step);
    shots.forEach((s) => {
      const frame = s.el.firstElementChild as HTMLElement, here = s === cur || s === next;
      frame.style.visibility = here ? "" : "hidden";
      frame.style.clipPath = wipe && s === cur ? `inset(0 0 ${line} 0)` : wipe && s === next ? `inset(calc(100% - ${line}) 0 0 0)` : "";
      if (s === roof) frame.style.transform = gone ? `translateY(${-gone}px)` : "";
      s.panels.forEach((el, n) => {
        const way = s.first + n - now.pos + (s.first + n ? 0 : coming), d = s === roof ? Math.max(0, way) : way, far = Math.abs(d), lean = d * far, on = here && far < 0.98;
        el.style.visibility = on ? "" : "hidden";
        if (!on) return;
        const ground = s === next && !wipe ? smooth(0.5, 0.95, now.c) : 1; // through a window the words wait for their own room behind them
        el.style.opacity = String(ground * (1 - (still ? smooth(0.1, 0.45, far) : (phone && way < 0 ? smooth(0.12, 0.42, far) : smooth(0.35, 0.8, far))))); // reduced motion: one is gone before the next comes
        el.style.transform = still || !far ? "" : `translate3d(0,${(d * 0.95 * vh).toFixed(1)}px,${(-far * far * 260).toFixed(1)}px) rotateY(${(lean * 40).toFixed(2)}deg) rotateZ(${(-lean * 13).toFixed(2)}deg)`;
      });
    });
    bar.style.setProperty("--p", (scrollY / Math.max(1, root.scrollHeight - vh)).toFixed(4));
    root.style.setProperty("--shade", smooth(total - 0.9, total - 0.5, now.pos).toFixed(3));

    // The cities' names ride on the globe, once it is whole
    const g = total, shown = Math.max(0, 1 - Math.abs(v - g) * 5), o = i === g ? u.oA.value : u.oB.value, r = i === g ? u.rA.value : u.rB.value;
    places.forEach((el, n) => {
      el.style.opacity = String(shown);
      if (!shown) return;
      const [x, y, z] = cities[n], c = Math.cos(r.x), s = Math.sin(r.x), qx = x * c + z * s, qz = z * c - x * s;
      const d = Math.cos(r.y), e = Math.sin(r.y), depth = o.z / (1 - (y * e + qz * d) * 0.14);
      el.style.transform = `translate(${o.x + qx * depth}px, ${o.y - (y * d - qz * e) * depth}px)`;
    });
  }
  let last = 0, restedAt = -1;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    lenis?.raf(now);
    const ms = now - last, began = performance.now();
    last = now;
    // Once the opening is over, and while the page stands still (a phone: in a scroll too, if it is too slow for it)
    const moving = scrollY !== restedAt;
    if ((!moving || phone) && came > 4) {
      const r = governor.frame(ms, late.take(), moving);
      if (r !== ratio) {
        renderer.setPixelRatio((u.ratio.value = ratio = r));
        for (const rt of targets) rt.setSize(Math.round(vw * r), Math.round(vh * r));
      }
    } else governor.reset();
    restedAt = scrollY;
    draw(Math.min(0.05, ms / 1000));
    if (ms > 25) late.time(began);
  };

  size();
  root.classList.add("rolling"); // the header comes up with it
  addEventListener("resize", size);
  // Every room's shaders are made before the scroll can reach it
  for (const [s, c] of [[archive.scene, archive.camera], [works.scene, works.camera], [site.scene, site.camera], [desks.scene, desks.camera]] as [THREE.Scene, THREE.Camera][]) renderer.compileAsync(s, c).catch(() => {});
  if (still) addEventListener("scroll", () => draw(0), { passive: true });
  else {
    addEventListener("pointermove", (e) => Object.assign(mouse, { x: e.clientX, y: e.clientY, on: 1 }));
    root.addEventListener("pointerleave", () => (mouse.on = 0));
    requestAnimationFrame(loop);
  }
  return { draw, where, at: () => v, shots, renderer, lenis, stops: () => Array.from({ length: total }, (_, i) => i * step) };
}
