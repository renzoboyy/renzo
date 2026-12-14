import * as THREE from "three";
import { concrete } from "./ending";

// The building's stairwell, where About opens: a concrete spiral stair round an open well, a broken line of
// light set into its parapet and winding down out of sight, and tall slits of daylight in the outer wall. The camera
// hangs in the well and sinks, turning about the view as the riser's does. Endless: it repeats every turn of the stair.
// It can build itself: `front` is how far down the well the stair has been built up to, coming up from the bottom. The
// light runs up the spiral first, and the steps slide out of the dark behind it.

const STEPS = 22, RI = 2.75, RO = 5.2, TURN = 3.7, TURNS = 7; // steps and height of one turn; the well's and the wall's radius
const A = (Math.PI * 2) / STEPS, RISE = TURN / STEPS, WINDOW = [2, 13]; // the steps with a window beside them
const FOG = 0.105;
const BUILT = "uniform float cam, front;";

// A curved block: radius r0..r1, along a0..a1 of one step, its bottom and top falling with the stair by `fall` a step
function block(out: number[], tones: number[], uvs: number[], r0: number, r1: number, a0: number, a1: number, y0: number, y1: number, fall: number, shade: number, cuts = 4) {
  const at = (r: number, a: number, y: number) => [r * Math.cos(a * A), y - fall * a, -r * Math.sin(a * A)];
  const quad = (p: number[][], w: number, h: number) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      out.push(...p[k]);
      tones.push(shade, shade, shade);
      uvs.push((k === 1 || k === 2 ? w : 0) * 0.28, (k > 1 ? h : 0) * 0.28);
    }
  };
  for (let c = 0; c < cuts; c++) {
    const a = a0 + ((a1 - a0) * c) / cuts, b = a0 + ((a1 - a0) * (c + 1)) / cuts, w = r1 * A * (b - a), h = y1 - y0;
    quad([at(r0, a, y1), at(r1, a, y1), at(r1, b, y1), at(r0, b, y1)], r1 - r0, w); // top
    quad([at(r0, b, y0), at(r1, b, y0), at(r1, a, y0), at(r0, a, y0)], r1 - r0, w); // underside
    quad([at(r0, b, y0), at(r0, a, y0), at(r0, a, y1), at(r0, b, y1)], w, h); // facing the well
    quad([at(r1, a, y0), at(r1, b, y0), at(r1, b, y1), at(r1, a, y1)], w, h); // facing out
  }
  quad([at(r0, a0, y0), at(r1, a0, y0), at(r1, a0, y1), at(r0, a0, y1)], r1 - r0, y1 - y0);
  quad([at(r1, a1, y0), at(r0, a1, y0), at(r0, a1, y1), at(r1, a1, y1)], r1 - r0, y1 - y0);
}
function build(draw: (b: (...a: [number, number, number, number, number, number, number, number, number?]) => void) => void) {
  const p: number[] = [], c: number[] = [], uv: number[] = [];
  draw((r0, r1, a0, a1, y0, y1, fall, shade, cuts) => block(p, c, uv, r0, r1, a0, a1, y0, y1, fall, shade, cuts));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function makeStair() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020202);
  scene.fog = new THREE.FogExp2(0x020202, FOG);
  const camera = new THREE.PerspectiveCamera(64, 1, 0.05, 60);
  const well = new THREE.Group();
  scene.add(well);

  const stone = new THREE.MeshStandardMaterial({ color: 0xa2a2a2, roughness: 0.92, vertexColors: true, map: concrete(), side: THREE.DoubleSide });
  const built = { cam: { value: 0 }, front: { value: -1e3 } }; // where the camera is, and how far below it the building has come
  stone.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, built);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${BUILT}`).replace("#include <begin_vertex>", `#include <begin_vertex>
      float up=smoothstep(0.,2.6,cam-(modelMatrix*instanceMatrix)[3].y-front);
      transformed+=vec3(${Math.cos(A / 2)},-.35,${-Math.sin(A / 2)})*(1.-up)*3.4;
      transformed*=step(.0001,up);`);
  };
  const level = { value: 1 };
  // head: how brightly it burns where it is being drawn (the windows only open, quietly)
  const light = (head: number) => new THREE.ShaderMaterial({
    uniforms: { level, ...built }, side: THREE.DoubleSide,
    vertexShader: "varying float vD, vY; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vY=w.y; w=viewMatrix*w; vD=-w.z; gl_Position=projectionMatrix*w; }",
    fragmentShader: `${BUILT} uniform float level; varying float vD, vY; void main(){ float d=cam-vY-front; if(d<0.) discard; gl_FragColor=vec4(vec3(level*min(1.,exp(-pow(vD*${FOG},2.))*${head ? "1." : "smoothstep(1.,5.,d)"}+${head.toFixed(1)}*exp(-d*d*.9))),1.); }`,
  });
  const step = build((b) => {
    b(RI, RO, 0, 1.02, -0.2, 0, 0, 1); // the tread
    b(RI - 0.16, RI, 0, 1, -0.5, 0.82, RISE, 0.92); // the parapet, falling with the stair
    b(RO, RO + 0.3, 0.02, 0.98, 0, TURN, 0, 0.5, 1); // the outer wall, a panel a step
  });
  // The line of light, a dash a step, and its glow on the stone around it
  const dash = build((b) => b(RI - 0.175, RI - 0.16, 0.12, 0.9, 0.48, 0.55, RISE, 1));
  const haloGeo = build((b) => b(RI - 0.18, RI - 0.178, 0, 1, 0.12, 0.92, RISE, 1));
  {
    const p = haloGeo.attributes.position, uv = haloGeo.attributes.uv; // across the glow: 0 to 1 up the parapet
    for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) + (RISE * Math.atan2(-p.getZ(i), p.getX(i))) / A - 0.12) / 0.8);
  }
  const halo = new THREE.ShaderMaterial({
    uniforms: { level, ...built }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: "varying float vY, vD, vW; void main(){ vY=uv.y; vec4 p=modelMatrix*instanceMatrix*vec4(position,1.); vW=p.y; p=viewMatrix*p; vD=-p.z; gl_Position=projectionMatrix*p; }",
    fragmentShader: `${BUILT} uniform float level; varying float vY, vD, vW; void main(){ float d=(vY-.5)*2., b=cam-vW-front; gl_FragColor=vec4(vec3(1.),level*step(0.,b)*.5*exp(-d*d*7.)*(exp(-pow(vD*${FOG},2.))+exp(-b*b*.9))); }`,
  });
  const pane = build((b) => b(RO - 0.03, RO - 0.01, 0.3, 0.72, 0.9, TURN - 0.7, 0, 1, 1));

  const count = STEPS * TURNS, m = new THREE.Matrix4(), tint = new THREE.Color();
  const steps = new THREE.InstancedMesh(step, stone, count), dashes = new THREE.InstancedMesh(dash, light(1), count), halos = new THREE.InstancedMesh(haloGeo, halo, count);
  const panes = new THREE.InstancedMesh(pane, light(0), WINDOW.length * TURNS);
  let w = 0;
  for (let j = 0; j < count; j++) {
    const k = j - STEPS * 2, at = ((k % STEPS) + STEPS) % STEPS; // two turns stand above the camera
    m.makeRotationY(k * A).setPosition(0, -k * RISE, 0);
    for (const mesh of [steps, dashes, halos]) mesh.setMatrixAt(j, m);
    const near = Math.min(...WINDOW.map((s) => Math.min(Math.abs(at - s), STEPS - Math.abs(at - s))));
    steps.setColorAt(j, tint.setScalar(0.55 + 1.1 * Math.exp(-near * near * 0.2))); // the daylight that falls through it
    if (near === 0) panes.setMatrixAt(w++, m);
  }
  for (const mesh of [steps, dashes, halos, panes]) (mesh.frustumCulled = false), well.add(mesh);

  const lamp = new THREE.PointLight(0xffffff, 1, 0, 2), above = new THREE.PointLight(0xffffff, 1, 0, 2), sky = new THREE.HemisphereLight(0xffffff, 0x222222, 1);
  scene.add(lamp, above, sky);

  // x, y: where on the screen the well runs away to, from the middle (0.14: 14% of the width to the right); ox, oy: how
  // much the picture takes in, in screens
  const size = (vw: number, vh: number, x: number, y: number, ox = 1, oy = 1) => {
    camera.aspect = vw / vh;
    camera.setViewOffset(vw, vh, -x * vw - ((ox - 1) / 2) * vw, -y * vh - ((oy - 1) / 2) * vh, ox * vw, oy * vh);
    camera.updateProjectionMatrix();
  };
  // travel: how far down (units); roll: the turn about the view (radians); lean: how far from straight down it looks;
  // nx, ny: the pointer, -1 to 1; lit: 0 in the dark, 1 lit; front: how far below the camera the stair is built up to
  const update = (o: { travel: number; roll: number; lean?: number; nx?: number; ny?: number; lit?: number; front?: number }) => {
    const { travel, roll, lean = 0.09, nx = 0, ny = 0, lit = 1, front = -1e3 } = o;
    built.cam.value = -travel;
    built.front.value = front;
    well.position.y = -Math.floor(travel / TURN) * TURN;
    camera.position.set(nx * 0.5, -travel, ny * 0.5 + 0.35);
    camera.rotation.set(-Math.PI / 2 + lean - ny * 0.1, 0, 0);
    camera.rotateY(-nx * 0.1);
    camera.rotateZ(roll);
    lamp.position.set(0, -travel - 3.2, 0);
    above.position.set(0.8, -travel + 0.8, 0.4);
    lamp.intensity = 26 * lit;
    above.intensity = 2.4 * lit;
    sky.intensity = 0.22 * lit;
    level.value = lit;
  };
  return { scene, camera, size, update };
}
