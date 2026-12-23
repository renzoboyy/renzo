import * as THREE from "three";
import Lenis from "lenis";
import Snap from "lenis/snap";
import type { projects as Projects } from "../data";
import * as S from "./shaders";
import {
  ABOUT, CORRIDOR, DARK, OPEN, OV, SKILLS, STEP, SWITCH, activeIndex, portalAt, turnAt, boundaryOpenness, keyStops, layout, rotationFromViewports, selfCheck, snapViewports, stageAt, stageStop, viewportsFromIndex, wipeAt,
} from "./scroll";
import { writeUp, parts, drumFrom } from "../words";
import { roomTime, uploadOne, signal } from "./rooms";
import { FOV, H, Q, buildHelix, holdShadow, homography, moveTile, placeTiles, syncRoom, tileScale, type Tile } from "./helix";
import { ROLL, TRAVEL_PER_VIEWPORT, cut, makeEnding, makeHall } from "./ending";
import { makeGovernor, makeLateness, weak, selfCheck as governorCheck } from "./governor";
import { world, type PaneUniforms } from "./portal";
import { makeHero } from "./hero";
import type { Story } from "./story";
import type { Walk } from "./walk";

// One black-and-white film, shot in one concrete building, from daylight above to underground below. The hero is the
// first tile of a helix of tiles hanging in a pale concrete room lit by sunlight through unseen windows: a dark flooded hall with my work hanging over its water as points (hero.ts, flood.ts).
// The pointer stirs the air over it like heat shimmer. Scrolling turns the helix and the hero slides back into it with
// its words; the projects come round after it, their names in ink under each tile. The last tile opens onto a dark
// shaft as the hall's daylight drains away, and the ending (ending.ts) goes on down: the shaft (About), then a tower
// of server racks (Contact). One final pass (FILM_F) is the film finish over all of it.

const DEV = (import.meta as unknown as { env: { DEV: boolean } }).env.DEV;
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  x = clamp((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const out = (x: number) => 1 - (1 - x) ** 3;

type Box = { x0: number; y0: number; x1: number; y1: number };

// The pointer's push on the air over the hero: a coarse grid over the screen of displacement (px) and its velocity (px/s)
const FX = 96, FY = 60;

export async function start() {
  if (DEV) (console.assert(selfCheck(), "scroll self-check"), governorCheck());
  // What the scene needs of each project, written into the page by the server, so no other project data ships
  const projects: (Pick<(typeof Projects)[number], "slug" | "name" | "video"> & { stills: string[] })[] = JSON.parse(document.getElementById("project-data")!.textContent!);
  const root = document.documentElement, body = document.body;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still) root.classList.add("still");

  const canvas = document.querySelector<HTMLCanvasElement>(".scene")!;
  const flat = () => {
    root.classList.remove("live");
    root.classList.add("flat");
    body.classList.remove("is--intro", "is--dark");
    document.querySelectorAll("[inert]").forEach((el) => el.removeAttribute("inert"));
    canvas.remove();
  };
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false }); // the screen only gets one full-screen pass; the picture is smoothed offscreen
    if (!renderer.getContext().getExtension("EXT_color_buffer_float")) throw new Error("no float targets");
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
  } catch {
    return flat();
  }
  THREE.ColorManagement.enabled = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const lay = layout(projects.length);
  // With reduced motion the ending is a still frame of the shaft: the scroll ends where the tile is open and the two stages stack as text below it
  if (still) root.style.setProperty("--scroll-viewports", String(lay.S0));
  const wrapper = document.querySelector<HTMLElement>("[data-page-scroll]")!;
  const content = document.querySelector<HTMLElement>("[data-content]")!;
  // Lenis owns the wheel: the page follows the input from the first tick, and once input stops it
  // settles on the nearest stop if one is within half a screen. A small tick springs back; a flick may pass several tiles.
  const lenis = still ? null : new Lenis({ wrapper, content, lerp: 0.08, autoRaf: false });
  const snap = lenis ? new Snap(lenis, { type: "proximity", distanceThreshold: "50%", duration: 0.8, easing: out }) : null;
  wrapper.focus({ preventScroll: true });

  await Promise.all([document.fonts.ready, ...["700", "600", "500", "400"].map((w) => document.fonts.load(`${w} 24px "Host Grotesk"`))]);
  root.classList.add("live");

  /* ── The scene ── */

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);

  const res = new THREE.Vector2(1, 1);
  // The hero's wire grid and the rooms' edges are smoothed as they are drawn. The hero's picture also keeps smaller copies,
  // so the grid does not shimmer once its tile shrinks.
  const tileTex = { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 };
  // The hero once it is a tile in the drum: drawn about as wide and as high as it is shown (`small` of the screen), a
  // third of the work, so it can be drawn every frame. Drawn every other frame instead, the frames came unevenly and some were late.
  const heroTile = new THREE.WebGLRenderTarget(1, 1, tileTex);
  const small = new THREE.Vector2(1, 1);
  // Past HELD tiles on, only a corner of it is left on its way out: it keeps the last picture drawn (`kept`: it has one)
  const HELD = 1.4;
  let kept = false, held = false;
  const rooms: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] = [
    new THREE.WebGLRenderTarget(1, 1, tileTex), new THREE.WebGLRenderTarget(1, 1, { samples: 4 }), new THREE.WebGLRenderTarget(1, 1),
  ];
  const kinds: ("hero" | "project" | "last")[] = ["hero", ...projects.map(() => "project" as const), "last"];
  const { helix, tiles } = buildHelix(lay, kinds, res, rooms, [undefined, ...projects.map((p) => p.slug), undefined]);
  scene.add(helix);
  const hall = makeHall(scene);
  // The hero's own scene, drawn into the hero tile's room target and carried by the tile as its picture
  const heroScene = makeHero();
  tiles[lay.L].portalOwn.hole.value = 1;
  const loader = new THREE.TextureLoader();

  // A dark card for a tile with no picture
  const darkCard = () => {
    const c = document.createElement("canvas");
    c.width = 1280;
    c.height = Math.round(1280 / (Q / H));
    const x = c.getContext("2d")!, g = x.createRadialGradient(c.width * 0.3, c.height * 0.3, 0, c.width * 0.3, c.height * 0.3, c.width * 0.8);
    g.addColorStop(0, "#1b1b1b");
    g.addColorStop(1, "#070707");
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
    return new THREE.CanvasTexture(c);
  };
  // Which image of each project is in front: 0 the demo, 1.. a still from it. `at` eases toward `to` over 0.8 s
  // (Fojcik's outCubic), and both run on past the ends so the strip wraps round.
  const slide = projects.map((p) => ({ at: 0, from: 0, to: 0, t: 1, n: p.video ? 1 : 0 })); // the demo alone for now
  const wrap = (k: number, n: number) => ((k % n) + n) % n;
  // A write-up shown as slides (words.ts): the strip holds a slide per passage and the panel reads the one in front
  const reading = projects.map(() => false), shrink = projects.map(() => 1), spread = projects.map(() => 0), leaving = projects.map(() => false);
  const passPanel = (i: number) => document.querySelector<HTMLElement>(`[data-panel="${i}"]`);
  const passes = (i: number) => [...document.querySelectorAll<HTMLElement>(`[data-passes="${i}"] > .pass`)];
  function showPass(i: number, k: number) {
    passes(i).forEach((el, j) => el.classList.toggle("now", j === k));
  }
  function enterReading(i: number) {
    if (reading[i] || route !== i) return;
    reading[i] = true;
    leaving[i] = false;
    slide[i].n = passes(i).length;
    media[i].grab();
    passPanel(i)?.classList.add("reading");
    marks[i]?.(0);
    showPass(i, 0);
    passPanel(i)?.querySelector<HTMLElement>(".pass.now h2")?.focus({ preventScroll: true });
  }
  // Back down the aisle to the demo, then the strip holds the demo alone again
  function exitReading(i: number, now = false) {
    if (!reading[i]) return;
    const s = slide[i];
    if (now) (s.to = s.at = 0), (spread[i] = 0); // closing: the tile goes back holding the demo alone, not the strip
    leaving[i] = true; // the slides gather back behind the demo as the row comes home
    pickSlide(i, 0);
    setTimeout(() => {
      reading[i] = false;
      leaving[i] = false;
      Object.assign(s, { at: 0, from: 0, to: 0, t: 1, n: projects[i].video ? 1 : 0 });
      passPanel(i)?.classList.remove("reading");
      passes(i).forEach((el) => el.classList.remove("now"));
    }, !now && (Math.abs(s.to - s.at) > 0.001 || wrap(s.to, s.n)) ? 820 : 0);
  }
  // Revora's Secure: asking the database lights every status light in the room, or puts them out
  let lightsTo = 0, lightsTimer = 0;
  document.querySelectorAll<HTMLElement>(".p-asks").forEach((ask) => {
    const pass = ask.closest(".pass")!, buttons = [...ask.querySelectorAll<HTMLButtonElement>("[data-ask]")], replies = [...pass.querySelectorAll<HTMLElement>("[data-reply]")];
    buttons.forEach((b) =>
      b.addEventListener("click", () => {
        const say = b.dataset.ask!;
        buttons.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
        replies.forEach((r) => (r.hidden = r.dataset.reply !== say));
        lightsTo = say === "refused" ? -1 : 1;
        clearTimeout(lightsTimer);
        lightsTimer = window.setTimeout(() => (lightsTo = 0), 1600);
      }),
    );
  });
  document.querySelectorAll<HTMLElement>("[data-next]").forEach((b) => b.addEventListener("click", () => route !== null && goSlide(route, slide[route].to + 1)));
  const setCover = (t: Tile, tex: THREE.Texture, ratio: number) => {
    renderer.initTexture(tex); // upload now, not on the frame that first shows it
    t.coverOwn.map.value = tex;
    t.coverOwn.ready.value = 1;
    t.coverOwn.fit.value.set(ratio < 16 / 9 ? ratio / (16 / 9) : 1, 1);
  };
  setCover(tiles[lay.L], darkCard(), Q / H);

  // A phone never shows a demo wider than about 700 px: it gets the 720p copy, under half the work to decode and send to the GPU
  const small720 = matchMedia("(max-width: 767.98px)").matches;
  const media = projects.map((p, i) => {
    const t = tiles[i + 1];
    let video: HTMLVideoElement | null = null, framed = false;
    // Made now, as the first one on a page holds it up for a frame or two; it downloads nothing until it is woken
    const player = p.video && !still ? Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, preload: "none", src: small720 ? p.video.src.replace(".mp4", "-720.mp4") : p.video.src }) : null;
    if (p.video) {
      loader.load(p.video.poster, (tex) => {
        if (!framed) setCover(t, tex, Q / H);
      });
    } else setCover(t, darkCard(), Q / H);
    // The poster stays the cover until the video has a decoded frame to show: a video texture before that is black
    const toVideo = () => {
      if (framed) return;
      framed = true;
      const tex = new THREE.VideoTexture(video!);
      // Smaller copies of each frame (under 0.1 ms), or its small text loses strokes
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.needsUpdate = true; // upload the frame that is there now, not on the video's next one
      setCover(t, tex, Q / H);
    };
    // Nothing is downloaded until the tile is about to show
    const wake = () => {
      if (video || !player) return;
      video = player;
      video.preload = "auto";
      video.currentTime = drumFrom[p.slug] ?? 0;
      const v = video;
      video.addEventListener("playing", () => ("requestVideoFrameCallback" in HTMLVideoElement.prototype ? v.requestVideoFrameCallback(toVideo) : v.readyState >= 2 && toVideo()), { once: true });
    };
    // The stills load once, when first asked for
    const stillTex: (THREE.Texture | null)[] = p.stills.map(() => null);
    const tex = (k: number) => (k === 0 ? t.coverOwn.map.value : (stillTex[k - 1] ??= loader.load(p.stills[k - 1], (tx) => renderer.initTexture(tx))));
    // A write-up's slides: a frame from each passage's part of the demo (public/stills/<folder>/part-<k>.jpg), for the
    // panes not in front (the one in front plays). Loaded and uploaded during LOADING, so no pane is ever blank.
    const frames: THREE.Texture[] = [];
    let grabbing: Promise<unknown> | null = null;
    const grab = () =>
      (grabbing ??= !p.video || !parts[p.slug]
        ? Promise.resolve()
        : Promise.all(
            parts[p.slug].slice(1).map((_, j) =>
              loader.loadAsync(`/stills/${p.video!.src.split("/").at(-2)}/part-${j + 1}.jpg`).then((f) => {
                renderer.initTexture(f);
                frames[j + 1] = f;
              }, () => {}),
            ),
          ));
    // Slide 0 is the demo itself, playing; the others hold still, as Fojcik's images do (a still from the demo until grabbed)
    const passTex = (k: number) => (k === 0 ? t.coverOwn.map.value : frames[k] ?? tex(((k - 1) % p.stills.length) + 1));
    // Closing puts the tile back on its drum frame, not wherever the open project left the demo
    const reset = () => video && (video.currentTime = drumFrom[p.slug] ?? 0);
    return { wake, tex, video: () => video, grab, passTex, reset };
  });
  // Move project i's strip to image `to` (unwrapped), and press its thumbnail
  const marks: ((k: number) => void)[] = [];
  // A scroll in a write-up scrubs the strip: it follows the wheel softly, then settles on the nearest image once the
  // wheel stops, so no scroll is ever lost (null: not scrubbing)
  const scrub: (number | null)[] = projects.map(() => null);
  let scrubStop = 0;
  const scrubBy = (i: number, d: number) => {
    const s = slide[i];
    const x = (scrub[i] = (scrub[i] ?? s.at) + d), k = Math.round(x);
    if (k !== s.to) (s.to = k), marks[i]?.(wrap(k, s.n)), showPass(i, wrap(k, s.n));
    clearTimeout(scrubStop);
    scrubStop = window.setTimeout(() => {
      scrub[i] = null;
      Object.assign(s, { from: s.at, to: k, t: 0 });
    }, 140);
  };
  const goSlide = (i: number, to: number) => {
    const s = slide[i];
    scrub[i] = null;
    if (s.n < 2 || to === s.to) return;
    Object.assign(s, { from: s.at, to, t: 0 });
    marks[i]?.(wrap(to, s.n));
    if (reading[i]) showPass(i, wrap(to, s.n));
  };
  // To image k by the shorter way round
  const pickSlide = (i: number, k: number) => {
    const s = slide[i];
    let d = k - wrap(s.to, s.n);
    if (d > s.n / 2) d -= s.n;
    if (d < -s.n / 2) d += s.n;
    goSlide(i, s.to + d);
  };
  // The thumbnails: proper toggle buttons, one pressed; the arrow keys move between them and pick
  document.querySelectorAll<HTMLElement>("[data-shots]").forEach((group) => {
    const i = Number(group.dataset.shots), buttons = [...group.querySelectorAll<HTMLButtonElement>("button")];
    const count = group.parentElement!.querySelector<HTMLElement>("[data-shot-count]");
    marks[i] = (k) => {
      buttons.forEach((b, j) => {
        b.setAttribute("aria-pressed", String(j === k));
        b.tabIndex = j === k ? 0 : -1;
      });
      if (count) count.textContent = `${String(k + 1).padStart(2, "0")} / ${String(buttons.length).padStart(2, "0")}`;
    };
    const pick = (k: number, focus = false) => {
      if (focus) buttons[k].focus();
      pickSlide(i, k);
    };
    buttons.forEach((b, k) => b.addEventListener("click", () => pick(k)));
    group.addEventListener("keydown", (e) => {
      const k = buttons.indexOf(document.activeElement as HTMLButtonElement), n = buttons.length;
      const to = e.key === "ArrowRight" ? (k + 1) % n : e.key === "ArrowLeft" ? (k - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
      if (k < 0 || to < 0) return;
      e.preventDefault();
      e.stopPropagation(); // Home and End would otherwise scroll the page, and close the project
      pick(to, true);
    });
  });

  const ending = makeEnding(renderer);

  // The pointer's push on the air over the hero
  const flowD = new Float32Array(FX * FY * 2), flowU = new Float32Array(FX * FY * 2), flowT = new Float32Array(FX * FY * 2);
  const flowHalf = new Uint16Array(FX * FY * 2);
  const flowTex = Object.assign(new THREE.DataTexture(flowHalf, FX, FY, THREE.RGFormat, THREE.HalfFloatType), {
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true,
  });

  // Everything is drawn into one picture, then seen once through the film
  const drawn = new THREE.WebGLRenderTarget(1, 1); // no samples: the tiles smooth their own edges, the rooms are smoothed already
  const film = {
    scene: { value: drawn.texture }, flow: { value: flowTex }, view: { value: new THREE.Vector2(1, 1) }, fsize: { value: new THREE.Vector2(FX, FY) },
    push: { value: 0 }, wave: { value: 0 }, barrel: { value: 0 }, grain: { value: 0.02 }, frame: { value: 0 }, vignette: { value: 0.2 }, phone: { value: 0 },
    colour: { value: 0 }, tint: { value: new THREE.Vector4() }, tintR: { value: 0 }, tints: { value: projects.map(() => new THREE.Vector4()) }, tintsM: { value: projects.map(() => 0) },
    dim: { value: new THREE.Vector3() }, wipe: { value: 0 },
  };
  const filmQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: film, defines: { TILES: projects.length }, vertexShader: S.FILM_V, fragmentShader: S.FILM_F, depthTest: false }));
  filmQuad.frustumCulled = false;
  const screen = new THREE.Scene().add(filmQuad);

  /* ── Measuring ── */

  const heading = document.querySelector<HTMLElement>("[data-name]")!;
  const labels = [...document.querySelectorAll<HTMLButtonElement>("[data-tile]")].map((b) => ({ b, li: b.parentElement!, i: Number(b.dataset.tile) }));
  const listButtons = [...document.querySelectorAll<HTMLButtonElement>(".work button")];
  const workEl = document.querySelector<HTMLElement>(".work")!;
  let workBox = { x: 0, y: 0, w: 0, h: 0, vw: 0, vh: 0 };
  const panels = [...document.querySelectorAll<HTMLElement>(".panel")];
  const stages = [...document.querySelectorAll<HTMLElement>(".stage")];
  const intro = document.querySelector<HTMLElement>(".intro")!;
  const caps = labels.map(({ b }) => b.querySelector<HTMLElement>(".cap"));
  // The name is the top; About and Contact are pages of their own
  const barMe = document.querySelector<HTMLAnchorElement>(".bar .me")!;
  // Contact comes in as Fojcik's does: each line and link fades up in turn, 70 ms apart, once the fan fills the screen
  const reveal = stages[2];
  [...reveal.querySelectorAll<HTMLElement>(":scope > :not(.ways), .ways li")].forEach((el, k) => {
    el.classList.add("rv");
    el.style.setProperty("--i", String(k));
  });
  let vw = 0, vh = 0, phone = false, pitch = 1.7, em = 100, ratio = 1;
  const heroFit = new THREE.Vector2(1, 1);
  let unsnap: (() => void)[] = [];
  // None on a phone: it would pull against the flick's own run-out (Fojcik's has none there either)
  const settle = () => (phone ? snap?.stop() : snap?.start());
  // The hero's picture: bare (wall, name) while the page's own words are over it, full once it moves
  let cards: { bare: THREE.CanvasTexture; full: THREE.CanvasTexture } | null = null, heroWords: THREE.Texture | null = null, heroRoom = rooms[0];

  // The hero's words as they are laid out on screen, on clear, to lay over the hero's scene: my name alone while the
  // page's own words are over it, and (`full`) every word and button of the intro where the page put it, once the
  // tile moves, so the hand-over shows no jump.
  function heroCard(full: boolean) {
    const c = document.createElement("canvas");
    c.width = Math.round(vw * ratio);
    c.height = Math.round(vh * ratio);
    const x = c.getContext("2d")!;
    x.scale(ratio, ratio);
    const r = document.createRange();
    const words = (el: Element, colour?: string | CanvasGradient) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
        const css = getComputedStyle(n.parentElement!);
        if (css.display === "none" || n.parentElement!.closest(".sr-only")) continue;
        x.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        x.letterSpacing = css.letterSpacing === "normal" ? "0px" : css.letterSpacing;
        x.fillStyle = colour ?? css.color;
        x.textBaseline = "alphabetic";
        const up = css.textTransform === "uppercase";
        for (const w of n.textContent!.matchAll(/\S+/g)) {
          r.setStart(n, w.index);
          r.setEnd(n, w.index + w[0].length);
          const t = up ? w[0].toUpperCase() : w[0], b = r.getBoundingClientRect(), m = x.measureText(t);
          if (b.width < 0.5) continue;
          const base = b.top + (b.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
          x.fillText(t, b.left, base);
          // the resume link's underline, under the word and the space after it
          if (css.textDecorationLine.includes("underline")) x.fillRect(b.left, base + parseFloat(css.textUnderlineOffset || "0"), b.width + (w.index + w[0].length < n.length ? parseFloat(css.fontSize) * 0.3 : 0), 1);
        }
      }
    };
    words(heading, "#f2f2f2");
    if (full) {
      for (const el of intro.querySelectorAll(".meta, .statement, .role, .cv, .open")) words(el);
    }
    const tex = new THREE.CanvasTexture(c);
    // The bare one is drawn at its own size; the full one shrinks with the tile, flatter than it is narrow on a phone
    tex.generateMipmaps = full;
    if (full) tex.anisotropy = 4;
    else tex.minFilter = THREE.LinearFilter;
    renderer.initTexture(tex); // both cards go up now, not on the frame that swaps them
    return tex;
  }

  // Adaptive resolution. The scene is bound by how many pixels it fills, so the pixel ratio it is drawn at follows what
  // the device can do (governor.ts).
  let governor = makeGovernor(1), drawnAt = 1;
  function setPixels(r: number) {
    const bw = Math.round(vw * r), bh = Math.round(vh * r);
    drawnAt = r;
    if (res.x !== bw || res.y !== bh) {
      renderer.setPixelRatio(r);
      renderer.setSize(vw, vh, false);
      for (const t of [drawn, rooms[0], rooms[1]]) t.setSize(bw, bh);
      res.set(bw, bh);
    }
    heroTile.setSize(Math.ceil(bw * small.x), Math.ceil(bh * small.y));
    kept = false;
    ending.size(vw, vh, r, phone, [rooms[2]]);
  }
  const late = makeLateness(renderer);
  let restedAt = -1;
  // With no project open or closing, and while the page stands still, so the picture does not change size in a move; only
  // a phone too slow for its scroll gives up sharpness in the middle of one
  function adapt(ms: number) {
    const y = scrollTop(), moving = y !== restedAt;
    restedAt = y;
    if ((moving && !phone) || route !== null || !root.classList.contains("loaded") || tiles.some((t) => t.kind === "project" && t.portal.visible)) return void governor.reset();
    const r = governor.frame(ms, late.take(), moving);
    if (r !== drawnAt) setPixels(r);
  }

  // Before the first scroll, every shader is compiled, then every scene drawn once with all of it showing, into the target
  // it is drawn into later, so its geometry, textures, shadow maps and pipelines are all on the GPU and nothing seen for
  // the first time stalls a frame. One job per `turn`; a job that fails is passed over.
  async function warm(turn: () => Promise<unknown>, progress: (p: number) => void) {
    const views: [THREE.Object3D, THREE.Camera, THREE.WebGLRenderTarget | null][] = [
      [screen, camera, null], [heroScene.room.scene, heroScene.room.camera, rooms[0]], [heroScene.scene, heroScene.camera, rooms[0]],
      ...ending.scenes.map(([s, c, rt]): [THREE.Object3D, THREE.Camera, THREE.WebGLRenderTarget] => [s, c, rt ?? rooms[2]]),
      ...tiles.filter((t) => t.kind === "project").map((t): [THREE.Object3D, THREE.Camera, THREE.WebGLRenderTarget] => [t.room.scene, camera, rooms[1]]),
      [scene, camera, drawn],
    ];
    // With every part of a scene showing and none left out for being off screen
    const whole = <T,>(s: THREE.Object3D, job: () => T) => {
      const was: [THREE.Object3D, boolean, boolean][] = [];
      s.traverse((o) => (was.push([o, o.visible, o.frustumCulled]), (o.visible = true), (o.frustumCulled = false)));
      try {
        return job();
      } finally {
        for (const [o, visible, culled] of was) (o.visible = visible), (o.frustumCulled = culled);
      }
    };
    let done = 0;
    const tell = () => progress(++done / (views.length * 2));
    // The programs are made as compileAsync is called; only their linking is waited on
    const linking: Promise<void>[] = [];
    for (const [s, c] of views) {
      await turn();
      linking.push((async () => void (await whole(s, () => renderer.compileAsync(s, c))))().then(tell, tell));
    }
    // While they link, the points' loop is run through its cases, a few a turn
    for (let n = 0; n < 60 && !still; n += 3) {
      await turn();
      heroScene.practise(n, n + 3);
    }
    await Promise.all(linking);
    for (const [s, c, rt] of views) {
      await turn();
      try {
        // A corner a few pixels wide is enough: everything is still sent and every pipeline made
        if (rt) cut(rt, 0, 0, 0, 0);
        renderer.setRenderTarget(rt);
        whole(s, () => renderer.render(s as THREE.Scene, c));
      } catch (e) {
        if (DEV) console.warn("warm-up", e);
      }
      if (rt) rt.scissorTest = false;
      tell();
    }
  }
  // The rooms' photo textures, once the page is open: the nearest project's first
  function dress() {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const at = scrollTop() / vh;
    for (const t of tiles.filter((t) => t.kind === "project").sort((a, b) => Math.abs(a.i - at) - Math.abs(b.i - at))) t.room.scene.userData.wake?.();
  }

  function measure() {
    vw = root.clientWidth;
    vh = wrapper.clientHeight; // the scroll is counted in these, whatever a phone's bars are doing
    phone = vw < 768;
    ratio = Math.min(devicePixelRatio || 1, phone ? (weak ? 1.25 : 1.75) : 1.6);
    // A phone starts lower and climbs if it can
    const start = phone ? Math.min(ratio, weak ? 1 : 1.25) : ratio;
    governor = makeGovernor(ratio, start);
    setPixels(start);
    camera.aspect = vw / vh;
    camera.position.z = phone ? 5 : 4;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    film.view.value.set(vw, vh);
    film.phone.value = phone ? 1 : 0;
    // The panel's CSS perspective matches the camera's, so it can tilt exactly as its room does
    root.style.setProperty("--persp", `${(vh / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2))).toFixed(1)}px`);
    pitch = phone ? 2 : 1.7;
    placeTiles(tiles, pitch, tileScale(vw / vh), phone);

    // Snap points, in pixels. The same stops serve wheel and trackpad.
    unsnap.forEach((u) => u());
    unsnap = snap ? snapViewports(lay).map((v) => snap.add(v * vh)) : [];
    if (route === null) settle();

    // The hero tile carries the hero: how big the tile is on screen when it fills it, so the card lines up with the page
    const hero = tiles[0];
    helix.rotation.y = 0;
    helix.position.y = 0;
    helix.updateMatrixWorld(true);
    // Its size at the front of the drum, where it is largest, and the lens's pull on it
    const [tx0, ty0, tx1, ty1] = boundsOf(quadOf(hero));
    small.set(Math.min(1, (1.17 * (tx1 - tx0)) / vw), Math.min(1, (1.17 * (ty1 - ty0)) / vh));
    heroTile.setSize(Math.ceil(res.x * small.x), Math.ceil(res.y * small.y));
    kept = false;
    moveTile(hero, camera, 1, 0, { boundary: true, instant: true });
    hero.portal.updateMatrixWorld(true);
    const [hx0, hy0, hx1, hy1] = boundsOf(quadOf(hero, hero.portal));
    heroFit.set((hx1 - hx0) / vw, (hy1 - hy0) / vh);
    cards?.bare.dispose();
    cards?.full.dispose();
    cards = { bare: heroCard(false), full: heroCard(true) };
    heroScene.resize(vw, vh, phone);
    hero.coverOwn.ready.value = 1;
    hero.coverOwn.fit.value.copy(heroFit);
    hero.portalOwn.fit.value.copy(heroFit);
    hero.portalOwn.useCard.value = 1;
    em = parseFloat(getComputedStyle(heading).fontSize);
    flowD.fill(0);
    flowU.fill(0);
  }

  // The intro's clock is printed on the hero tile too: the card is printed afresh each minute, so the two never differ
  // as one takes over from the other (not while the words are still moving into place)
  const clock = document.querySelector("[data-clock]")!;
  const bar = document.querySelector<HTMLElement>(".bar")!;
  let shownProg = "", shownLast = "", shownFall = "";
  const contactStage = document.querySelector<HTMLElement>('[data-stage="2"]')!;
  let printed = clock.textContent;
  new MutationObserver(async () => {
    if (clock.textContent === printed || !cards) return;
    printed = clock.textContent;
    await Promise.allSettled(intro.getAnimations({ subtree: true }).map((a) => a.finished));
    // Printing it holds a frame up, so not while the page is moving
    for (let y = -1; y !== scrollTop(); ) (y = scrollTop()), await new Promise((r) => setTimeout(r, 200));
    cards.full.dispose();
    cards.full = heroCard(true);
  }).observe(clock, { childList: true });

  /* ── Route: which project is open ── */

  let route: number | null = null, pendingOpener: HTMLElement | null = null;
  // The drum's lens while a project is open: it stays on as the room fills the screen, then eases off over 1.5 s
  // (out cubic), and closing eases it back on the same way, from wherever it is
  const lens = { k: 1, from: 1, t: 1, open: false };
  const home = location.pathname + location.search;
  const url = (k: number | null) => (k === null ? home : `#projects/${projects[k].slug}`);
  // An open project lives in the hash, so a reload or a shared link opens the same project in the drum
  const routeFromHash = () => projects.findIndex((p) => location.hash === `#projects/${p.slug}`);
  const scrollTop = () => (forced ?? wrapper.scrollTop);
  let forced: number | null = null;
  let dest = 0; // where the page is heading, in viewports
  // Fojcik's two moves: keys, the work list and tiles take 1.2 s with Lenis's own ease-out; a click on the first or last
  // tile is his eased move, 0.9 s in-out (power 3), locked until it lands.
  const inOut3 = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  function scrollToV(v: number, eased = false) {
    dest = v;
    const y = v * vh;
    if (!lenis) wrapper.scrollTo({ top: y, behavior: "instant" });
    else lenis.scrollTo(y, eased ? { duration: 0.9, easing: inOut3, lock: true, force: true } : { duration: 1.2, force: true });
  }
  const goTile = (i: number) => scrollToV(viewportsFromIndex(lay, i));
  function setRoute(k: number | null, push = true) {
    if (k === route) return;
    const was = route;
    route = k;
    body.classList.toggle("has-route", k !== null);
    if (k !== null) {
      const active = document.activeElement as HTMLElement | null;
      opener = pendingOpener ?? (active && active !== document.body ? active : null);
      pendingOpener = null;
      focusPanel = true;
      restore = null;
      snap?.stop();
      lenis?.lock(); // an open project keeps the drum where it is
      goTile(k + 1);
    } else {
      focusPanel = false;
      if (was !== null) media[was].reset();
      // Back to what opened it; opened from the scene itself, to that project's name in the work list
      restore = opener?.matches("a, button") ? opener : document.querySelector<HTMLElement>(`[data-list="${was! + 1}"]`);
      restoreBy = time + 3;
      opener = null;
      lenis?.unlock();
      settle();
    }
    if (push) history.pushState(k === null ? null : { drum: true }, "", url(k));
    document.title = k === null ? baseTitle : `${projects[k].name}, ${baseTitle}`;
  }
  const baseTitle = document.title;
  // Closing by the button or Escape steps back through the history entry that opening pushed
  const close = () => {
    if (walking) return void leaveWalk(true);
    if (route === null) return;
    exitReading(route, true);
    history.state?.drum ? history.back() : setRoute(null);
  };
  addEventListener("popstate", () => {
    const again = projects.findIndex((p) => location.pathname === `/projects/${p.slug}`);
    if (again >= 0) {
      // Forward into a write-up
      if (again !== route) wrapper.scrollTop = viewportsFromIndex(lay, again + 1) * vh;
      setRoute(again, false);
      return void openWalk(again, false);
    }
    if (walking) {
      // The browser's Back: out of the write-up, to the open project
      const k = routeFromHash();
      return void leaveWalk(false).then(() => k !== route && setRoute(k >= 0 ? k : null, false));
    }
    const k = routeFromHash();
    if (route !== null && k !== route) exitReading(route, true); // the browser's Back out of an open write-up
    if (settling) {
      // Back from a write-up that was closed all the way to the drum
      settling = false;
      if (k >= 0) history.replaceState(null, "", url(null));
      return;
    }
    // A link to another project (typed, or forward in history) first brings its tile in front, as on load
    if (k >= 0 && k !== route) wrapper.scrollTop = viewportsFromIndex(lay, k + 1) * vh;
    setRoute(k >= 0 ? k : null, false);
  });
  document.querySelector("[data-close]")!.addEventListener("click", close);

  /* ── A write-up, over the film ── */

  // The project's write-up opens over the film it is in (walk.ts): the open project settles, its fields fade, and the walk
  // takes over this canvas on the same frame. Closing hands it back on that frame too, and the project closes as ever.
  // `on`: the walk has the canvas; `going`: it is on its way out
  type Over = { el: HTMLElement; walk: Walk | null; on: boolean; going: boolean; story?: Story | null };
  let walking: Over | null = null, settling = false;
  // Leaving a write-up for the drum is one second in all: the project then closes quick enough to be in by then
  let quickUntil = -1;
  const isOver = (o: Over) => walking === o && !o.going;
  async function openWalk(k: number, push = true) {
    if (writeUp[projects[k].slug] !== "walk") return openStory(k, push);
    if (walking || still) return;
    const el = document.querySelector<HTMLTemplateElement>(`[data-walk-for="${projects[k].slug}"]`)!.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const me: Over = { el, walk: null, on: false, going: false }, page = `/projects/${projects[k].slug}`;
    walking = me;
    body.classList.add("walking");
    // `walk`: how many steps back the drum is
    if (push) history.pushState({ walk: history.state?.drum ? 2 : 1 }, "", page);
    try {
      const { makeWalk } = await import("./walk");
      if (!isOver(me)) return;
      content.append(el);
      const video = media[k].video();
      me.walk = makeWalk(el, projects[k].slug, () => location.replace(`${page}?plain`), { renderer, ratio: drawnAt, video: video && video.readyState >= 2 ? video : null });
      if (DEV) Object.assign(window, { walk: me.walk });
      const settled = async () => {
        while (isOver(me) && (tiles[k + 1].entry < 0.999 || lens.t < 1 || Math.hypot(tilt.x, tilt.y) > 2e-3)) await new Promise(requestAnimationFrame);
      };
      await Promise.all([me.walk.ready, Promise.race([settled(), new Promise((r) => setTimeout(r, 2500))])]);
      if (!isOver(me)) return;
      el.classList.add("taking"); // the demo itself comes up over its picture in the film: the same frame, shown at once
      for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame); // drawn on screen before the film lets go
      if (!isOver(me)) return;
    } catch {
      return void location.replace(page); // its own page can still be read
    }
    cancelAnimationFrame(frame);
    me.on = true;
    el.focus({ preventScroll: true });
    me.walk.begin();
  }
  // The other ways of showing a write-up, over the film (story.ts). `demo` covers the film, which stops drawing once it does.
  async function openStory(k: number, push: boolean) {
    if (walking || still) return;
    const slug = projects[k].slug, page = `/projects/${slug}`;
    const el = document.querySelector<HTMLTemplateElement>(`[data-walk-for="${slug}"]`)!.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const me: Over = { el, walk: null, on: false, going: false, story: null };
    walking = me;
    body.classList.add("walking");
    if (push) history.pushState({ walk: history.state?.drum ? 2 : 1 }, "", page);
    try {
      const { makeStory } = await import("./story");
      if (!isOver(me)) return;
      content.append(el);
      me.story = makeStory(el, slug, media[k].video());
      await me.story.ready;
      if (!isOver(me)) return;
    } catch {
      return void location.replace(page);
    }
    el.focus({ preventScroll: true });
    me.story.begin();
    if (el.dataset.kind !== "demo" && el.dataset.kind !== "points") return;
    await new Promise((r) => setTimeout(r, 900));
    if (isOver(me)) (cancelAnimationFrame(frame), (me.on = true));
  }
  // `drum`: on to the drum; else the project stays open
  async function leaveWalk(drum: boolean) {
    const me = walking;
    if (!me || me.going) return;
    me.going = true;
    if (me.story) {
      // The film draws again first, so the demo goes back into a moving picture
      if (me.on) (step(0), draw(), (last = 0), (frame = requestAnimationFrame(loop)), (me.on = false));
      await me.story.leave();
      me.story.stop();
    } else if (me.on) await me.walk!.leave();
    const was = me.walk?.size();
    me.walk?.stop();
    if (me.on && was && (was.ratio !== drawnAt || root.clientWidth !== vw || wrapper.clientHeight !== vh)) {
      res.set(0, 0); // the walk changed the canvas's size, or the window did
      measure();
    }
    walking = null;
    if (drum) {
      quickUntil = time + 0.6;
      const back = history.state?.walk;
      setRoute(null, false);
      if (back) (settling = true), history.go(-back);
    }
    if (me.on) {
      step(0);
      draw();
      last = 0;
      frame = requestAnimationFrame(loop);
    }
    me.el.remove();
    setTimeout(() => !walking && body.classList.remove("walking"), drum ? 600 : 0);
  }
  document.querySelectorAll<HTMLElement>("[data-write-up]").forEach((a) =>
    a.addEventListener("click", (e) => {
      const k = Number(a.dataset.writeUp), kind = writeUp[projects[k].slug];
      if (still || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || kind === "page") return; // a page of its own: the link
      e.preventDefault();
      if (kind === "slides") return enterReading(k);
      openWalk(k);
    }),
  );

  /* ── Where everything is, for a scroll position ── */

  const v3 = new THREE.Vector3();
  const toScreen = (m: THREE.Matrix4, x: number, y: number): [number, number] => {
    v3.set(x, y, 0).applyMatrix4(m).project(camera);
    return [((v3.x + 1) / 2) * vw, ((1 - v3.y) / 2) * vh];
  };

  let time = 0, last = 0, frame = 0, shownV = 0;
  let heroTime = 0; // the hero's own clock: it stands still while its tile is off screen, so the points go on where they were
  let speedV = 0, prevV = 0; // how fast the page moves, in viewports per second
  const flight = { to: 0, at: 0, drift: 0 }; // the ending's camera: the scroll's travel, damped, plus a slow drift
  const tilt = { x: 0, y: 0 }; // an open project's orbit, radians about y and x
  let introOn = true, lastOn = false, projOn = false, heroDark = true;
  const HERO_DARK_ON = 0.94, HERO_DARK_OFF = 0.92;
  // Focus: into the panel when a project opens, back to the opener when it closes
  let focusPanel = false, opener: HTMLElement | null = null, restore: HTMLElement | null = null, restoreBy = 0;
  // The real pointer, in pixels; `on` while it is over the page, or a finger is moving on it without scrolling it
  // On the hero, a finger that sets out sideways stays the pointer whichever way it then goes. Listened for only while the
  // hero fills the screen, as the browser has to wait on it before it may scroll.
  let touchX = 0, touchFrom = 0, touchDone = false, sideways: boolean | null = null, guarded = false;
  const keepSideways = (e: TouchEvent) => {
    const dx = Math.abs(e.touches[0].clientX - touchX), dy = Math.abs(e.touches[0].clientY - touchFrom);
    if (sideways === null && Math.max(dx, dy) > 4) sideways = dx > dy;
    if (sideways && e.touches.length === 1 && e.cancelable) e.preventDefault();
  };
  const pointer = { px: 0, py: 0, on: false, vx: 0, vy: 0, lx: 0, ly: 0, fresh: true };
  // Where a point drawn at (x, y) px shows through the film's barrel lens, so the labels sit on the tiles as seen
  const warp = (p: number[]) => {
    const b = film.barrel.value;
    for (let k = 0; k < p.length; k += 2) {
      // The lens has no closed inverse: Fojcik's 12 fixed-point steps
      const ar = vw / vh, sx = ((p[k] / vw) * 2 - 1) * ar, sy = 1 - (p[k + 1] / vh) * 2;
      let x = sx, y = sy;
      for (let n = 0; n < 12; n++) {
        const fx = x - (1 - y * y) * b * 1.2 * x, fy = y - (1 - x * x) * b * 1.2 * y;
        x += sx - fx;
        y += sy - fy;
      }
      p[k] = ((x / ar + 1) / 2) * vw;
      p[k + 1] = ((1 - y) / 2) * vh;
    }
    return p;
  };
  // The four screen corners of a tile (or of its portal), and what they span
  const quadOf = (t: Tile, o: THREE.Object3D = t.group) => {
    const pts: number[] = [];
    for (const [x, y] of corners) pts.push(...toScreen(o.matrixWorld, x, y));
    return pts;
  };
  const boundsOf = (p: number[]) => [Math.min(p[0], p[2], p[4], p[6]), Math.min(p[1], p[3], p[5], p[7]), Math.max(p[0], p[2], p[4], p[6]), Math.max(p[1], p[3], p[5], p[7])];
  // The part of the screen a tile shows in (0..1, from the bottom left), or null if none: its corners, cut to the frame
  // before they are divided by depth, so a corner behind the camera does no harm. A little over, for the lens's pull.
  const clip = new THREE.Matrix4(), OVER = 1.02;
  const seenIn = (m: THREE.Matrix4): Tile["seen"] => {
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(m);
    let p = corners.map(([x, y]) => new THREE.Vector4(x, y, 0, 1).applyMatrix4(clip));
    for (const side of [1, -1])
      for (const axis of ["x", "y"] as const) {
        const inside = p.map((q) => OVER * q.w - side * q[axis]), kept: THREE.Vector4[] = [];
        p.forEach((q, i) => {
          const j = (i + 1) % p.length;
          if (inside[i] > 0) kept.push(q);
          if (inside[i] > 0 !== inside[j] > 0) kept.push(q.clone().lerp(p[j], inside[i] / (inside[i] - inside[j])));
        });
        p = kept;
      }
    if (!p.length) return null;
    const xs = p.map((q) => clamp((q.x / q.w + 1) / 2)), ys = p.map((q) => clamp((q.y / q.w + 1) / 2));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  // Whether tile `n`, nearer the camera, stands in front of everything tile `t` shows
  const hides = (n: Tile, t: Tile) => {
    if (!t.seen || !n.seen) return false;
    const [x0, y0, x1, y1] = t.seen, q = quadOf(n, n.portal.visible ? n.portal : n.group);
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].every(([x, y]) =>
      corners.every((_, k) => {
        const ax = q[k * 2], ay = q[k * 2 + 1], j = ((k + 1) % 4) * 2;
        return (q[j] - ax) * ((1 - y) * vh - ay) - (q[j + 1] - ay) * (x * vw - ax) > 0;
      }),
    );
  };
  const toggleInert = (el: Element, inert: boolean) => el.toggleAttribute("inert", inert);
  // Where an open project's demo sits on screen
  const shotBox = (): Box => {
    // Fojcik's size, measured at 1440 x 900: the image in front is 39% of the width; on a phone (390 x 664) 65.5% of
    // the width, its middle 47% down, clear of the title above and the panel below, the room around it in view
    const hv = phone ? (vw * 0.655 * 9) / 16 : Math.min(vh * 0.5, (vw * 0.39 * 9) / 16), wv = (hv * 16) / 9;
    const cy = phone ? vh * 0.47 : vh * 0.5; // centred in the room, clear of the light strip coming down the ceiling
    return { x0: vw / 2 - wv / 2, y0: cy - hv / 2, x1: vw / 2 + wv / 2, y1: cy + hv / 2 };
  };
  const corners = [[-Q / 2, H / 2], [Q / 2, H / 2], [Q / 2, -H / 2], [-Q / 2, -H / 2]];

  /* ── Heat shimmer: the pointer's push on the air over the hero ── */

  // Bilinear read of the flow grid at a point of the screen (0..1), in px
  const flowAt = (a: Float32Array, x: number, y: number, outv: [number, number]) => {
    const gx = clamp(x * FX - 0.5, 0, FX - 1.001), gy = clamp(y * FY - 0.5, 0, FY - 1.001), i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j;
    const k = (j * FX + i) * 2;
    for (let c = 0; c < 2; c++)
      outv[c] = (a[k + c] * (1 - fx) + a[k + 2 + c] * fx) * (1 - fy) + (a[k + FX * 2 + c] * (1 - fx) + a[k + FX * 2 + 2 + c] * fx) * fy;
    return outv;
  };
  const fv: [number, number] = [0, 0];
  let flowAwake = false;
  // The pointer drags the air along with it in a soft radius; it springs back over about a second, overshooting a
  // little, so a quick swipe bends the wall hard and it ripples and settles. Smooth everywhere, so it never tears.
  // `on`: the pointer may stir it now.
  function flowStep(dt: number, on: boolean) {
    if (!on && !flowAwake) return;
    if (!film.push.value) return void (flowD.fill(0), flowU.fill(0), (flowAwake = false)); // the hero has moved: none of it shows
    const cw = vw / FX, ch = vh / FY, reach = em * 0.85, maxD = em * 0.4;
    // Its velocity, smoothed, in px/s
    if (on && pointer.fresh) (pointer.lx = pointer.px), (pointer.ly = pointer.py), (pointer.fresh = false);
    const nvx = (pointer.px - pointer.lx) / Math.max(dt, 1e-3), nvy = (pointer.py - pointer.ly) / Math.max(dt, 1e-3);
    pointer.lx = pointer.px;
    pointer.ly = pointer.py;
    const kv = 1 - Math.exp(-dt * 30);
    pointer.vx += ((on ? nvx : 0) - pointer.vx) * kv;
    pointer.vy += ((on ? nvy : 0) - pointer.vy) * kv;
    let energy = 0;
    const take = Math.min(1, dt * 14), diffuse = Math.min(0.6, dt * 20), Ks = 70, Cs = 5.5;
    // Advect by its own velocity, then spread a little
    for (let j = 0; j < FY; j++)
      for (let i = 0; i < FX; i++) {
        const k = (j * FX + i) * 2, ux = flowU[k], uy = flowU[k + 1];
        flowAt(flowD, ((i + 0.5) * cw - ux * dt) / vw, ((j + 0.5) * ch - uy * dt) / vh, fv);
        flowT[k] = fv[0];
        flowT[k + 1] = fv[1];
      }
    flowD.set(flowT);
    for (let j = 0; j < FY; j++)
      for (let i = 0; i < FX; i++) {
        const k = (j * FX + i) * 2;
        for (let c = 0; c < 2; c++) {
          const l = flowU[(j * FX + Math.max(i - 1, 0)) * 2 + c], r = flowU[(j * FX + Math.min(i + 1, FX - 1)) * 2 + c];
          const t = flowU[(Math.max(j - 1, 0) * FX + i) * 2 + c], b = flowU[(Math.min(j + 1, FY - 1) * FX + i) * 2 + c];
          flowT[k + c] = mix(flowU[k + c], (l + r + t + b) / 4, diffuse);
        }
      }
    flowU.set(flowT);
    // The displacement itself is blurred too (two passes): where it changes faster than one px per px the picture would
    // fold over itself
    const blurD = Math.min(0.7, dt * 36);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < FY; j++)
        for (let i = 0; i < FX; i++) {
          const k = (j * FX + i) * 2;
          for (let c = 0; c < 2; c++) {
            const l = flowD[(j * FX + Math.max(i - 1, 0)) * 2 + c], r = flowD[(j * FX + Math.min(i + 1, FX - 1)) * 2 + c];
            const t = flowD[(Math.max(j - 1, 0) * FX + i) * 2 + c], b = flowD[(Math.min(j + 1, FY - 1) * FX + i) * 2 + c];
            flowT[k + c] = mix(flowD[k + c], (l + r + t + b) / 4, blurD);
          }
        }
      flowD.set(flowT);
    }
    for (let j = 0; j < FY; j++)
      for (let i = 0; i < FX; i++) {
        const k = (j * FX + i) * 2, cx = (i + 0.5) * cw, cy = (j + 0.5) * ch;
        if (on) {
          const d = Math.hypot(cx - pointer.px, cy - pointer.py);
          if (d < reach) {
            const w = (1 - d / reach) ** 2 * take;
            flowU[k] += (pointer.vx * 1.25 - flowU[k]) * w;
            flowU[k + 1] += (pointer.vy * 1.25 - flowU[k + 1]) * w;
          }
        }
        // A spring home, damped below critical so it wobbles once or twice
        for (let c = 0; c < 2; c++) {
          flowU[k + c] += (-Ks * flowD[k + c] - Cs * flowU[k + c]) * dt;
          flowD[k + c] = clamp(flowD[k + c] + flowU[k + c] * dt, -maxD, maxD);
          energy += Math.abs(flowD[k + c]) + Math.abs(flowU[k + c]) * 0.05;
        }
      }
    flowAwake = on || energy > 0.05 * FX * FY;
    if (!flowAwake) (flowD.fill(0), flowU.fill(0));
    for (let n = 0; n < flowD.length; n++) flowHalf[n] = THREE.DataUtils.toHalfFloat(flowD[n]);
    flowTex.needsUpdate = true;
  }

  function step(dt: number, jump = false) {
    time += dt;
    roomTime.value = still ? 0 : time;
    if (!walking) signal.all.value += (lightsTo - signal.all.value) * Math.min(1, dt * 5);

    // Scroll, in viewports. Phones use the touch scroll and just ease what they read.
    const raw = scrollTop() / vh;
    shownV = jump || still || !phone ? raw : shownV + (raw - shownV) * (Math.abs(raw - shownV) < 0.5 / vh ? 1 : 1 - Math.exp(-dt / 0.07));
    const v = shownV;
    // How far through the film: the line under the header
    const prog = Math.min(1, Math.max(0, v / lay.V)).toFixed(3);
    if (prog !== shownProg) bar.style.setProperty("--p", (shownProg = prog));
    speedV = jump ? 0 : speedV + ((Math.abs(v - prevV) / Math.max(dt, 1e-3)) - speedV) * Math.min(1, dt * 5);
    prevV = v;
    let rot = rotationFromViewports(lay, v);
    if (still) rot = Math.round(rot / STEP) * STEP;
    const f = rot / STEP;
    helix.rotation.y = -rot;
    helix.position.y = (rot * pitch) / STEP;
    helix.updateMatrixWorld(true);

    // Every tile slides toward the camera by how open it is
    const instant = jump || still;
    let filling: Tile | null = null;
    for (const t of tiles) {
      const boundary = t.kind !== "project";
      const target = boundary ? boundaryOpenness(lay, t.i, rot) : route === t.i - 1 ? 1 : 0;
      // The closing tile stays live until an opening project covers the screen
      moveTile(t, camera, target, dt, { boundary, instant, allowLive: !filling, rate: time < quickUntil ? 13 : 0 });
      if (t.entry > 0.995 && (boundary ? t.open > 0.995 : target === 1)) filling = t;
    }
    const hero = tiles[0], lastT = tiles[lay.L];
    const open0 = hero.open, openL = lastT.open;
    // The ending: the camera already sinks while the closing tile comes round, goes on down with the scroll
    // (damped), and pans a little toward the pointer. While the tile opens nothing restarts.
    const lookX = pointer.on && !still ? (pointer.px / vw - 0.5) * 2 : 0, lookY = pointer.on && !still ? (pointer.py / vh - 0.5) * 2 : 0;
    const fromOpen = v - (lay.S0 - OV), wipe = still ? 0 : wipeAt(lay, v), wipeAtV = lay.S0 + SWITCH, portal = portalAt(lay, v);
    flight.to = still ? 7 : Math.max(0, fromOpen) * TRAVEL_PER_VIEWPORT;
    flight.at += (flight.to - flight.at) * (jump || still ? 1 : 1 - Math.exp(-5.66 * dt));
    if (!still) flight.drift += dt * 0.5;
    // The day goes over the last of the scroll, once the window has filled the screen
    const powerOff = clamp((v - lay.S0 - OPEN[1]) / (CORRIDOR - OPEN[1]));
    ending.update({
      time: still ? 0 : time, dt, travel: flight.at + flight.drift, wipe,
      roll: still ? 0.04 : 0.13 * clamp(fromOpen / (OV + SWITCH - 0.45)),
      // Past Skills the riser rolls about 50 degrees as the camera falls, and a window in it opens onto the fan
      turn: still ? 0 : ROLL * turnAt(lay, v), portal: still ? 0 : portal, off: still ? 1 : powerOff,
      nx: lookX, ny: lookY, cur: pointer.on && !still ? [lookX, -lookY] : null, instant: jump || still,
    });
    // The one light left on: beside the resume, once it is evening
    const last = clamp((powerOff - 0.85) / 0.15).toFixed(2);
    if (last !== shownLast) contactStage.style.setProperty("--last", (shownLast = last));
    const open = route === null ? null : tiles[route + 1];

    // The drum stays white through the last tile's opening. Only once that tile fully covers the screen (S0) does
    // anything of the ending start: the dark, the film's weight and the words' shade come up with the scroll, and About climbs in from the bottom.
    const post = openL > 0.999 ? clamp((v - lay.S0) / DARK) : 0;
    const dark = smooth(0, 1, post);
    world.haze.value = hall.update(dark, v / lay.S0, still ? 0 : time);
    world.light.value = 1 - 0.75 * dark;
    // The hero's picture is its scene, with the bare words under the page's own and the full ones once the tile moves
    heroWords = open0 < 0.999 ? cards!.full : cards!.bare;
    heroRoom = open0 > 0 ? rooms[0] : heroTile;
    hero.coverOwn.map.value = hero.portalOwn.card.value = heroRoom.texture;
    const rest = open0 >= 0.999;
    rest ? heroScene.reach(1, 1) : heroScene.reach(heroFit.x, heroFit.y);
    for (const own of [hero.coverOwn, hero.portalOwn]) rest ? own.fit.value.copy(heroFit) : own.fit.value.set(1, 1);
    const hx = pointer.on ? (pointer.px / vw) * 2 - 1 : 0, hy = pointer.on ? (pointer.py / vh) * 2 - 1 : 0;
    // Which tiles are drawn, and how far each has sunk into the haze
    for (const t of tiles) {
      const d = t.i - f;
      t.group.visible = filling ? t === filling : Math.abs(d) < 2.6 || t.portal.visible;
      t.coverOwn.fade.value = smooth(0.35, 2.1, Math.abs(d)) * 0.65;
      if (t.kind === "project") t.portalOwn.fade.value = t.coverOwn.fade.value * (1 - t.entry);
      t.portal.updateMatrixWorld(true);
      t.seen = t.group.visible ? seenIn((t.portal.visible ? t.portal : t.group).matrixWorld) : null;
    }
    // Resting on a middle project, only a corner of each end tile is on screen, and the tile before it covers that: its
    // scene then costs nothing
    if (Math.abs(f) > 1 && hides(tiles[1], hero)) hero.seen = null;
    if (Math.abs(lay.L - f) > 1 && hides(tiles[lay.L - 1], lastT)) lastT.seen = null;
    hall.wall.visible = !filling;
    // The hero's points move only while its tile is on screen
    const full = route === null && !still && open0 > 0.999;
    if (full !== guarded) wrapper[(guarded = full) ? "addEventListener" : "removeEventListener"]("touchmove", keepSideways as EventListener, { passive: false });
    held = kept && f > HELD;
    if (hero.seen && !held) heroScene.update((heroTime += dt), v, hx, hy, pointer.on && route === null && open0 > 0.999, still);

    // Rooms behind the open portals: layout of the video. The pointer does nothing to it.
    let projEntry = 0;
    for (const t of tiles) {
      if (t.kind === "project") projEntry = Math.max(projEntry, t.entry);
      if (!t.portal.visible) continue;
      const rs = syncRoom(t);
      const e = t.entry;
      if (t.room.video && t.room.videoOwn) {
        v3.setFromMatrixPosition(t.portal.matrixWorld);
        const dv = Math.max(camera.position.z - v3.z - t.innerZ * rs, 0.05);
        const wp = (2 * dv * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / vh / rs; // local units per pixel
        const sb = shotBox(), hv = sb.y1 - sb.y0, wv = sb.x1 - sb.x0, cy = (sb.y0 + sb.y1) / 2;
        // A write-up's strip stands at 0.8 of the demo's size, as Fojcik's does, so its neighbours are in view
        const ri = t.i - 1;
        // (0.75 on a phone, where the lens is twice as strong, so the strip stays clear of the title above it)
        shrink[ri] += ((reading[ri] ? (phone ? 0.75 : 0.8) : 1) - shrink[ri]) * (jump ? 1 : Math.min(1, dt * 6));
        const w = mix(Q, wv * wp * shrink[ri], e), h = mix(H, hv * wp * shrink[ri], e);
        t.room.video.scale.set(w, h, 1);
        t.room.video.position.y = e * (vh / 2 - cy) * wp;
        const own = t.room.videoOwn, a = w / h;
        own.size.value.set(w, h);
        own.corner.value = 0;
        // At the start it lies in its portal's own plane and is lit and edged by it, exactly as the cover was
        own.edge.value = e;
        t.room.video.position.z = 0.02 * e;
        own.fit.value.set(a < 16 / 9 ? a / (16 / 9) : 1, a > 16 / 9 ? 16 / 9 / a : 1);
        // The strip, as Fojcik's: every image is its own pane, side by side at his pitch (gap 0.17 of a width), and the
        // whole row slides; an image only wraps round to the other end at half the row away, out of sight
        const s = slide[t.i - 1];
        if (s.n) {
          const sx = scrub[ri];
          if (sx !== null) s.at += (sx - s.at) * (jump ? 1 : Math.min(1, dt * 12));
          else {
            s.t = Math.min(1, s.t + (jump ? 1 : dt / 0.8));
            s.at = s.from + (s.to - s.from) * out(s.t);
          }
          const m = media[ri], r = reading[ri];
          // A write-up's slides fan out from behind the demo as it opens, and gather back behind it as it ends
          spread[ri] += ((r && !leaving[ri] ? 1 : 0) - spread[ri]) * (jump ? 1 : Math.min(1, dt * 4.5));
          const pitch = w * 1.1728 * (r ? spread[ri] : 1);
          const place = (mesh: THREE.Mesh, o: PaneUniforms, k: number) => {
            let d = (((k - s.at) % s.n) + s.n) % s.n;
            if (d >= s.n / 2) d -= s.n;
            mesh.position.x = d * pitch;
            mesh.renderOrder = r ? 11 - Math.abs(d) : 0; // while they overlap, the ones nearer the middle lie on top
            const tx = r ? m.passTex(k) : m.tex(k);
            o.map.value = tx;
            o.ready.value = tx?.image ? 1 : 0;
          };
          // Image 0 is the demo itself; while reading, every pane hangs over the racks, so none is cut by one mid-move
          (t.room.video.material as THREE.Material).depthTest = !r;
          place(t.room.video, own, 0);
          t.room.sides.forEach((sd, j) => {
            sd.mesh.visible = j + 1 < s.n;
            if (!sd.mesh.visible) return;
            sd.mesh.scale.copy(t.room.video!.scale);
            sd.mesh.position.y = t.room.video!.position.y;
            sd.mesh.position.z = t.room.video!.position.z;
            sd.own.size.value.copy(own.size.value);
            sd.own.fit.value.copy(own.fit.value);
            sd.own.corner.value = own.corner.value;
            sd.own.edge.value = e;
            place(sd.mesh, sd.own, j + 1);
          });
        }
        t.room.video.updateMatrixWorld(true);
      }
    }

    // An open project's demo keeps its colour through the film, easing in and out with the project's opening: the film
    // is told where the demo is on screen (px, from the bottom left)
    const shown = tiles.reduce<Tile | null>((a, t) => (t.kind === "project" && t.portal.visible && t.entry > (a?.entry ?? 0) ? t : a), null);
    film.colour.value = shown?.room.video ? smooth(0.35, 1, shown.entry) : 0;
    if (shown?.room.video && film.colour.value > 0) {
      const pts: number[] = [];
      for (const [x, y] of [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) {
        const [sx, sy] = toScreen(shown.room.video.matrixWorld, x, y);
        pts.push(sx, vh - sy);
      }
      const [x0, y0, x1, y1] = boundsOf(pts);
      film.tint.value.set(x0, y0, x1, y1);
      film.tintR.value = (shown.room.videoOwn!.corner.value / shown.room.videoOwn!.size.value.y) * (y1 - y0);
    }
    // The project tiles keep their colour in the drum too, each fading to grey as it opens (its demo takes over above)
    let ti = 0;
    for (const t of tiles) {
      if (t.kind !== "project") continue;
      const face = t.portal.visible ? t.portal : t.cover; // in the drum a tile is its cover, once open its window
      const k = face.visible ? 1 - smooth(0, 0.35, t.entry) : 0;
      film.tintsM.value[ti] = k;
      if (k > 0) {
        const pts: number[] = [];
        for (const [x, y] of corners) {
          const [sx, sy] = toScreen(face.matrixWorld, x, y);
          pts.push(sx, vh - sy);
        }
        const [x0, y0, x1, y1] = boundsOf(pts);
        film.tints.value[ti].set(x0, y0, x1, y1);
      }
      ti++;
    }

    // The film: light in the daylight above, heavier below and in an open project's dark room. The lens eases off as a
    // project opens (its panel and demo sit square on the screen) and back on as it closes; the hero at rest has none,
    // so the page's words and the wall's line up exactly.
    const night = Math.max(dark, projEntry), boost = still ? 0 : 1 - smooth(0.6, 1.4, Math.abs(v - wipeAtV));
    // Fojcik's drum lens: 0.1, twice that on a phone
    const opened = route !== null && !reading[route]; // a write-up's strip has the drum's lens back, as Fojcik's carousel does
    if (opened !== lens.open) Object.assign(lens, { from: lens.k, t: 0 });
    lens.open = opened;
    lens.t = jump || still ? 1 : Math.min(1, lens.t + dt / 1.5);
    lens.k = mix(lens.from, opened ? 0 : 1, out(lens.t));
    film.barrel.value = mix((phone ? 0.12 : 0.1) * (1 - Math.max(open0, openL)), 0.08, dark) * lens.k;
    film.grain.value = mix(0.018, 0.05 * (1 + boost), night);
    film.vignette.value = mix(0.22, 0.5, night);
    film.frame.value = still ? 0 : Math.floor(time * 30) % 9;
    film.wave.value = time;
    // The pointer stirs the air while the hero fills the screen; it dies away before the hero moves
    const stir = smooth(0.965, 0.995, open0) * (route === null ? 1 : 0);
    film.push.value = stir;
    flowStep(jump ? 0 : dt, pointer.on && !jump && stir > 0.5);

    // An open project's room orbits a little toward the pointer (not with reduced motion),
    // damped, and its panel turns with it in a matching perspective
    const kt = jump ? 1 : 1 - Math.exp(-dt * 4);
    tilt.x += ((open && pointer.on && !walking ? -lookX * 0.1 : 0) - tilt.x) * kt;
    tilt.y += ((open && pointer.on && !walking ? -lookY * 0.1 : 0) - tilt.y) * kt;
    for (const t of tiles) if (t.kind === "project") t.room.content.rotation.set(t === open ? tilt.y : 0, t === open ? tilt.x : 0, 0);
    panels.forEach((p, i) => (p.style.transform = route === i && (Math.abs(tilt.x) > 1e-4 || Math.abs(tilt.y) > 1e-4) ? `rotateX(${(-tilt.y).toFixed(5)}rad) rotateY(${tilt.x.toFixed(5)}rad)` : ""));

    // Which layer of text shows
    const entryK = open ? open.entry : 0;
    introOn = open0 >= 0.9 || (introOn && open0 > 0.85);
    // The bar is white only while the dark hero still covers nearly all of the screen (Fojcik's 0.92 / 0.94 pair)
    heroDark = open0 >= HERO_DARK_ON || (heroDark && open0 > HERO_DARK_OFF);
    lastOn = post > 0.001;
    // The dark fall behind the header, and the shade behind the words: as the closing tile takes the last
    // sliver of the screen (the hall stays white until then), with About's first lines coming in
    const fall = smooth(0.975, 0.993, openL).toFixed(3);
    if (fall !== shownFall) root.style.setProperty("--post", (shownFall = fall));
    projOn = route !== null && (entryK >= 0.75 || (projOn && entryK > 0.7));
    body.classList.toggle("is--entered", route !== null && entryK >= 0.82); // Fojcik's: the images take clicks from here
    const state = projOn ? "project" : lastOn ? "last" : introOn ? "intro" : "carousel";
    for (const s of ["intro", "carousel", "project", "last"]) body.classList.toggle(`is--${s}`, s === state);
    // Where the dark takes the screen (past halfway down, or an open project's dark room) the bar turns white
    // The hero is low key too: its bar is white
    body.classList.toggle("is--dark", projOn || dark > 0.5 || heroDark);
    body.classList.toggle("is--opening", openL > 0.002); // the work list gives way once the closing tile starts to open
    // The intro's words are printed on the hero tile too: the moment the tile moves, the tile's copy takes over
    body.classList.toggle("is--handed", open0 < 0.999);
    toggleInert(intro, state !== "intro");
    const front = clamp(Math.round(f), 1, lay.N) - 1;
    panels.forEach((p, i) => {
      const on = projOn && route === i;
      p.classList.toggle("on", on);
      toggleInert(p, !on);
      // Opening a project moves focus to its heading
      if (on && focusPanel) {
        focusPanel = false;
        p.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
      }
    });
    // The ending's words: each stage drifts up at half the page's speed. The same hard line that wipes the picture from
    // About to Skills cuts those two, in the same frame as the picture, so neither ever flashes unclipped. Contact does
    // not move: its lines fade up in turn once the fan fills the screen, and hide again if you scroll back.
    const stage = stageAt(lay, v), lineY = vh * (1 - wipe), climb = [lay.S0 + ABOUT - v, lay.S0 + SKILLS - v].map((d) => d * 0.5);
    film.dim.value.set(climb[0], climb[1], still || route !== null ? 0 : +fall);
    film.wipe.value = wipe;
    stages.forEach((st, i) => {
      if (still) {
        st.classList.add("on");
        toggleInert(st, false);
        st.style.transform = st.style.clipPath = st.style.opacity = "";
        return;
      }
      // One speed for every word past the drum, half the page's: About climbs in from below the closing tile as it
      // covers the screen, rests at S0 + ABOUT, and climbs on; Skills climbs in through the wipe, rests, and climbs
      // away as the tower rolls
      const ty = i === 2 ? 0 : climb[i] * vh;
      const shown = i === 0 ? route === null && openL >= 0.9 : lastOn;
      st.classList.toggle("on", shown);
      if (i === 2) st.style.opacity = smooth(0.75, 1, portal).toFixed(3);
      toggleInert(st, !(shown && i === stage));
      st.style.transform = `translate3d(0,${ty.toFixed(1)}px,0)`;
      // Only the wipe cuts the words: About's below the line, Skills' above it
      st.style.clipPath = i === 0 ? (lineY < vh - 0.5 ? `inset(-50vh 0 ${(vh - lineY + ty).toFixed(1)}px 0)` : "none") : i === 1 ? `inset(${(lineY - ty).toFixed(1)}px 0 -50vh 0)` : "none";
    });
    if (lastOn && portal >= 0.999) reveal.classList.add("shown");
    else if (portal < 0.95) reveal.classList.remove("shown");
    // The bar marks the top
    state === "intro" ? barMe.setAttribute("aria-current", "true") : barMe.removeAttribute("aria-current");
    const act = activeIndex(lay, v);
    listButtons.forEach((b, i) => (i === act ? b.setAttribute("aria-current", "location") : b.removeAttribute("aria-current")));

    // Labels: buttons laid exactly over the tiles as the film shows them. Steeply angled tiles and tiles reaching under
    // the bar show none. A project's name shows in ink under the tile in front, and fades as it turns away.
    const covered = filling !== null || route !== null;
    labels.forEach(({ b, li, i }, n) => {
      const t = tiles[i];
      let hide = covered || t.portal.visible || t.facing < 0.6 || !t.group.visible;
      if (!hide) {
        const pts = warp(quadOf(t)), [minX, minY, maxX, maxY] = boundsOf(pts);
        hide = maxX < 24 || minX > vw - 24 || maxY < 0 || minY > vh || minY < 52;
        if (!hide) li.style.transform = homography(464, 300, pts);
      }
      li.style.visibility = hide ? "hidden" : "visible";
      b.tabIndex = hide ? -1 : 0;
      const cap = caps[n];
      if (cap) cap.style.opacity = (1 - smooth(0.12, 0.45, Math.abs(i - f))).toFixed(3);
    });
    // The work list sits behind the tiles, as Fojcik's does: cut each tile's outline, as the lens shows it, out of it
    if (workBox.vw !== vw || workBox.vh !== vh) {
      const r = workEl.getBoundingClientRect();
      workBox = { x: r.left, y: r.top, w: r.width, h: r.height, vw, vh };
    }
    let cut = "";
    if (!workEl.matches(":has(:focus-visible)"))
      for (const t of tiles) {
        if (!t.seen) continue;
        const pts: number[] = [];
        for (let k = 0; k < 4; k++) {
          const [ax, ay] = corners[k], [bx, by] = corners[(k + 1) % 4];
          for (let n = 0; n < 8; n++) pts.push(...toScreen((t.portal.visible ? t.portal : t.group).matrixWorld, ax + ((bx - ax) * n) / 8, ay + ((by - ay) * n) / 8));
        }
        warp(pts);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let k = 0; k < pts.length; k += 2) (x0 = Math.min(x0, pts[k])), (x1 = Math.max(x1, pts[k])), (y0 = Math.min(y0, pts[k + 1])), (y1 = Math.max(y1, pts[k + 1]));
        if (x1 < workBox.x || x0 > workBox.x + workBox.w || y1 < workBox.y || y0 > workBox.y + workBox.h) continue;
        cut += "M";
        for (let k = 0; k < pts.length; k += 2) cut += `${(pts[k] - workBox.x).toFixed(1)},${(pts[k + 1] - workBox.y).toFixed(1)} `;
        cut += "Z";
      }
    workEl.style.clipPath = cut ? `path(evenodd, "M-99,-99 H${workBox.w + 99} V${workBox.h + 99} H-99 Z ${cut}")` : "";

    // Closing a project hands focus back to what opened it, once that is on screen again
    if (restore && route === null) {
      if (time > restoreBy) restore = null;
      else if (!restore.closest("[inert]") && getComputedStyle(restore).visibility === "visible") {
        restore.focus({ preventScroll: true });
        restore = null;
      }
    }

    // Demos play only on the tile in front and in an open project
    projects.forEach((_, i) => {
      const d = Math.abs(i + 1 - f), m = media[i], vid = m.video();
      if (d < 0.9 || route === i) (m.wake(), tiles[i + 1].room.scene.userData.wake?.()); // a demo and its room load only once its tile is nearly in front
      if (!vid || still) return;
      const play = route === i || (route === null && d < 0.6 && !filling);
      if (play) vid.paused && vid.play().catch(() => {});
      else if (!vid.paused) vid.pause();
    });
  }

  function draw() {
    // The hero's scene, while its tile is anywhere on screen. Its smaller copies are only for the tile in the drum.
    rooms[0].texture.mipmapsAutoUpdate = tiles[0].open < 0.999;
    if (tiles[0].seen && heroWords && !held) {
      heroScene.render(renderer, heroRoom, heroWords);
      kept = heroRoom === heroTile;
    }
    // Each open portal's room, drawn into its own target, only where the portal shows. The hero carries its scene instead.
    for (const t of tiles) {
      if (!t.portal.visible || !t.seen || t.kind === "hero") continue;
      const rt = rooms[t.target];
      if (t.kind === "last") {
        ending.render(rt, t.seen);
        continue;
      }
      holdShadow(t);
      cut(rt, ...t.seen);
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x000000, 1);
      renderer.render(t.room.scene, camera);
      rt.scissorTest = false;
    }
    // A hero or closing tile that fills the screen is its own picture and nothing else shows: the film reads it as it is,
    // and the drum is not drawn
    const alone = tiles[0].open > 0.9999 ? rooms[0] : tiles[lay.L].open > 0.9999 && tiles[lay.L].seen ? rooms[2] : null;
    const over = route !== null || tiles.some((t) => t.kind === "project" && t.portal.visible);
    film.scene.value = (over ? drawn : alone ?? drawn).texture;
    if (over || !alone) {
      renderer.setRenderTarget(drawn);
      renderer.clear();
      renderer.render(scene, camera);
    }
    renderer.setRenderTarget(null);
    renderer.render(screen, camera);
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    const ms = now - (last || now), dt = Math.min(ms / 1000, 1 / 15);
    last = now;
    if (ms) adapt(ms);
    lenis?.raf(now);
    uploadOne(renderer);
    const began = performance.now();
    step(dt);
    draw();
    // A slow frame: was it still being drawn at 15 ms? On a phone at rest, whether each is done by 9 ms: room to climb
    if (ms > 25) late.time(began);
    else if (phone && scrollTop() === restedAt) late.time(began, 9);
  }

  /* ── Pointing, keys and opening ── */

  // A normal pointer, never a drawn one. A finger is one too, until the browser takes it to scroll (pointerleave then).
  addEventListener("pointermove", (e) => {
    pointer.px = e.clientX;
    pointer.py = e.clientY;
    const was = pointer.on;
    pointer.on = !still;
    if (pointer.on && !was) pointer.fresh = true;
  }, { passive: true });
  root.addEventListener("pointerleave", () => (pointer.on = false));
  addEventListener("blur", () => (pointer.on = false));
  for (const { b, i } of labels) {
    b.addEventListener("focus", () => {
      if (route === null) goTile(i);
    });
    b.addEventListener("click", () => {
      if (i === 0 || i === lay.L) scrollToV(viewportsFromIndex(lay, i), true);
      else {
        pendingOpener = b;
        setRoute(i - 1);
      }
    });
  }
  // What I do, in the hero: pointing at or focusing a row lights its layer in the scene; choosing it opens the project
  // The work list: always reachable by Tab. Focus brings its tile to the front; Enter or Space opens the project,
  // a click brings it to the front, or opens it if it was already there (noted on the press, as the focus turns the drum)
  for (const b of listButtons) {
    const i = Number(b.dataset.list);
    let front = false;
    b.addEventListener("pointerdown", () => (front = b.hasAttribute("aria-current")));
    b.addEventListener("focus", () => route === null && goTile(i));
    b.addEventListener("click", (e) => {
      if (route !== null) return close(), goTile(i);
      if (e.detail === 0 || front) {
        pendingOpener = b;
        setRoute(i - 1);
      } else goTile(i);
    });
  }
  document.querySelectorAll<HTMLElement>("[data-go]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.preventDefault();
      const i = Number(el.dataset.go);
      if (walking) return void leaveWalk(true).then(() => goTile(i));
      route !== null ? close() : null;
      goTile(i);
    }),
  );

  // The wheel belongs to Lenis. The one exception is an open project, which keeps the drum still and closes
  // only after a deliberate scroll of about a quarter of the screen, not on a nudge.
  const stops = keyStops(lay);
  const stepStop = (dir: number) => {
    const v = lenis?.isScrolling ? dest : scrollTop() / vh;
    const to = dir > 0 ? stops.find((x) => x > v + 0.05) ?? lay.V : [...stops].reverse().find((x) => x < v - 0.05) ?? 0;
    scrollToV(to);
  };
  const gesture = { sum: 0, timer: 0, held: false };
  wrapper.addEventListener(
    "wheel",
    (e) => {
      if (walking || route === null || e.ctrlKey) return;
      if (reading[route]) {
        e.preventDefault();
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        return scrubBy(route, ((e.deltaMode === 1 ? d * 16 : e.deltaMode === 2 ? d * vh : d) / 320)); // an image per 320 px of wheel
      }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      clearTimeout(gesture.timer);
      // One gesture, one step: a trackpad's momentum keeps sending wheel events for a second or more, so nothing more
      // counts until they have stopped for 250 ms
      gesture.timer = window.setTimeout(() => ((gesture.sum = 0), (gesture.held = false)), 250);
      if (gesture.held) return;
      gesture.sum += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * vh : e.deltaY;
      if (Math.abs(gesture.sum) < vh * 0.25) return;
      gesture.sum = 0;
      gesture.held = true;
      close();
    },
    { passive: false },
  );
  // In an open project, a click on the demo opens its write-up. In the write-up, Fojcik's controls for the strip: a
  // sideways drag past 40 px moves it, a click on the left or right half of the screen steps it. Words, buttons and
  // links keep their own clicks.
  const onDemo = (x: number, y: number) => {
    if (route === null || reading[route] || walking) return false;
    const b = shotBox();
    return x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
  };
  const press = { x: 0, y: 0, on: false };
  wrapper.addEventListener("pointerdown", (e) => Object.assign(press, { x: e.clientX, y: e.clientY, on: !walking && route !== null && !(e.target as HTMLElement).closest(".panel, .bar, .close, a, button") }));
  wrapper.addEventListener("pointerup", (e) => {
    if (!press.on || route === null) return;
    press.on = false;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) goSlide(route, slide[route].to + (dx < 0 ? 1 : -1));
    else if (Math.hypot(dx, dy) < 6) {
      if (onDemo(e.clientX, e.clientY)) return enterReading(route);
      goSlide(route, slide[route].to + (e.clientX > vw / 2 ? 1 : -1));
    }
  });
  // The hero's model opens the resume: a click (or tap) on it while the hero fills the screen
  const onModel = (e: PointerEvent) =>
    route === null && !walking && !still && tiles[0].open > 0.98 && !(e.target as HTMLElement).closest("a, button, .bar") && heroScene.hit(e.clientX, e.clientY, vw, vh);
  const model = { x: 0, y: 0 };
  wrapper.addEventListener("pointerdown", (e) => Object.assign(model, { x: e.clientX, y: e.clientY }));
  wrapper.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - model.x, e.clientY - model.y) < 6 && onModel(e)) window.open(document.querySelector<HTMLAnchorElement>("a.resume")!.href, "_blank", "noreferrer");
  });
  wrapper.addEventListener("pointermove", (e) => (wrapper.style.cursor = e.pointerType === "mouse" && (onModel(e) || onDemo(e.clientX, e.clientY)) ? "pointer" : ""));
  // Touch: the same quarter of a screen, as a swipe
  wrapper.addEventListener("touchstart", (e) => ((touchX = e.touches[0].clientX), (touchFrom = e.touches[0].clientY), (touchDone = false), (sideways = null)), { passive: true });
  wrapper.addEventListener(
    "touchmove",
    (e) => {
      if (walking || route === null || touchDone || Math.abs(e.touches[0].clientY - touchFrom) < vh * 0.25) return;
      touchDone = true;
      if (reading[route]) return goSlide(route, slide[route].to + (e.touches[0].clientY < touchFrom ? 1 : -1));
      close();
    },
    { passive: true },
  );

  addEventListener("keydown", (e) => {
    if (e.key === "Escape") return close();
    if (walking) return; // its scroll is its own
    const target = e.target as HTMLElement, interactive = !!target.closest?.("a, button, input, select, textarea, summary");
    // Left and Right move an open project's strip, wrapping round
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && route !== null && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      goSlide(route, slide[route].to + (e.key === "ArrowRight" ? 1 : -1));
      return;
    }
    let dir = 0, to: number | null = null;
    if (e.key === "ArrowDown" || e.key === "PageDown") dir = 1;
    else if (e.key === "ArrowUp" || e.key === "PageUp") dir = -1;
    else if (e.key === " " && !interactive) dir = e.shiftKey ? -1 : 1;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = lay.V;
    else return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (route !== null) close();
    if (dir) stepStop(dir);
    else if (to !== null) scrollToV(to);
  });

  let resizing = 0;
  addEventListener("resize", () => {
    clearTimeout(resizing);
    resizing = window.setTimeout(() => {
      if (walking?.on) return; // taken up when the film is back
      if (root.clientWidth === vw && wrapper.clientHeight === vh) return;
      measure();
      step(0, true);
    }, 120);
  });

  measure();
  // A refresh starts the film over: back to the top, through LOADING
  const reload = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
  if (reload) {
    history.replaceState(null, "", location.pathname);
    wrapper.scrollTop = 0;
  }
  // Back from a project's page, or a link to a part of the page: arrive there
  const params = new URLSearchParams(location.search), back = params.get("work");
  const linked = routeFromHash();
  if (back !== null) wrapper.scrollTop = (Number(back) + 1) * vh;
  else if (linked >= 0) {
    wrapper.scrollTop = viewportsFromIndex(lay, linked + 1) * vh;
    setRoute(linked, false);
  } else if (location.hash === "#about" || location.hash === "#contact") {
    const k = location.hash === "#contact" ? 2 : 0;
    if (still) requestAnimationFrame(() => stages[k].scrollIntoView({ block: "start" }));
    else wrapper.scrollTop = stageStop(lay, k) * vh;
  }
  // The loading screen: the hero's points spell LOADING over a bar that fills as the warm-up's jobs are done, then fly into
  // the first shape. Only when arriving at the top; anywhere else (or with reduced motion) the warm-up comes first and
  // the page starts when it is over. Neither waits for it longer than 20 s.
  const ready = () => root.classList.add("loaded"), wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const begin = () => {
    step(0, true);
    draw();
    root.classList.add("scene-on");
    frame = requestAnimationFrame(loop);
  };
  // LOADING plays once a visit: coming back to the top later in the same tab, the hero only builds itself up (a refresh
  // plays it again)
  const seen = !reload && sessionStorage.getItem("loaded") === "1";
  if (still || wrapper.scrollTop > 0 || seen) {
    if (wrapper.scrollTop > 0) root.classList.add("arriving");
    still || wrapper.scrollTop > 0 || route !== null ? heroScene.skip() : heroScene.rise();
    const room = route === null ? null : tiles[route + 1].room.scene.userData.wake?.();
    await Promise.race([Promise.all([warm(() => wait(0), () => {}), ...media.map((m) => m.grab())]), wait(20000)]);
    // A linked project's room starts dressed, if its textures come soon
    if (room) await Promise.race([room, wait(1500)]);
    while (uploadOne(renderer));
    ready();
    begin();
    dress();
  } else {
    lenis?.stop();
    heroScene.load(0, () => {
      lenis?.start();
      sessionStorage.setItem("loaded", "1");
      ready();
      dress();
    });
    begin();
    await Promise.race([Promise.all([warm(() => new Promise(requestAnimationFrame), (p) => heroScene.load(p)), ...media.map((m) => m.grab())]), wait(20000)]);
    heroScene.load(1);
  }
  // Nothing renders or plays while the tab is hidden
  document.addEventListener("visibilitychange", () => {
    if (walking?.on) return; // the walk keeps its own time
    cancelAnimationFrame(frame);
    if (document.hidden) media.forEach((m) => m.video()?.pause());
    else {
      last = 0;
      frame = requestAnimationFrame(loop);
    }
  });

  // For checking single frames by hand: scroll to y pixels (or v viewports), run some steps, and hold
  if (DEV) {
    const hold = (y: number, steps: number) => {
      cancelAnimationFrame(frame);
      lenis?.stop();
      forced = y;
      wrapper.scrollTop = y;
      for (let i = 0; i < steps; i++) step(1 / 60, i === 0);
      draw();
      return { v: y / vh, rot: (rotationFromViewports(lay, y / vh) * 180) / Math.PI, open0: tiles[0].open, openL: tiles[lay.L].open, route };
    };
    Object.assign(window, {
      hold: (y: number, steps = 240) => hold(y, steps),
      holdV: (v: number, steps = 240) => hold(v * vh, steps),
      shape: (k: number | null) => heroScene.focus(k),
      heroScene,
      drum: { open: (k: number) => setRoute(k), close, renderer, tiles, lay, ending, flight, pointer, film, flow: () => flowAwake, scene, camera },
      tick(n = 1, dt = 1 / 60) {
        for (let i = 0; i < n; i++) step(dt);
        draw();
      },
      release() {
        forced = null;
        lenis?.start();
        frame = requestAnimationFrame(loop);
      },
    });
  }
}
