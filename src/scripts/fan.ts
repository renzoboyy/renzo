import * as THREE from "three";
import { concrete } from "./ending";
import { FILM_V } from "./shaders";

// The last shot of the film, for Contact: the building's great fan, seen down its shaft with the daylight behind it. The
// light comes through between the blades and hangs in the dust in long shafts that sweep round as they turn, over the
// walls and toward the viewer. The hub is dark and stands in the middle, where the words are. The fan turns by itself and
// with the scroll; the pointer pushes it round, either way, and it runs on.

const R = 6, HUB = 3.45, BLADES = 7, SOURCE = 7; // the shaft's and the hub's radius, and how far behind the fan the light stands
// Where the blades are: how far round each leans at a radius, and how wide it is there (the geometry and the light agree)
const lean = (r: number) => (r - HUB) * 0.13, wide = (r: number) => (0.62 - (r - HUB) * 0.035) * ((Math.PI * 2) / BLADES);
const GAP = `
  float gap(vec2 p){
    float r=length(p), a=atan(p.y,p.x)-spin-(r-${HUB.toFixed(2)})*.13, s=${(Math.PI * 2 / BLADES).toFixed(5)}, d=abs(mod(a+s*.5,s)-s*.5), w=(.62-(r-${HUB.toFixed(2)})*.035)*s*.5;
    return smoothstep(w,w+.035,d)*smoothstep(${HUB.toFixed(2)},${(HUB + 0.12).toFixed(2)},r)*(1.-smoothstep(${(R - 0.25).toFixed(2)},${(R - 0.1).toFixed(2)},r));
  }
  // how much light reaches a place: back along its line from the light to where that line passes the fan
  float reach(vec3 p){ return p.z<0.?1.:gap(p.xy*${SOURCE.toFixed(1)}/(p.z+${SOURCE.toFixed(1)})); }`;

export function makeFan() {
  const scene = Object.assign(new THREE.Scene(), { background: new THREE.Color(0) }), camera = new THREE.PerspectiveCamera(52, 1, 0.1, 60);
  const u = { spin: { value: 0 }, light: { value: 1 }, time: { value: 0 }, grain: { value: concrete() }, eye: { value: new THREE.Vector3() } };
  const mat = (frag: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: "varying vec3 vP, vN; varying vec2 vT; void main(){ vT=uv; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: `uniform float spin, light, time; uniform vec3 eye; uniform sampler2D grain; varying vec3 vP, vN; varying vec2 vT; ${GAP} void main(){ ${frag} }`, ...o,
  });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    to.add(mesh);
    return mesh;
  };

  // Daylight, and the bars across it
  add(new THREE.PlaneGeometry(40, 40).translate(0, 0, -SOURCE), mat("gl_FragColor=vec4(vec3(light*(.95-.04*length(vP.xy))),1.);"));
  add(new THREE.PlaneGeometry(13, 13).translate(0, 0, -1.7), mat("vec2 b=abs(fract(vP.xy*1.25)-.5); if(max(b.x,b.y)<.45) discard; gl_FragColor=vec4(vec3(.03),1.);"));
  // The shaft: rings of concrete, the light sweeping over them
  add(new THREE.CylinderGeometry(R, R, 34, 96, 1, true).rotateX(Math.PI / 2).translate(0, 0, 15), mat(`
    float a=atan(vP.y,vP.x), ring=fract(vP.z/2.1), seam=smoothstep(.0,.025,ring)*smoothstep(1.,.975,ring)*smoothstep(0.,.006,abs(fract(a*1.9099+floor(vP.z/2.1)*.5)-.5));
    float lit=.025+reach(vP)*light*1.9/(1.+pow(vP.z*.2+.35,2.)*3.);
    gl_FragColor=vec4(vec3(lit*(.3+.7*seam)*(.45+texture2D(grain,vec2(a*1.2,vP.z*.16)).r)),1.);`));
  const rib = new THREE.TorusGeometry(R, 0.13, 10, 96), ribs = mat("vec3 n=normalize(vN); float lit=.02+reach(vP*.97)*light*max(0.,dot(n,normalize(vec3(-vP.xy*.4,-vP.z-7.))))*2.6/(1.+pow(vP.z*.2+.2,2.)*2.); gl_FragColor=vec4(vec3(lit),1.);");
  for (let z = 1.05; z < 14; z += 2.1) add(rib.clone().translate(0, 0, z), ribs);

  /* The fan */
  const fan = new THREE.Group();
  scene.add(fan);
  const NR = 24, NS = 10, pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let b = 0; b < BLADES; b++)
    for (let i = 0; i <= NR; i++)
      for (let j = 0; j <= NS; j++) {
        const r = HUB - 0.1 + ((R - 0.22 - HUB) * i) / NR, s = j / NS - 0.5, a = (b / BLADES) * Math.PI * 2 + lean(r) + s * wide(r), k = pos.length / 3;
        pos.push(Math.cos(a) * r, Math.sin(a) * r, s * 1.15 + 0.12 * Math.cos(s * Math.PI));
        uv.push(i / NR, j / NS);
        if (i < NR && j < NS) index.push(k, k + 1, k + NS + 1, k + NS + 1, k + 1, k + NS + 2);
      }
  const blades = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  blades.setIndex(index);
  blades.computeVertexNormals();
  // steel, all but black against the light: it catches it along the edges, and as a sheen that slides with the turn
  add(blades, mat(`
    vec3 n=normalize(vN), e=normalize(eye-vP); n*=sign(dot(n,e)); float edge=pow(abs(vT.y-.5)*2.,14.);
    float sheen=pow(max(0.,dot(n,normalize(e+normalize(vec3(-.5,.75,.35))))),26.);
    gl_FragColor=vec4(vec3(.018+light*(edge*.5+sheen*.2+.05*pow(1.-abs(dot(n,e)),3.))),1.);`), fan);
  const dome = [[0, 0.95], [0.28, 0.93], [0.29, 0.84], [0.68, 0.72], [0.7, 0.62], [0.92, 0.42], [1, 0.2], [1, -0.8]].map(([x, y]) => new THREE.Vector2(x * HUB, y));
  add(new THREE.LatheGeometry(dome, 96).rotateX(Math.PI / 2), mat(`
    vec3 n=normalize(vN), e=normalize(eye-vP); n*=sign(dot(n,e)); float r=length(vP.xy), a=atan(vP.y,vP.x)-spin, rim=smoothstep(${(HUB - 0.3).toFixed(2)},${HUB.toFixed(2)},r);
    float bolt=smoothstep(.075,.05,length(vec2(r-${(HUB * 0.81).toFixed(2)},(abs(fract(a*2.2282)-.5))*.449*${(HUB * 0.81).toFixed(2)})));
    gl_FragColor=vec4(vec3(.012+.035*max(0.,dot(n,normalize(vec3(-.5,.75,.45))))+bolt*.05+rim*light*.1),1.);`), fan);

  // The light in the dust: every line of sight, walked from the eye toward the fan. Most of this shot's work and soft all
  // over, so it is drawn apart at half the size (`dust`, before the scene) and laid over the rest
  const dust = { scene: new THREE.Scene(), target: new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, type: THREE.HalfFloatType }) };
  const air = add(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { ...u, unproject: { value: new THREE.Matrix4() } }, depthTest: false, depthWrite: false,
    vertexShader: "uniform mat4 unproject; varying vec3 vR; void main(){ vec4 p=unproject*vec4(position.xy,1.,1.); vR=p.xyz/p.w; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: `uniform float spin, light, time; uniform vec3 eye; varying vec3 vR; ${GAP}
      void main(){
        vec3 d=normalize(vR-eye); float far=eye.z/max(.05,-d.z), side=length(d.xy); // to the fan, or to the wall before it
        if(side>1e-4){ vec2 q=d.xy/side; float b=dot(eye.xy,q); far=min(far,(-b+sqrt(max(0.,b*b+${(R * R).toFixed(1)}-dot(eye.xy,eye.xy))))/side); }
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), sum=0.;
        for(int i=0;i<20;i++){
          vec3 p=eye+d*far*(float(i)+j)/20.;
          sum+=reach(p)*exp(-p.z*.16)*(.8+.2*sin(p.x*1.7+p.z*.9+time*.5)*sin(p.y*1.9-time*.35));
        }
        gl_FragColor=vec4(vec3(sum/20.*far*light*.085),1.);
      }`,
  }), dust.scene);
  add(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { map: { value: dust.target.texture } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: FILM_V, fragmentShader: "uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor=vec4(texture2D(map,vUv).rgb,1.); }",
  })).renderOrder = 2;

  const size = (vw: number, vh: number) => {
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
  };
  let speed = 0, own = 0, lx = 0, ly = 0, on = false;
  // back: how far the camera still stands behind its place; off: how far the day has gone (0..1); turned: by the scroll,
  // radians; cur: the pointer on the screen, -1 to 1 and up, or null
  const update = (o: { time: number; dt: number; turned: number; back: number; off: number; nx: number; ny: number; cur: [number, number] | null }) => {
    if (o.cur) {
      const [x, y] = [o.cur[0] * camera.aspect, o.cur[1]];
      if (on) speed += ((x * (y - ly) - y * (x - lx)) / Math.max(0.25, x * x + y * y)) * 0.9; // the push across its arm
      speed = THREE.MathUtils.clamp(speed, -3.2, 3.2);
      lx = x;
      ly = y;
    }
    on = !!o.cur;
    speed *= Math.exp(-o.dt * 0.7);
    own += (speed + 0.34 * (1 - 0.55 * o.off)) * o.dt;
    u.time.value = o.time;
    u.light.value = 1 - 0.45 * o.off;
    fan.rotation.z = u.spin.value = (own + o.turned) % (Math.PI * 2);
    camera.position.set(o.nx * 0.7, -o.ny * 0.5, (camera.aspect < 0.6 ? 12 : camera.aspect < 1 ? 15 : 9) + o.back);
    camera.lookAt(o.nx * 0.15, -o.ny * 0.1, 0);
    camera.updateMatrixWorld(true);
    u.eye.value.copy(camera.position);
    (air.material as THREE.ShaderMaterial).uniforms.unproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
  };
  return { scene, dust, camera, size, update };
}
