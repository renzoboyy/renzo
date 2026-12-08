// Turns the heading's letters into a height map: 0.5 at their outline, rising
// to a soft, rounded top inside, like glass poured into them.

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (a: number, b: number, x: number) => {
  x = clamp((x - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

// Squared distance to the nearest zero, one line at a time (Felzenszwalb)
function distances(g: Float32Array, w: number, h: number) {
  const n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const line = (start: number, stride: number, length: number) => {
    for (let q = 0; q < length; q++) f[q] = g[start + q * stride];
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < length; q++) {
      let x;
      do {
        const r = v[k];
        x = (f[q] - f[r] + q * q - r * r) / (2 * (q - r));
      } while (x <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = x;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < length; q++) {
      while (z[k + 1] < q) k++;
      g[start + q * stride] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
}

// Two passes of a box blur
function blur(a: Float32Array, w: number, h: number, r: number) {
  const b = new Float32Array(a.length), n = 2 * r + 1;
  const go = (from: Float32Array, to: Float32Array, start: number, stride: number, length: number) => {
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += from[start + clamp(i, 0, length - 1) * stride];
    for (let i = 0; i < length; i++) {
      to[start + i * stride] = sum / n;
      sum += from[start + clamp(i + r + 1, 0, length - 1) * stride] - from[start + clamp(i - r, 0, length - 1) * stride];
    }
  };
  for (let i = 0; i < 2; i++) {
    for (let y = 0; y < h; y++) go(a, b, y * w, 1, w);
    for (let x = 0; x < w; x++) go(b, a, x, w, h);
  }
}

export function castName(heading: HTMLElement, dpr: number) {
  const css = getComputedStyle(heading), em = parseFloat(css.fontSize), origin = heading.getBoundingClientRect();
  // Everything below is relative to the heading, with room around it for the rounded edge
  const pad = em * 0.2, width = origin.width + pad * 2, height = origin.height + pad * 2;
  const scale = Math.min(dpr, 1500 / width), w = Math.round(width * scale), h = Math.round(height * scale);
  const sheet = document.createElement("canvas");
  sheet.width = w;
  sheet.height = h;
  const ctx = sheet.getContext("2d", { willReadFrequently: true })!;
  ctx.scale(scale, scale);
  ctx.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  ctx.letterSpacing = css.letterSpacing;
  const m = ctx.measureText("H"), text = heading.firstChild!, range = document.createRange();
  let right = 0;
  for (const word of text.textContent!.matchAll(/\S+/g)) {
    range.setStart(text, word.index);
    range.setEnd(text, word.index + word[0].length);
    const r = range.getBoundingClientRect();
    right = Math.max(right, r.right - origin.left);
    const baseline = r.top - origin.top + (r.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    ctx.fillText(word[0], r.left - origin.left + pad, baseline + pad);
  }

  const px = ctx.getImageData(0, 0, w, h).data;
  const outside = new Float32Array(w * h), within = new Float32Array(w * h), ink: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const a = px[i * 4 + 3] / 255;
    outside[i] = a > 0.99 ? 0 : a < 0.01 ? 1e12 : Math.max(0, 0.5 - a) ** 2;
    within[i] = a < 0.01 ? 0 : a > 0.99 ? 1e12 : Math.max(0, a - 0.5) ** 2;
    if (a > 0.5) ink.push(i);
  }
  distances(outside, w, h);
  distances(within, w, h);

  // Inflate the letters like a soap film: round everywhere, with no ridge down the middle
  const c = Math.max(1, Math.round((scale * em) / 90)), W = Math.ceil(w / c), H = Math.ceil(h / c);
  const film = new Float32Array(W * H), open: number[] = [];
  for (let j = 1; j < H - 1; j++)
    for (let i = 1; i < W - 1; i++)
      if (within[Math.min(h - 1, j * c + (c >> 1)) * w + Math.min(w - 1, i * c + (c >> 1))] > 0) open.push(j * W + i);
  const load = (c / scale) ** 2 / (em * 0.075);
  for (let n = 0; n < 160; n++)
    for (const k of open) film[k] += 1.6 * ((film[k - 1] + film[k + 1] + film[k - W] + film[k + W] + load) / 4 - film[k]);
  blur(film, W, H, 1);

  const field = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const d = (Math.sqrt(within[i]) - Math.sqrt(outside[i])) / scale;
    const x = clamp(((i % w) + 0.5) / c - 0.5, 0, W - 1.001), y = clamp((Math.floor(i / w) + 0.5) / c - 0.5, 0, H - 1.001);
    const k = (y | 0) * W + (x | 0), a = x % 1, b = y % 1;
    const puff = (film[k] * (1 - a) + film[k + 1] * a) * (1 - b) + (film[k + W] * (1 - a) + film[k + W + 1] * a) * b;
    field[i] = clamp(0.5 + (d + (puff - d) * smooth(0, em * 0.03, d) + em * 0.004) / (em * 0.1), 0, 1.1);
  }
  blur(field, w, h, Math.max(1, Math.round(em * 0.005 * scale)));

  return {
    field, w, h, em, pad, width, height, right,
    area: ink.length / scale ** 2,
    // A point inside the letters; n runs from 0 to 1
    point: (n: number): [number, number] => {
      const at = ink[Math.floor(n * ink.length)];
      return [(at % w) / scale - pad, Math.floor(at / w) / scale - pad];
    },
  };
}
