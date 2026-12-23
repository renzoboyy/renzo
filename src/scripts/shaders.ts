// The tiles, their rooms, and the one film pass the whole site is seen through. Light comes from the top left.

const ROUNDED = `float rounded(vec2 p,vec2 h,float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }`;

export const PLAIN_V = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

// A tile hanging in the hall: its picture, a soft fall of daylight across it, a thin darker edge so a pale tile still
// reads against the pale concrete, dimmed with the hall's light and sinking into its haze with distance. Its edge is smoothed
// here, all of it inside the tile. `edge` is 1; an open project's demo starts at 0, where its portal still lights it and cuts it.
export const PANE_F = `${ROUNDED}
uniform sampler2D map; uniform vec2 size, fit; uniform float corner, fade, ready, light, haze, edge;
varying vec2 vUv;
void main(){
  vec2 c=vUv-.5;
  // Half a mip level sharper than by default, so small words keep their strokes without going soft
  vec3 t=ready>.5?texture2D(map,.5+c*fit,-.5).rgb:vec3(.16);
  float d=rounded(c*size,size*.5,corner), aa=fwidth(d);
  t*=1.+.05*edge*smoothstep(.6,-.6,c.x-c.y);
  t=mix(t,t*.7,edge*smoothstep(-1.8*aa,-.4*aa,d));
  t=mix(t*light,vec3(haze),fade);
  gl_FragColor=vec4(t,mix(1.,clamp(-d/aa,0.,1.),edge));
}`;

// A portal: a window onto its own room, which was drawn full-screen into `room`. It keeps the tile's daylight and
// edge until it fills the screen (edge 1 at rest, 0 filling), and a project's its haze, so the swap from cover to portal
// shows no jump.
export const PORTAL_F = `${ROUNDED}
uniform sampler2D room, card; uniform vec2 size, res, fit; uniform float corner, edge, useCard, hole, fade, haze;
varying vec2 vUv;
void main(){
  vec2 c=vUv-.5;
  // The hero carries its own picture (the wall as laid out on screen), so it moves with the tile; the rest look into a room
  vec3 t=useCard>.5?texture2D(card,.5+c*fit,-.5).rgb:texture2D(room,gl_FragCoord.xy/res).rgb;
  float d=rounded(c*size,size*.5,corner), aa=fwidth(d);
  t*=1.+.05*edge*(1.-hole)*smoothstep(.6,-.6,c.x-c.y);
  t=mix(t,t*.7,edge*smoothstep(-1.8*aa,-.4*aa,d));
  // A hole has no lit face: its cut edge throws a soft shadow down into it
  t*=1.-.55*hole*edge*smoothstep(-40.*aa,0.,d);
  t=mix(t,vec3(haze),fade);
  gl_FragColor=vec4(t,clamp(-d/aa,0.,1.));
}`;

// The room behind a project's portal: near black with a few soft lights
export const BACK_F = `uniform float amount; varying vec2 vUv;
void main(){
  vec2 p=vUv-.5, a=p-vec2(-.18,.22), b=p-vec2(.26,-.28);
  gl_FragColor=vec4(vec3(.012+.05*exp(-dot(a,a)*7.)+.035*exp(-dot(b,b)*9.))*amount,1.);
}`;

/* The film: one full-screen pass over everything. Heat shimmer from the pointer (`flow`, a coarse grid of displacement
   in px over the screen, read as a smooth cubic B-spline), a slight barrel lens, tape-like grain, a vignette, and strictly
   grey, except inside `tint` (an open project's demo, px from the bottom left, corners rounded by `tintR`), which keeps
   its colour by `colour` (0..1, eased with the project's opening) and takes less grain; and inside `tints` (the project
   tiles in the drum, square-cornered), each by its `tintsM`. The strengths change by zone:
   light in the daylight above, heavier in the dark below. Last, the shade behind About's and Skills' words (`dim`: how far
   each has climbed, in screens, and how dark it is; `wipe`: the line between the two). It was a CSS mask once, which Safari
   painted afresh on every frame of the scroll. */
export const FILM_V = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export const FILM_F = `#ifndef TILES
#define TILES 3
#endif
uniform sampler2D scene, flow; uniform vec3 dim; uniform float wipe; uniform vec2 view, fsize; uniform float push, wave, barrel, grain, frame, vignette, phone, colour, tintR; uniform vec4 tint; uniform vec4 tints[TILES]; uniform float tintsM[TILES];
varying vec2 vUv;
float hash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
vec2 cubic(vec2 uv){
  vec2 g=uv*fsize-.5, f=fract(g); g-=f;
  vec2 f2=f*f, f3=f2*f, w0=(1.-3.*f+3.*f2-f3)/6., w1=(4.-6.*f2+3.*f3)/6., w2=(1.+3.*f+3.*f2-3.*f3)/6., w3=f3/6.;
  vec2 s0=w0+w1, s1=w2+w3, o0=(g-.5+w1/s0+.5)/fsize, o1=(g+1.5+w3/s1+.5)/fsize;
  return mix(mix(texture2D(flow,vec2(o1.x,o1.y)).xy,texture2D(flow,vec2(o0.x,o1.y)).xy,s0.x/(s0.x+s1.x)),
             mix(texture2D(flow,vec2(o1.x,o0.y)).xy,texture2D(flow,vec2(o0.x,o0.y)).xy,s0.x/(s0.x+s1.x)),s0.y/(s0.y+s1.y));
}
void main(){
  vec2 p=vUv*2.-1.;
  // Fojcik's barrel, worked in coordinates stretched by the aspect: on a wide screen the sides squeeze in hard and the
  // top and bottom edges bow out at the middle
  float ar=view.x/view.y; vec2 c=vec2(p.x*ar,p.y);
  c=vec2(c.x-(1.-c.y*c.y)*barrel*1.2*c.x,c.y-(1.-c.x*c.x)*barrel*1.2*c.y);
  vec2 uv=vec2(c.x/ar,c.y)*.5+.5;
  if(push>.001){
    // The grid runs top down in px; the picture is read from where the air pushed it, with a fine quiver where it moves
    vec2 d=cubic(vec2(uv.x,1.-uv.y))*push, q=uv*view;
    d+=length(d)*.12*vec2(sin(q.y*.09+wave*11.),sin(q.x*.08-wave*9.));
    uv-=vec2(d.x,-d.y)/view;
  }
  vec3 col=texture2D(scene,uv).rgb;
  float m=0.;
  if(colour>.001){
    vec2 h=(tint.zw-tint.xy)*.5, q=abs(uv*view-(tint.xy+h))-h+tintR;
    m=colour*clamp(.5-(length(max(q,0.))+min(max(q.x,q.y),0.)-tintR),0.,1.);
  }
  for(int i=0;i<TILES;i++) if(tintsM[i]>.001){
    vec2 h=(tints[i].zw-tints[i].xy)*.5, q=abs(uv*view-(tints[i].xy+h))-h;
    m=max(m,tintsM[i]*clamp(.5-max(q.x,q.y),0.,1.));
  }
  float lum=dot(col,vec3(.333));
  float n=hash(vec3(floor(gl_FragCoord.xy/mix(1.,1.5,phone)),frame))-.5;
  col+=n*grain*2.*(.45+lum*1.6)*(1.-.7*m);
  col*=1.-vignette*smoothstep(.45,1.55,length(p*vec2(.92,1.)));
  col=mix(vec3(max(dot(col,vec3(.3333)),0.)),max(col,0.),m);
  if(dim.z>0.){
    // It stands 22% past the screen above and below its words, fades over a quarter of its height at each end, and is
    // full on the words' side; on a phone it is even across. It goes out under the header, as the words do.
    float y=(1.-vUv.y-(uv.y<wipe?dim.y:dim.x)+.22)/1.44, x=vUv.x;
    float side=x<.48?mix(.702,.659,x/.48):x<.64?mix(.659,.502,(x-.48)/.16):.502*clamp((.92-x)/.28,0.,1.);
    col*=1.-dim.z*mix(side,.659,phone)*clamp(y/.24,0.,1.)*clamp((1.-y)/.24,0.,1.)*clamp(((1.-vUv.y)*view.y-46.)/46.,0.,1.);
  }
  gl_FragColor=vec4(col,1.);
}`;
