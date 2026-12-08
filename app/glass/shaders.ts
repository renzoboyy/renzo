// The glass is one height field, made of exact outlines (the name, a window, the
// Dock) plus loose liquid, and one shader that lights it. Light comes from the
// top left.

export const FULL_V = `#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;

// The loose liquid: wide, soft dots that add up to a smooth body
export const DOT_V = `#version 300 es
in vec4 a; uniform vec2 view; uniform float radius, scale; out vec2 w;
void main(){
  w=a.z*vec2(1.,a.w);
  gl_Position=vec4(a.x/view.x*2.-1.,1.-a.y/view.y*2.,0.,1.);
  gl_PointSize=a.z>.003?radius*6.*scale:0.;
}`;
export const DOT_F = `#version 300 es
precision highp float; in vec2 w; out vec4 o;
void main(){ vec2 p=(gl_PointCoord-.5)*6.; float d=dot(p,p); if(d>9.) discard; o=vec4(w*.1*(exp(-d*.5)-.0111),0.,0.); }`;

export const GLASS_F = `#version 300 es
precision highp float;
uniform vec2 view;       // the canvas, in CSS pixels
uniform vec4 box, frame; // the name's box and the current shape's: x, y, width, height
uniform vec4 ball;       // the blob: x, y, radius, how much of a blob it is now
uniform float dpr, top, em, gone, formed, kind, title, rim, corner, thin, pale, ink, shy;
uniform sampler2D name, drops, melt, film, words;
out vec4 o;

#define WINDOW (kind>.5&&kind<1.5)
#define SHEET (kind>1.5)

float rounded(vec2 p,vec2 h,float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }

// x: shapes with exact outlines, y: loose liquid
vec2 parts(vec2 p,float lod){
  vec2 P=p+vec2(0.,top), u=(P-box.xy)/box.zw; float s=0.;
  if(all(greaterThan(u,vec2(0)))&&all(lessThan(u,vec2(1)))) s+=max(textureLod(name,u,lod).r-gone*1.15,0.);
  if(formed>0.){
    float d=rounded(P-frame.xy-frame.zw*.5,frame.zw*.5,corner);
    vec2 a=frame.xy+vec2(rim,title), b=frame.xy+frame.zw-rim;
    // A small opening that stays, so the first lines of the code can always be read
    if(SHEET){
      vec2 h=vec2(min(frame.z*.74,430.),112.)*.5, q=P-frame.xy-vec2(14.,16.)-h;
      d=max(d,-rounded(q,h,34.)-1.8*sin(q.x/46.+.8)-1.4*sin(q.y/24.));
    }
    if(WINDOW) d=max(d,-rounded(P-(a+b)*.5,(b-a)*.5,corner-rim));
    s+=max(clamp(.5-d/(lod>0.?60.:30.),0.,1.)-(1.-formed)*1.1,0.);
  }
  float d=textureLod(drops,vec2(p.x/view.x,1.-p.y/view.y),lod).r;
  return vec2(s,3.*(1.-exp(-d/3.)));
}
// The sheet is held at its edges, so it drags less
float drag(){ return SHEET?mix(.7,.22,formed):.7*min(thin,1.); }
vec3 flow(vec2 p){ return texture(melt,p/view).rgb; }
float field(vec2 p,out float loose){
  vec3 f=flow(p); vec2 a=parts(p-f.yz*drag(),0.);
  loose=a.y/max(a.x+a.y,.001);
  return a.x+a.y-f.x*thin;
}

// What lies behind the glass: the page, the project's video, or the code
float behind(vec2 P,float blur,out float over){
  vec2 a=frame.xy, b=frame.xy+frame.zw; float r=corner;
  if(WINDOW){ a+=vec2(rim,title); b-=rim; r-=rim; }
  over=kind>.5?smoothstep(2.,-2.,rounded(P-(a+b)*.5,(b-a)*.5,r)):0.;
  return mix(.965,dot(textureLod(film,clamp((P-a)/(b-a),0.,1.),blur).rgb,vec3(.2126,.7152,.0722)),over);
}

void main(){
  vec2 p=vec2(gl_FragCoord.x,view.y*dpr-gl_FragCoord.y)/dpr, light=normalize(vec2(-.55,-.83));
  float k, f=field(p,k), e=1.1;

  // The shadow, with the light that made it through the glass inside it
  vec2 sp=p-vec2(.035,.075)*em; vec3 sf=flow(sp); vec2 sh=parts(sp-sf.yz*drag(),3.5);
  float shade=.20*smoothstep(.16,1.,sh.x+sh.y-sf.x*thin)*(1.-.6*smoothstep(.45,1.1,sh.x+sh.y))*(1.-.5*pale);
  vec2 P=p+vec2(0.,top), m=(P-ball.xy)/ball.z;
  // How close this is to words it mustn't darken
  float near=shy*texture(words,p/view).r; shade*=1.-.6*near;
  if(f<.35){ shade*=1.-.75*ball.w*smoothstep(.55,0.,length(m-vec2(.42,.80))); o=vec4(0.,0.,0.,shade); return; }

  float skip, fx=field(p+vec2(e,0.),skip)-field(p-vec2(e,0.),skip), fy=field(p+vec2(0.,e),skip)-field(p-vec2(0.,e),skip);
  float slope=length(vec2(fx,fy))/(2.*e), px=(f-.5)/max(slope,.002), cover=smoothstep(-.6,.6,px*dpr);
  // The smoke clears as it travels
  vec2 dye=textureLod(drops,vec2(p.x/view.x,1.-p.y/view.y),1.).rg; k*=1.-clamp(dye.g/max(dye.r,.01),0.,1.);
  k=mix(max(k,.84),k,ink);

  // A full, rounded edge that settles into a calmer face, like a lens
  float g=mix(4.6,3.,k), h=sqrt(1.-exp(-g*max(f-.5,0.))), dh=.5*g*(1.-h*h)/max(h,.2);
  vec3 n=normalize(vec3(-vec2(fx,fy)/(2.*e)*dh*em*mix(.10,.21,k),1.));
  // As a blob it's one thick drop: the whole face curves, not just the edge
  float mm=min(dot(m,m),1.4); n=normalize(vec3(n.xy+m*(.16+.50*mm)*ball.w*n.z,n.z));
  vec2 side=n.xy/max(length(n.xy),.001);
  float edge=length(n.xy), toward=dot(n.xy,light), pool=smoothstep(.7,-.8,toward), over;

  // The rounded edge pulls in what is beside it; the middle barely moves it
  vec2 bent=P+n.xy*(4.+em*.20*edge)*(1.-ball.w)-m*ball.z*.34*(1.-.55*mm)*ball.w;
  float seen=behind(bent,mix(2.5+1.5*edge+(SHEET?1.1:0.),.6+1.6*edge,ball.w),over);
  float clear=seen*.90-.62*smoothstep(.25,.95,edge)*(1.-.75*pool)+.10*pool;
  // White words sit on the formed shapes, so those stay darker
  float smoke=mix(.17,mix(.54,.36,formed),pool*pool)+.05*sin(dot(P,vec2(.8,1.1))*3./em)*(1.-formed*.6);
  if(SHEET){
    // Thicker towards the light, so it isn't one flat grey; the code is a shape behind it
    vec2 q=(P-frame.xy)/frame.zw; float deep=smoothstep(0.,1.9,q.x*.8+q.y*1.1)+.10*exp(-18.*pow(q.x*.75-q.y*.45-.28,2.));
    smoke=mix(smoke,mix(.12,.33,deep)*mix(.52,1.,smoothstep(.62,.98,seen)),over*formed);
  }
  else smoke+=.42*(seen-.45)*over*smoothstep(.1,.6,edge);
  smoke*=1.-.55*smoothstep(.55,.95,edge)*(1.-pool);
  float c=mix(smoke,clear,k);

  // One thin line of light just inside the edge, brightest facing the light and straight across from it
  float facing=abs(dot(side,light)), line=smoothstep(.6,1.6,px)*smoothstep(4.,1.8,px);
  c+=line*mix(.02,.66,facing*facing*facing)*mix(.6,.9,k);
  // A soft, wide sheen on the lit shoulder
  c+=mix(.22,.42,k)*smoothstep(.30,.48,toward)*smoothstep(.72,.52,toward);
  if(ball.w>0.){
    float lit=dot(m,light), far=-lit, across=dot(m,vec2(-light.y,light.x));
    c+=ball.w*(-.15*smoothstep(-.1,.85,lit)*(1.-over*.5)+.20*smoothstep(.15,.85,far)*smoothstep(1.05,.6,sqrt(mm)));
    // A soft window of light high on the lit side, and a small echo opposite
    c+=ball.w*.55*smoothstep(.30,.12,length(vec2(across*.62,(lit-.66)*2.5)));
    c+=ball.w*.30*smoothstep(.30,.05,length(vec2(across*.8+.1,(far-.74)*4.)));
  }
  c=clamp(mix(c,mix(.07,.30,k),.75*smoothstep(1.2,0.,px)),0.,1.);
  // Where it has to pass behind words it thins to clear water
  c=mix(c,1.-(1.-c)*.24,pale*k);
  c=mix(c,max(c,1.-(1.-c)*.16),near);

  // Over the plain page the clear middle lets the page itself through
  cover*=1.-mix(.6,.35,ball.w)*k*(1.-over)*smoothstep(.45,.05,edge)*smoothstep(4.,9.,px);
  o=vec4(vec3(c*cover),cover+shade*(1.-cover));
}`;
