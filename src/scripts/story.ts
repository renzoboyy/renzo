// A write-up over the film without leaving it (components/Story.astro). The open project's own demo video is the one
// shown: in `demo` it is lifted out of the film into the page and grows beside the words, in `drum` it stays in the film.
// Either way each passage plays its own part of the demo (words.ts), over and over while it is read.
import { parts } from "../words";
import { makeFigures } from "./points";

export type Story = ReturnType<typeof makeStory>;

// Where the film hangs an open project's demo (as walk.ts has it), on this screen
function filmDemo() {
  const vw = innerWidth, vh = innerHeight, phone = vw < 768;
  const hv = phone ? ((vw - 32) * 9) / 16 : Math.min(vh * 0.5, (vw * 0.39 * 9) / 16), cy = vh * (phone ? 0.4 : 0.465);
  return { left: vw / 2 - (hv * 8) / 9, top: cy - hv / 2, width: (hv * 16) / 9 };
}

export function makeStory(root: HTMLElement, slug: string, film: HTMLVideoElement | null) {
  const kind = root.dataset.kind, stage = root.querySelector<HTMLElement>(".frame"), body = document.body;
  // The film's video, so the demo is the same frame when it leaves the film and when it goes back
  if (stage && film) stage.replaceChildren(Object.assign(film, { ariaLabel: stage.querySelector("video")!.ariaLabel }));
  const pts = root.querySelector<HTMLCanvasElement>(".points"), col = root.querySelector<HTMLElement>(".col")!;
  // points: the demo itself stays in the film; only its frame is taken, as points
  const video = stage ? stage.querySelector("video")! : pts ? null : film, own = parts[slug] ?? [];
  const figs = pts ? makeFigures(pts, innerWidth < 768) : null;
  // Where the figures stand: right of the words, or in a band under the header on a phone
  const place = () => {
    const vw = innerWidth, vh = innerHeight;
    if (vw < 768) {
      const w = vw - 32, h = w * 0.72;
      root.style.setProperty("--band", `${Math.round(112 + h + 20)}px`);
      return { x: 16, y: 112, w, h };
    }
    const x = col.getBoundingClientRect().right + Math.min(72, Math.max(32, vw * 0.04)), w = vw - x - col.getBoundingClientRect().left, h = Math.min(vh * 0.62, w * 0.72);
    return { x, y: (vh - h) / 2 + 20, w, h };
  };
  let part = -1;
  const keep = () => {
    const p = own[part];
    if (video && p && (video.currentTime >= p[1] - 0.05 || video.currentTime < p[0] - 0.3)) video.currentTime = p[0];
  };
  const play = (i: number) => {
    if (figs) return void (i !== part && ((part = i), figs.figure(i, place())));
    if (i === part || !own[i] || !video) return;
    part = i;
    video.currentTime = own[i][0];
    video.play().catch(() => {});
  };
  video?.addEventListener("timeupdate", keep);
  // A passage's lines come up once it is a fifth on screen; the part plays while it crosses the middle
  const seen = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { root, threshold: 0.2 });
  const now = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && play(Number((e.target as HTMLElement).dataset.part))), { root, rootMargin: "-45% 0px -45% 0px" });
  const passes = [...root.querySelectorAll<HTMLElement>(".pass")];
  // Revora's Secure: the visitor asks, the database answers, and the demo brightens or goes dark with it
  const asks = [...root.querySelectorAll<HTMLButtonElement>("[data-ask]")], replies = [...root.querySelectorAll<HTMLElement>("[data-reply]")];
  let dark = 0;
  asks.forEach((b) =>
    b.addEventListener("click", () => {
      const say = b.dataset.ask!;
      asks.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      replies.forEach((r) => (r.hidden = r.dataset.reply !== say));
      stage?.classList.remove("accepted", "refused");
      stage?.classList.add(say);
      figs?.answer(say);
      clearTimeout(dark);
      dark = window.setTimeout(() => stage?.classList.remove(say), 1400);
    }),
  );
  // The demo's way between its place in the film and its place here
  const from = () => {
    const f = filmDemo(), r = stage!.getBoundingClientRect();
    return `translate(${f.left - r.left}px, ${f.top - r.top}px) scale(${f.width / r.width})`;
  };
  const ease = "cubic-bezier(0.2, 0.7, 0, 1)";
  const demo = () => {
    const f = filmDemo();
    return { x: f.left, y: f.top, w: f.width, h: (f.width * 9) / 16 };
  };
  const refit = () => figs && (figs.size(), part >= 0 && figs.figure(part, place(), 0.4));
  let ready: Promise<unknown> = Promise.resolve();
  if (video && video.readyState < 2) ready = Promise.race([new Promise((r) => video.addEventListener("loadeddata", r, { once: true })), new Promise((r) => setTimeout(r, 1500))]);

  return {
    ready,
    begin() {
      root.classList.add("on");
      if (kind === "drum") body.classList.add("aside");
      stage?.animate([{ transform: from() }, { transform: "none" }], { duration: 850, easing: ease });
      const watch = () => passes.forEach((p) => (seen.observe(p), p.dataset.part && now.observe(p)));
      if (!figs) return watch();
      // The demo, as points where the film shows it; a moment later they leave it for the first figure
      figs.video(film, demo());
      figs.start();
      addEventListener("resize", refit);
      setTimeout(watch, 350);
    },
    // Back the way it came; resolves once the film's frame is as it was
    leave() {
      root.classList.add("leaving");
      body.classList.remove("aside");
      stage?.animate([{ transform: "none" }, { transform: from() }], { duration: 600, delay: 120, easing: "cubic-bezier(0.6, 0, 0.2, 1)", fill: "forwards" });
      figs?.video(film, demo(), 0.6); // the points go back to being the demo
      return new Promise<void>((r) => setTimeout(r, kind === "drum" ? 450 : 720));
    },
    stop() {
      seen.disconnect();
      now.disconnect();
      clearTimeout(dark);
      video?.removeEventListener("timeupdate", keep);
      removeEventListener("resize", refit);
      figs?.dispose();
      // Back to the film, which plays it from where it is (a video taken out of the page pauses)
      if (stage && film) (film.remove(), film.play().catch(() => {}));
    },
    size: () => null,
  };
}
