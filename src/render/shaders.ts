// Sky and sea shaders. The sea vertex shader runs the same Gerstner waves as src/sim/waves.ts,
// so ships float on exactly the swell that is drawn.
export function registerShaders(B: any): void {
const SKY_FN = `
uniform vec3 sunDir;
vec3 skyCol(vec3 d){ float y=max(d.y,0.);
  vec3 zen=vec3(.13,.32,.58), hor=vec3(.93,.82,.66);
  vec3 c=mix(hor,zen,pow(y,.42));
  float s=max(dot(d,sunDir),0.);
  c+=vec3(1.,.72,.42)*(pow(s,6.)*.32+pow(s,48.)*.55);
  if(d.y<0.) c=mix(c,vec3(.32,.42,.48),clamp(-d.y*6.,0.,1.));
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
  float s=max(dot(d,sunDir),0.); c+=vec3(3.,2.4,1.6)*smoothstep(.9993,.9997,s);
  if(d.y>.01){ vec2 uv=d.xz/(d.y+.12)*1.4+vec2(time*.006,time*.002);
    float cl=smoothstep(.48,.78,fbm(uv)); float lit=pow(s,3.);
    vec3 cc=mix(vec3(.96,.9,.82),vec3(1.,.86,.66),lit)*mix(.82,1.08,fbm(uv*2.+3.));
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
varying vec3 vPos; varying vec3 vNrm; varying float vCrest; uniform vec3 camPos; uniform float time; uniform float rough;` + SKY_FN + `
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
  vec3 deep=vec3(.015,.11,.17), shal=vec3(.05,.32,.36);
  float sss=pow(max(dot(-v,sunDir)*.5+.5,0.),4.)*clamp(vCrest*1.4+.25,0.,1.);
  vec3 body=mix(deep,shal,clamp(vCrest*.9+.25,0.,1.)*.55+sss*.6);
  float sp=max(dot(rd,sunDir),0.);
  vec3 col=mix(body,sky,fres)+vec3(1.,.8,.55)*(pow(sp,900.)*9.+pow(sp,90.)*.35);
  float fm=smoothstep(.1,.28,vCrest*rough+(fbm(q*.18+t*.04)-.5)*.35);
  fm*=fbm(q*1.3-t*.15)*1.4; col=mix(col,vec3(.9,.93,.92),clamp(fm,0.,1.)*.55);
  vec3 fd=normalize(vPos-camPos); fd.y=max(fd.y,0.);
  float fg=1.-exp(-pow(dist*.0011,1.6));
  gl_FragColor=vec4(mix(col,skyCol(fd),fg),1.); }`;
}
