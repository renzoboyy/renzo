// The scroll model as pure functions: how far the page is scrolled (in viewports),
// how far the helix has turned, and how open the end tiles are.
// Tile 0 is the intro, 1..N the projects, L = N + 1 the closing tile.

export const STEP = Math.PI / 12; // angle between tiles
export const OT = 0.4; // fraction of a tile step used to open or close an end tile
export const SD = 4; // opening slowdown
export const OV = OT * SD; // viewports the last opening is stretched over
// The ending, in viewports past S0 (the closing tile fully open), as Fojcik's: About in the shaft, a hard wipe to the
// cable riser and Skills, the riser rolling as the camera falls, a window opening in it onto a night city, and Contact there.
// Nothing of the ending shows until the closing tile fully covers the screen (S0); the dark comes up over DARK of
// scroll after it, and About climbs in from the very bottom at half the page's speed, as Contact does.
export const DARK = 0.6;
// About starts in when the closing tile is 90% open (the opening eases out, so about 0.9 viewports before S0), its
// first line (the block is centred) at the bottom edge, and climbs at half the page's speed, as every word past the
// drum does, to rest 1.3 viewports later
export const ABOUT_IN = -OV * 0.1 ** (1 / SD);
export const ABOUT = ABOUT_IN + 1.3;
// Everything after About keeps its old spacing from About's rest, so it follows About however early that comes
export const SWITCH = ABOUT + 1.25; // the wipe from About to Skills is halfway: About leaving above the line, Skills entering below it
export const WIPE = 1; // viewports of scroll the wipe line takes to cross the screen: it climbs with the page, one screen per viewport
// Skills rests. Close enough after the wipe that, rising at half speed, Skills comes in at the bottom before About has
// left the top, so some text is always on screen.
export const SKILLS = ABOUT + 2.3;
export const TURN = [ABOUT + 2.3, ABOUT + 4] as const; // the tower rolls about the view as the camera falls
export const OPEN = [ABOUT + 3.4, ABOUT + 4.8] as const; // the window onto the city grows from nothing to the whole screen
export const CORRIDOR = ABOUT + 5.6; // Contact rests: the end of the page
export const STAGES = 3;

export const layout = (N: number) => {
  const L = N + 1, S0 = L - OT + OV, SV = CORRIDOR;
  return { N, L, S0, SV, V: S0 + SV };
};
export type Layout = ReturnType<typeof layout>;

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

// Scroll progress (0..1) and viewports scrolled, for a tile in front
export const viewportsFromIndex = (lay: Layout, i: number) => (i >= lay.L ? lay.S0 : i);
export const progressFromIndex = (lay: Layout, i: number) => viewportsFromIndex(lay, i) / lay.V;

// The helix angle for v viewports scrolled: one tile per viewport, then the last
// 0.4 of a tile is eased out over 1.6 viewports so the closing tile opens slowly
export function rotationFromViewports(lay: Layout, v: number) {
  const t = v * STEP, o = (lay.L - OT) * STEP;
  const a = 1 - (1 - clamp((t - o) / (OV * STEP))) ** SD;
  return Math.min(t, o) + a * OT * STEP;
}

// How open an end tile is for a rotation (1 = fills the screen)
export function boundaryOpenness(lay: Layout, i: number, rot: number) {
  const n = OT * STEP;
  if (i === 0) return clamp(1 - rot / n);
  if (i === lay.L) return clamp((rot - lay.L * STEP + n) / n);
  return 0;
}

// Where scrolling settles: every tile before the last. Past the drum nothing settles: the ending is pure scrub,
// moving only as far as the scroll does
export function snapViewports(lay: Layout) {
  const out: number[] = [];
  for (let i = 0; i < lay.L; i++) out.push(i);
  return out;
}
// Where the arrow and page keys go: the tiles, then About, Skills and Contact
export const keyStops = (lay: Layout) => [...snapViewports(lay), lay.S0 + ABOUT, lay.S0 + SKILLS, lay.V];
// Where each stage rests
export const stageStop = (lay: Layout, k: number) => (k <= 0 ? lay.S0 + ABOUT : k === 1 ? lay.S0 + SKILLS : lay.V);

// The hard wipe: 0 is all About, 1 is all Skills. The line climbs from the bottom of the screen.
export const wipeAt = (lay: Layout, v: number) => clamp((v - lay.S0 - SWITCH + WIPE / 2) / WIPE);
export const activeIndex = (lay: Layout, v: number) => clamp(Math.ceil(v - 1.5), 0, lay.N - 1);
export const stageAt = (lay: Layout, v: number) => (v >= lay.S0 + (OPEN[0] + OPEN[1]) / 2 ? 2 : v >= lay.S0 + SWITCH ? 1 : 0);
// How far the riser has rolled (0..1, eased) and how open the window onto the city is (0..1)
// (1 at TURN[1]): it eases in, then keeps turning at the same rate, never coming to a stop while the tower is in view
export const turnAt = (lay: Layout, v: number) => {
  const t = Math.max(0, (v - lay.S0 - TURN[0]) / (TURN[1] - TURN[0]));
  return (t < 0.5 ? t * t : t - 0.25) / 0.75;
};
export const portalAt = (lay: Layout, v: number) => clamp((v - lay.S0 - OPEN[0]) / (OPEN[1] - OPEN[0]));
// How far through the ending's travel the camera is, 0..1
export const corridorAt = (lay: Layout, v: number) => clamp((v - lay.S0) / (lay.V - lay.S0));

export function selfCheck() {
  const lay = layout(3), near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  console.assert(lay.L === 4 && near(lay.S0, 5.2) && near(lay.V, lay.S0 + CORRIDOR), "layout");
  for (let i = 0; i < lay.L; i++) console.assert(near(rotationFromViewports(lay, i), i * STEP), `rotation at tile ${i}`);
  console.assert(near(rotationFromViewports(lay, lay.S0), lay.L * STEP), "rotation at S0");
  console.assert(near(rotationFromViewports(lay, lay.V), lay.L * STEP), "rotation stays after S0");
  console.assert(near(boundaryOpenness(lay, 0, 0), 1), "hero open at the top");
  console.assert(near(boundaryOpenness(lay, 0, OT * STEP), 0), "hero shut by 0.4 of a tile");
  console.assert(near(boundaryOpenness(lay, lay.L, lay.L * STEP), 1), "last tile open at L");
  console.assert(near(boundaryOpenness(lay, lay.L, (lay.L - 1) * STEP), 0), "last tile shut before");
  console.assert(near(progressFromIndex(lay, lay.L), lay.S0 / lay.V) && near(progressFromIndex(lay, 2), 2 / lay.V), "progress");
  console.assert(activeIndex(lay, 1) === 0 && activeIndex(lay, 2) === 1 && activeIndex(lay, 3) === 2 && activeIndex(lay, 9) === 2 && activeIndex(lay, 0) === 0, "active index");
  console.assert(snapViewports(lay).length === lay.L && !snapViewports(lay).includes(lay.L), "no snap at the last index or past it");
  console.assert(keyStops(lay).length === lay.L + STAGES, "keys reach About, Skills and Contact");
  console.assert(near(stageStop(lay, 0), lay.S0 + ABOUT) && near(stageStop(lay, 1), lay.S0 + SKILLS) && near(stageStop(lay, 2), lay.V), "stage stops");
  console.assert(stageAt(lay, lay.S0) === 0 && stageAt(lay, lay.S0 + SWITCH - 0.01) === 0 && stageAt(lay, lay.S0 + SKILLS) === 1 && stageAt(lay, lay.V) === 2, "stages");
  console.assert(near(wipeAt(lay, lay.S0), 0) && near(wipeAt(lay, lay.S0 + SKILLS), 1) && near(wipeAt(lay, lay.S0 + SWITCH), 0.5), "wipe");
  console.assert(near(turnAt(lay, lay.S0 + SKILLS), 0) && near(portalAt(lay, lay.S0 + OPEN[0]), 0) && near(portalAt(lay, lay.S0 + OPEN[1]), 1) && OPEN[1] < CORRIDOR, "turn and window");
  console.assert(near(wipeAt(lay, lay.S0 + SWITCH - 0.25) + 0.25, wipeAt(lay, lay.S0 + SWITCH)), "the wipe climbs one screen per viewport");
  // At rest About spans about 0.25..0.78 of the screen and Skills 0.32..0.72, each rising at half the page's speed, and
  // the line rising one screen per viewport: through the whole wipe About is still above the line or Skills below it
  const rest = lay.S0 + SKILLS;
  for (let v = lay.S0; v <= rest; v += 0.05) {
    const line = 1 - wipeAt(lay, v), aBottom = 0.78 - 0.5 * (v - lay.S0 - ABOUT), cTop = 0.32 + 0.5 * (rest - v);
    console.assert(Math.min(aBottom, line) > 0.02 || (cTop < 0.98 && 0.72 + 0.5 * (rest - v) > line), `text on screen at v=${v.toFixed(2)}`);
  }
  console.assert(near(lay.V - lay.S0, CORRIDOR) && near(corridorAt(lay, lay.S0), 0) && near(corridorAt(lay, lay.V), 1), "corridor");
  return true;
}
