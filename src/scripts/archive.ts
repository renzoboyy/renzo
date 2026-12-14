import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { concrete } from "./ending";

// The archive, for Databases: an aisle of file drawers without end, floor to ceiling on both sides, in the same white
// daylight the drum hangs in. The camera flies down it, and here and there a drawer slides out as it passes. Endless: it
// repeats every COLS drawers.

const W = 1.15, H = 0.62, ROWS = 12, COLS = 16, SPAN = 3, HALF = 1.75, FOG = 0.9; // a drawer's size; half the aisle's width

export function makeArchive() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG, FOG, FOG);
  scene.fog = new THREE.FogExp2(new THREE.Color(FOG, FOG, FOG).getHex(THREE.LinearSRGBColorSpace), 0.062);
  const camera = new THREE.PerspectiveCamera(64, 1, 0.05, 80);
  const aisle = new THREE.Group();
  scene.add(aisle);

  // One drawer, its front facing +z: the box behind it, a label in its holder and a handle
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, v: number) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    return g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(v), 3));
  };
  const drawer = mergeGeometries([
    box(W - 0.035, H - 0.035, 0.05, 0, 0, 0, 1), box(W - 0.12, H - 0.14, 1.1, 0, -0.03, -0.58, 0.5),
    box(0.42, 0.15, 0.012, 0, 0.11, 0.03, 0.1), box(0.39, 0.12, 0.014, 0, 0.11, 0.032, 1.25), box(0.22, 0.012, 0.016, -0.04, 0.12, 0.034, 0.2),
    box(0.3, 0.035, 0.06, 0, -0.12, 0.05, 0.16),
  ])!;
  const uTime = { value: 0 }, steel = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.75, vertexColors: true, map: concrete() });
  steel.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime; attribute float pull;").replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n transformed.z+=step(.8,pull)*.95*smoothstep(-.35,.5,sin(uTime*.35+pull*97.));");
  };
  const n = ROWS * COLS * SPAN * 2, mesh = new THREE.InstancedMesh(drawer, steel, n), pull = new Float32Array(n), m = new THREE.Matrix4(), c = new THREE.Color();
  let k = 0;
  for (const side of [-1, 1])
    for (let j = 0; j < COLS * SPAN; j++)
      for (let r = 0; r < ROWS; r++, k++) {
        const h = Math.abs(Math.sin((j % COLS) * 127.1 + r * 311.7 + side * 74.7) * 43758.5453) % 1;
        mesh.setMatrixAt(k, m.makeRotationY((-side * Math.PI) / 2).setPosition(side * HALF, (r - ROWS / 2 + 0.5) * H, -(j - 3) * W));
        mesh.setColorAt(k, c.setScalar(0.82 + 0.2 * ((h * 7) % 1)));
        pull[k] = h;
      }
  drawer.setAttribute("pull", new THREE.InstancedBufferAttribute(pull, 1));
  mesh.frustumCulled = false;
  const long = COLS * SPAN * W, top = (ROWS / 2) * H, flat = (y: number, colour: number, w = HALF * 2 + 2) => new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, long), new THREE.MeshBasicMaterial({ color: colour })).translateY(y).translateZ(-long / 2 + 4 * W);
  // Behind the drawers it is dark, so the gaps between them draw the grid; a strip of daylight runs along the ceiling
  for (const side of [-1, 1]) aisle.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, top * 2, long), new THREE.MeshBasicMaterial({ color: 0x1c1c1c })).translateX(side * (HALF + 0.04)).translateZ(-long / 2 + 4 * W));
  aisle.add(mesh, flat(-top, 0x8a8a8a), flat(top, 0xb4b4b4), flat(top - 0.04, 0xffffff, 0.9));
  const day = new THREE.DirectionalLight(0xffffff, 1.5);
  day.position.set(0.5, 1, 0.9);
  scene.add(day, new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 2.1));

  const size = (vw: number, vh: number, x: number, y: number) => {
    camera.aspect = vw / vh;
    camera.setViewOffset(vw, vh, -x * vw, -y * vh, vw, vh);
    camera.updateProjectionMatrix();
  };
  const update = (travel: number, roll: number, nx: number, ny: number, time: number) => {
    uTime.value = time;
    aisle.position.z = -Math.floor(travel / (COLS * W)) * COLS * W;
    camera.position.set(nx * 0.3, 0.3 - ny * 0.25, -travel);
    camera.rotation.set(-ny * 0.06, -nx * 0.1, roll);
  };
  return { scene, camera, size, update };
}
