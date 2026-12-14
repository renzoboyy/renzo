import * as THREE from "three";
import * as S from "./shaders";
import { makeFlood } from "./flood";
import { weak } from "./governor";

// The hero's scene, after Fojcik's (a subject made of points, in a dark wire room): one sculpture of white points that
// takes my portrait first, then the shape of each thing I build in turn, and flows from one to the next.
//   0 Me: my photo, cut out and raised into a relief of points (bright parts dense, dark parts sparse).
//   1 Databases: a stack of disks.   2 Backend: a web of nodes and links.
//   3 Frontend: a window, its panels a little apart in depth.   4 APIs: two services and the stream between them.
// Each point is a spring: it follows its place in the shape, the pointer pushes it aside like a gust through sand (a
// fast sweep opens it wider) and it springs back with a little wobble. Each shape also works while it holds: the disks
// turn, pulses run down the links, the window's lines type themselves out, a request and its answer travel between the
// two services. Points are drawn with depth: sharp at the sculpture's middle distance, softer and dimmer before and
// behind it, and lit from one side by a light that slowly circles. The page's words are laid over it last.

export const N = weak ? 14000 : 22000;
const HOLD = 2.7, FLOW = 1.4, SPREAD = 0.55; // seconds a shape holds, a point's flight, how staggered the flights are

const rand = (a: number, b: number) => a + Math.random() * (b - a);
// What a point does in its shape while the shape holds: nothing, turn with disk `g`, carry pulses along link `g` (at `t`
// of the way), be letter `t` of text line `g`, or be on the request (g 0) or answer (g 1) path at `t`
const enum Do { Rest, Turn, Pulse, Type, Travel, Fill }
type Meta = { tag: Do; t: number; g: number };
type Shape = { p: Float32Array; tag: Uint8Array; t: Float32Array; g: Float32Array };

// Fills a shape by calling `at` for each point
function shape(at: (i: number, out: THREE.Vector3, m: Meta) => void): Shape {
  const sh = { p: new Float32Array(N * 3), tag: new Uint8Array(N), t: new Float32Array(N), g: new Float32Array(N) };
  const v = new THREE.Vector3(), m: Meta = { tag: Do.Rest, t: 0, g: 0 };
  for (let i = 0; i < N; i++) {
    m.tag = Do.Rest;
    at(i, v, m);
    sh.p.set([v.x, v.y, v.z], i * 3);
    sh.tag[i] = m.tag;
    sh.t[i] = m.t;
    sh.g[i] = m.g;
  }
  return sh;
}
// A point on a segment; returns how far along it is
const onSegment = (a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3, jitter = 0.015) => {
  const u = Math.random();
  out.lerpVectors(a, b, u).add(new THREE.Vector3(rand(-jitter, jitter), rand(-jitter, jitter), rand(-jitter, jitter)));
  return u;
};

// My portrait: a map made from the photo (R brightness, G depth, B the cut-out; public/portrait-map.png) sampled into
// points. Until the map arrives, and if it never does, the shape is a copy of `fallback`.
const PORTRAIT_H = 4.35 * 1.15, PORTRAIT_X = 0;
// The sculpture's one resting pose, shared by every shape and the loading screen, so nothing turns, grows or moves
// between them: only the points travel. Each shape is built to look right in it.
export const YAW = -0.35;
const GROW = 1.2;
export function portrait(fallback: Shape, done?: () => void): Shape {
  const sh = { p: new Float32Array(fallback.p), tag: new Uint8Array(N), t: new Float32Array(N), g: new Float32Array(N) };
  const img = new Image();
  img.onload = () => {
    const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const cx = c.getContext("2d", { willReadFrequently: true })!;
    cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, w, h).data, unit = PORTRAIT_H / h;
    // Where the points may go: inside the cut-out, weighted by brightness so the photo shows in their density; the
    // silhouette's edge gets a share of its own, so dark hair and the suit still read
    const inside: number[] = [], edge: number[] = [], weight: number[] = [];
    // Stretch the person's own brightness to the full range (2nd to 98th percentile), so the face reads
    const ls: number[] = [];
    for (let i = 0; i < w * h; i++) if (px[i * 4 + 2] >= 128) ls.push(px[i * 4]);
    ls.sort((a, b) => a - b);
    const lo = ls[(ls.length * 0.02) | 0] ?? 0, hi = ls[(ls.length * 0.98) | 0] ?? 255;
    let total = 0, top = h, bottom = 0, left = w, right = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (px[i * 4 + 2] < 128) continue;
        const l = Math.min(1, Math.max(0, (px[i * 4] - lo) / Math.max(1, hi - lo))), wgt = 0.012 + Math.pow(l, 2.2);
        inside.push(i);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        left = Math.min(left, x);
        right = Math.max(right, x);
        total += wgt;
        weight.push(total);
        if (px[i * 4 + 1] < 40) edge.push(i);
      }
    if (!inside.length) return;
    // Centred on me, not on the photo (which has space above my head)
    const mx = (left + right + 1) / 2, my = (top + bottom + 1) / 2;
    for (let n = 0; n < N; n++) {
      let i: number;
      if (n % 16 === 0 && edge.length) i = edge[(Math.random() * edge.length) | 0];
      else {
        // binary search the running weight
        const r = Math.random() * total;
        let a = 0, b = weight.length - 1;
        while (a < b) {
          const m = (a + b) >> 1;
          if (weight[m] < r) a = m + 1;
          else b = m;
        }
        i = inside[a];
      }
      const x = i % w, y = (i / w) | 0, l = px[i * 4] / 255, d = px[i * 4 + 1] / 255;
      sh.p[n * 3] = PORTRAIT_X + (x + Math.random() - mx) * unit;
      sh.p[n * 3 + 1] = (my - y - Math.random()) * unit;
      sh.p[n * 3 + 2] = d * 0.85 + l * 0.12 + rand(-0.02, 0.02); // the relief, nudged forward where it is bright
      // Turned by the opposite of the sculpture's resting turn, so it faces the camera square without the sculpture
      // itself ever turning between shapes
      const qx = sh.p[n * 3], qz = sh.p[n * 3 + 2];
      sh.p[n * 3] = qx * Math.cos(-YAW) + qz * Math.sin(-YAW);
      sh.p[n * 3 + 2] = -qx * Math.sin(-YAW) + qz * Math.cos(-YAW);
    }
    done?.();
  };
  img.src = "/portrait-map.png";
  return sh;
}

export const disks = () =>
  shape((i, v, m) => {
    const k = i % 4, y = -1.25 + k * 0.83, r = 1.9, a = Math.random() * Math.PI * 2;
    m.tag = Do.Turn;
    m.g = k;
    if (Math.random() < 0.55) v.set(Math.cos(a) * r, y + rand(-0.17, 0.17), Math.sin(a) * r); // the side band
    else {
      const rr = r * Math.sqrt(Math.random());
      v.set(Math.cos(a) * rr, y + 0.17, Math.sin(a) * rr); // the top face
    }
  });

export const graph = () => {
  const nodes: THREE.Vector3[] = [];
  for (let k = 0; k < 28; k++) {
    const y = 1 - (2 * (k + 0.5)) / 28, r = Math.sqrt(1 - y * y), a = k * 2.399963;
    nodes.push(new THREE.Vector3(Math.cos(a) * r * 2.1, y * 1.55, Math.sin(a) * r * 1.6).multiplyScalar(rand(0.75, 1)));
  }
  const links: [number, number][] = [];
  nodes.forEach((n, a) =>
    nodes
      .map((m, b) => [b, n.distanceTo(m)] as const)
      .sort((p, q) => p[1] - q[1])
      .slice(1, 4)
      .forEach(([b]) => a < b && links.push([a, b])),
  );
  return shape((i, v, m) => {
    if (Math.random() < 0.38) {
      const n = nodes[i % nodes.length];
      v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(0.1 * Math.cbrt(Math.random())).add(n);
    } else {
      const k = i % links.length, [a, b] = links[k];
      m.tag = Do.Pulse;
      m.t = onSegment(nodes[a], nodes[b], v);
      m.g = k;
    }
  });
};

const frame = () => {
  const W = 4.4, H = 2.8;
  // Rectangles as [x, y, w, h, z]: the frame, its bar, a side panel, two cards, a wide panel
  const rects: [number, number, number, number, number][] = [
    [-W / 2, -H / 2, W, H, 0],
    [-W / 2, H / 2 - 0.32, W, 0.32, 0],
    [-W / 2 + 0.15, -H / 2 + 0.15, 0.95, H - 0.62, 0.25],
    [-0.75, 0.2, 1.35, 0.85, 0.45],
    [0.75, 0.2, 1.35, 0.85, 0.45],
    [-0.75, -1.2, 2.85, 1.15, 0.25],
  ];
  // Lines of text as [x, y, w, z]
  const lines: [number, number, number, number][] = [];
  for (let k = 0; k < 4; k++) lines.push([-0.6, -0.35 - k * 0.22, 2.4 - k * 0.45, 0.25]);
  for (let k = 0; k < 6; k++) lines.push([-W / 2 + 0.3, H / 2 - 0.75 - k * 0.28, 0.6, 0.25]);
  const per = rects.map(([, , w, h]) => 2 * (w + h)), total = per.reduce((a, b) => a + b, 0);
  return shape((i, v, m) => {
    const u = Math.random();
    if (u < 0.08) {
      // the three dots in the bar
      const d = i % 3, a = Math.random() * Math.PI * 2, r = 0.06 * Math.sqrt(Math.random());
      v.set(-W / 2 + 0.22 + d * 0.18 + Math.cos(a) * r, H / 2 - 0.16 + Math.sin(a) * r, 0);
    } else if (u < 0.3) {
      const k = i % lines.length, [x, y, w, z] = lines[k], f = Math.random();
      v.set(x + f * w, y + rand(-0.02, 0.02), z);
      m.tag = Do.Type;
      m.t = f;
      m.g = k;
    } else {
      // around the edges of the rectangles, each in proportion to its length
      let t = Math.random() * total, k = 0;
      while (t > per[k]) t -= per[k++];
      const [x, y, w, h, z] = rects[k];
      if (t < w) v.set(x + t, y, z);
      else if (t < w + h) v.set(x + w, y + t - w, z);
      else if (t < 2 * w + h) v.set(x + w - (t - w - h), y + h, z);
      else v.set(x, y + h - (t - 2 * w - h), z);
      v.x += rand(-0.012, 0.012);
      v.y += rand(-0.012, 0.012);
    }
  });
};

const apis = () => {
  const a = new THREE.Vector3(-1.7, -0.35, 0), b = new THREE.Vector3(1.7, 0.35, 0);
  const out = new THREE.QuadraticBezierCurve3(a, new THREE.Vector3(0, 1.5, 0.6), b), back = new THREE.QuadraticBezierCurve3(b, new THREE.Vector3(0, -1.3, -0.6), a);
  return shape((_, v, m) => {
    const u = Math.random();
    if (u < 0.44) {
      // two services: shells of points
      const at = u < 0.22 ? a : b;
      v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(0.72 * (0.9 + 0.1 * Math.random())).add(at);
    } else {
      // a request out over the top and the answer back underneath, each a loose braid
      const t = Math.random(), p = (u < 0.75 ? out : back).getPoint(t), w = 0.12 * Math.sin(Math.PI * t);
      v.set(p.x, p.y + rand(-w, w), p.z + rand(-w, w));
      m.tag = Do.Travel;
      m.t = t;
      m.g = u < 0.75 ? 0 : 1;
    }
  });
};

// The loading screen, in the same points: LOADING in the page's face, and under it a bar whose points light up to
// the progress (Do.Fill, at `t` of its length); the unlit part of the bar shows faintly as its track
const loader = () => {
  const W = 1024, H = 160, c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  x.font = '600 120px "Host Grotesk"';
  x.letterSpacing = "18px";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("LOADING", W / 2, H / 2);
  const ink = x.getImageData(0, 0, W, H).data, at: number[] = [];
  for (let i = 0; i < W * H; i++) if (ink[i * 4 + 3] > 128) at.push(i);
  const TW = 2.6 * 0.8, BAR = 2.3 * 0.8; // widths in the sculpture's units
  return shape((i, v, m) => {
    if (i % 5 < 3) {
      const k = at[Math.floor(Math.random() * at.length)], px = k % W, py = Math.floor(k / W);
      v.set((px / W - 0.5) * TW + rand(-0.003, 0.003), (0.5 - py / H) * TW * (H / W) + 0.18, rand(-0.04, 0.04));
    } else {
      const u = Math.random();
      m.tag = Do.Fill;
      m.t = u;
      v.set((u - 0.5) * BAR, -0.22 + rand(-0.022, 0.022), rand(-0.022, 0.022));
    }
  });
};

// A soft round dot for each point
function dot() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const x = c.getContext("2d")!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.75)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function makeHero() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  const rig = new THREE.Group();
  rig.rotation.y = YAW; // already in its resting pose, which the loading screen is placed into
  scene.add(rig);

  // The room: the building's flooded hall, gliding past behind the points, which hang over its water and show in it
  const room = makeFlood();
  // and a shade over its left, or on a phone its foot, under the header, and in the aisle behind the figure, so the words
  // and the face read over the stone
  // How much of the scene the picture takes in, in screens: 1 at rest; in the drum the tile is a little taller than the
  // screen, and the picture takes in that much more, so the stone runs to the tile's own edges (reach)
  const over = new THREE.Vector2(1, 1);
  const shadeU = { phone: { value: 0 }, amount: { value: 0 }, over: { value: over } };
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: shadeU, vertexShader: S.FILM_V, transparent: true, depthTest: false, depthWrite: false,
    fragmentShader: "uniform float phone, amount; uniform vec2 over; varying vec2 vUv; void main(){ vec2 u=(vUv-.5)*over+.5, w=(u-vec2(mix(.64,.5,phone),mix(.5,.68,phone)))*mix(vec2(1.5,1.),vec2(.72,1.75),phone); float k=mix(smoothstep(.46,.26,u.x),smoothstep(.5,.4,u.y),phone)*.86; k=max(k,max(smoothstep(.84,.97,u.y)*.72,(1.-smoothstep(.27,.52,length(w)))*.9)); gl_FragColor=vec4(0.,0.,0.,k*amount); }",
  }));
  shade.frustumCulled = false;
  shade.renderOrder = -1;
  scene.add(shade);

  // The sculpture, which starts as the loading screen (shape LOAD, outside the cycle)
  const db = disks(), shapes = [portrait(db), db, graph(), frame(), apis()], CYCLE = shapes.length, LOAD = shapes.push(loader()) - 1;
  const pos = new Float32Array(shapes[LOAD].p), vel = new Float32Array(N * 3), lag = new Float32Array(N);
  const from = new Float32Array(shapes[LOAD].p), target = new Float32Array(shapes[LOAD].p);
  const glow = new Float32Array(N), seen = new Float32Array(N).fill(1); // a pulse passing, and how much of a point shows
  for (let i = 0; i < N; i++) lag[i] = Math.random() * SPREAD;
  // The loading screen as drawn, square and in the middle of the screen; placed into the sculpture's resting pose on
  // each resize, so it shows square and centred while the sculpture itself stands right of the words
  const loadFlat = new Float32Array(shapes[LOAD].p), rest = new THREE.Matrix4(), unrest = new THREE.Matrix4(), q = new THREE.Vector3();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("glow", new THREE.BufferAttribute(glow, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("seen", new THREE.BufferAttribute(seen, 1).setUsage(THREE.DynamicDrawUsage));
  const dotU = {
    map: { value: dot() },
    size: { value: 0.05 },
    scale: { value: 450 }, // half the target's height in pixels, set as it is drawn
    focus: { value: 12 }, // the sharp distance, set on resize
    light: { value: new THREE.Vector3(1, 0.5, 0.4).normalize() },
    squash: { value: new THREE.Vector2(1, 1) }, // how much narrower and flatter than its square a point is drawn (see render)
    flip: { value: new THREE.Vector2(0, 0) }, // in the water: the line it is upside down about (clip y), and how bright; 0 for the points themselves
  };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: dotU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float size, scale, focus; uniform vec3 light; uniform vec2 flip;
        attribute float glow, seen;
        varying float vB;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float depth = -mv.z, blur = min(abs(depth - focus) / 3.4, 1.0);
          // lit from one side: points facing the light are brighter, the far side a little dimmer
          float lit = 0.62 + 0.38 * pow(clamp(dot(normalize(position + vec3(0.0001)), light) * 0.5 + 0.5, 0.0, 1.0), 1.6);
          gl_PointSize = size * scale / depth * (1.0 + blur * 1.0) * (1.0 + glow * 0.9);
          vB = seen * lit * (1.0 - blur * 0.4) / (1.0 + blur * 1.0) * (1.9 + glow * 2.6);
          gl_Position = projectionMatrix * mv;
          if (flip.y > 0.0) {
            float under = gl_Position.y / gl_Position.w - flip.x;
            gl_Position.y = (flip.x - under * 0.75) * gl_Position.w;
            vB *= flip.y * exp(-max(under, 0.0) * 1.1);
          }
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec2 squash; varying float vB;
        void main() { gl_FragColor = vec4(vec3(1.0), texture2D(map, (gl_PointCoord - 0.5) * squash + 0.5).a * vB); }`,
    }),
  );
  points.frustumCulled = false;
  rig.add(points);

  // The page's words, laid over the picture last
  const words = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ uniforms: { map: { value: null as THREE.Texture | null }, amount: { value: 0 }, over: { value: over } }, vertexShader: "uniform vec2 over; varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy/over,0.,1.); }", fragmentShader: "uniform sampler2D map; uniform float amount; varying vec2 vUv; void main(){ float k=clamp(amount*4.-vUv.x*3.,0.,1.); k=k*k*(3.-2.*k); vec4 c=texture2D(map,vUv+vec2(0.,(1.-k)*.025)); gl_FragColor=vec4(c.rgb,c.a*k); }", transparent: true, depthTest: false, depthWrite: false }),
  );
  words.frustumCulled = false;
  words.renderOrder = 10;
  scene.add(words);

  const look = new THREE.Vector3();
  let side = 0, lift = 0; // how far right of the middle, and up, the shapes stand (the loading screen stays in the middle)
  // Fits the sculpture to the screen: right of the words on a wide screen, its middle at SIDE of the width (the left
  // holds the words), in the top part on a phone
  const resize = (w: number, h: number, phone: boolean) => {
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = phone ? Math.max(10, 5.2 / camera.aspect / (2 * half) / 1.05) : Math.max(8.6, Math.min(5.2 / camera.aspect / (2 * half) / 0.44, camera.aspect < 1 ? Infinity : 4.4 / (2 * half) / 0.6));
    camera.position.set(0, dist * 0.22, dist);
    dotU.focus.value = Math.hypot(dist, dist * 0.22);
    look.set(phone ? 0 : -0.1, phone ? -dist * 0.1 : 0.1, 0);
    const SIDE = 0.64;
    lift = phone ? -0.4 : 0.2; // on a phone, the head clear of the header
    side = phone ? 0 : (SIDE - 0.5) * 2 * dist * half * camera.aspect;
    rest.compose(new THREE.Vector3(side, lift, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, YAW, 0)), new THREE.Vector3(GROW, GROW, GROW));
    unrest.copy(rest).invert();
    const lp = shapes[LOAD].p;
    for (let i = 0; i < N; i++) {
      q.fromArray(loadFlat, i * 3).applyMatrix4(unrest).toArray(lp, i * 3);
    }
    if (cur === LOAD) (pos.set(lp), from.set(lp), target.set(lp));
    rig.position.set(side, lift, 0);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    shadeU.phone.value = phone ? 1 : 0;
    Object.assign(full, { w, h, x: phone ? 0 : SIDE - 0.5, y: phone ? 0.06 : -0.1 });
    reach(1, 1);
  };

  const full = { w: 1, h: 1, x: 0, y: 0 };
  const reach = (x: number, y: number) => {
    over.set(x, y);
    camera.setViewOffset(full.w, full.h, (-(x - 1) / 2) * full.w, (-(y - 1) / 2) * full.h, x * full.w, y * full.h);
    room.size(full.w, full.h, full.x, full.y, x, y);
  };

  // Which shape: `cur` is the one being formed, since `since` on the scene's clock; a chosen one holds
  let cur = LOAD, old = LOAD, since = 0, chosen: number | null = null, last = 0, started = false;
  // Loading: the real progress, the one shown (it never fills faster than MIN seconds, so it is seen to fill; it holds
  // full for a moment), when it finished (the morph starts) and who to tell
  const MIN = 1.6, HOLD_FULL = 0.45;
  let real = 0, shown = 0, doneAt = -1, onDone: (() => void) | null = null;
  const go = (k: number, time: number) => {
    if (k === cur) return;
    from.set(target);
    old = cur;
    cur = k;
    since = time;
  };

  // The pointer as a ray in the sculpture's own space, and how fast it sweeps
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), inv = new THREE.Matrix4();
  const o = new THREE.Vector3(), d = new THREE.Vector3();
  let pxL = 0, pyL = 0, gust = 0, rising = false;
  const eye = { x: 0, y: 0 };

  /* Every point, every frame. Once the browser has compiled it, it takes a seventh of the time; a case it has not met yet
     sends it back to the slow version for a second, so `practise` meets them all while the page loads */
  let clock = 0, typing = 0; // the scene's clock, and how far the text has been typed
  const loop = (x: number) => x - Math.floor(x); // x % 1, for x over 0
  const cs = new Float64Array(4), sn = new Float64Array(4); // each disk's turn
  const typed = (g: number) => Math.min(1, Math.max(0, typing - g * 0.06));
  // A point's part in its shape's work: how it glows, and how much of it shows
  const glowOf = (tag: number, pt: number, pg: number) => {
    let away = 0, k = 0;
    if (tag === Do.Pulse) (away = pt - loop(clock * 0.45 + pg * 0.37)), (k = 500);
    else if (tag === Do.Travel) (away = pt - loop(clock * 0.42 + pg * 0.5)), (k = 260);
    else if (tag === Do.Type) {
      const p = typed(pg);
      if (p >= 1) return 0;
      (away = pt - p), (k = 3000);
    } else if (tag === Do.Fill && shown < 1) (away = pt - shown), (k = 4000);
    else return 0;
    const x = away * away * k;
    return x > 16 ? 0 : Math.exp(-x);
  };
  const showOf = (tag: number, pt: number, pg: number) => (tag === Do.Type ? (pt <= typed(pg) ? 1 : 0.15) : tag === Do.Fill ? (pt <= shown ? 1 : 0.07) : 1);
  // `was`: the shape being left, if any; t: seconds since it was; push, R: how hard and how widely the pointer pushes
  const move = (sh: Shape, was: Shape | null, t: number, dt: number, push: number, R: number, lit: number) => {
    const to = sh.p, R2 = R * R, K = 26, C = 5.2; // a spring, damped a little under critical: a wobble
    const ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z;
    for (let i = 0; i < N; i++) {
      const j = i * 3, tag = sh.tag[i], pt = sh.t[i], pg = sh.g[i];
      const e = Math.min(1, Math.max(0, (t - lag[i]) / FLOW)), s = e * e * (3 - 2 * e);
      let hx = to[j], hz = to[j + 2];
      if (tag === Do.Turn) {
        const c = cs[pg], n = sn[pg], x = hx;
        hx = x * c - hz * n;
        hz = x * n + hz * c;
      }
      let gl = glowOf(tag, pt, pg) * s, sv = 1 + (showOf(tag, pt, pg) - 1) * s;
      if (s < 1 && was) { // the last shape goes on working until the point has left it
        const a = was.tag[i], b = was.t[i], c = was.g[i];
        gl += glowOf(a, b, c) * (1 - s);
        sv += (showOf(a, b, c) - 1) * (1 - s);
      }
      glow[i] = gl;
      seen[i] = sv * lit;
      const tx = from[j] + (hx - from[j]) * s, ty = from[j + 1] + (to[j + 1] - from[j + 1]) * s, tz = from[j + 2] + (hz - from[j + 2]) * s;
      target[j] = tx;
      target[j + 1] = ty;
      target[j + 2] = tz;
      const x = pos[j], y = pos[j + 1], z = pos[j + 2];
      let vx = vel[j], vy = vel[j + 1], vz = vel[j + 2];
      let ax = K * (tx - x) - C * vx, ay = K * (ty - y) - C * vy, az = K * (tz - z) - C * vz;
      if (push > 0) {
        const qx = x - ox, qy = y - oy, qz = z - oz, along = qx * dx + qy * dy + qz * dz;
        const rx = qx - dx * along, ry = qy - dy * along, rz = qz - dz * along, r2 = rx * rx + ry * ry + rz * rz;
        if (r2 < R2) {
          const r = Math.sqrt(r2) + 1e-4, f = (push * (1 - r / R) * (1 - r / R) * 60) / r;
          ax += rx * f;
          ay += ry * f;
          az += rz * f;
        }
      }
      vel[j] = vx += ax * dt;
      vel[j + 1] = vy += ay * dt;
      vel[j + 2] = vz += az * dt;
      pos[j] = x + vx * dt;
      pos[j + 1] = y + vy * dt;
      pos[j + 2] = z + vz * dt;
    }
  };

  // Every shape, arriving from the one before, with the pointer on it and off; so little time passes that
  // no point moves
  const practise = (from: number, to: number) => {
    const was = [target.slice(), glow.slice(), seen.slice()], bar = shown;
    for (let n = from; n < to; n++) {
      const k = n % shapes.length;
      shown = n % 2 ? 1 : 0.5;
      typing = n % 3 ? 0.6 : 1.69;
      clock = n + 0.37;
      move(shapes[k], n % 4 ? shapes[(k || shapes.length) - 1] : null, n % 5 ? 0.3 + (n % 7) * 0.23 : 2.4, 1e-7, n % 2 ? 1.5 : 0, 0.61, 0.9);
    }
    (target.set(was[0]), glow.set(was[1]), seen.set(was[2]), (shown = bar));
  };

  // time in seconds; v how far the page has scrolled (viewports), which the camera goes forward and rolls with; px, py the pointer from -1 to 1 and on whether there is one; still holds everything at rest
  const update = (time: number, v: number, px: number, py: number, on: boolean, still: boolean) => {
    const dt = started ? Math.min(0.05, Math.max(0, time - last)) : 0;
    last = time;
    if (!started) (started = true), (since = time);
    if (rising) (rising = false), (since = doneAt = time);
    if (cur === LOAD) {
      shown = Math.min(real, shown + dt / MIN);
      if (shown >= 1 && time - since > MIN + HOLD_FULL) {
        go(0, time);
        doneAt = time;
        onDone?.();
      }
    } else if (chosen === null && !still && time - since > HOLD + FLOW + SPREAD) go((cur + 1) % CYCLE, time);
    // The page's words come up once the points have mostly reached the first shape
    const up = doneAt < -1 ? 1 : doneAt < 0 ? 0 : Math.min(1, Math.max(0, (time - doneAt - 0.9) / 0.8));
    (words.material as THREE.ShaderMaterial).uniforms.amount.value = up;
    shadeU.amount.value = up;
    // The camera comes down the hall and down to the water as the points land, slows, and goes on gliding by itself
    const since0 = doneAt < -1 || still ? 1e3 : doneAt < 0 ? 0 : time - doneAt, fall = Math.exp(-since0 * 1.15);
    eye.x += ((still ? 0 : px) - eye.x) * (1 - Math.exp(-dt * 3));
    eye.y += ((still ? 0 : py) - eye.y) * (1 - Math.exp(-dt * 3));
    const t0 = still ? 0 : time;
    room.update({
      time: t0, travel: 40 + t0 * 0.55 + v * 7 - fall * 30, height: 1.5 + fall * 2.4 + v * 0.5, roll: 0.02 * Math.sin(t0 * 0.17) + v * 0.22 - fall * 0.35,
      nx: eye.x, ny: eye.y, level: Math.min(1, since0 / 0.9), touch: on && !still && up === 1 ? [px, py] : null,
    });

    // Turn to face the pointer, damped
    const k = still ? 1 : 1 - Math.exp(-dt * 4);
    // One pose for everything: the resting turn, a slow sway and the pointer. The loading screen holds the rest exactly.
    const resting = still || cur === LOAD;
    rig.rotation.y += ((resting ? YAW : YAW + 0.05 * Math.sin(time * 0.15) + px * 0.35) - rig.rotation.y) * k;
    rig.rotation.x += ((resting ? 0 : py * 0.12) - rig.rotation.x) * k;
    // Every shape is drawn 20% over its modelled size; the loading screen keeps its own
    rig.scale.setScalar(GROW);
    rig.updateMatrixWorld(true);

    const sh = shapes[cur], to = sh.p, t = time - since;
    // The light circles slowly round the sculpture
    dotU.light.value.set(Math.cos(t0 * 0.22), 0.55, Math.sin(t0 * 0.22)).normalize();
    if (still) {
      pos.set(to);
      target.set(to);
      vel.fill(0);
      glow.fill(0);
      seen.fill(1);
      geo.attributes.position.needsUpdate = geo.attributes.glow.needsUpdate = geo.attributes.seen.needsUpdate = true;
      return;
    }
    // This shape at work: each disk's turn, the typing's progress per line (it retypes every 4 s), the pulses' places
    const turn = [0, 1, 2, 3].map((k) => time * (0.14 + 0.06 * k) * (k % 2 ? -1 : 1));
    turn.forEach((a, k) => ((cs[k] = Math.cos(a)), (sn[k] = Math.sin(a))));
    clock = time;
    typing = ((time % 4) / 4) * 1.7;
    // The pointer's push, stronger the faster it sweeps
    const speed = dt > 0 ? Math.hypot(px - pxL, py - pyL) / dt : 0;
    pxL = px;
    pyL = py;
    gust += (Math.min(speed, 6) - gust) * (1 - Math.exp(-dt * 10));
    const lit = Math.min(1, since0 ? since0 / 0.7 : +(cur === LOAD)); // coming up off the water, the points come out of the dark
    let push = 0;
    if (on && cur !== LOAD) {
      ndc.set(px, -py);
      ray.setFromCamera(ndc, camera);
      inv.copy(rig.matrixWorld).invert();
      o.copy(ray.ray.origin).applyMatrix4(inv);
      d.copy(ray.ray.direction).transformDirection(inv);
      push = 1.12 + gust * 3.5; // 30% under the first pass, which pushed too hard
    }
    move(sh, old !== cur ? shapes[old] : null, cur === LOAD ? Infinity : t, dt, push, 0.55 + gust * 0.12, lit);
    geo.attributes.position.needsUpdate = geo.attributes.glow.needsUpdate = geo.attributes.seen.needsUpdate = true;
  };
  const foot = new THREE.Vector3(), FOOT = shapes[0].p.reduce((a, y, i) => (i % 3 === 1 ? Math.min(a, y) : a), 0);
  const render = (renderer: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget, map: THREE.Texture) => {
    (words.material as THREE.ShaderMaterial).uniforms.map.value = map;
    // A picture of other proportions than the screen's (the drum's, flat on a phone) is stretched back as it is shown, so
    // its points are drawn squashed to match: a point's square takes the longer side
    const wide = rt.width / full.w / (rt.height / full.h), side1 = Math.max(1, wide);
    dotU.squash.value.set(side1 / wide, side1);
    // Upside down in the water, about the line under its feet
    const up = shadeU.amount.value;
    foot.set(side, lift + FOOT * GROW, 0).project(camera);
    room.render(renderer, rt, () => {
      if (!up) return;
      dotU.flip.value.set(foot.y, 0.8 * up);
      dotU.scale.value = (rt.height / 4 / over.y) * side1;
      shade.visible = words.visible = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      shade.visible = words.visible = true;
      dotU.flip.value.set(0, 0);
    });
    dotU.scale.value = (rt.height / 2 / over.y) * side1;
    renderer.autoClear = false;
    renderer.clearDepth(); // the points hang in front of the stone
    renderer.render(scene, camera);
    renderer.autoClear = true;
  };
  // Choose a shape (it holds while chosen), or let them cycle again after a moment
  const focus = (k: number | null) => {
    chosen = k;
    if (k !== null) go(k, last);
    else since = Math.max(since, last - HOLD * 0.5);
  };
  // Loading: report progress (0..1); `then` runs once the bar is full and the points leave for the first shape.
  // `skip` drops the loading screen at once (reduced motion, or arriving anywhere but the top).
  const load = (p: number, then?: () => void) => {
    real = Math.max(real, Math.min(1, p));
    if (then) onDone = then;
  };
  const skip = () => {
    if (cur !== LOAD) return;
    cur = 0;
    pos.set(shapes[0].p);
    from.set(shapes[0].p);
    target.set(shapes[0].p);
    doneAt = -10;
  };
  // Back at the top later in the visit: no LOADING, but it builds itself all the same. The points start strewn over the
  // water and rise into the first shape as the light, the camera and the words come in
  const rise = () => {
    if (cur !== LOAD) return;
    cur = old = 0;
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.6 + 5.4 * Math.sqrt(Math.random());
      pos.set([Math.cos(a) * r, FOOT - 0.15 * Math.random(), Math.sin(a) * r * 0.7], i * 3);
    }
    from.set(pos);
    target.set(pos);
    rising = true;
  };
  // Whether a point of the screen (px, w x h) is on the model: its points' box as the camera sees it (every shape is
  // about the same size), never while it still spells LOADING
  const box = new THREE.Box3(), c = new THREE.Vector3();
  // The sculpture's box on screen, or null while it still spells LOADING
  const onScreen = (w: number, h: number) => {
    if (cur === LOAD) return null;
    geo.computeBoundingBox();
    box.copy(geo.boundingBox!).applyMatrix4(points.matrixWorld);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      const sx = ((c.x + 1) / 2) * w, sy = ((1 - c.y) / 2) * h;
      (x0 = Math.min(x0, sx)), (x1 = Math.max(x1, sx)), (y0 = Math.min(y0, sy)), (y1 = Math.max(y1, sy));
    }
    return [x0, y0, x1, y1];
  };
  const hit = (x: number, y: number, w: number, h: number) => {
    const b = onScreen(w, h);
    return !!b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  };
  return { scene, camera, room, reach, resize, update, render, focus, load, skip, rise, practise, hit, onScreen, current: () => cur };
}
