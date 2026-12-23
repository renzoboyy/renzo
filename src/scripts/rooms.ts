import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Each project's room, built from code and dressed in photo-scanned materials (Poly Haven, CC0, in public/textures at
// 512 px: colour, bump and roughness), behind its demo: the demo hangs at z 0, the floor is at y -2.1, and the room
// goes back into its own fog. The film finish greys everything.
//   bantay:   a bank vault, tall walls of deposit boxes either side of a round steel doorway, a sealed door at the far end
//   revora:   a dark server room, racks down both sides of an aisle, their status lights blinking
//   barangay: a damp night street, brick and concrete fronts with a few lit windows, one street light at the side
//   verifai:  library stacks at night, an aisle between tall shelves of books under a few low lamps
// A room's textures load quietly once the page has opened, or at the latest when its tile is nearly in front.

export const roomTime = { value: 0 }; // seconds, set by the scene each frame
// What a write-up's walk does to a room's small lights: a wave at depth `at` (world z; far off means none) lights them as
// it passes, and `all` holds every one lit (toward 1) or out (toward -1). The film leaves both at rest.
export const signal = { at: { value: 1e3 }, all: { value: 0 } };
const FLOOR = -2.1;
const rng = (seed: number) => () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0), ((seed >>> 0) % 1000003) / 1000003);

/* ── Materials ── */

// Loaded pictures, already decoded, wait here to be sent to the GPU one a frame (uploadOne). A texture gets its picture
// only then, so a room drawn meanwhile never sends them all at once.
const pending: [THREE.Texture, ImageBitmap | HTMLImageElement][] = [];
export const uploadOne = (r: THREE.WebGLRenderer) => {
  const next = pending.shift();
  if (!next) return false;
  const [t, img] = next;
  t.image = img;
  t.flipY = img instanceof HTMLImageElement; // a bitmap was turned over as it was decoded
  t.needsUpdate = true;
  r.initTexture(t);
  return true;
};
// Decoded off the main thread; a plain image where the browser cannot
async function decoded(src: string) {
  try {
    const file = await (await fetch(src, { priority: "low" })).blob();
    return await createImageBitmap(file, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  } catch {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  }
}
// One texture per file, shared by every room; it stays empty until a room that uses it wakes
type Start = () => Promise<unknown>;
const cache = new Map<string, { tex: THREE.Texture; start: Start }>();
function tex(file: string) {
  let c = cache.get(file);
  if (!c) {
    const t = new THREE.Texture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    let started: Promise<unknown> | null = null;
    c = { tex: t, start: () => (started ??= decoded(`/textures/${file}.jpg`).then((img) => pending.push([t, img]), () => {})) };
    cache.set(file, c);
  }
  return c;
}
// A photo material: colour, bump and roughness from one Poly Haven set. `use` collects what the room must load.
function photo(id: string, use: Start[], o: { rough?: number; metal?: number; bump?: number; tint?: number } = {}) {
  const [d, n, r] = ["diff", "nor", "rough"].map((k) => tex(`${id}_${k}`));
  use.push(d.start, n.start, r.start);
  return new THREE.MeshStandardMaterial({
    map: d.tex, normalMap: n.tex, roughnessMap: r.tex, vertexColors: true,
    color: new THREE.Color().setScalar(o.tint ?? 1), roughness: o.rough ?? 1, metalness: o.metal ?? 0,
    normalScale: new THREE.Vector2(o.bump ?? 1, o.bump ?? 1),
  });
}

/* ── Geometry ── */

// One grey painted over a geometry (vertex colour), so parts of one merged mesh can differ in tone
function tone(g: THREE.BufferGeometry, v: number) {
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(v), 3));
  return g;
}
// Texture coordinates in metres, projected from whichever axis a face looks along, so a material keeps one scale on
// every size of box (`tile`: metres per repeat of the texture)
function worldUV(g: THREE.BufferGeometry, tile: number) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, u / tile, v / tile);
  }
  return g;
}
// A box with softly rounded edges, its centre at (x, y, z)
const rbox = (w: number, h: number, d: number, x: number, y: number, z: number, shade: number, tile = 1, r = 0.02) =>
  tone(worldUV(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).translate(x, y, z), tile), shade);
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, shade: number, tile = 1) =>
  tone(worldUV(new THREE.CylinderGeometry(r0, r1, h, 12).translate(x, y, z), tile), shade);
// A flat rectangle lying on the floor, or standing as a wall facing +z
const slab = (w: number, d: number, x: number, y: number, z: number, shade: number, tile: number, wall = false) => {
  const g = new THREE.PlaneGeometry(w, d);
  if (!wall) g.rotateX(-Math.PI / 2);
  return tone(worldUV(g.translate(x, y, z), tile), shade);
};
function mesh(parts: THREE.BufferGeometry[], m: THREE.Material, cast = true) {
  // Rounded boxes come unindexed, cylinders and planes indexed; a merge needs them all one way
  const g = mergeGeometries(parts.some((p) => !p.index) ? parts.map((p) => (p.index ? p.toNonIndexed() : p)) : parts)!;
  parts.forEach((p) => p.dispose());
  const out = new THREE.Mesh(g, m);
  out.castShadow = cast;
  out.receiveShadow = true;
  return out;
}

// A canvas painted by `paint`, as a texture
function canvasTex(w: number, h: number, paint: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Points of light, always facing the camera: a hard core or a soft halo, steady or blinking, fading in the room's fog
// dark: lights nearer the camera than this world z are out (the ending's power-down sweeps it down the aisle)
export function lights(at: THREE.Vector3[], o: { size: number; soft?: boolean; strength?: number; blink?: number; fog: number; dark?: { value: number } }) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const out = new THREE.InstancedMesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { uTime: roomTime, uSize: { value: o.size }, uDens: { value: o.fog }, uStrength: { value: o.strength ?? 1 }, uBlink: { value: o.blink ?? 0 }, uAt: signal.at, uAll: signal.all, uDark: o.dark ?? { value: 1e3 } },
      vertexShader: `attribute float seed; uniform float uTime, uSize, uDens, uStrength, uBlink, uAt, uAll, uDark; varying vec2 vP; varying float vI;
        float h(float n){ return fract(sin(n*127.1+31.7)*43758.5453); }
        void main(){
          float a=h(seed*1.37), b=h(seed*2.11+5.), c=h(seed*.73+9.);
          float ph=fract(uTime*(.4+4.*a*a)+b*10.), duty=.2+.7*c;
          float on=smoothstep(0.,.06,ph)*(1.-smoothstep(duty,duty+.06,ph));
          on=mix(1.,mix(on,1.,step(.85,h(seed*5.1))*.85),uBlink);
          vec4 w=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.), mv=viewMatrix*w;
          float near=(w.z-uAt)/.7, wave=exp(-near*near);
          on=mix(on,1.,max(wave,max(uAll,0.)))*(1.+5.*wave+1.5*max(uAll,0.))*(1.+min(uAll,0.))*step(w.z,uDark);
          vI=on*(.6+.4*c)*uStrength*exp(-pow(uDens*(-mv.z),2.));
          mv.xy+=position.xy*uSize;
          gl_Position=projectionMatrix*mv;
          vP=position.xy*2.;
        }`,
      fragmentShader: `varying vec2 vP; varying float vI;
        void main(){
          ${o.soft ? "float d=length(vP); float k=exp(-d*d*4.)*.5;" : "float k=1.-smoothstep(.5,1.,max(abs(vP.x),abs(vP.y)));"}
          gl_FragColor=vec4(vec3(1.),k*vI);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    at.length,
  );
  const m = new THREE.Matrix4(), seed = new Float32Array(at.length);
  at.forEach((p, i) => {
    out.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z));
    seed[i] = i * 1.618 + 3;
  });
  geo.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 1));
  out.frustumCulled = false;
  out.renderOrder = 2;
  return out;
}

// The demo's own glow on whatever is near it
const demoGlow = (strength: number) => {
  const l = new THREE.PointLight(0xffffff, strength, 10, 1.4);
  l.position.set(0, 0.2, 0.6);
  l.name = "glow";
  return l;
};
// A light that throws soft shadows straight down onto the floor
function downlight(x: number, y: number, z: number, strength: number, angle: number, reach: number, map = 1024): [THREE.SpotLight, THREE.Object3D] {
  const s = new THREE.SpotLight(0xffffff, strength, reach, angle, 0.6, 1.6);
  s.position.set(x, y, z);
  s.target.position.set(x, FLOOR, z);
  s.castShadow = true;
  s.shadow.mapSize.set(map, map);
  s.shadow.bias = -0.0004;
  s.shadow.radius = 6;
  s.shadow.blurSamples = 12;
  return [s, s.target];
}

// `follow`: in a write-up's walk, moves the room's few lights along with the camera at depth `cam`; `k` goes 0 to 1 as it
// comes through the door, so nothing the film does not have shows before then
type Theme = { parts: THREE.Object3D[]; fog: number; use: Start[]; follow?: (cam: number, k: number) => void; lift?: number };
const ease = (a: number, b: number, v: number) => ((v = Math.min(1, Math.max(0, (v - a) / (b - a)))), v * v * (3 - 2 * v));
// Which of a row of lamps (`z0` the first, one every `gap` back) light number `n` of `of` serves, so the lamps around the
// camera are lit by as few lights as it takes: one leaves a lamp well behind for the next unlit one ahead
const lampFor = (n: number, of: number, z0: number, gap: number, cam: number) => {
  const first = Math.max(0, Math.ceil((z0 - cam - 2.5) / gap));
  return first + ((((n - first) % of) + of) % of);
};

/* ── Revora: a contained cold aisle, tight and low, on a raised floor of perforated tiles. Not the ending's tower of
   racks (a tall open shaft): a closed corridor the visitor walks down ── */

// The face of a rack: a column of servers, each a different make: drive bays, vents, slots, a handle, a label
function serverFace(U: number) {
  const W = 256, H = 1024, unit = H / U;
  const paint = (x: CanvasRenderingContext2D, bump: boolean) => {
    const r = rng(4); // the same servers on both passes
    x.fillStyle = bump ? "#000" : "#151515";
    x.fillRect(0, 0, W, H);
    for (let k = 0; k < U; k++) {
      const y = k * unit, kind = Math.floor(r() * 3), g = 40 + r() * 20, label = r() < 0.6;
      x.fillStyle = bump ? "#9a9a9a" : `rgb(${g},${g},${g})`;
      x.fillRect(8, y + 4, W - 16, unit - 8);
      x.fillStyle = bump ? "#303030" : "#0c0c0c";
      if (kind === 0) for (let b = 0; b < 7; b++) x.fillRect(16 + b * 28, y + 12, 22, unit - 24); // drive bays
      if (kind === 1) for (let vx = 20; vx < W - 60; vx += 7) for (let vy = y + 12; vy < y + unit - 12; vy += 7) x.fillRect(vx, vy, 4, 4); // vents
      if (kind === 2) for (let s = 0; s < 3; s++) x.fillRect(20, y + 14 + s * ((unit - 28) / 3), W - 100, (unit - 28) / 3 - 4); // slots
      x.fillStyle = bump ? "#fff" : "#6a6a6a";
      x.fillRect(W - 40, y + 10, 10, unit - 20); // handle
      if (label && !bump) {
        x.fillStyle = "#bdbdbd";
        x.fillRect(W - 80, y + 12, 26, 8);
      }
    }
  };
  return { map: canvasTex(W, H, (x) => paint(x, false)), bump: canvasTex(W, H, (x) => paint(x, true)) };
}

// `walk`: the film sees only the near racks, a write-up's walk needs the whole aisle
function serverRoom(walk = false, dark?: { value: number }): Theme {
  const per = walk ? 60 : 28;
  // X: the rows close in on the aisle, though never onto the demo, which hangs 1.25 either side of the middle
  const FOG = 0.07, X = 2.0, DEPTH = 1.0, W = 0.62, HT = 2.5, U = 12, front = DEPTH / 2, use: Start[] = [];
  const steel = photo("metal_plate_02", use, { rough: 0.8, metal: 0.45, tint: 0.35 });
  // One rack, facing +x: a body with rounded edges, its servers painted on a face just proud of it
  const body = rbox(DEPTH, HT, W, 0, HT / 2, 0, 1, 0.8, 0.03);
  const face = serverFace(U);
  const faceGeo = new THREE.PlaneGeometry(W * 0.9, HT - 0.16).rotateY(Math.PI / 2).translate(front + 0.006, HT / 2, 0);
  const faceMat = new THREE.MeshStandardMaterial({ map: face.map, bumpMap: face.bump, bumpScale: 2.5, roughness: 0.55, metalness: 0.4 });
  const rows = [{ x: -X, turn: 0 }, { x: X, turn: Math.PI }];
  const racks = new THREE.InstancedMesh(body, steel, per * 2), faces = new THREE.InstancedMesh(faceGeo, faceMat, per * 2), dots: THREE.Vector3[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), r = rng(7);
  rows.forEach((row, side) => {
    q.setFromAxisAngle(up, row.turn);
    for (let i = 0; i < per; i++) {
      const z = 0.4 - i * (W + 0.03);
      m.compose(p.set(row.x, FLOOR, z), q, one);
      racks.setMatrixAt(side * per + i, m);
      faces.setMatrixAt(side * per + i, m);
      for (let k = 0; k < U; k++)
        for (const lz of [W * 0.33, W * 0.38]) if (r() < 0.7) dots.push(new THREE.Vector3(front + 0.04, 0.08 + (k + 0.5) * ((HT - 0.16) / U), lz - 0.04).applyQuaternion(q).add(p));
    }
  });
  racks.castShadow = racks.receiveShadow = faces.receiveShadow = true;
  // A raised floor of 0.6 m perforated tiles that catches the strip and the status lights, a low concrete ceiling just
  // over the racks and an end wall, cable trays over each row, one cold strip down the aisle
  const LEN = 40, ceilY = FLOOR + HT + 0.4;
  const grid = (bump: boolean) =>
    canvasTex(256, 256, (x) => {
      x.fillStyle = bump ? "#bbb" : "#2c2c2c";
      x.fillRect(0, 0, 256, 256);
      x.fillStyle = bump ? "#000" : "#0a0a0a";
      x.fillRect(0, 0, 256, 4); // the seams between tiles
      x.fillRect(0, 0, 4, 256);
      for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) x.fillRect(36 + i * 13.5, 36 + j * 13.5, 6, 6); // the perforations
    });
  const floorMat = new THREE.MeshStandardMaterial({ map: grid(false), bumpMap: grid(true), bumpScale: 1.5, roughness: 0.4, metalness: 0.35, vertexColors: true });
  const floor = mesh([slab(2 * X + 2, LEN, 0, FLOOR, -LEN / 2 + 2, 1, 0.6)], floorMat, false);
  const concrete = photo("concrete_floor_worn_001", use, { tint: 0.25 });
  const ceiling = mesh([tone(worldUV(new THREE.PlaneGeometry(2 * X + 2, LEN).rotateX(Math.PI / 2).translate(0, ceilY, -LEN / 2 + 2), 3), 1), slab(2 * X + 2, ceilY - FLOOR, 0, (ceilY + FLOOR) / 2, -LEN + 2, 1, 3, true)], concrete, false);
  const trays = mesh([-X + 0.1, X - 0.1].flatMap((x) => [rbox(0.6, 0.05, LEN, x, ceilY - 0.2, -LEN / 2 + 2, 0.8), rbox(0.04, 0.14, LEN, x - 0.3, ceilY - 0.15, -LEN / 2 + 2, 0.8), rbox(0.04, 0.14, LEN, x + 0.3, ceilY - 0.15, -LEN / 2 + 2, 0.8)]), steel);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, LEN), new THREE.MeshBasicMaterial({ color: 0x9a9a9a }));
  strip.position.set(0, ceilY - 0.02, -LEN / 2 + 2);
  strip.name = "strip";
  const far = new THREE.PointLight(0xffffff, 8, 18, 1.6);
  far.position.set(0, ceilY - 0.3, -9);
  far.name = "far";
  return {
    fog: FOG, use,
    lift: walk ? 0 : 0.65, // the room raised so the demo hangs halfway between floor (2.1 below) and ceiling (0.8 above)
    // The ending's aisle (dark given) has no demo hanging in it, so no demo glow
    parts: [racks, faces, floor, ceiling, trays, strip, lights(dots, { size: 0.03, blink: 1, strength: 1.4, fog: FOG, dark }), lights(dots, { size: 0.3, soft: true, blink: 1, strength: 0.45, fog: FOG, dark }), ...(dark ? [] : [demoGlow(8)]), far, new THREE.AmbientLight(0xffffff, 0.05)],
  };
}

/* ── BMS: a damp night street with one street light at the side ── */
function street(walk = false): Theme {
  const FOG = 0.03, ROAD = 3.2, WALK = 1.7, LEN = 90, mid = -LEN / 2 + 3, edge = ROAD + WALK, r = rng(21), use: Start[] = [];
  const asphalt = photo("asphalt_02", use, { rough: 0.62, tint: 0.55, bump: 1.4 }); // damp, so the lamp shines on it
  const pavers = photo("concrete_pavers_02", use, { tint: 0.6 });
  const brick = photo("dark_brick_wall", use, { tint: 0.75, bump: 1.3 });
  const render = photo("concrete_wall_008", use, { tint: 0.6 });
  const steel = photo("metal_plate_02", use, { rough: 0.7, metal: 0.5, tint: 0.4 });
  const road = mesh([slab(2 * ROAD, LEN, 0, FLOOR, mid, 1, 4)], asphalt, false);
  const walks: THREE.BufferGeometry[] = [], kerbs: THREE.BufferGeometry[] = [], paint: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    walks.push(rbox(WALK, 0.14, LEN, s * (ROAD + WALK / 2), FLOOR + 0.07, mid, 1, 2, 0.01));
    kerbs.push(rbox(0.14, 0.17, LEN, s * (ROAD + 0.07), FLOOR + 0.085, mid, 0.9, 1, 0.03));
  }
  for (let z = 1; z > -85; z -= 3) paint.push(slab(0.12, 1.4, 0, FLOOR + 0.004, z, 1, 1));
  // Buildings down both sides, brick or rendered concrete, each with a cornice, a shopfront band and sills under its windows
  const bricks: THREE.BufferGeometry[] = [], renders: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], lit: THREE.Vector3[] = [];
  for (const s of [-1, 1]) {
    let z = 2;
    while (z > -85) {
      const w = 2.4 + r() * 4.2, h = 3.5 + r() * 12, d = 4 + r() * 3, gap = r() < 0.25 ? 0.8 + r() * 1.2 : 0.02;
      const cz = z - w / 2, x = s * (edge + d / 2), isBrick = r() < 0.55;
      (isBrick ? bricks : renders).push(rbox(d, h, w, x, FLOOR + h / 2, cz, 0.85 + r() * 0.3, isBrick ? 2.2 : 3, 0.04));
      renders.push(rbox(d + 0.25, 0.28, w + 0.12, x, FLOOR + h, cz, 0.8, 3, 0.04), rbox(0.12, 0.4, w * 0.92, s * edge - s * 0.03, FLOOR + 2.6, cz, 0.9, 3, 0.03));
      for (let fy = FLOOR + 3.6; fy < FLOOR + h - 0.7; fy += 1.25)
        for (let fz = cz - w / 2 + 0.6; fz < cz + w / 2 - 0.4; fz += 0.95) {
          glass.push(rbox(0.06, 0.72, 0.52, s * edge - s * 0.01, fy, fz, 1, 1, 0.01));
          renders.push(rbox(0.1, 0.06, 0.62, s * edge - s * 0.04, fy - 0.4, fz, 0.9, 3, 0.01));
          if (r() < 0.17) lit.push(new THREE.Vector3(s * edge - s * 0.05, fy, fz));
        }
      z -= w + gap;
    }
  }
  // A lit window: a curtain lit from behind, brighter at its middle, its folds darker
  const curtain = canvasTex(64, 96, (x) => {
    const g = x.createRadialGradient(32, 48, 4, 32, 48, 60);
    g.addColorStop(0, "#fff");
    g.addColorStop(1, "#555");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 96);
    x.fillStyle = "rgba(0,0,0,.25)";
    for (let i = 0; i < 64; i += 6) x.fillRect(i, 0, 2, 96);
  });
  const panes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.7), new THREE.MeshBasicMaterial({ map: curtain, fog: true }), lit.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  lit.forEach((p, i) => {
    q.setFromAxisAngle(up, p.x < 0 ? Math.PI / 2 : -Math.PI / 2);
    panes.setMatrixAt(i, m.compose(p, q, one));
    panes.setColorAt(i, c.setScalar(0.3 + r() * 0.5));
  });
  // Wires slung across the street between the fronts
  const wires: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const z = -2 - k * 6 - r() * 3, y = FLOOR + 5 + r() * 2.5, pts: THREE.Vector3[] = [];
    for (let t = 0; t <= 16; t++) pts.push(new THREE.Vector3(-edge + (t / 16) * 2 * edge, y - Math.sin((t / 16) * Math.PI) * 0.6, z));
    wires.push(tone(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 5), 0.15));
  }
  // The street light: a pole on the left walk, its arm out over the road, a pool of light and hard shadows under it
  const LX = -(ROAD + 0.5), LZ = -2.4, top = FLOOR + 5.2, headX = LX + 1.5;
  const lamp = mesh([cyl(0.06, 0.09, top - FLOOR, LX, (top + FLOOR) / 2, LZ, 1), cyl(0.12, 0.14, 0.5, LX, FLOOR + 0.25, LZ, 1), rbox(1.6, 0.07, 0.07, LX + 0.75, top, LZ, 1, 1, 0.03), rbox(0.5, 0.12, 0.26, headX, top - 0.04, LZ, 1, 1, 0.04)], steel);
  const bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  bulb.position.set(headX, top - 0.11, LZ);
  const [spot, target] = downlight(headX, top - 0.15, LZ, 110, 0.65, 15, 2048);
  const H = top - FLOOR;
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(2.6, H, 32, 1, true).translate(0, -H / 2, 0),
    new THREE.ShaderMaterial({
      vertexShader: "varying float vY; varying vec3 vN, vV; void main(){ vY=position.y; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }",
      fragmentShader: `varying float vY; varying vec3 vN, vV; void main(){ float t=clamp(1.+vY/${H.toFixed(2)},0.,1.); float rim=pow(abs(dot(vN,vV)),1.5); gl_FragColor=vec4(vec3(1.),.08*t*t*rim); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }),
  );
  cone.position.set(headX, top - 0.12, LZ);
  // A walk goes past it and on down the street, so there are more of them, lit in turn by two lights
  const GAP = 8, more: THREE.Object3D[] = [], halos = [new THREE.Vector3(headX, top - 0.16, LZ)], pools: THREE.SpotLight[] = [];
  if (walk) {
    for (let k = 1; k < 5; k++) {
      for (const o of [lamp, bulb, cone]) {
        const c = o.clone();
        c.position.z -= k * GAP;
        more.push(c);
      }
      halos.push(new THREE.Vector3(headX, top - 0.16, LZ - k * GAP));
    }
    for (let k = 0; k < 2; k++) {
      const [s, to] = downlight(headX, top - 0.15, LZ - GAP, 0, 0.65, 15);
      s.castShadow = false;
      pools.push(s);
      more.push(s, to);
    }
  }
  const follow = (cam: number, k: number) =>
    pools.forEach((s, n) => {
      const z = LZ - GAP - lampFor(n, 2, LZ - GAP, GAP, cam) * GAP;
      s.position.z = s.target.position.z = z;
      s.intensity = 110 * k * ease(17, 11, cam - z);
    });
  const glowSky = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 60),
    new THREE.ShaderMaterial({ vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 vUv; void main(){ float g=exp(-vUv.y*6.)*.16; gl_FragColor=vec4(vec3(g),1.); }", depthWrite: false }),
  );
  glowSky.position.set(0, FLOOR + 28, -95);
  glowSky.renderOrder = -1;
  const shopLight = new THREE.PointLight(0xffffff, 4, 7, 1.6); // a shop still lit further down, on the right
  shopLight.position.set(edge - 0.6, FLOOR + 1.6, -11);
  return {
    fog: FOG, use, follow,
    parts: [
      ...more, glowSky, road, mesh(walks, pavers), mesh(kerbs, render), mesh(paint, new THREE.MeshStandardMaterial({ color: 0x9a9a9a, vertexColors: true, roughness: 0.8 }), false),
      mesh(bricks, brick), mesh(renders, render), mesh(glass, new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.15, metalness: 0.6, vertexColors: true })), panes,
      mesh(wires, new THREE.MeshStandardMaterial({ color: 0x222222, vertexColors: true, roughness: 0.6 }), false),
      lamp, bulb, spot, target, cone, lights(halos, { size: 1.6, soft: true, strength: 1.2, fog: FOG }),
      shopLight, demoGlow(6), new THREE.HemisphereLight(0xffffff, 0x000000, 0.2),
    ],
  };
}

/* ── VerifAI: library stacks at night ── */

// A book's spine: cloth with two bands near each end and a pale label with its title lines, and its bump
function spine() {
  const paint = (x: CanvasRenderingContext2D, bump: boolean) => {
    x.fillStyle = bump ? "#000" : "#bdbdbd";
    x.fillRect(0, 0, 64, 256);
    x.fillStyle = bump ? "#fff" : "#8a8a8a";
    for (const y of [18, 30, 222, 234]) x.fillRect(0, y, 64, 5);
    x.fillStyle = bump ? "#555" : "#ececec";
    x.fillRect(12, 70, 40, 44);
    if (!bump) {
      x.fillStyle = "#777";
      for (let i = 0; i < 4; i++) x.fillRect(18, 78 + i * 9, 28 - i * 4, 3);
    }
  };
  return { map: canvasTex(64, 256, (x) => paint(x, false)), bump: canvasTex(64, 256, (x) => paint(x, true)) };
}

function library(walk = false): Theme {
  const FOG = 0.06, X = 2.3, DEPTH = 0.42, HT = 3.6, SHELVES = 7, BAY = 1.1, SEEN = 14, BAYS = walk ? 25 : SEEN, LEN = BAYS * BAY, near = rng(33), r = near, use: Start[] = [];
  const wood = photo("dark_wood", use, { tint: 0.7, rough: 0.9 });
  const frame: THREE.BufferGeometry[] = [], booksAt: { p: THREE.Vector3; s: THREE.Vector3; lean: number }[] = [];
  const beyond: typeof booksAt = [], r2 = rng(57); // the walk's further bays, set apart so the near ones are the film's own books
  const gap = (HT - 0.25) / SHELVES;
  for (const s of [-1, 1]) {
    const x = s * (X + DEPTH / 2);
    frame.push(rbox(0.03, HT, LEN, s * (X + DEPTH), FLOOR + HT / 2, -LEN / 2 + 0.4, 0.6, 1.2, 0.01)); // back board
    frame.push(rbox(DEPTH + 0.04, 0.08, LEN, x, FLOOR + HT, -LEN / 2 + 0.4, 1, 1.2, 0.03)); // crown
    for (let b = 0; b <= BAYS; b++) frame.push(rbox(DEPTH, HT, 0.04, x, FLOOR + HT / 2, 0.4 - b * BAY, 1, 1.2, 0.015)); // uprights
    for (let k = 0; k <= SHELVES; k++) {
      const y = FLOOR + 0.12 + k * gap;
      frame.push(rbox(DEPTH, 0.035, LEN, x, y, -LEN / 2 + 0.4, 1, 1.2, 0.01));
      if (k === SHELVES) continue;
      // Books along each bay of the shelf, spines to the aisle, now and then a gap or one leaning over
      for (let b = 0; b < BAYS; b++) {
        let z = 0.4 - b * BAY - 0.03;
        const end = z - BAY + 0.06, r = b < SEEN ? near : r2;
        while (z > end) {
          const w = 0.022 + r() * 0.04, h = Math.min(gap - 0.06, 0.18 + r() * 0.16), d = 0.16 + r() * 0.1;
          if (r() < 0.04) {
            z -= 0.08 + r() * 0.12;
            continue;
          }
          if (z - w < end) break;
          const lean = r() < 0.03 ? 0.25 : 0;
          // A leaning book stands a centimetre proud, or its spine would lie in the same plane as its neighbours' and flicker
          (b < SEEN ? booksAt : beyond).push({ p: new THREE.Vector3(s * (X + d / 2 + (lean ? 0.01 : 0.02)), y + 0.02 + h / 2, z - w / 2), s: new THREE.Vector3(d, h, w), lean });
          z -= w + 0.002;
        }
      }
    }
  }
  booksAt.push(...beyond);
  const sp = spine();
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: sp.map, bumpMap: sp.bump, bumpScale: 1.5, roughness: 0.85 }), booksAt.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  booksAt.forEach((b, i) => {
    books.setMatrixAt(i, m.compose(b.p, q.setFromEuler(e.set(b.lean, 0, 0)), b.s));
    books.setColorAt(i, c.setScalar(0.12 + r() * r() * 0.55));
  });
  books.castShadow = books.receiveShadow = true;
  // Floor of dark planks, a plaster ceiling and end wall, a tall window at the end with the night outside
  const ceilY = FLOOR + HT + 0.7, endZ = -LEN - 0.6, wide = 2 * (X + DEPTH) + 2;
  const floor = mesh([slab(wide, LEN + 4, 0, FLOOR, -LEN / 2 + 1, 1, 2.2)], photo("dark_wooden_planks", use, { tint: 0.75, rough: 0.55, bump: 0.8 }), false);
  const shell = mesh([
    tone(worldUV(new THREE.PlaneGeometry(wide, LEN + 4).rotateX(Math.PI / 2).translate(0, ceilY, -LEN / 2 + 1), 3), 1),
    slab(wide, ceilY - FLOOR, 0, (ceilY + FLOOR) / 2, endZ, 1, 3, true),
  ], photo("grey_plaster", use, { tint: 0.45 }), false);
  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 2.8),
    new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "varying vec2 vUv; void main(){ vec2 g=abs(fract(vUv*vec2(3.,4.))-.5); float bar=step(.46,max(g.x,g.y)); float sky=.22+.25*vUv.y; gl_FragColor=vec4(vec3(mix(sky,.02,bar)),1.); }",
    }),
  );
  win.position.set(0, FLOOR + 2.2, endZ + 0.02);
  const moon = new THREE.SpotLight(0xffffff, 14, 14, 0.5, 0.8, 1.4); // the window's light down the end of the aisle
  moon.position.set(0, FLOOR + 3, endZ + 0.2);
  moon.target.position.set(0, FLOOR, endZ + 6);
  // Low lamps hanging over the aisle: a cord and a shade over a bulb; the nearest throws shadows
  const lampParts: THREE.BufferGeometry[] = [], lamps: THREE.Object3D[] = [], bulbs: THREE.Vector3[] = [];
  const pools: THREE.PointLight[] = [];
  for (let k = 0; k < (walk ? 8 : 4); k++) {
    const z = -1.2 - k * 3.6, y = FLOOR + HT - 0.4;
    lampParts.push(cyl(0.006, 0.006, ceilY - y, 0, (ceilY + y) / 2, z, 0.3), tone(worldUV(new THREE.CylinderGeometry(0.07, 0.24, 0.2, 20, 1, true).translate(0, y, z), 1), 0.5));
    bulbs.push(new THREE.Vector3(0, y - 0.08, z));
    if (k === 0) lamps.push(...downlight(0, y - 0.05, z, 26, 1.0, 9));
    else if (k < 4) {
      const l = new THREE.PointLight(0xffffff, 5, 6, 1.6);
      l.position.set(0, y - 0.1, z);
      pools.push(l);
    }
  }
  lamps.push(...pools);
  // In a walk those three lights serve the whole row
  const follow = (cam: number, k: number) =>
    pools.forEach((l, n) => {
      l.position.z = -4.8 - lampFor(n, 3, -4.8, 3.6, cam) * 3.6;
      l.intensity = 5 * (1 - k + k * ease(10, 6.5, cam - l.position.z));
    });
  const shades = mesh(lampParts, new THREE.MeshStandardMaterial({ color: 0x777777, vertexColors: true, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }), false);
  return {
    fog: FOG, use, follow,
    parts: [
      floor, shell, mesh(frame, wood), books, win, moon, moon.target, shades, ...lamps,
      lights(bulbs, { size: 0.5, soft: true, strength: 0.9, fog: FOG }), demoGlow(5), new THREE.HemisphereLight(0xffffff, 0x101010, 0.18),
    ],
  };
}

/* ── Bantay: a bank vault, taller and wider than Revora's aisle: walls of deposit boxes, the demo hanging before a round
   steel doorway, and at the end of the passage behind it a sealed door ── */

// The fronts of a block of deposit boxes, each with its number, two keyholes and a hinge
function boxFronts(cols: number, rows: number) {
  const W = 128, H = 80;
  const paint = (x: CanvasRenderingContext2D, bump: boolean) => {
    const r = rng(12);
    x.textAlign = "center";
    x.font = "600 17px sans-serif";
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const X = i * W, Y = j * H, g = 120 + r() * 50;
        x.fillStyle = bump ? "#888" : `rgb(${g},${g},${g})`;
        x.fillRect(X, Y, W, H);
        x.strokeStyle = bump ? "#444" : "#4a4a4a";
        x.lineWidth = 2;
        x.strokeRect(X + 9, Y + 9, W - 18, H - 18);
        x.fillStyle = bump ? "#ccc" : "#d8d8d8";
        x.fillRect(X + 40, Y + 16, 48, 21); // the number's plate
        for (const k of [46, 82]) {
          x.fillStyle = bump ? "#fff" : "#e2e2e2";
          x.beginPath();
          x.arc(X + k, Y + 54, 9, 0, 7);
          x.fill();
          x.fillStyle = "#000";
          x.fillRect(X + k - 1.5, Y + 48, 3, 12); // the keyhole
        }
        x.fillStyle = bump ? "#eee" : "#3a3a3a";
        x.fillRect(X + 3, Y + 20, 5, H - 40);
        if (!bump) {
          x.fillStyle = "#1a1a1a";
          x.fillText(String(101 + j * cols + i), X + 64, Y + 33);
        }
      }
  };
  return { map: canvasTex(cols * W, rows * H, (x) => paint(x, false)), bump: canvasTex(cols * W, rows * H, (x) => paint(x, true)) };
}

function vault(): Theme {
  const FOG = 0.045, X = 3.1, BW = 0.44, BH = 0.275, COLS = 8, ROWS = 20, BACK = 4, use: Start[] = [];
  const LEN = BACK * COLS * BW, Z0 = 0.9, HT = ROWS * BH, ceilY = FLOOR + HT, end = Z0 - LEN;
  const RING = -1.7, R = 2.25, midY = FLOOR + R + 0.05; // the doorway: how far back, its opening, its middle
  const steel = photo("metal_plate_02", use, { rough: 0.55, metal: 0.45, tint: 0.75 });
  const plate = photo("metal_plate_02", use, { rough: 0.6, metal: 0.12, tint: 0.9 }); // the doorway and the door, bright enough to read
  plate.color.setRGB(0.76, 0.87, 1); // takes the rust out of the scan
  const concrete = photo("concrete_floor_worn_001", use, { tint: 0.4, rough: 0.5 });
  // One block of boxes facing +z, each front a rounded slab with its own cell of the painted sheet, some a little proud
  const r = rng(5), fronts: THREE.BufferGeometry[] = [];
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const g = new RoundedBoxGeometry(BW - 0.016, BH - 0.016, 0.06, 1, 0.012), p = g.attributes.position, uv = g.attributes.uv;
      for (let k = 0; k < p.count; k++) uv.setXY(k, (i + 0.5 + p.getX(k) / BW) / COLS, 1 - (j + 0.5 - p.getY(k) / BH) / ROWS);
      fronts.push(g.translate((i + 0.5) * BW, HT - (j + 0.5) * BH, r() < 0.12 ? 0.025 : 0));
    }
  const sheet = boxFronts(COLS, ROWS);
  const block = mergeGeometries(fronts)!;
  fronts.forEach((g) => g.dispose());
  const boxes = new THREE.InstancedMesh(block, new THREE.MeshStandardMaterial({ map: sheet.map, bumpMap: sheet.bump, bumpScale: 2, roughness: 0.42, metalness: 0.4 }), 2 * BACK);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  for (const s of [-1, 1])
    for (let b = 0; b < BACK; b++) {
      q.setFromAxisAngle(up, (-s * Math.PI) / 2);
      // The left wall's blocks run away from the camera, the right wall's toward it
      boxes.setMatrixAt((s < 0 ? 0 : BACK) + b, m.compose(new THREE.Vector3(s * X, FLOOR, Z0 - (b + (s < 0 ? 0 : 1)) * COLS * BW), q, one));
    }
  boxes.castShadow = boxes.receiveShadow = true;
  // What stands behind the boxes and shows as the dark gaps between them, the floor, the ceiling
  const shell = mesh([-1, 1].map((s) => rbox(0.1, HT, LEN, s * (X + 0.06), FLOOR + HT / 2, Z0 - LEN / 2, 0.15)), steel, false);
  const floor = mesh([slab(2 * X, LEN + 2, 0, FLOOR, Z0 - LEN / 2 + 1, 1, 2.5)], concrete, false);
  const ceiling = mesh([tone(worldUV(new THREE.PlaneGeometry(2 * X, LEN + 2).rotateX(Math.PI / 2).translate(0, ceilY, Z0 - LEN / 2 + 1), 3), 0.6)], concrete, false);
  // A steel wall with a round hole in it, at z
  const holed = (z: number, shade: number) => {
    const w = new THREE.Shape([[-X, FLOOR], [X, FLOOR], [X, ceilY], [-X, ceilY]].map(([a, b]) => new THREE.Vector2(a, b)));
    w.holes.push(new THREE.Path().absarc(0, midY, R + 0.3, 0, Math.PI * 2, true));
    return tone(worldUV(new THREE.ShapeGeometry(w, 48).translate(0, 0, z), 1.6), shade);
  };
  // A turned steel part: (radius, how far it stands out) pairs from the inside out, round the doorway's axis
  const turned = (z: number, shade: number, profile: [number, number][]) =>
    tone(worldUV(new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 72).rotateX(Math.PI / 2).translate(0, midY, z), 1.2), shade);
  const studs = (z: number, count: number, at: number, size: number, long: number, shade: number) =>
    Array.from({ length: count }, (_, k) => {
      const a = ((k + 0.5) / count) * Math.PI * 2;
      return tone(worldUV(new THREE.CylinderGeometry(size, size, long, 14).rotateX(Math.PI / 2).translate(Math.cos(a) * at, midY + Math.sin(a) * at, z), 1), shade);
    });
  const frame = mesh([
    holed(RING, 0.5),
    turned(RING, 1, [[R, -0.5], [R, 0.1], [R + 0.06, 0.16], [R + 0.16, 0.16], [R + 0.2, 0.1], [R + 0.42, 0.1], [R + 0.46, 0.05], [R + 0.46, -0.02]]),
    ...studs(RING + 0.12, 28, R + 0.31, 0.045, 0.07, 1),
  ], plate);
  // The sealed door: stepped rings, the bolts round its edge, and the wheel
  const door = mesh([
    slab(2 * X, HT, 0, FLOOR + HT / 2, end, 0.5, 1.6, true),
    turned(end, 1, [[0, 0.42], [0.5, 0.42], [0.56, 0.36], [1.25, 0.36], [1.32, 0.28], [1.9, 0.28], [1.98, 0.18], [2.2, 0.18], [2.26, 0]]),
    ...studs(end + 0.32, 16, 1.6, 0.075, 0.12, 1),
    tone(worldUV(new THREE.TorusGeometry(0.62, 0.045, 12, 48).translate(0, midY, end + 0.72), 1), 1),
    tone(worldUV(new THREE.CylinderGeometry(0.13, 0.17, 0.4, 24).rotateX(Math.PI / 2).translate(0, midY, end + 0.58), 1), 1),
    ...[0, 1, 2, 3, 4].map((k) => tone(worldUV(new THREE.CylinderGeometry(0.028, 0.028, 0.6, 10).translate(0, 0.32, 0).rotateZ((k / 5) * Math.PI * 2).translate(0, midY, end + 0.72), 1), 1)),
  ], plate);
  // Round lamps let into the ceiling: one over the near end, the rest down the passage to the door
  const at = [0.1, -4.4, -7.6, -10.4].map((z) => new THREE.Vector3(0, ceilY - 0.03, z));
  const discs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.2, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd0d0d0 }), at.length);
  at.forEach((p, i) => discs.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  const point = (y: number, z: number, strength: number, reach: number) => {
    const l = new THREE.PointLight(0xffffff, strength, reach, 1.5);
    l.position.set(0, y, z);
    return l;
  };
  return {
    fog: FOG, use,
    parts: [
      boxes, shell, floor, ceiling, frame, door, discs, ...downlight(0, ceilY - 0.1, -4.4, 60, 0.75, 12), point(ceilY - 0.9, 0.3, 11, 8), point(midY + 1.4, end + 2.6, 26, 9),
      lights(at, { size: 0.9, soft: true, strength: 0.7, fog: FOG }), demoGlow(6), new THREE.AmbientLight(0xffffff, 0.06),
    ],
  };
}

const builders: Record<string, (walk?: boolean) => Theme> = { bantay: vault, revora: serverRoom, barangay: street, verifai: library };
export const hasTheme = (slug?: string) => !!slug && slug in builders;
// Builds a project's room into `scene`/`content`. Its textures start loading when the scene wakes it; waking returns a
// promise of them all loaded.
export function themeRoom(slug: string, scene: THREE.Scene, content: THREE.Group, walk = false) {
  const t = builders[slug](walk);
  scene.fog = new THREE.FogExp2(0x000000, t.fog);
  for (const p of t.parts) content.add(p);
  content.position.y = t.lift ?? 0;
  scene.userData.follow = t.follow;
  let woke: Promise<unknown> | null = null;
  scene.userData.wake = () => (woke ??= Promise.all(t.use.map((f) => f())));
}
