import * as THREE from "three";
import { SQL } from "./sql";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lights } from "./rooms";

// The closing tile's world: three shots, built from code, solid, lit, foggy, strictly grey.
// Scrolling down sinks the camera; A and B lie on one vertical line, B below A.
//   A, for About: a tall shaft of concrete arches (rings), a dashed light running down its far wall.
//   B, for Skills: a building's cable riser, a square shaft whose walls carry ladder trays of cables, conduits and
//      junction boxes, lit by their blinking link lights. As the camera falls on, it rolls about the view (Fojcik's city
//      does the same).
//   C, for Contact: a night rooftop (its parapet along the bottom) over a city of towers with a few lit windows, seen
//      first through a window that opens in the middle of the riser, tilted with its roll, and grows and straightens
//      until it fills the screen. The pointer lights the windows around it.
// A and B are endless: their modules are recycled modulo the step, so the camera can sink forever.
// A hard horizontal wipe, climbing from the bottom, switches from A to B per pixel. The film finish (lens, grain,
// vignette) is the site's own final pass (FILM_F), over this and everything else.
// The drum hangs in Fojcik's white, before a faint wall of my own SQL (makeHall).

export const TRAVEL_PER_VIEWPORT = 11; // units of descent for each viewport of scroll
export const PITCH = THREE.MathUtils.degToRad(46); // the camera looks this far down the shaft
export const ROLL = 0.9; // how far the riser rolls in all, radians
const STEP_A = 3.2, STEP_B = 2.62;
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

const rng = (seed: number) => () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0), ((seed >>> 0) % 1000003) / 1000003);

// Paints one grey over a whole geometry (vertex colour), so parts of one merged mesh can differ in tone
function tone(g: THREE.BufferGeometry, v: number) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(v);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

// A soft grey noise for the concrete
// The city at night: towers either side of a long street, each face a grid of windows, some lit. Everything is
// twisted about the street's axis by how far ahead of the camera it stands (uTwist radians a unit), so the far blocks
// curl up overhead. power(camZ, off): where the camera is, and how far the windows have gone out (0..1).
export function concrete() {
  const n = 256, c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d")!, img = x.createImageData(n, n), r = rng(7);
  const grid = (m: number) => Array.from({ length: m * m }, r);
  const octaves = [[8, 0.5, grid(8)], [32, 0.3, grid(32)], [128, 0.2, grid(128)]] as const;
  const at = (m: number, g: number[], u: number, v: number) => {
    const fx = u * m, fy = v * m, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j;
    const p = (ii: number, jj: number) => g[((jj % m) * m + (ii % m))];
    const s = (t: number) => t * t * (3 - 2 * t);
    return (p(i, j) * (1 - s(a)) + p(i + 1, j) * s(a)) * (1 - s(b)) + (p(i, j + 1) * (1 - s(a)) + p(i + 1, j + 1) * s(a)) * s(b);
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (const [m, w, g] of octaves) v += at(m, g, i / n, j / n) * w;
      const k = Math.round(150 + v * 105);
      img.data.set([k, k, k, 255], (j * n + i) * 4);
    }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// A gradient room with one bright strip overhead, only to be reflected by a glossy floor
function reflections(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  const dome = new THREE.SphereGeometry(10, 24, 16), colours: number[] = [];
  for (let i = 0; i < dome.attributes.position.count; i++) {
    const y = dome.attributes.position.getY(i) / 10, k = 0.02 + 0.3 * clamp(y * 0.5 + 0.5) ** 2;
    colours.push(k, k, k);
  }
  dome.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  room.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5), side: THREE.DoubleSide }));
  strip.rotation.x = Math.PI / 2;
  strip.position.y = 6;
  room.add(strip);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(room, 0.03);
  pm.dispose();
  return rt.texture;
}

// A soft glow across a strip, for a cheap bloom
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 16;
  const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, "#000");
  g.addColorStop(0.5, "#fff");
  g.addColorStop(1, "#000");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 16);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// The wipe is a per-pixel hard switch: below the line is B, above it is A
// The wipe from A to B, then the window onto C
const COMPOSITE_F = `uniform sampler2D a, b, c; uniform float wipe, open, angle, aspect, px; varying vec2 vUv;
void main(){
  vec3 col=vUv.y<wipe?texture2D(b,vUv).rgb:texture2D(a,vUv).rgb;
  if(open>0.){
    vec2 p=(vUv-vec2(.6,.5))*vec2(aspect,1.);
    float s=sin(angle), co=cos(angle);
    p=vec2(co*p.x+s*p.y,-s*p.x+co*p.y);
    vec2 d=abs(p)-vec2(aspect,1.)*.5*1.25*open;
    float m=max(d.x,d.y);
    col=mix(col,texture2D(c,vUv).rgb,smoothstep(px,-px,m));
    col+=(1.-smoothstep(0.,1.5*px,abs(m)))*(1.-open)*.55;
  }
  gl_FragColor=vec4(col,1.);
}`;

// The arch module: two piers, a bevelled panel on each wall, a half ring of voussoirs, and a strip along the crown.
// Module z runs down the shaft; one module is STEP_A long.
function hallModule(phone: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0, shade = 1) => {
    g.rotateZ(rz);
    g.translate(x, y, z);
    parts.push(tone(g, shade));
  };
  const T = 0.55, D = 0.72, R = 3.2, Y0 = 2, mid = R + T / 2, seg = phone ? 1 : 2;
  for (const s of [-1, 1]) {
    put(new RoundedBoxGeometry(T, Y0, D, seg, 0.06), s * mid, Y0 / 2, 0, 0, 0.95);
    // A bevelled panel along each wall between two ribs
    put(new RoundedBoxGeometry(0.34, 1.5, STEP_A - D - 0.5, seg, 0.07), s * (R + 0.2), 0.75, -STEP_A / 2, 0, 0.7);
    put(new RoundedBoxGeometry(0.22, 0.4, STEP_A - D - 0.9, seg, 0.05), s * (R + 0.12), 3.3, -STEP_A / 2, 0, 0.55);
  }
  const n = phone ? 7 : 10;
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI, chord = 2 * mid * Math.sin(Math.PI / (2 * n)) * 1.05;
    put(new RoundedBoxGeometry(chord, T, D, seg, 0.06), mid * Math.cos(a), Y0 + mid * Math.sin(a), 0, a + Math.PI / 2, 1);
  }
  put(new RoundedBoxGeometry(0.34, 0.26, STEP_A - D, seg, 0.05), 0, Y0 + mid + T / 2 + 0.05, -STEP_A / 2, 0, 0.8);
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

/* The room the drum hangs in, after Fojcik's: plain white going to light grey, so the tiles are the subject, with my
   SQL faint on a wall behind them. On the way down the light drains to the dark of the shaft (update(dark, s), dark
   0..1, s 0..1 through the drum). Returns the haze grey, for the tiles to sink into. */
export function makeHall(scene: THREE.Scene) {
  const WALL = -6.5;
  // Fojcik's backdrop: white at the top to light grey at the bottom, drawn behind everything; it dims with the daylight
  const sky = (() => {
    const c = document.createElement("canvas");
    c.width = 2;
    c.height = 256;
    const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(1, "#d2d2d2");
    x.fillStyle = g;
    x.fillRect(0, 0, 2, 256);
    return new THREE.CanvasTexture(c);
  })();
  // After Fojcik's terminal logs: my own T-SQL, stencilled faintly on the back wall behind the drum, soft as if out of
  // focus. It climbs slowly by itself and with the drum's turn, and goes with the daylight.
  const logs = (() => {
    const n = 2048, c = document.createElement("canvas");
    c.width = c.height = n;
    const x = c.getContext("2d")!;
    x.font = "500 15px ui-monospace, SFMono-Regular, Menlo, monospace";
    x.filter = "blur(1.4px)";
    x.fillStyle = "#000";
    const lines = SQL.split("\n");
    // three columns, each starting further down the procedure, so no two lines sit side by side twice
    for (let col = 0; col < 3; col++) for (let i = 0; i * 21 < n; i++) x.fillText(lines[(i + col * 37) % lines.length].replace(/\s+$/, ""), 30 + col * 690, 21 + i * 21);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  })();
  const logMat = new THREE.MeshBasicMaterial({ map: logs, color: 0x000000, transparent: true, opacity: 0.1, depthWrite: false });
  const logWall = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).translate(0, 12, WALL + 0.05), logMat);
  scene.add(logWall);
  scene.fog = new THREE.FogExp2(0, 0.008);
  scene.background = sky;
  const update = (dark: number, s: number, time = 0) => {
    const k = 1 - dark;
    logs.offset.y = -(time * 0.004 + s * 0.35);
    logMat.opacity = 0.1 * k * k;
    scene.backgroundIntensity = k * k;
    const g = 0.9 * k * k + 0.01;
    (scene.fog as THREE.FogExp2).color.setScalar(g);
    return g;
  };
  update(0, 0);
  return { update, wall: logWall };
}

// Draws into `rt` are kept to this part of it (0..1 from the bottom left, and 2 px over) until its scissorTest is off again
export function cut(rt: THREE.WebGLRenderTarget, x0: number, y0: number, x1: number, y1: number) {
  const l = Math.max(0, Math.floor(x0 * rt.width) - 2), b = Math.max(0, Math.floor(y0 * rt.height) - 2);
  const r = Math.min(rt.width, Math.ceil(x1 * rt.width) + 2), t = Math.min(rt.height, Math.ceil(y1 * rt.height) + 2);
  rt.scissor.set(l, b, Math.max(0, r - l), Math.max(0, t - b));
  rt.scissorTest = true;
}

export function makeEnding(renderer: THREE.WebGLRenderer) {
  const uTime = { value: 0 };
  let phoneNow: boolean | null = null;
  let sizeA = { w: 2, h: 2 };

  /* ── A: the shaft. The arch module, turned on end: each arch and its mirror make a ring ── */
  const sceneA = new THREE.Scene();
  sceneA.background = new THREE.Color(0x010102);
  sceneA.fog = new THREE.FogExp2(0x010102, 0.05);
  const camA = new THREE.PerspectiveCamera(62, 1, 0.05, 160);

  const stone = new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.9, metalness: 0, vertexColors: true, map: concrete() });
  // The ribs dip in a slow wave that runs down the hall: phase = time - index * 0.125, in the vertex shader
  stone.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uStep = { value: STEP_A };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime; uniform float uStep;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float yi=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).y;
        float idx=floor(-yi/uStep+.5);
        float phase=uTime*.35-idx*.125;
        transformed.y-=.4*(.5+.5*sin(phase*3.6))*smoothstep(1.8,5.6,transformed.y);`,
      );
  };

  const lampA = new THREE.PointLight(0xffffff, 120, 0, 2);
  sceneA.add(lampA, new THREE.AmbientLight(0xffffff, 0.09));

  const glowTex = glowTexture();
  let ribs: THREE.InstancedMesh | null = null, mirror: THREE.InstancedMesh | null = null, dashes: THREE.InstancedMesh | null = null, glows: THREE.InstancedMesh | null = null, dashes2: THREE.InstancedMesh | null = null;
  // Module z (down the hall) becomes world -y (down the shaft); module y (up the arch) points away from the camera
  const hallGroup = new THREE.Group(), hallTurn = new THREE.Group();
  hallTurn.rotation.x = -Math.PI / 2;
  hallGroup.add(hallTurn);
  sceneA.add(hallGroup);
  const matrix = new THREE.Matrix4();

  function buildA(phone: boolean) {
    for (const m of [ribs, mirror, dashes, glows, dashes2]) if (m) (hallTurn.remove(m), m.geometry.dispose(), m.dispose());
    const N = phone ? 18 : 32, geo = hallModule(phone);
    ribs = new THREE.InstancedMesh(geo, stone, N);
    mirror = new THREE.InstancedMesh(geo, stone, N);
    mirror.scale.y = -1;
    dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.02, STEP_A * 0.62), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
    dashes2 = new THREE.InstancedMesh(dashes.geometry.clone(), dashes.material, N);
    dashes2.scale.y = -1;
    glows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.7, STEP_A * 0.9).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, side: THREE.DoubleSide }),
      N,
    );
    // The light strip runs down the far wall, just under the crown of each ring
    const crown = 2 + 3.2 - 0.04;
    for (let j = 0; j < N; j++) {
      const z = STEP_A * (3 - j);
      ribs.setMatrixAt(j, matrix.makeTranslation(0, 0, z));
      mirror.setMatrixAt(j, matrix.makeTranslation(0, 0, z));
      dashes.setMatrixAt(j, matrix.makeTranslation(0, crown, z - STEP_A / 2));
      dashes2.setMatrixAt(j, matrix.makeTranslation(0, crown, z - STEP_A / 2));
      glows.setMatrixAt(j, matrix.makeTranslation(0, crown - 0.02, z - STEP_A / 2));
    }
    for (const m of [ribs, mirror, dashes, glows, dashes2]) {
      m.frustumCulled = false;
      hallTurn.add(m);
    }
    glows.renderOrder = 1;
  }

  /* ── B: the riser. Cable trays, conduits and junction boxes floor on floor on three walls round a square shaft ── */
  const sceneB = new THREE.Scene();
  sceneB.background = new THREE.Color(0x000000);
  sceneB.fog = new THREE.FogExp2(0x000000, 0.07);
  const camB = new THREE.PerspectiveCamera(62, 1, 0.05, 120);
  const AISLE = 1.15, RACK = 1, DEEP = 2.2;
  const lampB = new THREE.PointLight(0xffffff, 46, 0, 2), lampB2 = new THREE.PointLight(0xffffff, 18, 0, 2);
  sceneB.add(lampB, lampB2, new THREE.HemisphereLight(0xffffff, 0x404040, 0.55));

  // Two cool strips down the back corners
  const strips = new THREE.Group();
  for (const x of [-AISLE + 0.06, AISLE - 0.06]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.05, 160, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.85, 0.85) }));
    line.position.set(x, 0, -DEEP + 0.08);
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 160),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }),
    );
    glow.position.set(x, 0, -DEEP + 0.12);
    strips.add(line, glow);
  }
  sceneB.add(strips);
  const rackSteel = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.35, vertexColors: true, envMapIntensity: 1.2 });
  // Each rack's own shade comes from the floor it stands on in the world, as its lights do, so it keeps it as the tower loops
  rackSteel.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      "#include <color_vertex>",
      `#include <color_vertex>
      vec3 rw=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
      float rn=floor(-rw.y/${STEP_B}+.5)+floor(rw.x*2.+.5)*13.+floor(rw.z*2.+.5)*29.;
      vColor.rgb*=.85+.3*fract(sin(rn*127.1+31.7)*43758.5453);`,
    );
  };

  // One floor of one wall of the riser: a concrete back, a grating ledge, two ladder trays each carrying a bundle of
  // cables, two conduits and a junction box. Local +x faces into the shaft; spots are where its link lights sit.
  function riserModule(phone: boolean) {
    const parts: THREE.BufferGeometry[] = [], H = STEP_B, W = 1.02, mid = H / 2 - 0.06;
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, shade: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      parts.push(tone(g, shade));
    };
    const pipe = (r: number, x: number, z: number, shade: number) => {
      const g = new THREE.CylinderGeometry(r, r, H, phone ? 6 : 10, 1, true);
      g.translate(x, mid, z);
      parts.push(tone(g, shade));
    };
    box(0.12, H, W + 0.04, -0.42, mid, 0, 0.16);
    box(1, 0.06, W + 0.04, 0, -0.06, 0, 0.42);
    const trays = [-0.36, 0.06], cables = phone ? 3 : 5;
    for (const z of trays) {
      for (const dz of [-0.16, 0.16]) box(0.05, H, 0.03, 0.05, mid, z + dz, 0.55);
      for (let y = 0.1; y < H - 0.1; y += 0.26) box(0.03, 0.025, 0.32, 0, y, z, 0.5);
      for (let c = 0; c < cables; c++) pipe(0.022 + 0.01 * (c % 3), 0.1 + 0.03 * (c % 2), z - 0.12 + (c * 0.24) / (cables - 1), 0.2 + 0.07 * (c % 3));
    }
    pipe(0.035, 0, 0.34, 0.62);
    pipe(0.035, 0, 0.44, 0.62);
    box(0.14, 0.34, 0.26, 0.28, H * 0.52, 0.39, 0.4);
    box(0.02, 0.3, 0.22, 0.36, H * 0.52, 0.39, 0.55);
    const spots: [number, number, number][] = [0.33, 0.39, 0.45].map((z) => [0.38, H * 0.52 + 0.09, z]);
    for (const z of trays) for (let k = 0; k < (phone ? 2 : 4); k++) spots.push([0.17, 0.3 + (k * (H - 0.6)) / 3, z - 0.1 + k * 0.06]);
    const geo = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    return { geo, spots };
  }

  let racks: THREE.InstancedMesh | null = null, cores: THREE.InstancedMesh | null = null, halos: THREE.InstancedMesh | null = null;
  const rackGroup = new THREE.Group();
  sceneB.add(rackGroup);
  const FOG_B = 0.07;
  const lightMaterial = (size: number, soft: boolean, strength: number) =>
    new THREE.ShaderMaterial({
      uniforms: { uTime, uStep: { value: STEP_B }, uSize: { value: size }, uDens: { value: FOG_B }, uStrength: { value: strength } },
      vertexShader: `attribute float lid; uniform float uTime, uStep, uSize, uDens, uStrength; varying vec2 vP; varying float vI;
        float h(float n){ return fract(sin(n*127.1+31.7)*43758.5453); }
        void main(){
          vec4 w=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
          float n=floor(-w.y/uStep+.5)+floor(w.x*2.+.5)*13.+floor(w.z*2.+.5)*29.;
          float a=h(n*1.37+lid*7.1), b=h(n*2.11+lid*3.3+5.), c=h(n*.73+lid*1.9+9.);
          float rate=.5+5.*a*a, duty=.18+.7*c;
          float ph=fract(uTime*rate+b*10.);
          float on=smoothstep(0.,.06,ph)*(1.-smoothstep(duty,duty+.06,ph));
          // a few are nearly steady
          on=mix(on,1.,step(.88,h(n*5.1+lid*2.2))*.85);
          vI=on*(.55+.45*c)*uStrength;
          vec4 mv=viewMatrix*w;
          float fogK=exp(-pow(uDens*(-mv.z),2.));
          vI*=fogK;
          mv.xy+=position.xy*uSize;
          gl_Position=projectionMatrix*mv;
          vP=position.xy*2.;
        }`,
      fragmentShader: `varying vec2 vP; varying float vI;
        void main(){
          float d=length(vP);
          ${soft ? "float k=exp(-d*d*4.5)*.45;" : "float k=1.-smoothstep(.55,1.,max(abs(vP.x),abs(vP.y)));"}
          gl_FragColor=vec4(vec3(1.),k*vI);
        }`,
      transparent: true, depthWrite: false, blending: soft ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

  function buildB(phone: boolean) {
    for (const m of [racks, cores, halos]) if (m) (rackGroup.remove(m), m.geometry.dispose(), m.dispose());
    const levels = phone ? 16 : 22, { geo, spots } = riserModule(phone);
    // Where the wall modules stand on one floor, and which way each faces: two walls facing across, one at the back facing the camera
    const up = new THREE.Vector3(0, 1, 0), at = (x: number, z: number, turn: number) => ({ p: new THREE.Vector3(x, 0, z), q: new THREE.Quaternion().setFromAxisAngle(up, turn) });
    const side = AISLE + RACK / 2, floor = [
      ...[-1.6, -0.55, 0.5].map((z) => at(-side, z, 0)),
      ...[-1.6, -0.55, 0.5].map((z) => at(side, z, Math.PI)),
      ...[-0.55, 0.55].map((x) => at(x, -DEEP - RACK / 2, -Math.PI / 2)),
    ];
    const N = levels * floor.length;
    racks = new THREE.InstancedMesh(geo, rackSteel, N);
    const L = spots.length, lid = new Float32Array(N * L);
    const core = new THREE.PlaneGeometry(1, 1), halo = new THREE.PlaneGeometry(1, 1);
    cores = new THREE.InstancedMesh(core, lightMaterial(0.045, false, 1.6), N * L);
    halos = new THREE.InstancedMesh(halo, lightMaterial(0.62, true, 0.9), N * L);
    const m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    let li = 0, idx = 0;
    for (let j = 0; j < levels; j++)
      floor.forEach((spot, w) => {
        const y = STEP_B * (3 - j);
        m.compose(p.copy(spot.p).setY(y), spot.q, one);
        racks!.setMatrixAt(idx, m);
        idx++;
        spots.forEach(([x, yy, zz], s) => {
          // the same local spot, put through the module's own turn
          p.set(x, yy, zz).applyQuaternion(spot.q).add(spot.p).setY(p.y + y);
          const mm = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
          cores!.setMatrixAt(li, mm);
          halos!.setMatrixAt(li, mm);
          lid[li] = s + w * 31;
          li++;
        });
      });
    core.setAttribute("lid", new THREE.InstancedBufferAttribute(lid, 1));
    halo.setAttribute("lid", new THREE.InstancedBufferAttribute(lid, 1));
    for (const mesh of [racks, cores, halos]) {
      mesh.frustumCulled = false;
      rackGroup.add(mesh);
    }
    halos.renderOrder = 3;
    cores.renderOrder = 2;
  }

  /* ── C: the rooftop. A parapet and a rail at the bottom of the frame, a water tank, and beyond them a city of towers
     going into the haze, almost every window dark ── */
  const sceneC = new THREE.Scene(), FOG_C = 0.0042, HAZE = 0.17;
  sceneC.background = new THREE.Color(HAZE * 0.35, HAZE * 0.35, HAZE * 0.35);
  const camC = new THREE.PerspectiveCamera(52, 1, 0.1, 700);
  // The sky: dark overhead, the city's glow at the horizon
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 500),
    new THREE.ShaderMaterial({
      vertexShader: "varying float vY; void main(){ vY=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying float vY; void main(){ float t=clamp((vY+250.)/500.,0.,1.); gl_FragColor=vec4(vec3(${HAZE.toFixed(3)}*1.3*exp(-max(t-.47,0.)*9.)+.012),1.); }`,
      depthWrite: false,
    }),
  );
  sky.position.set(0, 0, -620);
  sky.renderOrder = -1;
  // The towers: unit boxes stood on their bases, each wall drawn with storeys of windows in the shader, a few lit.
  // The pointer lights the windows around it, each at its own threshold, so they switch on one by one and go dark
  // one by one as its trail fades; a window right at its threshold buzzes like an old tube.
  const TRAIL = 24, trail = Array.from({ length: TRAIL }, () => new THREE.Vector3(9, 9, 0));
  let trailHead = 1;
  const uVP = { value: new THREE.Matrix4() }, uAspect = { value: 1 };
  const towerMat = new THREE.ShaderMaterial({
    uniforms: { uDens: { value: FOG_C }, uHaze: { value: HAZE }, uTime, uVP, uAspect, uTrail: { value: trail } },
    vertexShader: `varying vec3 vW, vN; varying float vSeed;
      void main(){
        vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
        vW=w.xyz; vN=normal; vSeed=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `uniform float uDens, uHaze, uTime, uAspect; uniform mat4 uVP; uniform vec3 uTrail[${TRAIL}];
      varying vec3 vW, vN; varying float vSeed;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      void main(){
        float face=.5+.5*dot(vN,normalize(vec3(-.5,.4,.7)));
        float c=.07+.09*face;
        if(abs(vN.y)<.5){
          float along=abs(vN.x)>.5?vW.z:vW.x;
          vec2 cell=floor(vec2(along/1.7,vW.y/3.1)), f=fract(vec2(along/1.7,vW.y/3.1));
          float win=step(.18,f.x)*step(f.x,.82)*step(.22,f.y)*step(f.y,.72);
          float lit=step(.9,h(cell+vSeed*91.));
          // Where this window sits on screen, and how warm the pointer's trail is there
          vec3 mid=abs(vN.x)>.5?vec3(vW.x,(cell.y+.5)*3.1,(cell.x+.5)*1.7):vec3((cell.x+.5)*1.7,(cell.y+.5)*3.1,vW.z);
          vec4 q=uVP*vec4(mid,1.); vec2 sp=q.xy/q.w; float heat=0.;
          for(int i=0;i<${TRAIL};i++){ vec2 e=(sp-uTrail[i].xy)*vec2(uAspect,1.); heat=max(heat,uTrail[i].z*exp(-dot(e,e)*28.)); }
          float thr=.12+.85*h(cell*3.7+vSeed*13.), m=heat-thr;
          float buzz=m<.06?step(.45,h(vec2(floor(uTime*16.),cell.x+cell.y*7.+vSeed))):1.;
          // Dimmer right behind the centred Contact words, so they stay readable
          float calm=mix(.45,1.,max(smoothstep(.35,.6,abs(sp.x)),smoothstep(.5,.75,abs(sp.y))));
          lit=max(lit,step(0.,m)*buzz*calm);
          c=mix(c,.025,win)+win*lit*(.6+.6*h(cell*1.7+3.));
        }
        float d=length(vW-cameraPosition);
        gl_FragColor=vec4(vec3(mix(c,uHaze,1.-exp(-pow(d*uDens,2.)))),1.);
      }`,
  });
  const cityGroup = new THREE.Group(), r3 = rng(41), tops: THREE.Vector3[] = [];
  {
    const cells: THREE.Matrix4[] = [], m = new THREE.Matrix4();
    for (let z = -26; z > -520; z -= 11)
      for (let x = -360; x < 360; x += 11) {
        if (r3() < 0.12) continue;
        const w = 5 + r3() * 4.5, dpt = 5 + r3() * 4.5, tall = r3() < 0.06, hgt = tall ? 70 + r3() * 40 : 18 + r3() * r3() * 55;
        const px = x + (r3() - 0.5) * 3, pz = z + (r3() - 0.5) * 3;
        cells.push(m.clone().compose(new THREE.Vector3(px, -62, pz), new THREE.Quaternion(), new THREE.Vector3(w, hgt, dpt)));
        if (tall) tops.push(new THREE.Vector3(px, -62 + hgt + 0.6, pz));
      }
    const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), towerMat, cells.length);
    cells.forEach((c, i) => city.setMatrixAt(i, c));
    city.frustumCulled = false;
    cityGroup.add(city, lights(tops, { size: 1.4, blink: 0.6, strength: 0.8, fog: FOG_C * 0.6 }));
  }
  // The rooftop in front: the parapet and the roof
  const roofY = -1.75, wallZ = -2.4;
  const roofParts: THREE.BufferGeometry[] = [];
  const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, shade: number) => roofParts.push(tone(g.translate(x, y, z), shade));
  put(new RoundedBoxGeometry(24, 0.95, 0.32, 2, 0.04), 0, roofY + 0.475, wallZ, 0.8);
  put(new THREE.BoxGeometry(24, 0.04, 10), 0, roofY - 0.02, wallZ + 5, 0.45);
  const roof = new THREE.Mesh(mergeGeometries(roofParts.map((g) => (g.index ? g.toNonIndexed() : g)))!, new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.92, vertexColors: true, map: concrete() }));
  const moon = new THREE.DirectionalLight(0xffffff, 1.1);
  moon.position.set(-6, 8, 4);
  const doorLamp = new THREE.PointLight(0xffffff, 5, 9, 1.6); // a lamp over the stair door behind, on the left
  doorLamp.position.set(-3.5, roofY + 2.6, 2.5);
  sceneC.add(sky, cityGroup, roof, moon, doorLamp, new THREE.HemisphereLight(0xffffff, 0x000000, 0.3));

  /* ── The composite: the shots, the wipe and the window ── */
  const [tA, tB, tC] = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(2, 2, { samples: 4 }));
  const comp = { a: { value: tA.texture }, b: { value: tB.texture }, c: { value: tC.texture }, wipe: { value: 0 }, open: { value: 0 }, angle: { value: 0 }, aspect: { value: 1 }, px: { value: 0.001 } };
  const filmQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: comp, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: COMPOSITE_F, depthTest: false,
    }),
  );
  filmQuad.frustumCulled = false;
  const film = new THREE.Scene().add(filmQuad);
  const filmCam = new THREE.Camera();

  let envA: THREE.Texture | null = null;
  const pan = { x: 0, y: 0 };
  const shot = { wipe: 0, travel: 0, open: 0 };

  // The vanishing point sits above and a little right of the middle, away from the text
  const shift = (phone: boolean) => (phone ? { x: 0, y: -0.255 } : { x: 0.2, y: -0.255 });

  // vw, vh: css px; dpr: device pixel ratio; the shots draw at a size that suits the device
  function size(vw: number, vh: number, dpr: number, phone: boolean, targets: THREE.WebGLRenderTarget[]) {
    if (!envA) {
      envA = reflections(renderer);
      rackSteel.envMap = envA;
    }
    if (phone !== phoneNow) {
      phoneNow = phone;
      buildA(phone);
      buildB(phone);
    }
    const k = phone ? 0.7 : Math.min(dpr, 1.5) / dpr, w = Math.max(2, Math.round(vw * dpr * k)), h = Math.max(2, Math.round(vh * dpr * k));
    sizeA = { w, h };
    for (const t of [tA, tB, tC, ...targets]) t.setSize(w, h);
    comp.aspect.value = vw / vh;
    comp.px.value = 1 / vh;
    for (const c of [camA, camB, camC]) {
      c.aspect = vw / vh;
      c.setViewOffset(vw, vh, -shift(phone).x * vw, 0, vw, vh);
      c.updateProjectionMatrix();
    }
  }

  // The camera sinks: `travel` is how far down it is
  const aim = (cam: THREE.PerspectiveCamera, z: number, travel: number, roll: number) => {
    cam.position.set(0, -travel, z);
    cam.rotation.set(-PITCH + pan.y * 0.075, -pan.x * 0.15, roll, "YXZ");
    cam.updateMatrixWorld(true);
  };

  // time: seconds; travel: units flown; wipe: 0..1; roll: radians; turn: the riser's roll, radians; portal: how far the
  // window onto C has opened (0..1); off: how far the office's lights have gone out (0..1); nx, ny: the pointer in -1..1
  function update(o: { time: number; dt: number; travel: number; wipe: number; roll: number; turn: number; portal: number; off: number; nx: number; ny: number; cur: [number, number] | null; instant: boolean }) {
    uTime.value = o.time;
    const k = o.instant ? 1 : 1 - Math.exp(-5 * o.dt);
    pan.x += (o.nx - pan.x) * k;
    pan.y += (o.ny - pan.y) * k;
    shot.wipe = o.wipe;
    shot.travel = o.travel;
    comp.wipe.value = o.wipe;
    // A: the shaft
    aim(camA, 1.4, o.travel, o.roll);
    hallGroup.position.y = -Math.floor(o.travel / STEP_A) * STEP_A;
    lampA.position.set(0, -o.travel - 4, -1.2);
    // B: the riser
    const eased = o.portal * o.portal * (3 - 2 * o.portal);
    aim(camB, 1.3, o.travel, o.turn);
    // The window grows slowly, then fast (Fojcik's), and straightens as it grows
    const g = o.portal * o.portal;
    shot.open = g;
    comp.open.value = g;
    comp.angle.value = -o.turn * (1 - eased);
    rackGroup.position.y = -Math.floor(o.travel / STEP_B) * STEP_B;
    strips.position.y = -o.travel;
    lampB.position.set(0, -o.travel - 2.6, -0.6);
    lampB2.position.set(0, -o.travel + 0.6, 0.6);
    // C: the camera stands back as the window opens and comes up to the parapet as it fills, then on a little
    camC.position.set(Math.sin(o.time * 0.05) * 0.25, 0, 1.6 + 3.2 * (1 - eased) - 0.9 * o.off);
    camC.rotation.set(-0.05 + pan.y * 0.05, -pan.x * 0.1, 0, "YXZ");
    camC.updateMatrixWorld(true);
    // The trail: the pointer's own spot stays warm, the points it leaves behind cool over about three seconds
    for (let i = 1; i < TRAIL; i++) trail[i].z = Math.max(0, trail[i].z - o.dt / 3);
    if (o.cur && g > 0.5) {
      const last = trail[(trailHead + TRAIL - 3) % (TRAIL - 1) + 1];
      if (Math.hypot(o.cur[0] - last.x, o.cur[1] - last.y) > 0.05) {
        trail[trailHead].set(o.cur[0], o.cur[1], 1);
        trailHead = (trailHead % (TRAIL - 1)) + 1;
      }
      trail[0].set(o.cur[0], o.cur[1], 1);
    } else trail[0].z = 0;
    uVP.value.multiplyMatrices(camC.projectionMatrix, camC.matrixWorldInverse);
    uAspect.value = comp.aspect.value;
  }

  // box: the part of the screen the closing tile shows in. Each shot is drawn only where it will be seen in it: A above
  // the wipe's line, B below it, C inside its window.
  function render(target: THREE.WebGLRenderTarget, box: [number, number, number, number]) {
    const [x0, y0, x1, y1] = box, { wipe, open } = shot, covered = open >= 1;
    renderer.setClearColor(0x000000, 1);
    const shoot = (s: THREE.Scene, c: THREE.Camera, rt: THREE.WebGLRenderTarget, l = 0, b = 0, r = 1, t = 1) => {
      cut(rt, Math.max(x0, l), Math.max(y0, b), Math.min(x1, r), Math.min(y1, t));
      renderer.setRenderTarget(rt);
      renderer.render(s, c);
      rt.scissorTest = false;
    };
    if (open > 0.001) {
      // The turned window's reach either side of its middle, as COMPOSITE_F places it
      const ar = comp.aspect.value, co = Math.abs(Math.cos(comp.angle.value)), si = Math.abs(Math.sin(comp.angle.value));
      const u = 0.625 * open * (co + si / ar), v = 0.625 * open * (co + si * ar);
      shoot(sceneC, camC, tC, 0.6 - u, 0.5 - v, 0.6 + u, 0.5 + v);
    }
    if (wipe < 0.999 && !covered) shoot(sceneA, camA, tA, 0, wipe);
    if (wipe > 0.001 && !covered) shoot(sceneB, camB, tB, 0, 0, 1, wipe);
    shoot(film, filmCam, target);
  }

  // Every shot, its camera and what it is drawn into (null: the closing tile's own picture), to warm up
  const scenes: [THREE.Object3D, THREE.Camera, THREE.WebGLRenderTarget | null][] = [[sceneA, camA, tA], [sceneB, camB, tB], [sceneC, camC, tC], [film, filmCam, null]];
  return { size, update, render, shift, scenes, size2: () => sizeA };
}
