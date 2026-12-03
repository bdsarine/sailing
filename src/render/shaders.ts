// Sky and sea shaders. The sea vertex shader runs the same Gerstner waves as src/sim/waves.ts,
// so ships float on exactly the swell that is drawn.
export function registerShaders(B: any): void {
const SKY_FN = `
uniform vec3 sunDir; uniform vec3 zen; uniform vec3 hor; uniform vec3 sunC; uniform vec3 disc; uniform vec3 cloud; uniform vec3 cloudLit; uniform vec3 low; uniform vec3 foamC; uniform vec4 look;
// palette.ts: look.x haze, look.y water depth, look.z glow about the sun, look.w the band of light along the horizon under it
vec3 skyCol(vec3 d){ float y=max(d.y,0.);
  vec3 c=mix(hor,zen,pow(y,.42));
  float s=max(dot(d,sunDir),0.);
  c+=sunC*(pow(s,6.)*.32+pow(s,48.)*.55+pow(s,14.)*.25*look.w)*look.z;
  float az=max(dot(normalize(d.xz+1e-5),normalize(sunDir.xz+1e-5)),0.);
  c+=sunC*pow(az,3.)*exp(-y*9.)*.45*look.w;
  if(d.y<0.) c=mix(c,low,clamp(-d.y*6.,0.,1.));
  return c; }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }`;
B.Effect.ShadersStore.skyVertexShader = `precision highp float;
attribute vec3 position; uniform mat4 worldViewProjection; varying vec3 vDir;
void main(){ vDir=position; gl_Position=worldViewProjection*vec4(position,1.); }`;
B.Effect.ShadersStore.skyFragmentShader = `precision highp float; varying vec3 vDir; uniform float time;` + SKY_FN + `
void main(){ vec3 d=normalize(vDir); vec3 c=skyCol(d);
  float s=max(dot(d,sunDir),0.); c+=disc*smoothstep(.9993,.9997,s);
  if(d.y>.01){ vec2 uv=d.xz/(d.y+.12)*1.4+vec2(time*.006,time*.002);
    float cl=smoothstep(.48,.78,fbm(uv)); float lit=pow(s,3.);
    vec3 cc=mix(cloud,cloudLit,lit)*mix(.82,1.08,fbm(uv*2.+3.));
    c=mix(c,cc,cl*smoothstep(.01,.22,d.y)*.85); }
  gl_FragColor=vec4(c,1.); }`;
B.Effect.ShadersStore.seaVertexShader = `precision highp float;
attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection; uniform float time; uniform vec4 waves[5];
varying vec3 vPos; varying vec3 vNrm; varying float vCrest;
void main(){ vec3 p=(world*vec4(position,1.)).xyz; vec3 g=p, T=vec3(1,0,0), Bn=vec3(0,0,1); float cr=0.;
  for(int i=0;i<5;i++){ vec4 w=waves[i]; float k=6.28318/w.w, c=sqrt(9.8/k); vec2 d=w.xy;
    float f=k*(dot(d,p.xz)-c*time), a=w.z/k, sf=sin(f), cf=cos(f);
    g+=vec3(d.x*a*cf, a*sf, d.y*a*cf);
    T+=vec3(-d.x*d.x*w.z*sf, d.x*w.z*cf, -d.x*d.y*w.z*sf);
    Bn+=vec3(-d.x*d.y*w.z*sf, d.y*w.z*cf, -d.y*d.y*w.z*sf);
    cr+=w.z*sf; }
  vNrm=normalize(cross(Bn,T)); vPos=g; vCrest=cr; gl_Position=viewProjection*vec4(g,1.); }`;
B.Effect.ShadersStore.seaFragmentShader = `precision highp float;
varying vec3 vPos; varying vec3 vNrm; varying float vCrest; uniform vec3 camPos; uniform float time; uniform float rough; uniform float focus;
uniform vec4 ships[4]; uniform vec4 shipK[4];
` + SKY_FN + `
// ships[i]: x, z, heading, speed in m/s (far away when unused). shipK[i]: her length and beam as multiples of the sloop's, and her middle
// (hulls.ts seaK): every hull is drawn as the sloop's outline, stretched.
// the sloop's half-beam at a station (same formula as ship.ts halfW), z from -8 (stern) to 9.4 (stem)
float halfW(float z){ float s=clamp((z+8.)/17.4*2.-1.,-1.,1.); return s>0. ? 3.05*(1.-pow(s,2.1)) : 3.05*(1.-.3*s*s); }
// where a hull meets the sea: keep the water out of the hull, and paint the foam it throws up
float hullFoam(vec4 sh, vec4 k, vec2 q, float t, inout float inside){
  vec2 d=q-sh.xy; float sn=sin(sh.z), cs=cos(sh.z); float lz=d.x*sn+d.y*cs, lx=d.x*cs-d.y*sn, ax=abs(lx);
  if(k.x>0.){ lz=(lz-k.z)/k.x+.7; ax/=k.y; }
  if(abs(lz)>260.||ax>90.) return 0.;
  float w=halfW(lz), spd=clamp(sh.w/4.6,0.,1.2);
  if(lz>-7.95&&lz<9.35&&ax<w-.06) { inside=1.; return 0.; }
  // distance to the hull outline (beyond the ends: to the stem or the transom)
  float zc=clamp(lz,-8.,9.4), dd=lz==zc ? ax-w : length(vec2(max(ax-halfW(zc),0.),lz-zc));
  float n=noise(q*1.7+vec2(t*.6,-t*.4))*.6+noise(q*4.1-t*.9)*.4;
  float f=exp(-max(dd,0.)/(.45+.5*spd))*(.25+.75*spd)*(.7+.6*n);
  f*=1.+1.4*smoothstep(3.,9.4,lz)*spd;                          // the bow piles the water up
  // bow wave: two arms spreading from the stem at the Kelvin angle (about 19.5 degrees), fading astern
  float a=9.4-lz;
  if(a>0.){ float arm=w*step(-8.,lz)+a*.354, band=.5+a*.035;
    f+=exp(-pow((ax-arm)/band,2.))*spd*exp(-a/(7.+12.*spd))*n*n*1.3;
    f+=exp(-pow((ax-arm*.62)/(band*1.5),2.))*spd*exp(-a/10.)*.35*n; }
  // churned water close under the stern (the long trail is a separate ribbon on the sea)
  float b=-8.-lz; if(b>0.) f+=step(ax,1.6+b*.12)*exp(-b/(6.+10.*spd))*spd*(.4+.8*n);
  return f;
}
void main(){ vec3 v=normalize(camPos-vPos); float dist=length(camPos-vPos);
  vec2 q=vPos.xz; float t=time; vec2 r=vec2(0);
  r+=vec2(.6,.8)*cos(dot(q,vec2(.6,.8))*2.1-t*3.1);
  r+=vec2(-.7,.7)*cos(dot(q,vec2(-.7,.7))*3.3-t*3.9)*.7;
  r+=vec2(.95,-.3)*cos(dot(q,vec2(.95,-.3))*5.2-t*4.7)*.5;
  r+=vec2(noise(q*.9+t*.3)-.5,noise(q*.9-t*.25+7.)-.5)*1.6;
  vec3 n=normalize(vNrm+vec3(r.x,0.,r.y)*.07*rough*exp(-dist*.006));
  float ndv=max(dot(n,v),0.); float fres=.02+.98*pow(1.-ndv,5.);
  vec3 rd=reflect(-v,n); rd.y=abs(rd.y);
  vec3 sky=skyCol(rd);
  vec3 deep=vec3(.015,.11,.17)*look.y, shal=vec3(.05,.32,.36)*look.y;
  float sss=pow(max(dot(-v,sunDir)*.5+.5,0.),4.)*clamp(vCrest*1.4+.25,0.,1.);
  vec3 body=mix(deep,shal,clamp(vCrest*.9+.25,0.,1.)*.55+sss*.6);
  float sp=max(dot(rd,sunDir),0.);
  vec3 col=mix(body,sky,fres)+disc*.333*(pow(sp,900.)*9.+pow(sp,90.)*(.35+.6*look.w));
  float fm=smoothstep(.1,.28,vCrest*rough+(fbm(q*.18+t*.04)-.5)*.35);
  fm*=fbm(q*1.3-t*.15)*1.4; col=mix(col,foamC*1.03,clamp(fm,0.,1.)*.55);
  float inside=0., hf=0.; for(int i=0;i<4;i++) hf+=hullFoam(ships[i],shipK[i],q,t,inside);
  if(inside>.5) discard; // never draw the sea inside a hull
  col=mix(col,foamC*(.75+.35*max(dot(n,sunDir),0.)),clamp(hf,0.,1.)*.85);
  vec3 fd=normalize(vPos-camPos); fd.y=max(fd.y,0.);
  float fg=1.-exp(-pow(max(dist-focus,0.)*.0011*look.x,1.6));   // haze begins past what the camera is looking at
  gl_FragColor=vec4(mix(col,skyCol(fd),fg),1.); }`;
}
