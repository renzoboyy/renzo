// Revora's write-up as figures in points (story.ts, kind `points`): the open project's demo breaks into points, the same
// soft grey dots the film opens on, and each passage gathers them into a figure of the work. Figures are drawn once on a
// 2D canvas and sampled, brighter strokes taking more points; the points travel between figures with a small stagger.
import * as THREE from "three";

type Rect = { x: number; y: number; w: number; h: number };
type Draw = (x: CanvasRenderingContext2D, w: number, h: number) => void;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/* ── The figures, one per passage, in a box w × h ── */

const box = (x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, fill = 0) => {
  if (fill) (x.globalAlpha = fill), x.fillRect(l, t, w, h), (x.globalAlpha = 1);
  x.strokeRect(l, t, w, h);
};
const line = (x: CanvasRenderingContext2D, ...p: number[]) => {
  x.beginPath();
  x.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]);
  x.stroke();
};
// A database: a cylinder, with `bands` rings round it
const cylinder = (x: CanvasRenderingContext2D, cx: number, cy: number, r: number, h: number, bands = 0) => {
  const ry = r * 0.28, top = cy - h / 2, bot = cy + h / 2;
  x.beginPath();
  x.ellipse(cx, top, r, ry, 0, 0, Math.PI * 2);
  x.stroke();
  line(x, cx - r, top, cx - r, bot);
  line(x, cx + r, top, cx + r, bot);
  for (let i = 1; i <= bands + 1; i++) {
    x.beginPath();
    x.ellipse(cx, top + (h * i) / (bands + 1), r, ry, 0, 0, Math.PI);
    x.stroke();
  }
};
// A login: a head and shoulders
const login = (x: CanvasRenderingContext2D, cx: number, cy: number, s: number) => {
  x.beginPath();
  x.arc(cx, cy - s * 0.35, s * 0.28, 0, Math.PI * 2);
  x.stroke();
  x.beginPath();
  x.arc(cx, cy + s * 0.55, s * 0.5, Math.PI, 0);
  x.stroke();
};

const figures: Draw[] = [
  // What was built: the schema, fifteen tables and their keys
  (x, w, h) => {
    const cols = 5, rows = 3, tw = w / cols - w * 0.06, th = h / rows - h * 0.1, at = (c: number, r: number) => [c * (w / cols) + w * 0.03, r * (h / rows) + h * 0.05];
    for (let c = 0; c < cols; c++)
      for (let r = 0; r < rows; r++) {
        const [l, t] = at(c, r), n = 3 + ((c * 7 + r * 3) % 4);
        box(x, l, t, tw, th);
        box(x, l, t, tw, th * 0.2, 0.3); // the table's name
        for (let k = 1; k <= n; k++) line(x, l + tw * 0.1, t + th * 0.2 + (k * th * 0.8) / (n + 1), l + tw * (0.5 + ((k * 13 + c) % 4) * 0.1), t + th * 0.2 + (k * th * 0.8) / (n + 1));
        // foreign keys to the next table along, and some down
        if (c < cols - 1 && (c + r) % 3 !== 2) line(x, l + tw, t + th * 0.55, l + w / cols, t + th * 0.55);
        if (r < rows - 1 && (c * 2 + r) % 3 === 0) line(x, l + tw * 0.5, t + th, l + tw * 0.5, t + h / rows);
      }
  },
  // Register: five records, saved together in one transaction or not at all
  (x, w, h) => {
    const bw = w * 0.2, bh = h * 0.11, tx = w * 0.58, tw = w * 0.38;
    box(x, tx, h * 0.08, tw, h * 0.84);
    x.setLineDash([6, 6]);
    box(x, tx - w * 0.025, h * 0.04, tw + w * 0.05, h * 0.92);
    x.setLineDash([]);
    for (let i = 0; i < 5; i++) {
      const y = h * 0.1 + i * h * 0.17;
      box(x, w * 0.04, y, bw, bh, 0.3);
      line(x, w * 0.04 + bw, y + bh / 2, w * 0.4, y + bh / 2, tx, h * 0.16 + i * h * 0.16 + bh / 2);
      box(x, tx + tw * 0.08, h * 0.16 + i * h * 0.16, tw * 0.84, bh, 0.5);
    }
  },
  // Review: the pending queue, each application On Track, Due Soon or Overdue
  (x, w, h) => {
    const n = 7, rh = h / n;
    for (let i = 0; i < n; i++) {
      const y = i * rh + rh * 0.2, s = rh * 0.32, cx = w * 0.06, cy = y + rh * 0.3, state = (i * 5) % 3;
      line(x, 0, y + rh * 0.8, w, y + rh * 0.8);
      x.beginPath();
      x.arc(cx, cy, s, 0, Math.PI * 2);
      x.stroke();
      if (state) {
        x.beginPath();
        x.moveTo(cx, cy);
        x.arc(cx, cy, s, -Math.PI / 2, state === 1 ? Math.PI / 2 : Math.PI * 1.5);
        x.globalAlpha = 0.8;
        x.fill();
        x.globalAlpha = 1;
      }
      box(x, w * 0.14, cy - rh * 0.1, w * (0.3 + ((i * 3) % 4) * 0.06), rh * 0.2, 0.45);
      box(x, w * 0.62, cy - rh * 0.07, w * 0.14, rh * 0.14, 0.2);
      box(x, w * 0.82, cy - rh * 0.18, w * 0.16, rh * 0.36, i === 2 ? 0.9 : 0); // approve
    }
  },
  // Secure: three logins, a wall with one way through, and the database behind it
  (x, w, h) => {
    const wx = w * 0.52;
    line(x, wx, 0, wx, h * 0.44);
    line(x, wx, h * 0.56, wx, h);
    line(x, wx + 10, 0, wx + 10, h * 0.44);
    line(x, wx + 10, h * 0.56, wx + 10, h);
    cylinder(x, w * 0.82, h * 0.5, w * 0.12, h * 0.42, 2);
    [0.2, 0.5, 0.8].forEach((f, i) => {
      login(x, w * 0.1, h * f, h * 0.14);
      if (i === 1) line(x, w * 0.17, h * f, w * 0.69, h * f);
      else {
        line(x, w * 0.17, h * f, wx - 18, h * f);
        line(x, wx - 30, h * f - 12, wx - 6, h * f + 12); // stopped
        line(x, wx - 30, h * f + 12, wx - 6, h * f - 12);
      }
    });
  },
  // What I learned: the database as the last line, its rules wrapped round it
  (x, w, h) => {
    const cx = w / 2, cy = h / 2;
    cylinder(x, cx, cy, Math.min(w, h) * 0.2, h * 0.5, 3);
    for (let i = 1; i <= 3; i++) {
      x.globalAlpha = 1 - i * 0.22;
      x.beginPath();
      x.ellipse(cx, cy, Math.min(w, h) * (0.27 + i * 0.07), h * (0.33 + i * 0.05), 0, 0, Math.PI * 2);
      x.stroke();
    }
    x.globalAlpha = 1;
  },
];

/* ── Points ── */

export function makeFigures(canvas: HTMLCanvasElement, phone: boolean) {
  const N = phone ? 6000 : 10000, ratio = Math.min(devicePixelRatio || 1, 1.5);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
  renderer.setPixelRatio(ratio);
  const cur = new Float32Array(N * 3), from = new Float32Array(N * 3), to = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(cur, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", pos);
  geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const u = { view: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, size: { value: 2.6 * ratio }, shake: { value: 0 }, gain: { value: 1 } };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      // x, y in CSS pixels from the top left; z is the point's brightness
      vertexShader: `
        uniform vec2 view; uniform float time, size, shake, gain;
        attribute float seed;
        varying float vB;
        void main() {
          float a = seed * 6.2831;
          vec2 p = position.xy + vec2(sin(time * 0.6 + a * 3.0), cos(time * 0.5 + a * 5.0)) * 1.3
            + vec2(sin(time * 47.0 + a * 11.0), cos(time * 53.0 + a * 7.0)) * shake * 9.0 * fract(seed * 7.13);
          gl_Position = vec4(p.x / view.x * 2.0 - 1.0, 1.0 - p.y / view.y * 2.0, 0.0, 1.0);
          gl_PointSize = size * (0.7 + fract(seed * 13.7) * 0.6);
          vB = position.z * gain;
        }`,
      fragmentShader: `
        varying float vB;
        void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.86), smoothstep(0.5, 0.05, d) * vB); }`,
    }),
  );
  points.frustumCulled = false;
  const scene = new THREE.Scene().add(points), camera = new THREE.Camera();

  // Points from a picture, drawn at `r`: brighter pixels are likelier to get one
  const pad = document.createElement("canvas"), pen = pad.getContext("2d", { willReadFrequently: true })!;
  function sample(r: Rect, paint: (x: CanvasRenderingContext2D, w: number, h: number) => void, out: Float32Array, base: number) {
    const w = Math.max(2, Math.round(r.w)), h = Math.max(2, Math.round(r.h));
    pad.width = w;
    pad.height = h;
    paint(pen, w, h);
    const px = pen.getImageData(0, 0, w, h).data, lit: number[] = [];
    for (let i = 0; i < w * h; i += 2) if (px[i * 4 + 3] > 20 && px[i * 4] > 20) lit.push(i);
    for (let i = 0, tries = 0; i < N; tries++) {
      const k = lit.length ? lit[(Math.random() * lit.length) | 0] : (Math.random() * w * h) | 0, l = lit.length ? (px[k * 4] * px[k * 4 + 3]) / 65025 : 0.3; // a faint fill is white at low alpha
      if (tries < N * 8 && Math.random() > base + l ** 3 * (1 - base)) continue; // cubed: strokes keep their points, faint fills get few
      out.set([r.x + (k % w) + Math.random() - 0.5, r.y + Math.floor(k / w) + Math.random() - 0.5, 0.25 + l * 0.75], i * 3);
      i++;
    }
  }
  const strokes = (d: Draw) => (x: CanvasRenderingContext2D, w: number, h: number) => {
    x.clearRect(0, 0, w, h);
    Object.assign(x, { strokeStyle: "#fff", fillStyle: "#fff", lineWidth: 2.2, lineCap: "round", lineJoin: "round" });
    d(x, w, h);
  };

  let morph = { t: 1, dur: 1, last: 0 }, raf = 0, shakeT = 0, gainT = 0, flash = 0;
  function go(target: (out: Float32Array) => void, dur: number) {
    from.set(cur);
    target(to);
    morph = { t: 0, dur, last: performance.now() };
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - morph.last) / 1000);
    morph.last = now;
    u.time.value = now / 1000;
    if (morph.t < 1) {
      morph.t = Math.min(1, morph.t + dt / morph.dur);
      // each point leaves a little after the last, by its seed, and all arrive by the end
      for (let i = 0; i < N; i++) {
        const e = ease(Math.min(1, Math.max(0, (morph.t - seed[i] * 0.3) / 0.7)));
        for (let j = 0; j < 3; j++) cur[i * 3 + j] = from[i * 3 + j] + (to[i * 3 + j] - from[i * 3 + j]) * e;
      }
      pos.needsUpdate = true;
    }
    shakeT = Math.max(0, shakeT - dt);
    gainT = Math.max(0, gainT - dt);
    u.shake.value = shakeT > 0 ? Math.min(1, shakeT * 2.5) : 0;
    u.gain.value = 1 + flash * Math.min(1, gainT * 1.5);
    renderer.render(scene, camera);
  }

  const size = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    u.view.value.set(innerWidth, innerHeight);
  };
  size();

  return {
    // At `r`, a frame of `video`: the demo, as points, where the film shows it
    video(video: HTMLVideoElement | null, r: Rect, dur = 0) {
      const paint = (x: CanvasRenderingContext2D, w: number, h: number) => {
        x.clearRect(0, 0, w, h);
        if (video && video.readyState >= 2) x.drawImage(video, 0, 0, w, h);
        else (x.fillStyle = "#555"), x.fillRect(0, 0, w, h);
      };
      if (dur) go((out) => sample(r, paint, out, 0.15), dur);
      else (sample(r, paint, cur, 0.15), (pos.needsUpdate = true), (morph.t = 1));
    },
    // The figure for passage `i` in `r`; past the last figure, the points drift apart over the screen
    figure(i: number, r: Rect, dur = 1.3) {
      const d = figures[i];
      if (d) return go((out) => sample(r, strokes(d), out, 0.05), dur); // outlines take most points, fills only a scatter
      go((out) => {
        for (let k = 0; k < N; k++) out.set([Math.random() * innerWidth, Math.random() * innerHeight, 0.12 + Math.random() * 0.25], k * 3);
      }, dur * 1.4);
    },
    count: figures.length,
    // The database answers: accepted brightens the figure, refused shakes it and dims it
    answer(say: string) {
      if (say === "refused") (shakeT = 0.5), (flash = -0.55), (gainT = 1.2);
      else (flash = 0.8), (gainT = 1.2);
    },
    size,
    start: () => (cancelAnimationFrame(raf), (morph.last = performance.now()), (raf = requestAnimationFrame(frame))),
    dispose() {
      cancelAnimationFrame(raf);
      geo.dispose();
      (points.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
