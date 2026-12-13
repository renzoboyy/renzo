import * as THREE from "three";
import { hasTheme, themeRoom } from "./rooms";
import * as S from "./shaders";
import { concrete } from "./ending";

// A portal is a plane that shows a room. The room is drawn with the main camera into a
// shared full-screen target, from the portal's own matrix, and the plane samples that
// target at the pixel it covers, so you look through it into real depth.

// The hall's light (1 daylight, toward 0 on the way down) and its haze grey, shared by every tile
export const world = { light: { value: 1 }, haze: { value: 0.86 } };

export type PaneUniforms = ReturnType<typeof paneUniforms>;
export const paneUniforms = (size: THREE.Vector2) => ({
  map: { value: null as THREE.Texture | null }, size: { value: size }, fit: { value: new THREE.Vector2(1, 1) },
  corner: { value: 0 }, fade: { value: 0 }, ready: { value: 0 }, edge: { value: 1 }, light: world.light, haze: world.haze,
});

export const paneMesh = (own: PaneUniforms, w: number, h: number) =>
  new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ uniforms: own, vertexShader: S.PLAIN_V, fragmentShader: S.PANE_F, transparent: true }));

export function makePortal(room: THREE.WebGLRenderTarget, res: THREE.Vector2, w: number, h: number) {
  const own = {
    room: { value: room.texture }, size: { value: new THREE.Vector2(w, h) }, res: { value: res }, corner: { value: 0 }, edge: { value: 1 },
    card: { value: null as THREE.Texture | null }, fit: { value: new THREE.Vector2(1, 1) }, useCard: { value: 0 }, hole: { value: 0 }, fade: { value: 0 }, haze: world.haze,
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ uniforms: own, vertexShader: S.PLAIN_V, fragmentShader: S.PORTAL_F, transparent: true }));
  mesh.visible = false;
  return { mesh, own };
}

export type Room = ReturnType<typeof makeRoom>;
export function makeRoom(amount: number, withVideo: boolean, theme?: string) {
  const scene = new THREE.Scene();
  // Follows its portal's world matrix
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  scene.add(root);
  // What sits in the room
  const content = new THREE.Group();
  root.add(content);
  // A project's room: its own world when it has one (rooms.ts), else a concrete gallery, the demo hanging at its near end
  // `world`: the room itself, without the demo; a write-up's slides carry it past the camera (scene.ts)
  const world = new THREE.Group();
  content.add(world);
  if (withVideo && hasTheme(theme)) themeRoom(theme!, scene, world);
  else if (withVideo) content.add(gallery());
  else {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(26, 17), new THREE.ShaderMaterial({ uniforms: { amount: { value: amount } }, vertexShader: S.PLAIN_V, fragmentShader: S.BACK_F }));
    back.position.z = -0.7;
    content.add(back);
  }

  let video: THREE.Mesh | null = null, videoOwn: PaneUniforms | null = null;
  // The panes either side of the demo, for a strip of more than one (hidden while the strip holds the demo alone)
  const sides: { mesh: THREE.Mesh; own: PaneUniforms }[] = [];
  if (withVideo) {
    // The demo is lit by nothing in the hall: its own light and haze
    videoOwn = { ...paneUniforms(new THREE.Vector2(1, 1)), light: { value: 1 }, haze: { value: 0 } };
    video = paneMesh(videoOwn, 1, 1);
    content.add(video);
    for (let k = 0; k < 5; k++) { // one pane per image of the strip besides the demo, as Fojcik's: up to six in all
      const own = { ...paneUniforms(new THREE.Vector2(1, 1)), light: { value: 1 }, haze: { value: 0 } }, mesh = paneMesh(own, 1, 1);
      mesh.visible = false;
      // The strip's neighbours hang in front of the racks, drawn over them rather than cutting into them
      (mesh.material as THREE.Material).depthTest = false;
      mesh.renderOrder = 10;
      content.add(mesh);
      sides.push({ mesh, own });
    }
  }
  // The room's one lamp that throws shadows, if it has one (a spot light), and its shadow's place in the room once held
  let lamp: THREE.SpotLight | null = null;
  content.traverse((o) => o instanceof THREE.SpotLight && o.castShadow && (lamp = o));
  return { scene, root, content, world, video, videoOwn, sides, lamp: lamp as THREE.SpotLight | null, held: new THREE.Matrix4() };
}

// One gallery's geometry, shared by every project's room (the rooms are drawn one at a time): a long concrete gallery
// with pilasters down its walls, its ceiling lights off, lit only by the glow of the demo hanging at its near end
let galleryParts: THREE.Object3D[] | null = null;
function gallery() {
  const g = new THREE.Group();
  galleryParts ??= (() => {
    const X = 4.4, Y0 = -2.1, Y1 = 2.4, Z0 = 1.4, Z1 = -9, len = Z0 - Z1, mid = (Z0 + Z1) / 2;
    const grain = concrete();
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.repeat.set(3, 3);
    const stone = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, map: grain });
    const wallM = stone(0x5a5a5a), floorM = stone(0x575757), ceilM = stone(0x2a2a2a);
    const plane = (w: number, h: number, m: THREE.Material, rx: number, ry: number, x: number, y: number, z: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      p.rotation.set(rx, ry, 0);
      p.position.set(x, y, z);
      return p;
    };
    const parts: THREE.Object3D[] = [
      plane(2 * X, len, floorM, -Math.PI / 2, 0, 0, Y0, mid),
      plane(2 * X, len, ceilM, Math.PI / 2, 0, 0, Y1, mid),
      plane(len, Y1 - Y0, wallM, 0, Math.PI / 2, -X, (Y0 + Y1) / 2, mid),
      plane(len, Y1 - Y0, wallM, 0, -Math.PI / 2, X, (Y0 + Y1) / 2, mid),
      plane(2 * X, Y1 - Y0, ceilM, 0, 0, 0, (Y0 + Y1) / 2, Z1),
    ];
    const pil = new THREE.BoxGeometry(0.5, Y1 - Y0, 0.6);
    for (let z = Z0 - 1; z > Z1; z -= 2.4)
      for (const sx of [-1, 1]) {
        const m = new THREE.Mesh(pil, wallM);
        m.position.set(sx * (X - 0.25), (Y0 + Y1) / 2, z);
        parts.push(m);
      }
    // The demo's glow, just in front of it, falling off down the gallery
    const glow = new THREE.PointLight(0xffffff, 14, 12, 1.2);
    glow.position.set(0, 0.2, 0.6);
    parts.push(glow, new THREE.AmbientLight(0xffffff, 0.06));
    return parts;
  })();
  for (const p of galleryParts) g.add(p.clone());
  return g;
}
