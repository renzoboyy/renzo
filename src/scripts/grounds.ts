import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { concrete } from "./ending";

// Three more of the building's places, for About: the works (Backends), the site (How I work) and the exam hall
// (Education). Each lights itself in its own shader, so nothing pops as the camera passes.

// x, y: where on the screen the view runs away to, from the middle (0.14: 14% of the width to the right, or of the height down)
const aim = (camera: THREE.PerspectiveCamera) => (vw: number, vh: number, x: number, y: number) => {
  camera.aspect = vw / vh;
  camera.setViewOffset(vw, vh, -x * vw, -y * vh, vw, vh);
  camera.updateProjectionMatrix();
};
const black = () => Object.assign(new THREE.Scene(), { background: new THREE.Color(0) });
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const HASH = "float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }";

/* ── The works: wheels behind wheels, all in mesh, turning as the camera sinks past them ── */
export function makeWorks() {
  const BIG = 36, SMALL = 18, M = 0.17, SLOT = 13; // teeth; a tooth's size; how far round the big wheel the small one sits, in half teeth
  const R1 = (BIG * M) / 2, R2 = (SMALL * M) / 2, TILT = (SLOT * Math.PI) / (BIG + SMALL), DX = (R1 + R2) * Math.cos(TILT), DY = (R1 + R2) * Math.sin(TILT); // at this tilt a wheel meshes with the one above it and the one below
  const scene = black(), camera = new THREE.PerspectiveCamera(56, 1, 0.1, 60), wheels = new THREE.Group();
  scene.add(wheels);
  const wheel = (teeth: number, holes: number) => {
    const r = (teeth * M) / 2, s = new THREE.Shape(), a = (Math.PI * 2) / teeth;
    for (let i = 0; i < teeth; i++)
      for (const [k, d] of [[-0.29, -0.11], [-0.15, 0.085], [0.15, 0.085], [0.29, -0.11]]) {
        const x = Math.cos((i + k) * a) * (r + d), y = Math.sin((i + k) * a) * (r + d);
        i || k > -0.29 ? s.lineTo(x, y) : s.moveTo(x, y);
      }
    const hole = (x: number, y: number, q: number) => s.holes.push(new THREE.Path().absarc(x, y, q, 0, Math.PI * 2, true));
    hole(0, 0, r * 0.13);
    for (let i = 0; i < holes; i++) hole(Math.cos((i / holes) * Math.PI * 2) * r * 0.55, Math.sin((i / holes) * Math.PI * 2) * r * 0.55, r * 0.2);
    const plate = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 20 }).translate(0, 0, -0.17);
    const hub = new THREE.CylinderGeometry(r * 0.17, r * 0.17, 0.62, 28).rotateX(Math.PI / 2).toNonIndexed(), rod = new THREE.CylinderGeometry(r * 0.09, r * 0.09, 5, 16).rotateX(Math.PI / 2).translate(0, 0, -2).toNonIndexed();
    return mergeGeometries([plate, hub, rod])!;
  };
  const u = { spin: { value: 0 }, eye: { value: new THREE.Vector3() } };
  const steel = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `
      attribute vec4 at; attribute vec3 set; uniform float spin; varying vec3 vP, vN; varying vec2 vC; varying float vD;
      void main(){
        float a=set.x+set.y*spin, c=cos(a), s=sin(a); mat2 m=mat2(c,s,-s,c);
        vec3 p=position, n=normal; p.xy=m*p.xy; n.xy=m*n.xy; vC=p.xy; vN=n;
        vec4 w=modelMatrix*vec4(p*at.w+at.xyz,1.); vP=w.xyz; w=viewMatrix*w; vD=-w.z; gl_Position=projectionMatrix*w;
      }`,
    fragmentShader: `
      uniform vec3 eye; varying vec3 vP, vN; varying vec2 vC; varying float vD;
      void main(){
        vec3 n=normalize(vN), e=normalize(eye-vP), l=normalize(eye+vec3(5.,5.5,-1.5)-vP), h=normalize(l+e);
        float r=length(vC), face=smoothstep(.8,.98,n.z);
        // turned on a lathe: the light lies across the face in two long streaks that hold still as the wheel goes round
        vec3 t=vec3(-vC.y,vC.x,0.)/max(r,.01); float k=dot(t,h), streak=pow(max(0.,1.-k*k),26.);
        float ring=.8+.2*sin(r*95.)*sin(r*23.);
        float lit=.03+.15*max(0.,dot(n,l))+face*streak*.8*ring+(1.-face)*(.3*pow(max(0.,dot(n,h)),9.)+.16*max(0.,n.y));
        gl_FragColor=vec4(vec3(lit*exp(-pow(max(0.,vD-3.)*.085,2.))),1.);
      }`,
  });
  // Trains of a big wheel and a small one, over and over down the shaft: [x, z, size, which way it leans, which way it turns]
  const STEP = DY * 2, COUNT = 9, trains = [[0.6, 0, 1, 1, 1], [-4.6, -1.5, 1, -1, -1], [5.6, -1.4, 1, 1, -1], [-1.2, -3.6, 2, 1, 1], [7.5, -4.6, 2, -1, 1], [-8.5, -4.4, 2, 1, -1]] as const;
  for (const [teeth, small] of [[BIG, 0], [SMALL, 1]] as const) {
    const geo = new THREE.InstancedBufferGeometry(), src = wheel(teeth, small ? 5 : 6), at: number[] = [], set: number[] = [];
    for (const k of ["position", "normal"]) geo.setAttribute(k, src.getAttribute(k));
    for (const [x, z, size, lean, way] of trains)
      for (let j = 0; j < COUNT; j++) {
        const ratio = BIG / SMALL, phi = lean > 0 ? TILT : Math.PI - TILT;
        at.push(x + (small ? lean * DX * size : 0), (j - COUNT / 2) * STEP * size + (small ? DY * size : 0), z, size);
        set.push(small ? ratio * phi + phi + Math.PI + Math.PI / SMALL : 0, (small ? -ratio : 1) * (way / size), j);
      }
    geo.setAttribute("at", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    geo.setAttribute("set", new THREE.InstancedBufferAttribute(new Float32Array(set), 3));
    geo.instanceCount = at.length / 4;
    const mesh = new THREE.Mesh(geo, steel);
    mesh.frustumCulled = false;
    wheels.add(mesh);
  }
  // The large trains come round every two steps of the small, so the whole repeats there; the wheels all stand alike
  const PERIOD = STEP * 2;
  const update = (travel: number, time: number, roll: number, nx: number, ny: number) => {
    wheels.position.y = -Math.floor(travel / PERIOD) * PERIOD;
    camera.position.set(nx * 0.8, -travel, 6.4);
    camera.rotation.set(0.42 - ny * 0.08, -0.22 - nx * 0.12, roll, "YXZ");
    u.spin.value = time * 0.16 + travel * 0.22;
    u.eye.value.copy(camera.position);
  };
  return { scene, camera, size: aim(camera), update };
}

/* ── The site: a building going up. Its plan is set out in light, its frame is drawn, the concrete comes, and the lights go on ── */
export function makeSite() {
  const NX = 4, NZ = 3, FLOORS = 11, BAY = 2, RISE = 1.35, X = (NX * BAY) / 2, Z = (NZ * BAY) / 2, TOP = FLOORS * RISE;
  const scene = black(), camera = new THREE.PerspectiveCamera(52, 1, 0.1, 120);
  const u = { built: { value: 0 }, time: { value: 0 }, grain: { value: concrete() } }, m = new THREE.Matrix4();
  const many = (geo: THREE.BufferGeometry, mat: THREE.Material, at: number[][]) => {
    const mesh = new THREE.InstancedMesh(geo, mat, at.length);
    at.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y, z)));
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const nodes: number[][] = [], floors = Array.from({ length: FLOORS + 1 }, (_, f) => [0, f * RISE, 0]);
  for (let f = 0; f < FLOORS; f++) for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) nodes.push([i * BAY - X, f * RISE, j * BAY - Z]);
  const FADE = "exp(-pow(vD*.026,2.))";
  // Light: drawn upward to the height `up`, burning at the end being drawn; it stays faint once the concrete is round it
  const line = (up: string, rest: string) => new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying float vD, vY; varying vec3 vP; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; vY=w.y; w=modelViewMatrix*w; vD=-w.z; gl_Position=projectionMatrix*w; }",
    fragmentShader: `uniform float built; varying float vD, vY; varying vec3 vP; void main(){ float d=${up}; if(d<0.) discard; gl_FragColor=vec4(vec3((${rest}+.9*exp(-d*1.6))*${FADE}),1.); }`,
  });
  const T = 0.022, rim = (w: number, d: number, y = 0) => [box(w, T, T, 0, y, d / 2), box(w, T, T, 0, y, -d / 2), box(T, T, d, w / 2, y, 0), box(T, T, d, -w / 2, y, 0)];
  // The plan: the grid of the columns, carried out past the building, and the building's own outline
  const plan = [...Array.from({ length: NX + 1 }, (_, i) => box(T, T, 26, i * BAY - X, 0.01, 0)), ...Array.from({ length: NZ + 1 }, (_, j) => box(28, T, T, 0, 0.01, j * BAY - Z)), ...rim(X * 2 + 0.5, Z * 2 + 0.5, 0.02), ...rim(X * 2 + 0.58, Z * 2 + 0.58, 0.02)];
  many(mergeGeometries(plan)!, line("(built+1.)*19.-length(vP.xz)", ".75"), [[0, 0, 0]]);
  const draw = `(built-.12)*${(TOP / 0.95).toFixed(2)}-vY`;
  many(box(T, RISE, T, 0, RISE / 2), line(draw, ".4*(1.-.75*smoothstep(1.4,2.2,built))"), nodes);
  many(mergeGeometries([...rim(X * 2 + 0.4, Z * 2 + 0.4), ...Array.from({ length: NX - 1 }, (_, i) => box(T, T, Z * 2, (i + 1) * BAY - X))])!, line(draw, ".4*(1.-.75*smoothstep(1.4,2.2,built))"), floors);

  // Concrete: each piece comes down into its place, the lower floors first. The low sun is off to the right
  const solid = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `uniform float built; varying vec3 vP, vN; varying float vD, vIn;
      void main(){ vec4 w=instanceMatrix*vec4(position,1.); float f=instanceMatrix[3].y/${TOP.toFixed(2)}, h=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9,78.2)))*437.5), t=clamp((built-1.1-f*.85-h*.06)/.22,0.,1.); vIn=t*t*(3.-2.*t);
        w.y+=(1.-vIn)*2.2; vP=w.xyz; vN=normal; w=modelViewMatrix*w; vD=-w.z; gl_Position=t<=0.?vec4(2.,2.,2.,1.):projectionMatrix*w; }`,
    fragmentShader: `uniform sampler2D grain; varying vec3 vP, vN; varying float vD, vIn;
      void main(){ vec2 t=abs(vN.y)>.5?vP.xz:abs(vN.x)>.5?vP.zy:vP.xy; float lit=.035+.62*max(0.,dot(vN,normalize(vec3(.85,.3,.42))))+.1*max(0.,vN.y)+.02*max(0.,-vN.y);
        lit*=.45+texture2D(grain,t*.23).r; gl_FragColor=vec4(vec3(lit*vIn*${FADE}),1.); }`,
  });
  many(box(0.3, RISE - 0.16, 0.3, 0, (RISE - 0.16) / 2), solid, nodes);
  many(mergeGeometries([box(X * 2 + 0.5, 0.16, Z * 2 + 0.5, 0, -0.08)])!, solid, floors.slice(1));
  many(box(BAY * 0.9, RISE * 0.9, BAY * 0.9, 0, RISE / 2), solid, Array.from({ length: FLOORS }, (_, f) => [BAY / 2, f * RISE, BAY / 2 - Z + BAY])); // the lift shaft

  // And last the lights, room by room
  const rooms: number[][] = [];
  for (let f = 0; f < FLOORS; f++) for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) rooms.push([(i + 0.5) * BAY - X, f * RISE, (j + 0.5) * BAY - Z]);
  many(box(BAY - 0.32, RISE - 0.2, BAY - 0.32, 0, RISE / 2 - 0.02), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `uniform float built; varying float vD, vOn; varying vec3 vL, vN; void main(){ vec3 c=instanceMatrix[3].xyz; float h=fract(sin(dot(c,vec3(12.9,41.7,78.2)))*4375.5); vOn=h>.62?0.:smoothstep(0.,.07,built-2.12-h*1.25); vL=position; vN=normal; vec4 w=modelViewMatrix*instanceMatrix*vec4(position,1.); vD=-w.z; gl_Position=vOn<=0.?vec4(2.,2.,2.,1.):projectionMatrix*w; }`,
    fragmentShader: `varying float vD, vOn; varying vec3 vL, vN; void main(){ float side=1.-abs(vN.y), x=abs(vN.x)>.5?vL.z:vL.x; float bars=smoothstep(.02,.04,abs(abs(x)-.27)); gl_FragColor=vec4(vec3(vOn*(.12+side*bars*(.35+.5*vL.y/${RISE}))*${FADE}),1.); }`,
  }), rooms);

  // Two cranes, turning slowly over it, a lamp at the tip of each
  const cranes = [[-X - 2.6, TOP + 3.2, -Z - 0.6, 7.5, 0.11], [X + 2.8, TOP + 5.4, Z - 4.4, 8.5, -0.08]].map(([x, h, z, reach, speed]) => {
    const iron = new THREE.ShaderMaterial({ vertexShader: "varying float vD; varying vec3 vN; void main(){ vN=mat3(modelMatrix)*normal; vec4 w=modelViewMatrix*vec4(position,1.); vD=-w.z; gl_Position=projectionMatrix*w; }", fragmentShader: `varying float vD; varying vec3 vN; void main(){ gl_FragColor=vec4(vec3((.07+.5*max(0.,dot(normalize(vN),normalize(vec3(.85,.3,.42)))))*${FADE}),1.); }` });
    const truss = (len: number, w: number) => {
      const out = [-1, 1].flatMap((a) => [-1, 1].map((b) => box(len, 0.05, 0.05, len / 2, (a * w) / 2, (b * w) / 2)));
      for (let k = 0; k < len / w; k++) for (const b of [-1, 1]) out.push(new THREE.BoxGeometry(w * 1.42, 0.035, 0.035).rotateZ(k % 2 ? Math.PI / 4 : -Math.PI / 4).translate((k + 0.5) * w, 0, (b * w) / 2));
      return out;
    };
    const mast = new THREE.Mesh(mergeGeometries(truss(h, 0.42))!.rotateZ(Math.PI / 2), iron), jib = new THREE.Group();
    mast.position.set(x, 0, z);
    jib.position.set(x, h, z);
    jib.add(new THREE.Mesh(mergeGeometries([...truss(reach, 0.34), box(2.4, 0.2, 0.3, -1.2), box(0.7, 0.8, 0.6, -2.2, -0.3), box(0.07, 1.5, 0.07, 0, 0.8), new THREE.BoxGeometry(reach * 0.72, 0.02, 0.02).rotateZ(-0.27).translate(reach * 0.345, 0.82, 0), box(0.02, 4, 0.02, reach * 0.7, -2)])!, iron));
    jib.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8).translate(reach, 0.25, 0), new THREE.MeshBasicMaterial({ color: 0xffffff })));
    scene.add(mast, jib);
    return { jib, speed };
  });

  const eye = new THREE.Vector3(), to = new THREE.Vector3(), mix = THREE.MathUtils.lerp;
  // built: 0 the plan, 1 the frame, 2 the concrete, 3 the lights. The camera starts over the plan and comes down to the
  // street as the building passes it on the way up
  const update = (built: number, time: number, nx: number, ny: number) => {
    const k = THREE.MathUtils.clamp(built / 3, -0.3, 1.25), a = 0.5 + k * 1.5 + time * 0.012 + nx * 0.12, far = mix(17, 15, k);
    u.built.value = built;
    u.time.value = time;
    eye.set(Math.sin(a) * far, mix(17, 1.5, THREE.MathUtils.smoothstep(k, -0.1, 1)) - ny * 1.2, Math.cos(a) * far);
    camera.position.copy(eye);
    camera.lookAt(to.set(0, mix(0.5, 8.5, THREE.MathUtils.smoothstep(k, 0, 1)), 0));
    camera.rotateZ(0.16 - k * 0.22);
    cranes.forEach((c, i) => (c.jib.rotation.y = i * 2.2 + 0.6 + time * c.speed + built * 0.7));
  };
  return { scene, camera, size: aim(camera), update };
}

/* ── The exam hall: single desks in rows into the dark, a lamp over each. A few are lit; the pointer lights the rest ── */
export function makeDesks() {
  const SX = 2.5, SZ = 2.7, COLS = 17, ROWS = 22, LAMP = 3.1;
  const scene = black(), camera = new THREE.PerspectiveCamera(50, 1, 0.1, 90), hall = new THREE.Group();
  scene.add(hall);
  const u = { time: { value: 0 }, ptr: { value: new THREE.Vector3(0, 0, 0) }, grain: { value: concrete() } }, m = new THREE.Matrix4();
  // Whether the lamp over a desk is on: some are by themselves and change now and then; each answers the pointer in its own time
  const ON = `uniform float time; uniform vec3 ptr; ${HASH}
    float on(vec2 c){ float h=hash(c), own=step(.62,hash(c+floor(time*.07+h*9.)*.37)); vec2 d=c*vec2(${SX},${SZ})-ptr.xy; return max(own*.85,ptr.z*smoothstep(.1+h*.25,.5+h*.25,exp(-dot(d,d)*.055))); }`;
  const FADE = "exp(-pow(vD*.03,2.))";
  const lit = (extra: string) => new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: "varying vec3 vP, vN; varying float vD; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vP=w.xyz; vN=normal; w=viewMatrix*w; vD=-w.z; gl_Position=projectionMatrix*w; }",
    fragmentShader: `${ON} uniform sampler2D grain; varying vec3 vP, vN; varying float vD;
      void main(){
        vec2 c=floor(vP.xz/vec2(${SX},${SZ})+.5); float sum=.012+.02*max(0.,vN.y);
        for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
          vec2 q=c+vec2(float(i),float(j)); float o=on(q); if(o<.01) continue;
          vec3 l=vec3(q.x*${SX},${LAMP},q.y*${SZ})-vP; float d=length(l), cone=smoothstep(.72,.93,l.y/d);
          sum+=o*cone*max(0.,dot(vN,l/d)*.9+.1)*12./(d*d+1.);
        }
        ${extra} gl_FragColor=vec4(vec3(sum*${FADE}),1.);
      }`,
  });
  const each = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(geo, mat, COLS * ROWS);
    for (let i = 0; i < COLS * ROWS; i++) mesh.setMatrixAt(i, m.makeTranslation(((i % COLS) - (COLS - 1) / 2) * SX, 0, (2 - Math.floor(i / COLS)) * SZ));
    mesh.frustumCulled = false;
    hall.add(mesh);
  };
  const legs = (w: number, d: number, h: number, z: number, t = 0.035) => [-1, 1].flatMap((a) => [-1, 1].map((b) => box(t, h, t, (a * w) / 2, h / 2, z + (b * d) / 2)));
  // A desk with a paper on it, and its chair pushed in on the near side
  each(mergeGeometries([box(1.15, 0.045, 0.72, 0, 0.76), ...legs(1.04, 0.62, 0.74, 0), box(0.46, 0.035, 0.44, 0, 0.46, 0.62), ...legs(0.42, 0.4, 0.45, 0.62), box(0.46, 0.2, 0.03, 0, 0.86, 0.83), box(0.03, 0.5, 0.03, -0.2, 0.66, 0.83), box(0.03, 0.5, 0.03, 0.2, 0.66, 0.83)])!, lit("sum*=.5+.8*texture2D(grain,vP.xz*.7).r; sum*=.75;"));
  each(box(0.3, 0.006, 0.42, -0.06, 0.788), lit("vec2 f=fract(vP.xz/vec2(1.,.045)); sum*=1.55-.5*step(.6,f.y);"));
  const floor = new THREE.InstancedMesh(new THREE.PlaneGeometry(SX * COLS, SZ * (ROWS + 2)).rotateX(-Math.PI / 2).translate(0, 0, (2 - ROWS / 2) * SZ), lit("sum*=.35+.7*texture2D(grain,vP.xz*.16).r; sum*=.62;"), 1);
  floor.setMatrixAt(0, m.identity());
  floor.frustumCulled = false;
  hall.add(floor);
  // The lamps: a shade on a cord, its bulb, and the light hanging in the air under it
  const glow = (o: string, extra: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: `${ON} varying float vOn, vD, vY; varying vec3 vN; void main(){ vec4 o=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); vec3 hung=vec3(0.,5.6,0.); vec4 w=modelMatrix*instanceMatrix*vec4(mix(hung,position,smoothstep(5.,8.,-(viewMatrix*o).z)),1.); /* drawn up out of the way as the camera comes to it */ vOn=on(floor(o.xz/vec2(${SX},${SZ})+.5)); vY=uv.y; vN=normalMatrix*normal; w=viewMatrix*w; vD=-w.z; gl_Position=projectionMatrix*w; }`,
    fragmentShader: `varying float vOn, vD, vY; varying vec3 vN; void main(){ gl_FragColor=vec4(vec3((${o})*${FADE}),1.); }`, ...extra,
  });
  each(mergeGeometries([new THREE.CylinderGeometry(0.07, 0.34, 0.24, 24, 1, true).translate(0, LAMP + 0.1, 0), new THREE.CylinderGeometry(0.008, 0.008, 5, 4).translate(0, LAMP + 2.7, 0)])!, glow(".035+.05*abs(normalize(vN).y)+(gl_FrontFacing?0.:vOn*.8)"));
  each(new THREE.SphereGeometry(0.1, 12, 8).translate(0, LAMP + 0.03, 0), glow("vOn"));
  each(new THREE.CylinderGeometry(0.3, 1.3, LAMP, 24, 1, true).translate(0, LAMP / 2, 0), glow("vOn*.2*vY*vY*pow(abs(normalize(vN).z),1.6)", { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), top = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8), hit = new THREE.Vector3();
  // cur: the pointer on the screen, -1 to 1 and up, or null
  const update = (travel: number, time: number, dt: number, roll: number, nx: number, ny: number, cur: [number, number] | null) => {
    hall.position.z = -Math.floor(travel / SZ) * SZ;
    camera.position.set(nx * 0.8, 4.5 - ny * 0.4, -travel);
    camera.rotation.set(-0.3 - ny * 0.03, -0.2 - nx * 0.07, roll, "YXZ");
    camera.updateMatrixWorld();
    u.time.value = time;
    const p = u.ptr.value, k = 1 - Math.exp(-dt * 7);
    if (cur) {
      ray.setFromCamera(ndc.set(...cur), camera);
      if (ray.ray.intersectPlane(top, hit) && hit.distanceTo(camera.position) < 60) {
        if (p.z < 0.02) (p.x = hit.x), (p.y = hit.z);
        p.x += (hit.x - p.x) * k;
        p.y += (hit.z - p.y) * k;
      }
    }
    p.z += ((cur ? 1 : 0) - p.z) * (1 - Math.exp(-dt * 3));
  };
  return { scene, camera, size: aim(camera), update };
}
