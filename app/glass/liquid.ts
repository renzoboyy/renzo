import { createFluid } from "./fluid";
import { reducedMotion } from "./motion";
import { castName } from "./name";
import { DOT_F, DOT_V, FULL_V, GLASS_F } from "./shaders";

// One body of glass for the whole page. It starts as the name. Scrolling gathers
// it into a blob, which travels down and becomes each element marked data-glass:
// a project's window, the sheet over the code, then the Dock.
//
// At rest a shape is drawn from its exact outline. In between, the glass is a gel
// of DOTS soft dots that each know their place in every shape.

const DOTS = 1400;
const DT = 1 / 60;
// The canvas reaches this much past the screen, so fast scrolling never shows its edge
const OVERSCAN = 0.12;
// The map of where the words are has one pixel for this many on the page
const COARSE = 4;
const KINDS = { dock: 0, window: 1, sheet: 2 };

type Point = [number, number];
type Dot = {
  x: number; y: number; weight: number; tint: number;
  // Its place in each shape, in the page's pixels
  to: Point[];
  // Its place in a square (u, v) and in the blob (r, cos, sin, angle)
  u: number; v: number; r: number; cos: number; sin: number; angle: number;
};
type Stop = {
  el: HTMLElement; kind: number;
  x: number; y: number; w: number; h: number; cx: number; cy: number; corner: number;
  // How much further than in the name the glass is spread
  spread: number;
  // It holds this shape between these scroll positions
  from: number; till: number;
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  x = clamp((x - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "program");
  const at = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    uniform(name: string) {
      if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name));
      return at.get(name)!;
    },
  };
}

// `page` holds the canvas and everything the glass becomes. Where WebGL 2 isn't
// available nothing happens: the plain name and the dark CSS windows stay.
export async function mountLiquid(page: HTMLElement, canvas: HTMLCanvasElement, gone: () => boolean) {
  await document.fonts.ready;
  if (gone()) return;
  const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance" })!;
  if (!gl?.getExtension("EXT_color_buffer_float")) return;

  const still = reducedMotion();
  const heading = page.querySelector("h1")!;
  const shapes = [...page.querySelectorAll<HTMLElement>("[data-glass]")];
  const glass = link(gl, FULL_V, GLASS_F), dots = link(gl, DOT_V, DOT_F);

  const full = gl.createBuffer(), cloud = gl.createBuffer(), target = gl.createFramebuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, full);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  const texture = (min: number) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  const nameMap = texture(gl.LINEAR_MIPMAP_LINEAR), dropMap = texture(gl.LINEAR_MIPMAP_LINEAR);
  const meltMap = texture(gl.LINEAR), filmMap = texture(gl.LINEAR_MIPMAP_LINEAR), wordMap = texture(gl.LINEAR);

  const gel: Dot[] = Array.from({ length: DOTS }, () => ({
    x: 0, y: 0, weight: 0, tint: 1, to: [], u: 0, v: 0, r: 0, cos: 0, sin: 0, angle: 0,
  }));
  const packed = new Float32Array(DOTS * 4);
  const core = { x: 0, y: 0, vx: 0, vy: 0 };
  const pointer = { x: 0, y: 0, on: false };
  let was: { x: number; y: number } | null = null;

  let name: ReturnType<typeof castName>, fluid: ReturnType<typeof createFluid>;
  let stops: Stop[] = [], spin: Dot[] = [];
  let nameX = 0, nameY = 0, radius = 0;
  let vw = 0, vh = 0, over = 0, height = 0, dpr = 1, dropW = 0, dropH = 0, small = false, gutter = 0;
  let title = 0, rim = 0;
  // Below 1 when the device can't keep up at full sharpness
  let quality = 1;
  // `progress` 1.4 is on the way from the second shape to the third
  let progress = 0, time = 0, leg = 0, t = 0, ball = 0, spread = 1, size = 1, pale = 0, shown = 0, crossed = 0;
  // 1 when the shape is dark and has white words on it, 0 when it's clear and they're black
  let ink = 0;
  let words: { x: number; y: number; w: number; h: number }[] = [];

  /* ── Measuring ── */

  // Melts the glass over the code once by itself, the first time it's there
  const CROSSING = 2.4;

  function fit() {
    vw = document.documentElement.clientWidth;
    vh = innerHeight;
    small = vw < 761;
    over = Math.round(vh * OVERSCAN);
    height = vh + over * 2;
    dpr = Math.min(devicePixelRatio || 1, 1.75) * quality;
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(height * dpr);
    dropW = Math.round(vw / 2);
    dropH = Math.round(height / 2);
    gl.bindTexture(gl.TEXTURE_2D, dropMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, dropW, dropH, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dropMap, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function cast() {
    name = castName(heading, dpr);
    radius = Math.sqrt(name.area / Math.PI) * 0.9;
    gl.bindTexture(gl.TEXTURE_2D, nameMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, name.w, name.h, 0, gl.RED, gl.FLOAT, name.field);
    gl.generateMipmap(gl.TEXTURE_2D);
    fluid = createFluid(vw, height, small ? 7 : Math.max(9, vw / 160), Math.min(name.em * 1.1, 240));
    was = null;

    // Left stays left and top stays top, so the name folds into the blob without crossing itself
    const letters = gel.map((dot, i) => ({ dot, at: name.point((i + 0.5) / DOTS) }));
    letters.forEach(({ dot, at }) => (dot.to = [at]));
    const columns = Math.round(Math.sqrt(DOTS)), each = Math.ceil(DOTS / columns);
    letters.sort((a, b) => a.at[0] - b.at[0]);
    for (let c = 0; c < columns; c++) {
      const column = letters.slice(c * each, (c + 1) * each).sort((a, b) => a.at[1] - b.at[1]);
      column.forEach(({ dot }, j) => {
        dot.u = ((c + 0.5) / columns) * 2 - 1;
        dot.v = ((j + 0.5) / column.length) * 2 - 1;
      });
    }
    for (const dot of gel) {
      const { u, v } = dot, wide = Math.abs(u) > Math.abs(v), q = Math.PI / 4;
      dot.r = Math.max(Math.abs(u), Math.abs(v));
      dot.angle = wide ? q * (v / u) + (u < 0 ? Math.PI : 0) : 2 * q - q * (u / (v || 1e-6)) + (v < 0 ? Math.PI : 0);
      dot.cos = Math.cos(dot.angle);
      dot.sin = Math.sin(dot.angle);
    }
    spin = [...gel].sort((a, b) => Math.atan2(a.sin, a.cos) - Math.atan2(b.sin, b.cos));
  }

  // Cheap enough to run whenever the page changes height, as when a write-up is opened
  function place() {
    const origin = page.getBoundingClientRect();
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    };
    const H = rect(heading), last = document.documentElement.scrollHeight - vh, moved: Point = [H.x - nameX, H.y - nameY];
    nameX = H.x;
    nameY = H.y;
    gutter = rect(page.querySelector("main")!).x;
    stops = [{ el: heading, kind: 0, ...H, cx: H.x + name.right / 2, cy: H.y + H.h / 2, corner: 0, spread: 1, from: 0, till: 8 }];
    for (const dot of gel) dot.to = [[dot.to[0][0] + moved[0], dot.to[0][1] + moved[1]]];

    for (const el of shapes) {
      const F = rect(el), kind = KINDS[el.dataset.glass as keyof typeof KINDS], n = stops.length;
      const cx = F.x + F.w / 2, cy = F.y + F.h / 2;
      if (kind === KINDS.window) {
        const inner = el.querySelector("video")!.getBoundingClientRect();
        title = inner.top - origin.top - F.y;
        rim = inner.left - origin.left - F.x;
      }
      stops.push({
        el, kind, ...F, cx, cy,
        corner: Math.min(parseFloat(getComputedStyle(el).borderRadius), F.h / 2),
        spread: kind === KINDS.sheet ? Math.max(1, (F.w * F.h) / name.area) : 1,
        from: Math.min(cy - vh * 0.62, last - 4),
        till: kind === KINDS.dock ? Infinity : cy - vh * 0.25,
      });
      if (kind === KINDS.window) {
        // The blob opens from the middle: whatever faced a side of the window becomes that
        // side. Clockwise from the middle of the left one, as the angles run.
        const x0 = F.x + rim / 2, x1 = F.x + F.w - rim / 2, y0 = F.y + title / 2, y1 = F.y + F.h - rim / 2, ym = (y0 + y1) / 2, side = 15;
        const sides = ([
          [x0, ym, x0, y0, side, rim],
          [x0, y0, x1, y0, title, title * 0.75],
          [x1, y0, x1, y1, side, rim],
          [x1, y1, x0, y1, side, rim],
          [x0, y1, x0, ym, side, rim],
        ] as const).map(([ax, ay, bx, by, share, deep]) => ({ ax, ay, bx, by, deep, mass: Math.hypot(bx - ax, by - ay) * share }));
        const total = sides.reduce((sum, s) => sum + s.mass, 0);
        spin.forEach((dot, i) => {
          let m = ((i + 0.5) / DOTS) * total, s = 0;
          while (s < 4 && m > sides[s].mass) m -= sides[s++].mass;
          const { ax, ay, bx, by, deep, mass } = sides[s], along = m / mass;
          const off = (((i * 0.6180339) % 1) - 0.5) * deep, flat = ay === by;
          dot.to[n] = [mix(ax, bx, along) + (flat ? 0 : off), mix(ay, by, along) + (flat ? off : 0)];
        });
      } else {
        const edge = name.em * 0.03, r = stops[n].corner;
        for (const dot of gel) {
          // Keeps clear of the rounded ends
          const out = Math.max(0, Math.abs(dot.v) * (F.h / 2) - F.h / 2 + r) / r, inset = r - r * Math.sqrt(Math.max(0, 1 - out * out));
          dot.to[n] = [cx + dot.u * (F.w / 2 - inset - edge), cy + dot.v * (F.h / 2 - edge) * (kind === KINDS.dock ? 0.85 : 1)];
        }
      }
    }
    filmed = "";

    // Every line of text the glass can pass behind, and the play buttons
    words = [...page.querySelectorAll(".win button")].map(rect);
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT), range = document.createRange();
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement!;
      if (el.closest("h1, pre, .bar, .ink, .sr-only") || (el.closest("details:not([open])") && !el.closest("summary"))) continue;
      range.selectNodeContents(walker.currentNode);
      for (const r of range.getClientRects()) words.push({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
    }
    worded = NaN;
  }

  /* ── Motion ── */

  function goal() {
    let n = 0;
    while (n < stops.length - 1 && scrollY > stops[n].till) {
      const { till } = stops[n], { from } = stops[n + 1];
      if (scrollY < from) return n + (scrollY - till) / (from - till);
      n++;
    }
    return n;
  }

  // `jump` puts everything where it's going at once: on load, part-way down the page
  function step(dt: number, jump = false) {
    const want = still ? 0 : goal(), left = want - progress;
    time += dt;
    // Following a link past several shapes: don't act out each one
    progress = jump || Math.abs(left) < 0.0005 ? want : progress + left * (Math.abs(left) > 1.2 ? 0.25 : 0.085);
    leg = Math.min(Math.floor(progress), stops.length - 2);
    t = progress - leg;
    const A = stops[leg], B = stops[leg + 1], trip = Math.max(1, B.from - A.till);

    // It gathers and opens over the same stretch of scrolling however long the trip
    const g = leg ? Math.min(0.36, (vh * 0.45) / trip) : 0.27, o = 1 - Math.min(0.36, (vh * 0.42) / trip);
    const gather = smooth(0, g, t), open = smooth(o, 1, t);
    ball = gather * (1 - open);

    // On a short trip it swings wide of the words. On a long one, past a whole write-up, it
    // shrinks and keeps to the margin; with no margin to speak of it hangs half off the edge.
    const long = leg ? smooth(0.8, 1.3, trip / vh) : 0, right = small || leg % 2 === 0, aside = smooth(g * 0.3, g * 1.2, t) * (1 - smooth(o - 0.06, 1, t));
    const go = smooth(0.1, 0.86, t), swing = vw * 0.2 * (right ? 1 : -1) * Math.sin(Math.PI * go) ** 1.2;
    const margin = Math.max(gutter * 0.5, small ? 14 : 24);
    const cx = mix(mix(A.cx, B.cx, go) + swing, mix(mix(A.cx, B.cx, smooth(0.4, 0.6, t)), right ? vw - margin : margin, aside), long);
    const cy = mix(A.cy, B.cy, mix(go, t, long));
    size = 1 - long * aside * (1 - clamp((gutter * 0.42) / radius, small ? 0.8 : 0.42, 1));
    pale = aside * mix(small ? 0.55 : 0, 1 - smooth(90, 150, gutter), long);

    if (jump) Object.assign(core, { x: cx, y: cy, vx: 0, vy: 0 });
    core.vx += ((cx - core.x) * 62 - core.vx * 10) * dt;
    core.vy += ((cy - core.y) * 62 - core.vy * 10) * dt;
    core.x += core.vx * dt;
    core.y += core.vy * dt;
    // However fast the page goes by, it's never left far behind
    if (ball > 0.5) core.y = clamp(core.y, scrollY - radius, scrollY + vh + radius);

    // Moving stretches it along its path and narrows its tail; at rest it only breathes
    const speed = Math.hypot(core.vx, core.vy), stretch = 0.42 * (1 - Math.exp(-speed / (name.em * 5)));
    const dx = speed > 1 ? core.vx / speed : 0, dy = speed > 1 ? core.vy / speed : 1, R = radius * size;
    const weight = smooth(0, 0.07, t) * (1 - smooth(0.94, 1, t));
    const tint = Math.max(1 - smooth(g * 0.15, g * 1.05, t), smooth(mix(o, 1, 0.3), mix(o, 1, 0.9), t), 0.16);
    spread = mix(mix(A.spread, size * size, gather), B.spread, open);
    const follow = jump ? 1 : 0.2;
    for (const dot of gel) {
      const { angle } = dot, a = dot.to[leg], b = dot.to[leg + 1];
      const r = R * dot.r * (1 + 0.075 * Math.sin(2 * angle + time * 0.9) + 0.055 * Math.sin(3 * angle - time * 1.15) + 0.02 * Math.sin(5 * angle + time * 0.8));
      const ex = dot.cos * r, ey = dot.sin * r, along = ex * dx + ey * dy, across = ey * dx - ex * dy, back = Math.max(0, -along / R);
      const l = along * (1 + stretch * (1 + 0.5 * back)), c = (across / (1 + stretch)) * (1 - 0.9 * stretch * back);
      const x = mix(a[0], core.x + l * dx - c * dy, gather), y = mix(a[1], core.y + l * dy + c * dx, gather);
      dot.x += (mix(x, b[0], open) - dot.x) * follow;
      dot.y += (mix(y, b[1], open) - dot.y) * follow;
      dot.weight = weight;
      dot.tint = tint;
    }

    // It arrives clear and only then turns dark, as its words turn white
    const dark = outline() > 0.85 ? 1 : 0;
    ink = jump || Math.abs(dark - ink) < 0.01 ? dark : ink + (dark - ink) * 0.2;

    // The pointer's push reaches right through the sheet over the code
    const sheet = nearest().kind === KINDS.sheet && outline() > 0.99 ? nearest() : null;
    let at = pointer.on ? { x: pointer.x, y: pointer.y + over } : null;
    const inside = at && sheet && at.x > sheet.x && at.x < sheet.x + sheet.w && at.y - over + scrollY > sheet.y && at.y - over + scrollY < sheet.y + sheet.h;
    if (inside) crossed = CROSSING;
    else if (sheet && crossed < CROSSING) {
      crossed += dt;
      const k = smooth(0, 1, crossed / CROSSING);
      at = { x: sheet.x + sheet.w * mix(0.1, 0.72, k), y: sheet.y - scrollY + over + sheet.h * (0.6 - 0.3 * Math.sin(k * Math.PI)) };
    }
    if (at) {
      const push = sheet ? (small ? 62 : 104) / (0.21 * Math.min(name.em * 1.1, 240)) : 1;
      if (was && (was.x !== at.x || was.y !== at.y || sheet || fluid.awake())) fluid.stroke(was.x, was.y, at.x, at.y, push);
    }
    was = at;
    fluid.step(dt);
  }

  // The shape it's nearest to, and how much of its exact outline is there
  const nearest = () => stops[t < 0.5 && leg ? leg : leg + 1];
  const outline = () => (still ? 0 : t < 0.5 && leg ? 1 - smooth(0, 0.1, t) : smooth(0.88, 1, t));

  /* ── Drawing ── */

  const film = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  film.canvas.width = 512;
  film.canvas.height = 288;
  let filmed = "";
  // Copies what's behind the glass, so its edges can bend it
  function shoot(stop: Stop) {
    const video = stop.el.querySelector("video"), code = stop.kind === KINDS.sheet;
    if (!video && !code) return;
    const ready = video && video.readyState > 1;
    const now = `${stops.indexOf(stop)} ${ready ? video.currentTime : ""}`;
    if (now === filmed) return;
    filmed = now;
    film.setTransform(1, 0, 0, 1, 0, 0);
    film.fillStyle = code ? "#fff" : "#ddd";
    film.fillRect(0, 0, 512, 288);
    if (ready) film.drawImage(video, 0, 0, 512, 288);
    if (code) {
      const origin = stop.el.getBoundingClientRect();
      film.setTransform(512 / stop.w, 0, 0, 288 / stop.h, 0, 0);
      film.fillStyle = "#000";
      for (const pre of stop.el.querySelectorAll("pre")) {
        const css = getComputedStyle(pre), r = pre.getBoundingClientRect(), line = parseFloat(css.lineHeight);
        film.font = `700 ${css.fontSize} ${css.fontFamily}`;
        if (r.width) pre.textContent!.split("\n").forEach((text, i) => film.fillText(text, r.left - origin.left, r.top - origin.top + (i + 0.72) * line, r.width));
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, filmMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, film.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  const map = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  let worded = NaN;
  // Marks where the words are on the canvas, fading out around them
  function mark(top: number) {
    if (worded === top) return;
    worded = top;
    map.canvas.width = Math.ceil(vw / COARSE);
    map.canvas.height = Math.ceil(height / COARSE);
    map.scale(map.canvas.width / vw, map.canvas.height / height);
    map.fillRect(0, 0, vw, height);
    map.globalCompositeOperation = "lighten";
    const near = words.filter(({ y, h }) => y + h > top - 50 && y < top + height + 50);
    for (let i = 1; i <= 9; i++) {
      const pad = 46 - i * 4, v = Math.round(255 * smooth(0, 9, i));
      map.fillStyle = `rgb(${v} ${v} ${v})`;
      for (const { x, y, w, h } of near) map.fillRect(x - pad, y - top - pad, w + pad * 2, h + pad * 2);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map.canvas);
  }

  function draw() {
    // Moved with the page, so it can't slip against the words between frames
    const top = (still ? 0 : scrollY) - over, stop = nearest(), formed = outline();
    canvas.style.transform = `translateY(${top}px)`;
    shown = scrollY;

    // Softer as a blob, so its edge is round and deep
    const wide = name.em * (0.085 + 0.06 * ball * Math.sqrt(size)), gain = ((name.area / DOTS) * spread * 2.56) / wide ** 2;
    gel.forEach((dot, i) => packed.set([dot.x, dot.y - top, dot.weight * gain, dot.tint], i * 4));
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, dropW, dropH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(dots.program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, cloud);
    gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STREAM_DRAW);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.uniform2f(dots.uniform("view"), vw, height);
    gl.uniform1f(dots.uniform("radius"), wide);
    gl.uniform1f(dots.uniform("scale"), dropW / vw);
    gl.drawArrays(gl.POINTS, 0, DOTS);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(glass.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, full);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const { uniform } = glass;
    [nameMap, dropMap, meltMap, filmMap, wordMap].forEach((map, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.uniform1i(uniform(["name", "drops", "melt", "film", "words"][i]), i);
      if (map === dropMap) gl.generateMipmap(gl.TEXTURE_2D);
      if (map === meltMap) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, fluid.W, fluid.H, 0, gl.RGBA, gl.FLOAT, fluid.cells());
      if (map === filmMap) shoot(stop);
      if (map === wordMap) mark(top);
    });
    gl.uniform2f(uniform("view"), vw, height);
    gl.uniform4f(uniform("box"), nameX - name.pad, nameY - name.pad, name.width, name.height);
    gl.uniform4f(uniform("frame"), stop.x, stop.y, stop.w, stop.h);
    gl.uniform4f(uniform("ball"), core.x, core.y, radius * size * 1.08, smooth(0.55, 1, ball));
    // Shapes with words or buttons on them only dent; the sheet opens right up
    const thin = mix(1.1, stop.kind === KINDS.sheet ? 2.4 : 0.3, formed);
    const values = {
      dpr, top, em: name.em, gone: leg ? 1 : smooth(0, 0.13, t), formed, kind: stop.kind, title, rim, corner: stop.corner, thin, pale,
      ink: !leg && t < 0.5 ? 1 : ink, // the name is always dark
      shy: leg ? 1 - ink : smooth(0, 0.08, t) * (1 - ink),
    };
    for (const [key, value] of Object.entries(values)) gl.uniform1f(uniform(key), value);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const s of stops) s.el.classList.toggle("formed", s === stop && formed > 0.85);
  }

  /* ── Running ── */

  const ctl = new AbortController(), on = { signal: ctl.signal, passive: true };
  let frame = 0, last = 0, spare = 0, slow = 0, lift = 0, resize = 0;

  function everything() {
    fit();
    cast();
    nameX = nameY = 0;
    place();
    step(0, true);
    draw();
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    const gap = Math.min((now - (last || now)) / 1000, 0.2);
    last = now;
    // At rest in a shape there's nothing to draw until the page or its video moves
    const video = nearest().el.querySelector("video");
    const resting = progress === goal() && (t === 0 || t === 1) && (ink === 0 || ink === 1) && shown === scrollY && !fluid.awake();
    const waiting = nearest().kind === KINDS.sheet && outline() > 0.99 && crossed < CROSSING;
    const moved = pointer.on && (!was || was.x !== pointer.x || was.y !== pointer.y + over);
    const hovering = pointer.on && nearest().kind === KINDS.sheet && outline() > 0.99;
    if (resting && !waiting && !moved && !hovering && (!video || video.paused)) return;
    // Half a second of slow frames: render fewer pixels (twice at most, as some
    // phones hold every page to 30 frames to save power)
    slow = gap > 0.024 && gap < 0.1 ? slow + gap : Math.max(0, slow - gap);
    if (slow > 0.5 && quality > 0.7) {
      quality *= 0.8;
      slow = 0;
      fit();
    }
    for (spare = Math.min(spare + gap, 0.1); spare >= DT; spare -= DT) step(DT);
    draw();
  }

  const stop = () => {
    cancelAnimationFrame(frame);
    clearTimeout(lift);
    clearTimeout(resize);
    grown.disconnect();
    ctl.abort();
    page.classList.remove("live", "still");
    for (const s of stops) s.el.classList.remove("formed");
  };

  // A write-up opening moves everything below it
  const grown = new ResizeObserver(() => {
    if (document.documentElement.clientWidth !== vw) return; // a full re-measure is coming
    place();
    draw();
  });

  everything();
  page.classList.add("live");
  if (still) page.classList.add("still");
  else frame = requestAnimationFrame(loop);
  grown.observe(page);

  const track = (e: PointerEvent) => {
    clearTimeout(lift);
    Object.assign(pointer, { x: e.clientX, y: e.clientY, on: true });
  };
  const leave = () => (pointer.on = false);
  if (!still) {
    addEventListener("pointermove", track, on);
    addEventListener("pointerdown", track, on);
    document.documentElement.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && leave(), on);
    addEventListener("pointercancel", leave, on);
    addEventListener("pointerup", (e) => {
      if (e.pointerType !== "mouse") lift = window.setTimeout(leave, 300);
    }, on);
  }
  addEventListener("resize", () => {
    clearTimeout(resize);
    resize = window.setTimeout(() => {
      // Not for a phone's address bar sliding away
      if (document.documentElement.clientWidth === vw && Math.abs(innerHeight - vh) < (small ? 140 : 1)) return;
      everything();
    }, 120);
  }, on);
  canvas.addEventListener("webglcontextlost", stop, on);

  // For checking single frames by hand: scroll somewhere, run some steps, follow a path, and hold
  if (process.env.NODE_ENV === "development")
    Object.assign(window, {
      hold(y: number, steps = 120, path: Point[] = []) {
        cancelAnimationFrame(frame);
        scrollTo({ top: y, behavior: "instant" });
        pointer.on = false;
        for (let i = 0; i < steps; i++) step(DT);
        for (const [px, py] of path) {
          Object.assign(pointer, { x: px, y: py, on: true });
          step(DT);
        }
        draw();
        return { progress, scroll: scrollY, stops: stops.map((s) => [Math.round(s.from), Math.round(s.till)]) };
      },
    });
  return stop;
}
