// The pixel ratio the scene is drawn at, kept to what the device can draw. It is judged only on frames in which the page
// stands still, a second of them at a time: under 40 fps steps down, over 55 steps up. A ratio that was too slow once is
// never gone back to, so it cannot swing to and fro.

const MIN = 0.8, STEP = 0.25, WINDOW = 1000;

export function makeGovernor(max: number, start = max) {
  let now = Math.min(start, max), ceiling = Infinity, n = 0, sum = 0, squares = 0, late = 0;
  const reset = () => (n = sum = squares = late = 0);
  // One frame: how long it was, and whether it was still being drawn 15 ms after it began. Returns the ratio to draw at.
  const frame = (ms: number, wasLate: boolean) => {
    if (ms > 250) return now; // a tab coming back, not a slow frame
    n++;
    sum += ms;
    squares += ms * ms;
    if (wasLate) late++;
    if (sum < WINDOW) return now;
    const mean = sum / n, even = Math.sqrt(Math.max(0, squares / n - mean * mean)) < 2.5;
    // A device saving power holds 30 fps evenly though each frame is drawn in time: fewer pixels would not help
    const capped = Math.abs(mean - 1000 / 30) < 3 && even && late < n * 0.1;
    reset();
    if (mean > 25 && !capped) {
      ceiling = now;
      now = Math.max(MIN, now - STEP);
    } else if (mean < 18.2 && Math.min(max, now + STEP) < ceiling) now = Math.min(max, now + STEP);
    return now;
  };
  return { frame, reset };
}

// Was a frame still being drawn 15 ms after it began? `time` asks it of one frame, `take` gives the answer once.
export function makeLateness(renderer: { getContext(): WebGLRenderingContext | WebGL2RenderingContext }) {
  let late = false;
  return {
    time(began: number) {
      const gl = renderer.getContext() as WebGL2RenderingContext, sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) return;
      setTimeout(() => {
        late = gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED;
        gl.deleteSync(sync);
      }, Math.max(0, 15 - (performance.now() - began)));
    },
    take: () => [late, (late = false)][0],
  };
}

export function selfCheck() {
  const run = (g: ReturnType<typeof makeGovernor>, ms: (k: number) => number, late = false) => {
    let r = 0;
    for (let t = 0, k = 0; t < WINDOW; t += ms(k++)) r = g.frame(ms(k), late);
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
}
