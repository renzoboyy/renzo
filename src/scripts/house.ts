import * as THREE from "three";
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js";
import { concrete } from "./ending";
import { makeGovernor, makeLateness } from "./governor";

// Contact's room: the building's theatre, seen from the seats, with the words on its stage. It puts itself together out of
// pieces in the dark: the walls close up, the balconies' lamps come on from the back of the house to the front, the rows
// of seats rise, a line of light is drawn round the stage, and the curtain parts. The stage is dark of itself, so the
// words need nothing behind them.
// The pointer breaks it: wherever it goes the room comes apart in jagged pieces that fly out at the viewer, with daylight
// behind them, and a moment later they find their places again. A click is a blast. Left alone, it cracks now and then.

const W = 5, H = 8.2, TIERS = [1.3, 3.8, 6.3, 8.8], LIP = 1.5; // the stage's opening (half width, height), the balconies' heights, how far the stage comes forward
const HITS = 24, LIFE = 4; // blows remembered, and the seconds until everything is back in place

export function makeHouse(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  THREE.ColorManagement.enabled = false; // as the film's
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const most = Math.min(devicePixelRatio || 1, 1.5), governor = makeGovernor(most), late = makeLateness(renderer); // as sharp as the device can draw it (governor.ts)
  let ratio = most;
  renderer.setPixelRatio(ratio);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
  scene.background = new THREE.Color(0);

  const hits = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, -1, -99)), force = new Float32Array(HITS); // each blow: the way it went from the eye, when, and how wide
  const u = {
    t: { value: still ? 99 : 0 }, time: { value: 0 }, hits: { value: hits }, force: { value: force }, house: { value: 1 }, part: { value: W }, frame: { value: 0 }, words: { value: new THREE.Vector4(0, 0, 0.15, 0.25) },
    view: { value: new THREE.Vector2(1, 1) }, grain: { value: concrete() },
  };
  const COMMON = `
    uniform float t, time, house, part, frame; uniform vec2 view; uniform vec4 words; uniform sampler2D grain;
    varying vec3 vP, vN; varying vec2 vT; varying float vE;
    float hash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    float lampsOn(float along, float tier){ return smoothstep(0.,.1,t/1.5-(1.-along)*.8-tier*.07); }
    float opened(float y){ float k=clamp((t-1.35-(1.-y/${H.toFixed(1)})*.22)/1.9,0.,1.); return k*k*k*(k*(k*6.-15.)+10.); }
    void show(float lit){ vec2 s=gl_FragCoord.xy/view-.5; vec3 m=normalize(vN); vec2 o=max(abs(s-words.xy)-words.zw,0.)*view/view.y; float by=min(1.,vE*3.)*smoothstep(.07,0.,length(o)); /* a piece flying behind the words keeps dark */ lit=(lit*(1.+vE)+vE*(.04+.2*abs(dot(m,normalize(vec3(.5,.7,.5))))))*(1.-.8*by); lit*=(1.-.45*smoothstep(.4,.8,length(s)))*smoothstep(.1,1.5,t); gl_FragColor=vec4(vec3(lit+(hash(vec3(gl_FragCoord.xy,frame))-.5)*.06*(.2+lit)),1.); }`;
  // How a piece leaves its place and comes back. m is the middle of the surface it belongs to; every point with the same
  // piece moves as one. A whole thing (a seat, a lamp) is its own piece
  const BREAK = `
    uniform vec4 hits[${HITS}]; uniform float force[${HITS}];
    vec3 spin(vec3 v, vec3 k, float a){ return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a)); }
    void shatter(inout vec3 p, inout vec3 n, vec3 m, bool whole){
      vec3 id=whole?floor(m*7.):floor(m*1.7+.6*sin(m.yzx*2.3)), c=whole?m:(id+.5)/1.7;
      vec3 h=vec3(hash(id+3.),hash(id+17.),hash(id+41.)), r=c-cameraPosition, away=vec3(0.); float len=length(r), stay=1.;
      for(int i=0;i<${HITS};i++){
        float a=time-hits[i].w; if(a<0.||a>${LIFE.toFixed(1)}) continue;
        vec3 off=r-hits[i].xyz*dot(r,hits[i].xyz); float d=length(off)/len, k=clamp((a-.45-h.x*.9)/2.2,0.,1.);
        float f=exp(-pow(d/force[i],4.))*(1.-exp(-a*11.))*(1.-k*k*k*(k*(k*6.-15.)+10.));
        stay*=1.-f; away+=off/(length(off)+.2)*f;
      }
      float b=whole?0.:pow(1.-clamp((t-.25-h.y*1.1)/1.5,0.,1.),3.), e=1.-stay*(1.-b), near=min(1.,len/13.); vE=1.-stay;
      if(e<.0005) return;
      vec3 k=normalize(h-.5+1e-3); float a=e*(1.5+h.z*5.)*(h.x>.5?1.:-1.);
      p=c+spin(p-c,k,a)+(away*(.5+h.y*1.6)+(h-.5)*e*1.6-r/len*e*(.8+h.z*3.4)-vec3(0.,.7*e*e,0.))*near; n=spin(n,k,a);
    }`;
  const mat = (body: string, place = "", o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: `${COMMON.replace(/void show[^\n]*/, "")} ${BREAK} attribute vec2 set; attribute vec3 mid; void main(){ vec3 p=position, n=normal, m=mid; bool whole=false; vT=uv;
      #ifdef USE_INSTANCING
        p=(instanceMatrix*vec4(p,1.)).xyz; n=mat3(instanceMatrix)*n; m=instanceMatrix[3].xyz+vec3(0.,.4,0.); whole=true;
      #endif
      ${place} vP=p; shatter(p,n,m,whole); vN=n; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `${COMMON} void main(){ vec3 n=normalize(vN); float g=.45+texture2D(grain,vP.xy*.13+vP.z*.11).r; ${body} }`, ...o,
  });
  // Cut fine enough to break, every corner told the middle of its own triangle
  const fine = (geo: THREE.BufferGeometry, edge = 0.55) => {
    const g = new TessellateModifier(edge, 16).modify(geo), p = g.attributes.position.array, mid = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 9; k++) mid[i + k] = (p[i + (k % 3)] + p[i + 3 + (k % 3)] + p[i + 6 + (k % 3)]) / 3;
    return g.setAttribute("mid", new THREE.BufferAttribute(mid, 3));
  };
  const add = (geo: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };

  /* A band carried along a line: `at` gives its place and the way it faces; `cut` its section, [out, up] */
  const band = (n: number, at: (k: number) => [THREE.Vector3, THREE.Vector3, THREE.Vector3], cut: [number, number][]) => {
    const pos: number[] = [], uv: number[] = [], index: number[] = [], c = cut.length;
    for (let i = 0; i <= n; i++) {
      const [p, out, up] = at(i / n);
      cut.forEach(([o, h], j) => {
        pos.push(p.x + out.x * o + up.x * h, p.y + out.y * o + up.y * h, p.z + out.z * o + up.z * h);
        uv.push(i / n, j / (c - 1));
        if (i < n && j < c - 1) index.push(i * c + j, i * c + j + 1, (i + 1) * c + j, (i + 1) * c + j, i * c + j + 1, (i + 1) * c + j + 1);
      });
    }
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  const Y = new THREE.Vector3(0, 1, 0);

  /* The balconies, from beside the stage round to behind the viewer; `along` is 0 at the stage */
  const lamps: number[] = [], lampSet: number[] = [];
  const front = mat(`
    float tier=floor((vP.y+.2)/2.5), on=lampsOn(vT.x,tier), cell=fract(vT.x*22.)-.5, up=vP.y-(tier*2.5+1.3);
    float lit=.02+on*house*(.5*exp(-(cell*cell*9.+pow(up-.55,2.)*5.))+.1*smoothstep(0.,.9,up));
    lit*=1.-.45*smoothstep(.43,.46,abs(cell)); // a panel to each lamp
    lit+=on*house*.5*smoothstep(.05,.0,abs(up-.02)); // the line of light under the rail
    show(lit*g);`);
  for (const side of [-1, 1])
    TIERS.forEach((y, tier) => {
      const line = new THREE.CatmullRomCurve3([[6.9, 0.3], [8.3, 1.6], [9.4, 4.2], [10, 8], [10, 13], [9.4, 18]].map(([x, z]) => new THREE.Vector3(x * side, y, z)));
      const at = (k: number): [THREE.Vector3, THREE.Vector3, THREE.Vector3] => {
        const d = line.getTangentAt(k);
        return [line.getPointAt(k), new THREE.Vector3(-d.z * side, 0, d.x * side).normalize(), Y];
      };
      add(fine(band(90, at, [[-2.4, -0.25], [-0.25, -0.2], [0.02, 0], [0.1, 0.12], [0.1, 0.85], [0.16, 0.9], [0.16, 1], [-0.12, 1]]), 0.7), front);
      for (let i = 0; i < 22; i++) {
        const k = (i + 0.5) / 22, [p, out] = at(k);
        lamps.push(p.x + out.x * 0.24, y + 0.55, p.z + out.z * 0.24);
        lampSet.push(k, tier);
      }
    });
  // and the footlights, along the lip of the stage
  for (let i = 0; i < 17; i++) lamps.push((i - 8) * 0.62, 0.06, LIP - 0.04 - Math.abs(i - 8) ** 2 * 0.006), lampSet.push(0.1, 9);
  const lampGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lamps, 3)).setAttribute("set", new THREE.Float32BufferAttribute(lampSet, 2));
  const lampDots = new THREE.Points(lampGeo, mat(
    "float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(vT.x*(smoothstep(.2,.13,r)+.3*pow(max(0.,1.-r),2.5))),1.);",
    "float foot=step(8.,set.y), on=foot>.5?smoothstep(1.2,1.7,t)*.55:lampsOn(set.x,set.y)*house; vT=vec2(on); n=vec3(0.,0.,1.); m=p; whole=true; gl_PointSize=view.y*(foot>.5?.3:.62)/length(p-cameraPosition);",
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
  ));
  lampDots.frustumCulled = false;
  lampDots.renderOrder = 3;

  /* The wall with the stage's opening in it, stepped back three times, and a line of light round it */
  const outline = (k: number, grow: number): THREE.Vector3 => {
    // up one side, over a shallow arch and down the other, 0 to 1
    const w = W + grow, h = H - 1 + grow, rise = 1, a = h / (2 * h + 2 * w), q = k < a ? k / a : k > 1 - a ? (1 - k) / a : 1, s = k < a ? -1 : k > 1 - a ? 1 : ((k - a) / (1 - 2 * a)) * 2 - 1;
    return new THREE.Vector3(s * w, q * h + rise * Math.sqrt(Math.max(0, 1 - s * s)) * +(q === 1), 0);
  };
  const ring = (grow: number, z: number) => {
    const p = new THREE.Path(Array.from({ length: 121 }, (_, i) => outline(i / 120, grow)).map((v) => new THREE.Vector2(v.x, v.y)));
    const s = new THREE.Shape([[-17, 0], [17, 0], [17, 14], [-17, 14]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(p);
    return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }).translate(0, 0, z);
  };
  const wall = mat(`
    float lines=smoothstep(1.7,2.4,t), e=max(abs(vP.x)-${W.toFixed(1)},(vP.y-${H.toFixed(1)})), side=exp(-pow((abs(vP.x)-8.)*.35,2.));
    float lit=.012+lampsOn(.1,0.)*house*side*.09+lines*.16*exp(-max(e,0.)*1.3)*(.4+.6*abs(n.z));
    lit*=1.-.4*smoothstep(.47,.49,abs(fract(vP.x*.5)-.5))*step(.5,n.z);
    show(lit*g);`);
  for (let i = 0; i < 3; i++) add(fine(ring(0.28 * i, 0.3 * i - 0.2), 0.8), wall);
  // Behind it, daylight: only where the wall is broken does it come through
  add(ring(0.5, -1.4), mat("if(abs(vP.x)<5.45&&vP.y<8.) discard; gl_FragColor=vec4(vec3(.62*smoothstep(2.6,3.4,t)*exp(-pow((vP.y-5.)*.13,2.))),1.);", "m=vec3(900.,0.,0.); whole=true; /* never struck */"));
  const Z = new THREE.Vector3(0, 0, 1);
  add(band(160, (k) => [outline(k, -0.03).setZ(0.12), Z, Y], [[0, 0], [0.05, 0]]), mat("if(vE>.02) discard; float a=1.-abs(vT.x-.5)*2., d=(t-.9)/1.1-a*.9; if(d<0.) discard; show(.85*house+exp(-d*14.)*.6);"));

  /* The stage: boards, its lip and the dark behind. A pool of light waits on it */
  add(fine(new THREE.PlaneGeometry(W * 2 + 1.6, 8 + LIP).rotateX(-Math.PI / 2).translate(0, 0, LIP / 2 - 4)), mat(`
    float o=opened(0.), pool=exp(-(pow(vP.x*.34,2.)+pow((vP.z+.6)*.55,2.)));
    float lit=.02+o*pool*.34+smoothstep(1.2,1.7,t)*.2*exp(-(${LIP.toFixed(1)}-vP.z)*1.6);
    lit*=(.6+.5*hash(vec3(floor(vP.x*3.2),0.,0.)))*(1.-.6*smoothstep(.46,.49,abs(fract(vP.x*3.2)-.5)));
    show(lit);`));
  add(fine(new THREE.BoxGeometry(W * 2 + 1.6, 2.4, 0.2).translate(0, -1.2, LIP - 0.1)), mat("show((.03+.16*house*exp(vP.y*2.2)*smoothstep(1.2,1.7,t))*g);"));
  add(new THREE.PlaneGeometry(W * 2 + 4, H + 3).translate(0, H / 2, -7), mat("show(.008+opened(0.)*.05*exp(-vP.y*.55));", "m=vec3(900.,0.,0.); whole=true; /* never struck */"));

  /* The curtain, in two halves: closed they hang nearly flat; drawn, they gather in deep folds at the sides */
  const END = (W + 0.5).toFixed(1), CLOTH = `
    float s=abs(position.x), o=opened(p.y), x0=mix(-.12,part,o), sway=.06*sin(time*.5+s*7.+p.y*.5)*(1.-p.y/${H.toFixed(1)});
    float ph=s*62.+sway*3.+.5*sin(s*19.), deep=mix(.1,.3,o), side=sign(mid.x);
    p=vec3(side*(mix(x0,${END},s)+sway*(1.-s)),p.y,-.45+deep*sin(ph)); vT=vec2(ph,o); n=vec3(0.,0.,1.);
    m=vec3(side*mix(mix(-.12,part,opened(mid.y)),${END},abs(mid.x)),mid.y,-.45);`;
  for (const side of [-1, 1])
    add(fine(new THREE.PlaneGeometry(side, H + 0.6, 260, 20).translate(side / 2, H / 2 + 0.3, 0), 9), mat(`
      float f=sin(vT.x), lit=(.35+.65*smoothstep(-1.,1.,f))*(.75+.4*cos(vT.x-.6))*smoothstep(-1.15,-.2,f);
      float foot=smoothstep(1.1,1.7,t)*(.12+.5*exp(-vP.y*.42));
      show(lit*(.015+foot*.5+lampsOn(0.,0.)*house*.04)*(.85+.3*hash(vec3(floor(vP.xy*90.),1.))));`, CLOTH));

  /* The seats, seen from behind: rows bent round the stage, climbing toward the viewer, only their tops catching the light */
  const back = new THREE.Shape();
  back.moveTo(-0.27, 0).lineTo(-0.27, 0.5).quadraticCurveTo(-0.27, 0.72, 0, 0.74).quadraticCurveTo(0.27, 0.72, 0.27, 0.5).lineTo(0.27, 0);
  const seatGeo = new THREE.ExtrudeGeometry(back, { depth: 0.07, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 8 });
  const seats: THREE.Matrix4[] = [], q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  for (let r = 0; r < 11; r++) {
    const R = 8 + r * 1.02, n = Math.floor((R * 1.16) / 0.62);
    for (let i = 0; i < n; i++) {
      const a = ((i - (n - 1) / 2) * 0.62) / R;
      if (Math.abs(Math.abs(Math.sin(a) * R) - 2.9) < 0.42) continue; // the aisles
      seats.push(new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * R, -0.95 + r * 0.343, Math.cos(a) * R - 5), q.setFromAxisAngle(Y, a), one));
    }
  }
  const stalls = new THREE.InstancedMesh(seatGeo, mat(`
    float top=max(0.,n.y), lit=.012+lampsOn(.5,0.)*house*(.03+.05*top)+smoothstep(1.3,2.6,t)*(.42*top+.14*pow(1.-abs(n.z),2.))*exp(-vP.z*.1);
    show(lit*g);`,
    "float k=clamp((t-.35-(instanceMatrix[3].z-3.)*.07-abs(instanceMatrix[3].x)*.03)/.8,0.,1.); p.y-=pow(1.-k,3.)*1.9;"), seats.length);
  seats.forEach((m, i) => stalls.setMatrixAt(i, m));
  stalls.frustumCulled = false;

  scene.add(lampDots, stalls);

  let w = 0, h = 0;
  const size = () => {
    const vw = canvas.clientWidth, vh = canvas.clientHeight; // lvh: a phone's bars come and go without a change
    // With nothing to scroll a finger breaks the room whichever way it goes
    document.documentElement.style.touchAction = document.body.style.touchAction = document.documentElement.scrollHeight <= innerHeight ? "pinch-zoom" : "";
    if (vw === w && vh === h) return;
    (w = vw), (h = vh);
    renderer.setSize(vw, vh, false);
    renderer.getDrawingBufferSize(u.view.value);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    u.part.value = Math.min(W - 0.75, 6.6 * camera.aspect * 0.9); // on a phone the curtain stops where the screen does
    // where the words are, from the middle of the screen, in screens: their middle and half their size
    const b = document.querySelector(".only .foot")?.getBoundingClientRect();
    if (b) u.words.value.set((b.left + b.right) / 2 / vw - 0.5, 0.5 - (b.top + b.bottom) / 2 / vh, b.width / 2 / vw, b.height / 2 / vh);
    if (still) draw(0);
  };

  // The pointer strikes along its own ray, so a piece breaks wherever it is seen under it, however far off
  const mouse = { x: 0, y: 0, on: 0 }, was = { x: 9, y: 9, at: -9 }, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let next = 0;
  const strike = (x: number, y: number, wide: number) => {
    ray.setFromCamera(ndc.set(x, y), camera);
    const { x: dx, y: dy, z: dz } = ray.ray.direction;
    force[next] = wide;
    hits[next++ % HITS].set(dx, dy, dz, u.time.value);
    next %= HITS;
    was.at = u.time.value;
  };
  const smooth = THREE.MathUtils.smoothstep;
  let lean = 0, tilt = 0;
  const draw = (dt: number) => {
    const time = (u.time.value += dt), t = (u.t.value += dt), k = 1 - Math.exp(-dt * 2.5);
    lean += (mouse.x * mouse.on - lean) * k;
    tilt += (mouse.y * mouse.on - tilt) * k;
    const in_ = still ? 0 : (1 - smooth(t, 0, 3.4)) ** 2; // the view comes down the house as it lights
    camera.position.set(lean * 0.9, 4.5 + tilt * 0.4 + in_ * 1.6, 16 + in_ * 5);
    camera.lookAt(lean * 0.15, 4.15, 0);
    camera.rotateZ(in_ * 0.12 - lean * 0.008);
    camera.updateMatrixWorld();
    // Pointer blows come no faster than the room forgets them, so none is dropped while its pieces are still out
    const gap = time - was.at, gone = Math.hypot((mouse.x - was.x) * camera.aspect, mouse.y - was.y);
    if (!still && t > 2.4) {
      if (mouse.on && gone > 0.07 && gap > LIFE / (HITS - 4)) strike(mouse.x, mouse.y, 0.07 + Math.min(0.05, gone * 0.08)), Object.assign(was, { x: mouse.x, y: mouse.y });
      else if (gap > 6) strike((Math.random() < 0.5 ? -1 : 1) * (0.62 + Math.random() * 0.3), Math.random() * 1.2 - 0.4, 0.1);
    }
    u.house.value = 1 - 0.4 * smooth(t, 1.4, 2.8);
    u.frame.value = still ? 0 : Math.floor(time * 30) % 9;
    renderer.render(scene, camera);
  };
  size();
  addEventListener("resize", size);
  if (!still) {
    const move = (e: PointerEvent) => Object.assign(mouse, { x: (e.clientX / w) * 2 - 1, y: 1 - (e.clientY / h) * 2, on: 1 });
    const off = () => ((mouse.on = 0), (was.x = 9));
    addEventListener("pointermove", move);
    addEventListener("pointerdown", (e) => {
      move(e);
      if (u.t.value > 2.4) strike(mouse.x, mouse.y, 0.24);
    });
    addEventListener("pointerup", (e) => e.pointerType === "touch" && off());
    addEventListener("pointercancel", off);
    document.documentElement.addEventListener("pointerleave", off);
    let last = performance.now();
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      const ms = now - last, began = performance.now();
      last = now;
      if (u.t.value > 4.5) { // once the curtain has parted
        const r = governor.frame(ms, late.take());
        if (r !== ratio) renderer.setPixelRatio((ratio = r)), renderer.getDrawingBufferSize(u.view.value);
      }
      draw(Math.min(0.05, Math.max(0, ms / 1000)));
      if (ms > 25) late.time(began);
    };
    requestAnimationFrame(loop);
  }
  return { draw, renderer, uniforms: u };
}
