// Sky and sea shaders. The sea vertex shader runs the same Gerstner waves as src/sim/waves.ts,
// so ships float on exactly the swell that is drawn.
import { SKY_GLSL, SKY_DOME_GLSL } from './sky';
import { LACE_GLSL, HULL_GLSL, FROTH_V_GLSL, frothGLSL } from './hullWater';
export function registerShaders(B: any): void {
// the water's own colour in the troughs and in the crests
const WATER = (baked: boolean) => baked ? 'vec3 deep=deepC.rgb*1.05, shal=deepC.rgb*vec3(4.,3.,2.1)*(.35+.65*deepC.w);' : 'vec3 deep=vec3(.014,.1,.15)*look.y, shal=vec3(.05,.32,.36)*look.y;';
// baked: the battle draws with the pictured skies (sky.ts); without it (the raid's sky) the sky is skyCol's plain one
const SKY_FN = (baked: boolean) => `
uniform vec3 sunDir; uniform vec3 zen; uniform vec3 hor; uniform vec3 sunC; uniform vec3 disc; uniform vec3 cloud; uniform vec3 cloudLit; uniform vec3 low; uniform vec3 foamC; uniform vec4 look;
uniform vec4 storm; uniform vec4 stormB; uniform vec4 eye; uniform vec4 nite; uniform vec4 gunP;
// palette.ts: look.x haze, look.y water depth, look.z glow about the sun, look.w the band of light along the horizon under it
// storm.x cloud cover, y darkness, z the lightning's flash, w its bearing (> 9: all round); stormB.xy cloud drift, zw wind
const vec3 FLASH=vec3(.68,.78,1.);
const vec3 GUNC=vec3(1.,.5,.2);
// how much of a flash this direction gets: the whole sky some, toward the bolt most
float flashW(vec3 d){ if(storm.w>9.) return 1.;
  return .15+1.25*pow(max(dot(normalize(d.xz+1e-5),vec2(sin(storm.w),cos(storm.w)))*.5+.5,0.),4.); }
// from high up the drawn sea ends below the true horizon (about 7 km off): down to there the sky stays the haze the sea fades into
float seaEdge(){ return eye.x/5600.; }
vec3 skyCol(vec3 d){ float y=max(d.y,0.);
  vec3 c=mix(hor,zen,pow(y,.42));
  float s=max(dot(d,sunDir),0.);
  c+=sunC*(pow(s,6.)*.32+pow(s,48.)*.55+pow(s,14.)*.25*look.w)*look.z;
  float az=max(dot(normalize(d.xz+1e-5),normalize(sunDir.xz+1e-5)),0.);
  c+=sunC*pow(az,3.)*exp(-y*9.)*.45*look.w;
  if(storm.x>0.){ // the overcast's low masses darken the sky above the horizon band (what the sea reflects), and the flash
    c=mix(c,cloud*1.15,storm.x*.45*smoothstep(.03,.3,y))*(1.-.15*storm.y);
    c+=FLASH*storm.z*flashW(d)*(.08+.16*smoothstep(0.,.2,y)); }
  if(d.y<0.) c=mix(c,low,clamp((-d.y-seaEdge())*6.,0.,1.));
  return c; }
// night: stars, fading toward the horizon's haze (palette.ts nite.x)
float hash3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 stars(vec3 d, float t){ if(nite.x<=0.||d.y<.02) return vec3(0.);
  vec3 p=d*260., i=floor(p), f=fract(p)-.5; float h=hash3(i);
  if(h<.992) return vec3(0.);
  float m=(h-.992)/.008, r=length(f-(vec3(hash3(i+3.1),hash3(i+7.7),hash3(i+1.3))-.5)*.5);
  float b=smoothstep(.32,0.,r)*(.25+1.6*m*m)*(.75+.25*sin(t*(2.+5.*h)+h*40.));
  return mix(vec3(.75,.82,1.),vec3(1.,.9,.75),fract(h*91.))*b*nite.x*smoothstep(.02,.25,d.y); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
// three octaves, for broad shapes whose fine detail nobody sees (the storm's warps, rifts and scud): cheaper
float fbm3(vec2 p){ return .5*noise(p)+.25*noise(p*2.03)+.125*noise(p*4.12)+.0625; }
// the sea's haze (sea shader and far sea alike): it begins past what the camera is looking at (eye.y)
// (thinner as the camera draws back, so that the sea does not dissolve halfway up the picture)
float seaHaze(float dist, float foc){ return (1.-exp(-pow(max(dist-foc,0.)*(1.1/(1000.+.6*foc))*look.x,1.6)))${baked ? '*mix(.74,1.,storm.x)' : ''}; }   // (in fair weather never all of it: the sea still meets the sky in a line)
// the open sea seen in direction d (d.y < 0), as the sea shader draws it but flat and without its foam pattern: for the
// sea beyond the drawn patch (sky shader) and the patch's last stretch (sea shader), so its edge never shows
${baked ? SKY_GLSL : ''}
vec3 farSea(vec3 d){ float ndv=max(-d.y,0.), fres=min(.02+.98*pow(1.-ndv,5.),.6);
  ${WATER(baked)}
  vec3 body=mix(deep,shal,.1375+.15*pow(max(dot(d,sunDir)*.5+.5,0.),4.));
  if(storm.x>0.){ float l=dot(body,vec3(.3,.55,.15)); body=mix(body,vec3(.8,1.05,.92)*l*.8+vec3(.008,.014,.011),storm.x*.9); fres*=1.-.3*storm.x; }
  vec3 c=mix(body,${baked ? 'skyRefl(normalize(vec3(d.x,max(-d.y,.02)+.02,d.z)),6.)' : 'skyCol(vec3(d.x,-d.y,d.z))'},fres);
  return mix(c,foamC*.5,.07*storm.x); }
vec3 farSeaHazed(vec3 d, float dist){ // (from high up, the last of it goes into the haze altogether: the line where it met the sky stood out behind the island)
  float hz=seaHaze(dist,eye.y); ${baked ? 'hz=mix(1.,hz,smoothstep(0.,.0001+.0007*max(eye.x-25.,0.),-d.y));' : ''} return mix(farSea(d),${baked ? 'skyHaze' : 'skyCol'}(vec3(d.x,0.,d.z)),hz); }`;
// The storm's clouds over the sky colour c, after Backhuysen's and van de Velde's gales: heavy rolling masses of slate
// with umber and olive in them, darker underneath, lit at the edges where a rift opens toward the sun; ragged scud
// driving low and fast with the wind; rain curtains hanging to the sea; the horizon lost in grey rain. d: the view
// direction, sd: its dot with the sun. The lightning lights the clouds from inside.
const STORM_CLOUDS = `
vec3 stormClouds(vec3 d, vec3 c, float sd){
  float S=storm.x, y=max(d.y,0.), dk=1.-.15*storm.y, hl=length(d.xz);
  vec2 n2=d.xz/(hl+1e-5), w=stormB.zw, sxz=normalize(sunDir.xz+1e-5);
  vec2 p=d.xz/(y+.1), uv=p*1.2-stormB.xy;
  vec2 u=uv+(vec2(fbm3(uv*.45+1.7),fbm3(uv*.45+9.2))-.5)*.9;
  float m=fbm(u), mu=fbm(u-n2*.11*smoothstep(0.,.6,hl)+sxz*.06);
  vec3 rd=normalize(sunDir+vec3(0.,.12,0.)); float rr=dot(d,rd);
  float rz=smoothstep(.88,.99,rr+(fbm3(u*.6+5.3)-.5)*.25)*S;
  float th=mix(.8,.37,S)+dot(n2,w)*.14*(1.-S)+rz*.3;
  float cov=smoothstep(th,th+.16,m), rf=rz*(1.-smoothstep(th-.15,th+.05,m));
  float sh=clamp(.55+(m-mu)*5.,0.,1.), core=smoothstep(th+.08,th+.4,m);
  float bl=smoothstep(.35,.95,rr), hi=smoothstep(.12,.7,y), tn=noise(u*.7+9.);
  vec3 tint=mix(mix(vec3(1.05,.98,.88),vec3(.95,1.,1.04),smoothstep(.3,.5,tn)),vec3(.99,1.01,.91),smoothstep(.62,.78,tn));
  vec3 cc=cloud*tint*(mix(.55,1.25,sh)*mix(1.,.65,core)*mix(1.,.62,bl*core)*mix(1.,.62,hi)*mix(.88,1.1,noise(u*5.+3.)));
  float edge=smoothstep(th-.02,th+.05,m)*(1.-smoothstep(th+.05,th+.22,m));
  float lit=(1.-core)*(.2*sh*sd*sd+1.2*edge*bl*S+.35*sh*(1.-bl)*(1.-hi));
  cc=mix(cc,cloudLit,clamp(lit,0.,1.)*.85)*dk;
  vec3 o=mix(c*(1.+.12*S)*mix(1.05,.82,hi)+sunC*.6*rf*dk,cc,cov);
  vec2 ps=p*1.3-stormB.xy*3.6, sw=vec2(dot(ps,w),dot(ps,vec2(-w.y,w.x)));
  float sc=smoothstep(.55,.75,fbm3(vec2(sw.x*.95,sw.y*1.05)+(u-uv)*.8+17.))*smoothstep(0.,.04,y)*(1.-smoothstep(.12,.35,y))*S;
  o=mix(o,cloud*vec3(.8,.78,.74)*dk,sc*.7);
  vec2 pr=vec2(n2.y,-n2.x), a=n2+pr*y*dot(pr,w)*1.4;
  float rc=smoothstep(.42,.72,noise(n2*2.6+stormB.xy*.25+3.));
  float st=noise(a*70.+vec2(0.,y*3.))*.5+noise(a*190.)*.5;
  float band=smoothstep(0.,.012,y)*(1.-smoothstep(.06,.2,y));
  o=mix(o,o*.6+cloud*.12*dk,rc*band*(.4+.6*st)*.7*S);
  o=mix(o,c,exp(-y*24.)*.85);
  return o+FLASH*storm.z*flashW(d)*(.08+.5*cov*(1.-.6*core)+.25*sc); }`;
B.Effect.ShadersStore.skyVertexShader = `precision highp float;
attribute vec3 position; uniform mat4 worldViewProjection; varying vec3 vDir;
// (drawn at the far plane, whatever the order: land can stand beyond the dome's 2.5 km)
void main(){ vDir=position; gl_Position=worldViewProjection*vec4(position,1.); gl_Position.z=gl_Position.w*.99999; }`;
for (const baked of [false, true]) B.Effect.ShadersStore[baked ? 'skyBFragmentShader' : 'skyFragmentShader'] = `precision highp float; varying vec3 vDir; uniform float time; uniform float outK;` + SKY_FN(baked) + (baked ? SKY_DOME_GLSL : '') + STORM_CLOUDS + `
void main(){ vec3 d=normalize(vDir); float s=max(dot(d,sunDir),0.);
${baked ? `  vec3 c=vec3(0.); if(storm.x<1.) c=fairDome(d,time); if(storm.x>0.) c=mix(c,skyCol(d),storm.x);` : `  vec3 c=skyCol(d);
  c+=disc*smoothstep(.9993,.9997,s);
  if(nite.x>0.) c+=stars(d,time)*(1.-storm.x)*(1.-smoothstep(.97,.999,s));
  if(d.y>.01&&storm.x<.999){ vec2 uv=d.xz/(d.y+.12)*1.4+vec2(time*.006,time*.002);
    float cl=smoothstep(.48,.78,fbm(uv)); float lit=pow(s,3.);
    vec3 cc=mix(cloud,cloudLit,lit)*mix(.82,1.08,fbm(uv*2.+3.));
    c=mix(c,cc,cl*smoothstep(.01,.22,d.y)*.85*(1.-storm.x)); }`}
  if(storm.x>0.&&d.y>-.05) c=stormClouds(d,c,s);
  if(d.y<0.&&eye.z>0.){ // the open sea beyond the drawn patch (light.ts eye: none for the reflection probe)
    float fdist=max(eye.x,.5)/max(-d.y,1e-5), k=smoothstep(eye.z*.55,eye.z*.85,fdist);
    if(k>0.) c=mix(c,farSeaHazed(d,fdist)+FLASH*storm.z*flashW(d)*.04,k); }
  gl_FragColor=vec4(c*outK,1.); }`;
B.Effect.ShadersStore.skyBVertexShader = B.Effect.ShadersStore.skyVertexShader;
B.Effect.ShadersStore.seaVertexShader = `precision highp float;
attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection; uniform float time; uniform vec4 waves[5]; uniform sampler2D shoreT; uniform vec4 shoreR; uniform vec4 shoreM;
varying vec3 vPos; varying vec3 vNrm; varying float vCrest; varying vec2 vLoc; varying vec3 vSh;
void main(){ vLoc=position.xz; vec3 p=(world*vec4(position,1.)).xyz;
  // how much of the swell stands here (land/shelter.ts): on the raid's map, which may lie turned on this sea
  vec2 so=p.xz-shoreM.zw; vSh=texture2D(shoreT,clamp((vec2(so.x*shoreM.x-so.y*shoreM.y,so.x*shoreM.y+so.y*shoreM.x)-shoreR.xy)/shoreR.zw,0.,1.)).rgb;
  vec3 g=p, T=vec3(1,0,0), Bn=vec3(0,0,1); float cr=0.;
  for(int i=0;i<5;i++){ vec4 w=waves[i]; w.z*=vSh.r; float k=6.28318/w.w, c=sqrt(9.8/k); vec2 d=w.xy;
    float f=k*(dot(d,p.xz)-c*time), a=w.z/k, sf=sin(f), cf=cos(f);
    g+=vec3(d.x*a*cf, a*sf, d.y*a*cf);
    T+=vec3(-d.x*d.x*w.z*sf, d.x*w.z*cf, -d.x*d.y*w.z*sf);
    Bn+=vec3(-d.x*d.y*w.z*sf, d.y*w.z*cf, -d.y*d.y*w.z*sf);
    cr+=w.z*sf; }
  vNrm=normalize(cross(Bn,T)); vPos=g; vCrest=cr; gl_Position=viewProjection*vec4(g,1.); }`;
B.Effect.ShadersStore.seaFragmentShader = `precision highp float;
varying vec3 vPos; varying vec3 vNrm; varying float vCrest; varying vec2 vLoc; varying vec3 vSh; uniform vec3 camPos; uniform float time; uniform float rough; uniform float focus;
uniform vec4 ships[4]; uniform vec4 shipK[4];
uniform vec4 rainK;
float rainHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
// rain on the sea (rain.ts sets rainK: x how hard it rains 0..1, y a clock): rings spreading from drops close to the
// camera, as a slope to add to the normal (xy), and the white of the freshest splashes (z)
vec3 rainRings(vec2 q, float dist){
  vec3 o=vec3(0.); float amt=rainK.x; if(amt<.01||dist>45.) return o; int nl=dist<22.?2:1;   // rings only near the eye: the fine layer only very close
  for(int l=0;l<2;l++){ if(l>=nl) break; float sc=l==0?1.7:2.9; vec2 p=q*sc+float(l)*31.7, id=floor(p), f=fract(p);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)), c=id+g; float h=rainHash(c), h2=rainHash(c+17.3);
      if(h2>amt*.85+.1) continue;
      float ph=rainK.y*(.8+.6*h)+h*7., cyc=floor(ph), age=fract(ph);
      vec2 d=f-g-(.15+.7*vec2(rainHash(c+cyc*.37),rainHash(c+cyc*.71+5.))); float r=length(d), x=(r-age*.6)*26.;
      float env=(1.-age)*(1.-age)*exp(-x*x*.09);
      o.xy+=d/max(r,.001)*sin(x)*env*sc;
      o.z+=(1.-smoothstep(0.,.15,age))*(1.-smoothstep(.02,.09,r)); } }
  float fade=amt*(1.-smoothstep(12.,45.,dist));
  return vec3(o.xy*.07*fade,min(o.z,1.)*fade);
}

` + SKY_FN(true) + `
// ships[i], shipK[i]: a hull for hullFoam (hullWater.ts), far away when unused
` + LACE_GLSL + HULL_GLSL + `
void main(){ vec3 v=normalize(camPos-vPos); float dist=length(camPos-vPos);
  vec2 q=vPos.xz; vec2 mq=q; float t=time; vec2 gx=dFdx(mq), gy=dFdy(mq); float inside=0., hd=0., hf=0.; vec3 lc=vec3(0.);
  if(hullNear(ships[0],shipK[0],q)||hullNear(ships[1],shipK[1],q)||hullNear(ships[2],shipK[2],q)||hullNear(ships[3],shipK[3],q)){
    lc=laceAt(mq,t,gx,gy); for(int i=0;i<4;i++) hd+=hullFoam(ships[i],shipK[i],q,lc.z,inside);
    if(inside>.5) discard; // never draw the sea inside a hull
    hf=laceFoam(lc,hd,dist); } vec2 r=vec2(0);
  r+=vec2(.6,.8)*cos(dot(mq,vec2(.6,.8))*2.1-t*3.1);
  r+=vec2(-.7,.7)*cos(dot(mq,vec2(-.7,.7))*3.3-t*3.9)*.7;
  r+=vec2(.95,-.3)*cos(dot(mq,vec2(.95,-.3))*5.2-t*4.7)*.5;
  r+=vec2(noise(mq*.9+t*.3)-.5,noise(mq*.9-t*.25+7.)-.5)*1.6; /*turn*/
  // (the swell runs in sets: higher here, lower there, so that far off it is not one long corduroy)
  float sets=.55+.8*noise(mq*.021+vec2(t*.02,-t*.013)); vec3 n=normalize(vec3(vNrm.x*sets,vNrm.y,vNrm.z*sets)+vec3(r.x,0.,r.y)*.07*rough*(.25+.75*vSh.g)*exp(-dist*.006));vec3 rr=rainRings(q,dist); n=normalize(n+vec3(rr.x,0.,rr.y));
  float ndv=max(dot(n,v),0.); float fres=.02+.98*pow(1.-ndv,5.);
  vec3 rd=reflect(-v,n); rd.y=abs(rd.y);
  vec3 sky=skyRefl(normalize(vec3(rd.x,max(rd.y,.02)+.02,rd.z)),4.6+2.*clamp(dist/500.,0.,1.));
  ${WATER(true)}
  float sss=pow(max(dot(-v,sunDir)*.5+.5,0.),4.)*clamp(vCrest*1.4+.25,0.,1.);
  vec3 body=mix(deep,shal,clamp(vCrest*.9+.25,0.,1.)*.55+sss*.6);
  body=mix(body,deepC.rgb*vec3(2.2,1.9,1.45),vSh.b*.7);   // the cove's own water
  if(storm.x>0.){ float l=dot(body,vec3(.3,.55,.15)); body=mix(body,vec3(.8,1.05,.92)*l*.8+vec3(.008,.014,.011),storm.x*.9); fres*=1.-.3*storm.x; } // a dark grey-green under the overcast
  // (on the cove's flat water the sun would lie as one white sheet: there it is broken up into sparkle by the small airs that cross it)
  float airs=smoothstep(.38,.8,noise(mq*vec2(.05,.13)+vec2(t*.05,t*.02)))*(.25+.75*smoothstep(.45,.75,noise(mq*.9+vec2(t*.5,-t*.35))));
  vec3 col=mix(body,sky,fres)+glitter(n,v,sunDir,dist)*mix(1.,.04+.42*airs,vSh.b);
  // whitecaps: on the steepest crests only, here and there where a gust has caught them, whatever the height of the sea; and of the
  // same torn lace as the froth about a hull, not white patches
  float ws=max((rough-.7)/.3,.3), up=vCrest/ws, gust=smoothstep(.42,.72,noise(mq*.013+vec2(t*.012,0.)));
  float cov=smoothstep(.13,.3,up+(noise(mq*.06+t*.05)-.5)*.14)*(.18+.82*gust)*clamp(ws*.75,.25,1.)*vSh.r;
  float fm=smoothstep(.1,.28,vCrest*rough+(fbm(q*.18+t*.04)-.5)*.35);
  if(storm.x<=0.){ fm=0.; if(cov>.01){ vec3 wl=hd>0.?lc:laceAt(mq,t,gx,gy); fm=laceFoam(wl,cov*.8,dist); col=mix(col,foamC*vec3(.3,.6,.62),cov*.3); col=mix(col,foamC*frothTone(wl),fm*.8); } }
  else { // a gale: the breaking crests' foam is torn downwind into streaks, under the overcast's grey light (not white
    // blotches); spindrift lies in long streaks along the wind between them
    vec2 w=stormB.zw, wq=vec2(dot(q,w),dot(q,vec2(-w.y,w.x)));
    vec2 sq=vec2(wq.x-t*1.2,wq.y);
    float br=fbm(vec2(wq.x*.28-t*.3,wq.y*1.9));
    fm*=mix(fbm(q*1.3-t*.15)*1.4,smoothstep(.3,.75,br)*1.25,storm.x);
    float sk=smoothstep(.62,.9,noise(sq*vec2(.03,.5))*.6+noise(sq*vec2(.12,1.7)+5.)*.4)*smoothstep(.4,.7,noise(q*.05+t*.02));
    vec3 fc=mix(foamC,vec3(dot(foamC,vec3(.3,.5,.2)))*vec3(.96,1.,.99),.5*storm.x)*(1.-.38*storm.x)*(1.-.2*storm.y)*(.8+.3*max(dot(n,vec3(0.,1.,0.)),0.));
    col=mix(col,fc,clamp(fm,0.,1.)*mix(.55,.7,storm.x));
    col=mix(col,fc*.9,sk*.45*storm.x*exp(-dist*.003)); }
  if(hd>0.){ // the froth about a hull, and the milky green of the air driven under it
    col=mix(col,foamC*vec3(.34,.62,.64),min(hd,1.)*.55);
    col=mix(col,foamC*(.7+.36*max(dot(n,sunDir),0.))*frothTone(lc)*(1.-.38*storm.x),hf*.95); }
  col=mix(col,vec3(dot(col,vec3(.3,.45,.25)))*1.08+.015,rainK.x*.35); col=mix(col,foamC*.8,rr.z*.45);vec3 fd=normalize(vPos-camPos); fd.y=max(fd.y,0.);
  col+=FLASH*storm.z*flashW(fd)*(.04+.4*clamp(fm+hf,0.,1.));   // the flash on the water and its foam
  if(gunP.w>0.){ vec3 gv=gunP.xyz-vPos; float gd=dot(gv,gv);   // night: a gun's flash lights the sea around her
    col+=GUNC*gunP.w*(.25+.75*max(dot(n,normalize(gv)),0.))*(.35+1.2*clamp(fm+hf,0.,1.)+fres*1.5)/(1.+gd*.004); }
  // the patch's last stretch fades into the flat open sea the sky draws beyond it (no edge from a high camera)
  float ef=smoothstep(.82,.98,max(abs(vLoc.x),abs(vLoc.y))/1300.);
  if(ef>0.&&eye.z>0.){ vec3 dd=normalize(vPos-camPos); dd.y=min(dd.y,-1e-4); col=mix(col,farSea(dd),ef); }
  float fg=seaHaze(dist,focus);   // haze begins past what the camera is looking at
  if(fg>.002) col=mix(col,skyHaze(fd),fg);
  gl_FragColor=vec4(col,1.); }`;
// the same sea on the raid's map (land/view.ts, WebGL): the battle's waves, each with the phase it has there (wph), drawn as bright as the raid's picture wants (outK), on a smaller patch
{ const V = B.Effect.ShadersStore.seaVertexShader, F = B.Effect.ShadersStore.seaFragmentShader, swap = (s, a, b) => { if (!s.includes(a)) throw new Error('seaL: ' + a); return s.replace(a, b); };
  B.Effect.ShadersStore.seaLVertexShader = swap(V, 'uniform vec4 waves[5];', 'uniform vec4 waves[5]; uniform float wph[5];').replace('-c*time), a', '-c*time)+wph[i], a');
  // (mapR: how this map lies on the battle's sea, so that its ripples and whitecaps are the same ones in the same places)
  B.Effect.ShadersStore.seaLFragmentShader = swap(swap(swap(swap(F, 'vec2 mq=q;', 'vec2 mq=vec2(q.x*mapR.x+q.y*mapR.y+mapR.z,q.y*mapR.x-q.x*mapR.y+mapR.w);'), '/*turn*/', 'r=vec2(r.x*mapR.x-r.y*mapR.y,r.x*mapR.y+r.y*mapR.x);'), 'uniform float focus;', 'uniform float focus; uniform float outK; uniform vec4 mapR;'), 'gl_FragColor=vec4(col,1.);', 'gl_FragColor=vec4(col*outK,1.);'); }
B.Effect.ShadersStore.frothVertexShader = FROTH_V_GLSL;
B.Effect.ShadersStore.frothFragmentShader = frothGLSL(SKY_FN(true));
}
