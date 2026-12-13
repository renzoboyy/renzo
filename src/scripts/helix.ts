import * as THREE from "three";
import { STEP, type Layout } from "./scroll";
import { type Room, type PaneUniforms, makePortal, makeRoom, paneMesh, paneUniforms } from "./portal";

// Every tile is the same plane (Q x H) in a slot on a helix of radius 3. The camera never
// moves: the helix turns. A tile fills the screen by sliding along its own normal
// toward the camera until it covers the view; the hero does exactly what a project does.

export const H = 1.5, Q = (H * 65) / 42, RADIUS = 3, FOV = 110;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  x = clamp((x - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export type Tile = {
  i: number;
  kind: "hero" | "project" | "last";
  group: THREE.Group;
  cover: THREE.Mesh;
  coverOwn: PaneUniforms;
  portal: THREE.Mesh;
  portalOwn: ReturnType<typeof makePortal>["own"];
  target: number; // which room target it draws into: 0 hero, 1 the projects (shared), 2 the ending
  room: Room;
  gs: number; // the group's scale
  open: number; // how open it is, 0..1
  z: number; // how far the portal has slid along its normal
  innerZ: number; // how far the room has receded behind it
  entry: number; // how far in (0..1), from the slide
  facing: number;
  seen: [number, number, number, number] | null; // the part of the screen it shows in, or null when none of it does (set by the scene)
};

export function buildHelix(lay: Layout, kinds: ("hero" | "project" | "last")[], res: THREE.Vector2, roomTargets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget], themes: (string | undefined)[] = []) {
  const helix = new THREE.Group();
  const tiles: Tile[] = [];
  for (let i = 0; i <= lay.L; i++) {
    const kind = kinds[i];
    const group = new THREE.Group();
    const coverOwn = paneUniforms(new THREE.Vector2(Q, H));
    const cover = paneMesh(coverOwn, Q, H);
    const { mesh: portal, own: portalOwn } = makePortal(roomTargets[kind === "hero" ? 0 : kind === "last" ? 2 : 1], res, Q, H);
    // A tile hangs in the hall and casts a soft shadow on its floor; the last tile is a hole, so it casts none
    cover.castShadow = portal.castShadow = kind !== "last";
    group.add(cover, portal);
    helix.add(group);
    tiles.push({
      i, kind, group, cover, coverOwn, portal, portalOwn, target: kind === "hero" ? 0 : kind === "last" ? 2 : 1, room: makeRoom(kind === "project" ? 0.8 : 0.55, kind === "project", themes[i]),
      gs: 1, open: 0, z: 0, innerZ: 0, entry: 0, facing: 1, seen: null,
    });
  }
  return { helix, tiles };
}

// Slots on the helix. Pitch is the drop between tiles.
export function placeTiles(tiles: Tile[], pitch: number, gs: number, phone: boolean) {
  for (const t of tiles) {
    const a = t.i * STEP;
    t.group.position.set(RADIUS * Math.sin(a), -t.i * pitch, RADIUS * Math.cos(a));
    t.group.rotation.y = a;
    t.gs = phone ? 1 : gs;
    t.group.scale.setScalar(t.gs);
  }
}

// Measured off Fojcik's live drum (canvas pixels, 2026-12-13): the front tile is 843 x 543 px at 1440x900 and 851 x 544 at
// 1600x900, so it stops growing at 16:10 and holds that size on wider screens (his written floor gives a smaller one)
export const tileScale = (aspect: number) => clamp(0.634 * aspect, 0.8019, 1.0144);

const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), nrm = new THREE.Vector3();
const push = (o: number) => clamp(o) * 0.12 + smooth(0.6, 1, o) * 0.08;

// Slides the portal toward the camera by `open` (0..1) and keeps its room behind it
export function moveTile(
  t: Tile,
  cam: THREE.PerspectiveCamera,
  open: number,
  dt: number,
  mode: { boundary: boolean; instant: boolean; allowLive?: boolean; rate?: number },
) {
  const k = mode.boundary ? 1 : 1.01;
  t.group.updateMatrixWorld(true);
  pos.setFromMatrixPosition(t.group.matrixWorld);
  t.group.getWorldQuaternion(quat);
  nrm.set(0, 0, 1).applyQuaternion(quat);
  const facing = nrm.z * t.gs, d = cam.position.z - pos.z;
  const depth = Math.min(H / (2 * TAN), Q / (2 * TAN * cam.aspect)) / k;
  t.facing = facing;
  if (facing < 0.2) {
    // Turned away: nothing to cover with
    t.open = 0;
    t.z = 0;
    t.innerZ = 0;
    t.entry = 0;
  } else {
    const coverZ = (d - depth) / facing, pushZ = (depth * (t.kind === "last" ? 0 : push(open))) / facing;
    const target = coverZ < 0 ? coverZ : open * coverZ + pushZ;
    if (mode.boundary) {
      // Shown openness follows the scroll directly; the scroll itself is already smoothed
      t.open = open;
      const o = t.open, tz = coverZ < 0 ? coverZ : o * coverZ + (depth * (t.kind === "last" ? 0 : push(o))) / facing;
      t.z = tz;
      t.innerZ = -o;
    } else {
      // Timed off Fojcik's live site: the room covers the screen about 0.2 s after the click, and closing is quicker still
      const r = mode.instant ? 1 : damp(mode.rate || (open > 0 ? 6.5 : 8), dt);
      t.z += (target - t.z) * r;
      t.innerZ += (-open - t.innerZ) * r;
      t.open = open;
    }
    t.entry = clamp(t.z / Math.max(coverZ, 0.05));
  }
  const rise = t.entry;
  t.portal.position.z = t.z;
  t.portal.scale.setScalar(mix(1, 1 / t.gs, rise) * (1 - t.innerZ * 0.01 * rise));
  // The closing tile already shows its live scene as it comes round, once it is turned toward us
  const live = t.kind === "last" && !!mode.allowLive && facing >= 0.2;
  t.portal.visible = t.z > 0.0005 || (mode.boundary && t.open > 0.001) || live;
  t.cover.visible = !t.portal.visible;
  // The tile's edge eases off as it fills the screen, and back on as it returns. Square corners, as Fojcik's.
  t.portalOwn.edge.value = 1 - smooth(0, 0.85, rise);
}

// The room follows the portal's matrix; its content sits behind it
export function syncRoom(t: Tile) {
  t.portal.updateMatrixWorld(true);
  t.room.root.matrix.copy(t.portal.matrixWorld);
  t.room.root.matrixWorldNeedsUpdate = true;
  t.room.content.position.z = t.innerZ;
  t.room.scene.updateMatrixWorld(true);
  return t.portal.matrixWorld.getMaxScaleOnAxis();
}

// Once a room has settled open, nothing in it that throws a shadow moves against its lamp: the shadow map is drawn one last
// time and then kept, carried along with the room as it tilts. (The lamp looks straight down, where aiming it afresh in a
// tilted room could spin the map.) Call after syncRoom, with the room's tilt set.
const inverse = new THREE.Matrix4();
export function holdShadow(t: Tile) {
  const { lamp, held, content, scene } = t.room;
  if (!lamp) return;
  const s = lamp.shadow;
  if (t.innerZ > -0.999) s.autoUpdate = true;
  else {
    scene.updateMatrixWorld(true);
    if (s.autoUpdate) {
      s.updateMatrices(lamp);
      held.copy(s.matrix).multiply(content.matrixWorld);
      s.autoUpdate = false;
      s.needsUpdate = true;
    } else s.matrix.copy(held).multiply(inverse.copy(content.matrixWorld).invert());
  }
}

// The 2D homography that carries a w x h box onto four screen points (top left, top right, bottom right, bottom left),
// as a row-major 3x3, and as a CSS matrix3d
function homographyM(w: number, h: number, p: number[]) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = p;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let a, b, c, d, e, f, g = 0, hh = 0;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    [a, b, c, d, e, f] = [x1 - x0, x3 - x0, x0, y1 - y0, y3 - y0, y0];
  } else {
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    hh = (dx1 * sy - sx * dy1) / den;
    [a, b, c, d, e, f] = [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0];
  }
  return [a / w, b / h, c, d / w, e / h, f, g / w, hh / h, 1];
}
export function homography(w: number, h: number, p: number[]) {
  const m = homographyM(w, h, p);
  return `matrix3d(${m[0]},${m[3]},0,${m[6]},${m[1]},${m[4]},0,${m[7]},0,0,1,0,${m[2]},${m[5]},0,1)`;
}
