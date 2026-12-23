import * as THREE from "three";
import { concrete } from "./ending";

// The building's flooded hall, where the film opens: mushroom columns standing in black water, row behind row into the
// dark, and daylight falling through square wells over the aisles to either side, so the middle one, where the hero's
// points hang, stays dark. The camera glides forward just over the water. Endless: it repeats every bay.
// The water is a mirror: the hall is drawn once upside down into `mirror`, whatever `reflected` draws goes over that,
// and the surface shows it bent by its ripples. The pointer drops rings on it.

const BAY = 6.6, TOP = 6.4, WELL = 1.7, DEEP = 1.8, ROWS = 14, FOG = 0.034, DROPS = 8; // a bay's size, the ceiling, a well's half width and depth

// Light on the stone, from where it stands in the bay: every bay is lit alike, so nothing pops as the camera passes
const LIT = `
  uniform sampler2D grain; uniform float level, time;
  varying vec3 vP, vN; varying vec2 vT; varying float vD;
  float web(vec2 p){ float t=time*.5; p+=vec2(sin(p.y*1.3+t),cos(p.x*1.1-t))*.6; return pow(.5+.5*sin(p.x*2.6+sin(p.y*2.1+t)*1.4),6.)+pow(.5+.5*sin(p.y*2.9+sin(p.x*1.9-t)*1.4),6.); }
  void main(){
    vec3 n=normalize(vN); float lit=.02, z0=floor(vP.z/${BAY}+.5);
    for(int s=-1;s<=1;s+=2) for(int k=-1;k<=1;k++){
      vec3 l=vec3(float(s)*${BAY},${TOP}-.25,(z0+float(k))*${BAY})-vP; float d2=dot(l,l);
      lit+=max(0.,dot(n,l)/sqrt(d2)*.8+.2)*13./(d2+3.);
    }
    float aisle=exp(-pow((abs(vP.x)-${BAY})*.34,2.));
    lit+=web(vP.xz+vP.y*.4)*aisle*(.16*max(0.,-n.y)+.16*exp(-max(vP.y,0.)*.9)); // daylight thrown back up off the water
    lit*=.5+.9*texture2D(grain,vT).r;
    lit*=mix(.35,1.,smoothstep(0.,.5,vP.y)); // wet at the waterline
    gl_FragColor=vec4(vec3(lit*level*exp(-pow(vD*${FOG},2.))),1.);
  }`;
const PLACE = "varying vec3 vP, vN; varying vec2 vT; varying float vD;";

export function makeFlood() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 90);
  const hall = new THREE.Group(); // stone and light: everything the water mirrors
  scene.add(hall);
  const u = { level: { value: 1 }, time: { value: 0 }, grain: { value: concrete() } };
  const m = new THREE.Matrix4();
  // One of `geo` at each x of each row; the shader is told where it stands in the hall, not where the camera has moved it
  const rows = (geo: THREE.BufferGeometry, mat: THREE.Material, xs: number[], z = 0) => {
    const mesh = new THREE.InstancedMesh(geo, mat, xs.length * ROWS);
    for (let r = 0; r < ROWS; r++) xs.forEach((x, i) => mesh.setMatrixAt(r * xs.length + i, m.makeTranslation(x, 0, (1 - r) * BAY + z)));
    mesh.frustumCulled = false;
    hall.add(mesh);
  };
  const stone = (uv: string) => new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `${PLACE} void main(){ vec4 p=instanceMatrix*vec4(position,1.); vP=p.xyz; vN=normal; vT=${uv}; p=modelViewMatrix*p; vD=length(p.xyz); gl_Position=projectionMatrix*p; }`,
    fragmentShader: LIT,
    side: THREE.DoubleSide,
  });

  // The columns: a round shaft that opens into the slab it carries
  const profile = [[0.36, -0.1], [0.36, 4], [0.4, 4.5], [0.56, 5], [0.92, 5.5], [1.5, 5.9], [1.5, 6.1], [1.9, 6.1], [1.9, TOP]].map(([x, y]) => new THREE.Vector2(x, y));
  rows(new THREE.LatheGeometry(profile, 48), stone("vec2(uv.x*2.,position.y*.22)"), [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((x) => x * BAY), BAY / 2);
  // The slab, a bay at a time, open where a well of daylight comes through it, and the wells' sides
  const square = (w: number) => [[-w, -w], [w, -w], [w, w], [-w, w]].map(([x, y]) => new THREE.Vector2(x, y));
  const slab = (open: boolean) => {
    const s = new THREE.Shape(square(BAY / 2));
    if (open) s.holes.push(new THREE.Path(square(WELL)));
    return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2).translate(0, TOP, 0);
  };
  const ceiling = stone("p.xz*.2");
  rows(slab(true), ceiling, [-BAY, BAY]);
  rows(slab(false), ceiling, [-3, -2, 0, 2, 3].map((x) => x * BAY));
  const sky = (body: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: "varying vec2 vT; varying float vD; varying vec3 vP; void main(){ vT=uv; vec4 p=instanceMatrix*vec4(position,1.); vP=p.xyz; p=modelViewMatrix*p; vD=length(p.xyz); gl_Position=projectionMatrix*p; }",
    fragmentShader: `uniform float level, time; varying vec2 vT; varying float vD; varying vec3 vP; void main(){ float fog=exp(-pow(vD*${FOG}*.8,2.)); ${body} }`, ...o,
  });
  const tube = (w: number, h: number, y: number) => new THREE.CylinderGeometry(w * Math.SQRT2, w * Math.SQRT2, h, 4, 1, true).rotateY(Math.PI / 4).translate(0, y, 0);
  rows(tube(WELL, DEEP, TOP + DEEP / 2), sky("gl_FragColor=vec4(vec3(level*fog*(.7+.3*vT.y)),1.);"), [-BAY, BAY]);
  rows(new THREE.PlaneGeometry(WELL * 2, WELL * 2).rotateX(Math.PI / 2).translate(0, TOP + DEEP, 0), sky("gl_FragColor=vec4(vec3(level*fog),1.);"), [-BAY, BAY]);
  // The daylight itself, hanging in the damp air under each well, leaning a little and thinning out toward the water
  const beam = tube(WELL, TOP, TOP / 2), bp = beam.attributes.position;
  for (let i = 0; i < bp.count; i++) bp.setX(i, bp.getX(i) * (1 + (1 - bp.getY(i) / TOP) * 0.2) + (TOP - bp.getY(i)) * 0.14);
  rows(beam, sky("float s=fract(vT.x*4.); gl_FragColor=vec4(vec3(level*fog*.34*(.22+.78*vT.y*vT.y)*smoothstep(0.,.35,s)*(1.-smoothstep(.65,1.,s))*(.85+.15*sin(vP.z+time*.4))),1.);", { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), [-BAY, BAY]);

  /* The water */
  const mirror = new THREE.WebGLRenderTarget(2, 2);
  const drops = Array.from({ length: DROPS }, () => new THREE.Vector3(0, 0, -99)); // where and when
  const wu = { ...u, mirror: { value: mirror.texture }, res: { value: new THREE.Vector2(1, 1) }, drops: { value: drops } };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(60, 90).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: wu,
    vertexShader: "varying vec3 vW; void main(){ vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: `
      uniform sampler2D mirror; uniform vec2 res; uniform float level, time; uniform vec3 drops[${DROPS}]; varying vec3 vW;
      void main(){
        vec3 e=cameraPosition-vW; float d=length(e); vec2 p=vW.xz, n=vec2(0.);
        n+=vec2(.8,.6)*cos(dot(p,vec2(.8,.6))*2.1+time*.9)*.5;
        n+=vec2(-.5,.86)*cos(dot(p,vec2(-.5,.86))*3.7-time*1.2+n.x)*.45;
        n+=vec2(.2,-.98)*cos(dot(p,vec2(.2,-.98))*7.3+time*1.7+n.y*2.)*.35;
        for(int i=0;i<${DROPS};i++){
          vec2 q=p-drops[i].xy; float r=length(q)+1e-3, a=time-drops[i].z, w=r-a*1.5;
          n+=q/r*sin(w*11.)*exp(-w*w*5.)*exp(-a*1.2)*step(0.,a)*3.2;
        }
        // the far water lies flatter to the eye, so it bends the picture less
        vec2 uv=gl_FragCoord.xy/res+n*vec2(.006,.016)*min(1.,5./d);
        float f=mix(.42,.95,pow(1.-e.y/d,3.));
        vec3 c=texture2D(mirror,clamp(uv,.002,.998)).rgb*f;
        gl_FragColor=vec4(c+level*.006*exp(-d*.12),1.);
      }`,
  }));
  water.frustumCulled = false;
  scene.add(water);

  // x, y: where on the screen the hall runs away to, from the middle (0.14: 14% of the width to the right, or of the
  // height up); ox, oy: how much the picture takes in, in screens
  const size = (vw: number, vh: number, x: number, y: number, ox = 1, oy = 1) => {
    camera.aspect = vw / vh;
    camera.setViewOffset(vw, vh, -x * vw - ((ox - 1) / 2) * vw, y * vh - ((oy - 1) / 2) * vh, ox * vw, oy * vh);
    camera.updateProjectionMatrix();
  };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at = new THREE.Vector3(), was = new THREE.Vector3(1e3, 0, 0);
  let drop = 0;
  // travel: how far forward (units); height: over the water; roll: about the view (radians); nx, ny: the pointer damped,
  // -1 to 1; touch: the pointer itself when it is over the picture; level: 0 in the dark, 1 lit
  const update = (o: { time: number; travel: number; height: number; roll: number; nx: number; ny: number; level: number; touch?: [number, number] | null }) => {
    hall.position.z = -Math.floor(o.travel / BAY) * BAY;
    camera.position.set(o.nx * 0.7, o.height - o.ny * 0.3, -o.travel);
    camera.rotation.set(-o.ny * 0.03, -o.nx * 0.09, o.roll - o.nx * 0.025);
    camera.updateMatrixWorld();
    water.position.z = -o.travel - 35;
    u.time.value = o.time;
    u.level.value = o.level;
    if (!o.touch) return;
    ray.setFromCamera(ndc.set(o.touch[0], -o.touch[1]), camera);
    if (!ray.ray.intersectPlane(flat, at) || at.distanceTo(camera.position) > 24 || at.distanceTo(was) < 0.55) return;
    was.copy(at);
    drops[drop++ % DROPS].set(at.x, at.z, o.time);
  };
  // `reflected` draws what else the water shows, straight into the mirror
  const render = (renderer: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget, reflected?: () => void) => {
    const w = Math.ceil(rt.width / 2), h = Math.ceil(rt.height / 2);
    if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
    wu.res.value.set(rt.width, rt.height);
    water.visible = false;
    hall.scale.y = -1;
    renderer.setRenderTarget(mirror);
    renderer.render(scene, camera);
    renderer.autoClear = false;
    reflected?.();
    renderer.autoClear = true;
    water.visible = true;
    hall.scale.y = 1;
    // The points are drawn over this in a moment: smoothing its edges and making its smaller copies wait for them
    renderer.setRenderTarget(rt);
    const { samples } = rt, copies = rt.texture.mipmapsAutoUpdate;
    rt.samples = 0;
    rt.texture.mipmapsAutoUpdate = false;
    renderer.render(scene, camera);
    rt.samples = samples;
    rt.texture.mipmapsAutoUpdate = copies;
  };
  return { scene, camera, size, update, render };
}
