// The pixel ratio the scene is drawn at, kept to what the device can draw. It is judged on frames in which the page
// stands still, a second of them at a time: under 40 fps steps down, over 55 steps up. A ratio that was too slow once is
// never gone back to, so it cannot swing to and fro. On a phone it is judged in a scroll too (`moving`), half a second at
// a time, and there it only ever goes down: at once, to what the speed asks for, and it stays there. It also goes down for
// a scroll that keeps missing frames short of that (under about 53 fps), and it climbs only with time to spare: a screen
// shows 60 fps whether a frame took 3 ms or 16.

const MIN = 0.8, STEP = 0.25, WINDOW = 1000, RUSH = 500;

// A phone with less to draw with gets a lower ratio and fewer points. An iPhone tells only its screen: the heights of the
// older and smaller ones. An Android phone tells its memory (Chrome; others are taken as able).
export const weakPhone = (ua: string, height: number, memory?: number) =>
  /iPhone/.test(ua) ? [568, 667, 736, 812, 896].includes(height) : /Android.*Mobile/.test(ua) && memory !== undefined && memory <= 4;
export const weak = weakPhone(navigator.userAgent, Math.max(screen.width, screen.height), (navigator as { deviceMemory?: number }).deviceMemory);

export function makeGovernor(max: number, start = max) {
  let now = Math.min(start, max), ceiling = Infinity, n = 0, sum = 0, squares = 0, late = 0, rushing = false;
  const reset = () => (n = sum = squares = late = 0);
  // One frame: how long it was, and whether it was still being drawn when it should have been done (makeLateness). Returns the ratio to draw at.
  const frame = (ms: number, wasLate: boolean, moving = false) => {
    if (moving !== rushing) (reset(), (rushing = moving));
    if (ms > (moving ? 100 : 250)) return now; // a tab coming back, or a single hitch in a scroll, not a slow frame
    n++;
    sum += ms;
    squares += ms * ms;
    if (wasLate) late++;
    if (sum < (moving ? RUSH : WINDOW)) return now;
    const mean = sum / n, even = Math.sqrt(Math.max(0, squares / n - mean * mean)) < 2.5;
    // A device saving power holds 30 fps evenly though each frame is drawn in time: fewer pixels would not help
    const capped = Math.abs(mean - 1000 / 30) < 3 && even && late < n * 0.1;
    const tight = late > n * 0.1, slow = late;
    reset();
    if ((mean > 25 && !capped) || (moving && mean > 19 && mean <= 25 && slow > 1)) {
      const down = Math.max(MIN, Math.min(now - STEP, moving ? now * Math.sqrt(18.2 / mean) : now));
      ceiling = moving ? down : now;
      now = down;
    } else if (!moving && mean < 18.2 && !tight && Math.min(max, now + STEP) < ceiling) now = Math.min(max, now + STEP);
    return now;
  };
  return { frame, reset };
}

// Was a frame still being drawn `by` ms after it began? `time` asks it of one frame, `take` gives the answer once.
export function makeLateness(renderer: { getContext(): WebGLRenderingContext | WebGL2RenderingContext }) {
  let late = false;
  return {
    time(began: number, by = 15) {
      const gl = renderer.getContext() as WebGL2RenderingContext, sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) return;
      setTimeout(() => {
        late = gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED;
        gl.deleteSync(sync);
      }, Math.max(0, by - (performance.now() - began)));
    },
    take: () => [late, (late = false)][0],
  };
}

export function selfCheck() {
  const run = (g: ReturnType<typeof makeGovernor>, ms: (k: number) => number, late = false, moving = false) => {
    let r = 0;
    for (let t = 0, k = 0; t < WINDOW; t += ms(k++)) r = g.frame(ms(k), late, moving);
    return r;
  };
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9, g = makeGovernor(1.6);
  console.assert(near(run(g, () => 16.7), 1.6), "a quick screen keeps the top ratio");
  console.assert(near(run(g, () => 33.3), 1.6), "an even 30 fps drawn in time is a power cap");
  console.assert(near(run(g, () => 33.3, true), 1.35), "an even 30 fps drawn late is slow");
  console.assert(near(run(g, () => 16.7), 1.35), "a ratio that failed is not tried again");
  for (let k = 0; k < 6; k++) run(g, (j) => 30 + (j % 2) * 20);
  console.assert(near(run(g, () => 40), MIN), "never under the least ratio");
  const p = makeGovernor(1.75, 1.25);
  run(p, () => 16.7);
  console.assert(near(run(p, () => 16.7), 1.75), "a phone climbs");
  console.assert(near(p.frame(5000, true), 1.75), "a long gap is not a frame");
  console.assert(near(run(p, (k) => (k === 5 ? 180 : 16.7), false, true), 1.75), "one hitch in a scroll changes nothing");
  console.assert(near(run(p, () => 33.3, false, true), 1.75), "nor does a power cap");
  const dropped = run(p, (k) => 30 + (k % 2) * 20, true, true);
  console.assert(dropped < 1.5 && dropped >= MIN, "a slow scroll drops it at once");
  run(p, () => 16.7);
  console.assert(near(run(p, () => 16.7), dropped), "and it does not climb back");
  const tight = makeGovernor(1.75, 1.25);
  console.assert(near(run(tight, () => 16.7, true), 1.25), "no climb without time to spare");
  console.assert(near(run(tight, (k) => (k % 4 ? 16.7 : 33.3), false, true), 1.25), "frames missed though drawn in time are not the pixels' fault");
  console.assert(run(tight, (k) => (k % 4 ? 16.7 : 33.3), true, true) < 1.25, "a scroll that keeps missing frames drops it");
  console.assert(weakPhone("iPhone", 812) && !weakPhone("iPhone", 844) && weakPhone("Android 12; Mobile", 800, 4) && !weakPhone("Android 12; Mobile", 800) && !weakPhone("Macintosh", 812, 4), "weak phones");
}
