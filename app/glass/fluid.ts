// A small, thick fluid on a grid over the screen. The pointer thins the glass
// where it goes and drags it along; the gap closes again in about a second.

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// `cell` is the grid's spacing and `unit` the size of the push, both in pixels
export function createFluid(width: number, height: number, cell: number, unit: number) {
  const W = Math.ceil(width / cell) + 1, H = Math.ceil(height / cell) + 1, N = W * H;
  // Per cell, for the shader: how thin the glass is, then how far it's been dragged (x, y)
  let cells = new Float32Array(N * 4), next = new Float32Array(N * 4);
  // Flow, in cells per step
  let u = new Float32Array(N), v = new Float32Array(N), nu = new Float32Array(N), nv = new Float32Array(N);
  const pressure = new Float32Array(N), spread = new Float32Array(N);
  let awake = 0;

  // The pointer went from one point to another during this step
  function stroke(x0: number, y0: number, x1: number, y1: number, size = 1) {
    awake = 3;
    const r = unit * size, reach = r * 0.7;
    const steps = Math.min(10, 1 + Math.floor(Math.hypot(x1 - x0, y1 - y0) / (r * 0.1)));
    const fx = clamp((x1 - x0) / cell, -3, 3), fy = clamp((y1 - y0) / cell, -3, 3);
    for (let s = 1; s <= steps; s++) {
      const x = x0 + ((x1 - x0) * s) / steps, y = y0 + ((y1 - y0) * s) / steps;
      for (let j = Math.max(1, Math.floor((y - reach) / cell)); j < Math.min(H - 1, (y + reach) / cell); j++)
        for (let i = Math.max(1, Math.floor((x - reach) / cell)); i < Math.min(W - 1, (x + reach) / cell); i++) {
          const k = j * W + i;
          const r2 = (((i + 0.5) * cell - x) ** 2 + ((j + 0.5) * cell - y) ** 2) / r ** 2;
          const thin = 0.56 * Math.exp(-((r2 / 0.05) ** 1.35)), pull = Math.exp(-r2 / 0.06) * 0.2;
          if (thin > cells[k * 4]) cells[k * 4] += (thin - cells[k * 4]) * 0.24;
          u[k] += (fx - u[k]) * pull;
          v[k] += (fy - v[k]) * pull;
        }
    }
  }

  function step(dt: number) {
    if (awake <= 0) return;
    awake -= dt;
    if (awake <= 0) {
      for (const a of [cells, u, v, pressure]) a.fill(0);
      return;
    }
    // Keep the flow from piling up anywhere
    for (let j = 1; j < H - 1; j++)
      for (let i = 1; i < W - 1; i++) {
        const k = j * W + i;
        spread[k] = 0.5 * (u[k + 1] - u[k - 1] + v[k + W] - v[k - W]);
        pressure[k] *= 0.8;
      }
    for (let n = 0; n < 10; n++)
      for (let j = 1; j < H - 1; j++)
        for (let i = 1; i < W - 1; i++) {
          const k = j * W + i;
          pressure[k] = (pressure[k - 1] + pressure[k + 1] + pressure[k - W] + pressure[k + W] - spread[k]) / 4;
        }
    for (let j = 1; j < H - 1; j++)
      for (let i = 1; i < W - 1; i++) {
        const k = j * W + i;
        u[k] -= 0.5 * (pressure[k + 1] - pressure[k - 1]);
        v[k] -= 0.5 * (pressure[k + W] - pressure[k - W]);
      }
    // Carry everything along the flow, then let the glass close and settle
    const calm = Math.exp(-dt * 6), back = Math.exp(-dt * 3);
    for (let j = 1; j < H - 1; j++)
      for (let i = 1; i < W - 1; i++) {
        const k = j * W + i;
        const x = clamp(i - u[k], 0, W - 1.001), y = clamp(j - v[k], 0, H - 1.001);
        const i0 = x | 0, j0 = y | 0, s = x - i0, t = y - j0, a = j0 * W + i0;
        const wa = (1 - s) * (1 - t), wb = s * (1 - t), wc = (1 - s) * t, wd = s * t;
        const read = (f: Float32Array, m: number, o: number) =>
          f[a * m + o] * wa + f[(a + 1) * m + o] * wb + f[(a + W) * m + o] * wc + f[(a + W + 1) * m + o] * wd;
        nu[k] = read(u, 1, 0) * calm;
        nv[k] = read(v, 1, 0) * calm;
        const around = cells[(k - 1) * 4] + cells[(k + 1) * 4] + cells[(k - W) * 4] + cells[(k + W) * 4];
        next[k * 4] = Math.max(0, read(cells, 4, 0) + (around - 4 * cells[k * 4]) * 0.12 - dt * 0.42);
        next[k * 4 + 1] = (read(cells, 4, 1) + u[k] * cell) * back;
        next[k * 4 + 2] = (read(cells, 4, 2) + v[k] * cell) * back;
      }
    [cells, next] = [next, cells];
    [u, nu] = [nu, u];
    [v, nv] = [nv, v];
  }

  return { W, H, stroke, step, cells: () => cells, awake: () => awake > 0 };
}
