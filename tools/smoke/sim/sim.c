/* Offline smoke simulator for the gun smoke sheets. One thread.
   MAC velocity grid (n) + density on a grid R times finer; BFECC advection of both; red-black SOR projection with an
   inflation term (hot gas swelling); vorticity confinement; wavelet-turbulence style detail on the fine grid driven by the
   local vorticity. The grid follows the cloud and grows with it, so the smoke always uses the whole resolution.
   usage: sim key=value ...   (see P() below); dumps  out/NNN.raw (uint8 density, cube-root coded) and out/log.txt */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <immintrin.h>
#define F float
static int ac; static char**av;
static double P(const char*k,double d){size_t l=strlen(k);for(int i=1;i<ac;i++)if(!strncmp(av[i],k,l)&&av[i][l]=='=')return atof(av[i]+l+1);return d;}
static const char*S(const char*k,const char*d){size_t l=strlen(k);for(int i=1;i<ac;i++)if(!strncmp(av[i],k,l)&&av[i][l]=='=')return av[i]+l+1;return d;}
static int nx,ny,nz,R,fx,fy,fz; static size_t nv,nf;
static F *u[3],*ut[3],*u2,*pr,*rhs,*cd,*cdt,*V4,*W4,*d,*d1,*d2,*D3; static unsigned char*act;
static F ox,oy,oz,h; /* world origin, coarse cell size */
static F *noi; 
#define I(i,j,k) ((size_t)(k)*ny*nx+(size_t)(j)*nx+(i))
#define J(i,j,k) ((size_t)(k)*fy*fx+(size_t)(j)*fx+(i))
static void*al(size_t n){void*p=aligned_alloc(64,(n+127)&~(size_t)63);memset(p,0,n);return p;}
static inline F cl(F x,F a,F b){return x<a?a:x>b?b:x;}
static inline __m128 s4(const F*a,F x,F y,F z){ /* trilinear of vec4 on the coarse grid */
  x=cl(x,0,nx-1.001f);y=cl(y,0,ny-1.001f);z=cl(z,0,nz-1.001f);int i=x,j=y,k=z;
  __m128 fx_=_mm_set1_ps(x-i),fy_=_mm_set1_ps(y-j),fz_=_mm_set1_ps(z-k);const F*q=a+4*I(i,j,k);size_t Y=4*nx,Z=4*(size_t)nx*ny;
  #define L(a,b,t) _mm_add_ps(a,_mm_mul_ps(_mm_sub_ps(b,a),t))
  #define M(o) L(_mm_load_ps(q+(o)),_mm_load_ps(q+(o)+4),fx_)
  __m128 a0=L(M(0),M(Y),fy_),a1=L(M(Z),M(Z+Y),fy_);return L(a0,a1,fz_);}
static inline __m128 n4(F x,F y,F z){ /* tiled noise */
  F X=floorf(x),Y=floorf(y),Z=floorf(z);int i=(int)X&63,j=(int)Y&63,k=(int)Z&63,i1=(i+1)&63,j1=(j+1)&63,k1=(k+1)&63;
  __m128 a=_mm_set1_ps(x-X),b=_mm_set1_ps(y-Y),c=_mm_set1_ps(z-Z);
  #define N(i,j,k) _mm_load_ps(noi+4*(((k)*64+(j))*64+(i)))
  return L(L(L(N(i,j,k),N(i1,j,k),a),L(N(i,j1,k),N(i1,j1,k),a),b),L(L(N(i,j,k1),N(i1,j,k1),a),L(N(i,j1,k1),N(i1,j1,k1),a),b),c);}
static inline F s1(const F*a,int X,int Y,int Z,F x,F y,F z){
  x=cl(x,0,X-1.001f);y=cl(y,0,Y-1.001f);z=cl(z,0,Z-1.001f);int i=x,j=y,k=z;F a_=x-i,b=y-j,c=z-k;const F*q=a+((size_t)k*Y+j)*X+i;size_t Q=(size_t)X*Y;
  F p0=q[0]+(q[1]-q[0])*a_,p1=q[X]+(q[X+1]-q[X])*a_,p2=q[Q]+(q[Q+1]-q[Q])*a_,p3=q[Q+X]+(q[Q+X+1]-q[Q+X])*a_;
  p0+=(p1-p0)*b;p2+=(p3-p2)*b;return p0+(p2-p0)*c;}
static inline F s1c(const F*a,const F*lim,int X,int Y,int Z,F x,F y,F z){ /* sample a, clamped to lim's 8 neighbours */
  x=cl(x,0,X-1.001f);y=cl(y,0,Y-1.001f);z=cl(z,0,Z-1.001f);int i=x,j=y,k=z;F a_=x-i,b=y-j,c=z-k;size_t o=((size_t)k*Y+j)*X+i,Q=(size_t)X*Y;const F*q=a+o,*l=lim+o;
  F p0=q[0]+(q[1]-q[0])*a_,p1=q[X]+(q[X+1]-q[X])*a_,p2=q[Q]+(q[Q+1]-q[Q])*a_,p3=q[Q+X]+(q[Q+X+1]-q[Q+X])*a_;
  p0+=(p1-p0)*b;p2+=(p3-p2)*b;p0+=(p2-p0)*c;
  __m128 A=_mm_unpacklo_ps(_mm_loadl_pi(_mm_setzero_ps(),(__m64*)l),_mm_loadl_pi(_mm_setzero_ps(),(__m64*)(l+X))),B=_mm_unpacklo_ps(_mm_loadl_pi(_mm_setzero_ps(),(__m64*)(l+Q)),_mm_loadl_pi(_mm_setzero_ps(),(__m64*)(l+Q+X)));
  __m128 mn=_mm_min_ps(A,B),mx=_mm_max_ps(A,B);mn=_mm_min_ps(mn,_mm_movehl_ps(mn,mn));mn=_mm_min_ss(mn,_mm_shuffle_ps(mn,mn,1));mx=_mm_max_ps(mx,_mm_movehl_ps(mx,mx));mx=_mm_max_ss(mx,_mm_shuffle_ps(mx,mx,1));
  return cl(p0,_mm_cvtss_f32(mn),_mm_cvtss_f32(mx));}
/* cell-centred velocity (xyz) and vorticity magnitude (w) */
static void centre(void){
  #pragma GCC ivdep
  for(int k=0;k<nz;k++)for(int j=0;j<ny;j++)for(int i=0;i<nx;i++){size_t o=I(i,j,k);F*v=V4+4*o;
    v[0]=.5f*(u[0][o]+u[0][i<nx-1?o+1:o]);v[1]=.5f*(u[1][o]+u[1][j<ny-1?o+nx:o]);v[2]=.5f*(u[2][o]+u[2][k<nz-1?o+(size_t)nx*ny:o]);v[3]=0;}
  size_t X=4,Y=4*nx,Z=4*(size_t)nx*ny;
  for(int k=1;k<nz-1;k++)for(int j=1;j<ny-1;j++)for(int i=1;i<nx-1;i++){size_t o=4*I(i,j,k);F*v=V4+o,*w=W4+o;F q=.5f/h;
    w[0]=q*(v[Y+2]-v[2-(long)Y]-v[Z+1]+v[1-(long)Z]);w[1]=q*(v[Z]-v[-(long)Z]-v[X+2]+v[2-(long)X]);w[2]=q*(v[X+1]-v[1-(long)X]-v[Y]+v[-(long)Y]);
    w[3]=v[3]=sqrtf(w[0]*w[0]+w[1]*w[1]+w[2]*w[2]);}
}
static void confine(F eps,F dt){size_t X=4,Y=4*nx,Z=4*(size_t)nx*ny;
  for(int k=2;k<nz-2;k++)for(int j=2;j<ny-2;j++)for(int i=2;i<nx-2;i++){size_t c=I(i,j,k),o=4*c;F*w=W4+o+3;
    F gx=w[X]-w[-(long)X],gy=w[Y]-w[-(long)Y],gz=w[Z]-w[-(long)Z],l=eps*dt*h/sqrtf(gx*gx+gy*gy+gz*gz+1e-8f)*.5f;gx*=l;gy*=l;gz*=l;w=W4+o;
    F a=gy*w[2]-gz*w[1],b=gz*w[0]-gx*w[2],e=gx*w[1]-gy*w[0];
    u[0][c]+=a;u[0][c+1]+=a;u[1][c]+=b;u[1][c+nx]+=b;u[2][c]+=e;u[2][c+(size_t)nx*ny]+=e;}}
static void advvel(F dt){F q=dt/h;
  for(int c=0;c<3;c++){F a=c==0?-.5f:0,b=c==1?-.5f:0,e=c==2?-.5f:0;F*s=u[c],*t=ut[c];
    for(int pass=0;pass<3;pass++){F sg=pass==1?1:-1;F*in=pass==0?s:pass==1?t:u2,*out=pass==1?u2:t;
      for(int k=0;k<nz;k++)for(int j=0;j<ny;j++)for(int i=0;i<nx;i++){size_t o=I(i,j,k);
        F m[4]__attribute__((aligned(16)));_mm_store_ps(m,s4(V4,i+a,j+b,k+e));_mm_store_ps(m,s4(V4,i+a+.5f*sg*q*m[0],j+b+.5f*sg*q*m[1],k+e+.5f*sg*q*m[2]));
        F x=i+sg*q*m[0],y=j+sg*q*m[1],z=k+sg*q*m[2];
        out[o]=pass==2?s1c(in,s,nx,ny,nz,x,y,z):s1(in,nx,ny,nz,x,y,z);}
      if(pass==1)for(size_t o=0;o<nv;o++)u2[o]=1.5f*s[o]-.5f*u2[o];}
  }
  for(int c=0;c<3;c++){F*t=u[c];u[c]=ut[c];ut[c]=t;}}
static int floorOn;static F floorY;
static void project(int it){size_t X=nx,Q=(size_t)nx*ny;
  int jf=1; if(floorOn){jf=(int)ceilf((floorY-oy)/h);if(jf<1)jf=1;for(int k=0;k<nz;k++)for(int j=0;j<=jf;j++)for(int i=0;i<nx;i++){size_t o=I(i,j,k);u[1][o]=0;if(j<jf)u[0][o]=u[2][o]=0;}}
  F om=1.85f;
  for(int k=1;k<nz-1;k++)for(int j=jf;j<ny-1;j++)for(int i=1;i<nx-1;i++){size_t o=I(i,j,k);rhs[o]=h*(u[0][o+1]-u[0][o]+u[1][o+X]-u[1][o]+u[2][o+Q]-u[2][o]-h*cdt[o]);}
  for(int s=0;s<it*2;s++){F w=s<4?1.2f:om;for(int k=1;k<nz-1;k++)for(int j=jf;j<ny-1;j++){size_t b=I(0,j,k);int fl=floorOn&&j==jf;F iv=fl?.2f:1/6.f;F*p=pr+b,*r=rhs+b;
      #pragma GCC ivdep
      for(int i=1+((j+k+s)&1);i<nx-1;i+=2)p[i]+=w*(iv*(p[i-1]+p[i+1]+p[i+(long)X]+(fl?0:p[i-(long)X])+p[i+(long)Q]+p[i-(long)Q]-r[i])-p[i]);}}
  F ih=1/h;for(int k=1;k<nz;k++)for(int j=jf;j<ny;j++)for(int i=1;i<nx;i++){size_t o=I(i,j,k);u[0][o]-=ih*(pr[o]-pr[o-1]);if(!(floorOn&&j==jf))u[1][o]-=ih*(pr[o]-pr[o-X]);u[2][o]-=ih*(pr[o]-pr[o-Q]);}
}
#define B 8
static int bx,by,bz;
static void active(void){static unsigned char*t;if(!t)t=al(bx*by*bz);memset(t,0,bx*by*bz);
  for(int k=0;k<fz;k++)for(int j=0;j<fy;j++){F*q=d+J(0,j,k);unsigned char*r=t+((k/B)*by+j/B)*bx;for(int i=0;i<fx;i++)if(q[i]>.002f)r[i/B]=1;}
  memset(act,0,bx*by*bz);
  for(int k=0;k<bz;k++)for(int j=0;j<by;j++)for(int i=0;i<bx;i++)if(t[(k*by+j)*bx+i])for(int c=-1;c<2;c++)for(int b=-1;b<2;b++)for(int a=-1;a<2;a++){int x=i+a,y=j+b,z=k+c;if(x>=0&&y>=0&&z>=0&&x<bx&&y<by&&z<bz)act[(z*by+y)*bx+x]=1;}}
#define EACH for(int K=0;K<bz;K++)for(int Jb=0;Jb<by;Jb++)for(int Ib=0;Ib<bx;Ib++)if(act[(K*by+Jb)*bx+Ib])for(int k=K*B;k<K*B+B;k++)for(int j=Jb*B;j<Jb*B+B;j++)for(int i=Ib*B;i<Ib*B+B;i++)
static void advden(F dt,F turb,F t){F q=dt*R/h,iR=1.f/R;F hf=h/R;
  /* the noise lives in world space at two scales that follow the grid in octaves */
  F base=exp2f(floorf(log2f(hf*1.5f)));F fr=log2f(hf*1.5f)-floorf(log2f(hf*1.5f));
  F s0=1/(4*base),s1_=1/(2*base),s2_=1/base;F a0=1,a1=.63f,a2=.4f*(1-fr);a0*=.6f+.4f*fr;__m128 A0=_mm_set1_ps(a0),A1=_mm_set1_ps(a1),A2=_mm_set1_ps(a2);
  F tq=turb*h*q*iR*2;F dr=t*1.3f;
  EACH{size_t o=J(i,j,k);F X=(i+.5f)*iR-.5f,Y=(j+.5f)*iR-.5f,Z=(k+.5f)*iR-.5f;__m128 v=s4(V4,X,Y,Z);F e=_mm_cvtss_f32(_mm_shuffle_ps(v,v,255));
    F m[4]__attribute__((aligned(16)));
    if(e*tq>.02f){F wx=ox+(i+.5f)*hf,wy=oy+(j+.5f)*hf,wz=oz+(k+.5f)*hf;
      __m128 n=_mm_mul_ps(A0,n4(wx*s0+dr,wy*s0,wz*s0-dr));n=_mm_add_ps(n,_mm_mul_ps(A1,n4(wx*s1_-dr,wy*s1_+dr+17,wz*s1_)));if(a2>.05f)n=_mm_add_ps(n,_mm_mul_ps(A2,n4(wx*s2_+31,wy*s2_-dr,wz*s2_+dr)));
      v=_mm_add_ps(_mm_mul_ps(v,_mm_set1_ps(q)),_mm_mul_ps(n,_mm_set1_ps(e*tq)));}
    else v=_mm_mul_ps(v,_mm_set1_ps(q));
    _mm_store_ps(m,v);D3[3*o]=cl(m[0],-7,7);D3[3*o+1]=cl(m[1],-7,7);D3[3*o+2]=cl(m[2],-7,7);}
  memset(d1,0,nf*4);memset(d2,0,nf*4);
  EACH{size_t o=J(i,j,k);F*m=D3+3*o;d1[o]=s1(d,fx,fy,fz,i-m[0],j-m[1],k-m[2]);}
  EACH{size_t o=J(i,j,k);F*m=D3+3*o;d2[o]=1.5f*d[o]-.5f*s1(d1,fx,fy,fz,i+m[0],j+m[1],k+m[2]);}
  memset(d1,0,nf*4);
  EACH{size_t o=J(i,j,k);F*m=D3+3*o;d1[o]=s1c(d2,d,fx,fy,fz,i-m[0],j-m[1],k-m[2]);}
  F*T=d;d=d1;d1=T;}
static void coarse(void){memset(cd,0,nv*4);F w=1.f/(R*R*R);for(int k=0;k<fz;k++)for(int j=0;j<fy;j++){F*q=d+J(0,j,k),*c=cd+I(0,j/R,k/R);for(int i=0;i<fx;i++)c[i/R]+=w*q[i];}}
/* separable Catmull-Rom resample into a grid with origin shifted by (sx,sy,sz) cells and cells g times larger */
static void resamp(F**pa,F**pt,int X,int Y,int Z,F cx,F cy,F cz,F ax,F ay,F az,F g,int clampmm){F*a=*pa,*t=*pt;int n[3]={X,Y,Z};size_t st[3]={1,X,(size_t)X*Y};F s[3]={cx,cy,cz},f[3]={ax,ay,az};
  for(int c=0;c<3;c++){size_t S1=st[c];int a1=(c+1)%3,b1=(c+2)%3;if(st[a1]>st[b1]){int q=a1;a1=b1;b1=q;}
    for(int m=0;m<n[c];m++){F x=(m+f[c])*g+s[c]-f[c];int i=floorf(x);F r=x-i;F w[4]={((-.5f*r+1)*r-.5f)*r,(1.5f*r-2.5f)*r*r+1,((-1.5f*r+2)*r+.5f)*r,(.5f*r-.5f)*r*r};
      int e[4];int out=x<-.5f||x>n[c]-.5f;for(int q=0;q<4;q++)e[q]=cl(i-1+q,0,n[c]-1);
      for(int k=0;k<n[b1];k++)for(int j=0;j<n[a1];j++){size_t o=k*st[b1]+j*st[a1];F p1=a[o+e[1]*S1],p2=a[o+e[2]*S1];F v=w[0]*a[o+e[0]*S1]+w[1]*p1+w[2]*p2+w[3]*a[o+e[3]*S1];
        if(clampmm){F lo=p1<p2?p1:p2,hi=p1<p2?p2:p1;v=out?0:cl(v,lo,hi);}t[o+m*S1]=v;}}
    F*q=a;a=t;t=q;}
  *pa=a;*pt=t;}
static void regrid(F nox,F noy,F noz,F nh){F g=nh/h,sx=(nox-ox)/h,sy=(noy-oy)/h,sz=(noz-oz)/h;
  for(int c=0;c<3;c++)resamp(&u[c],&u2,nx,ny,nz,sx,sy,sz,c==0?0:.5f,c==1?0:.5f,c==2?0:.5f,g,0);
  resamp(&pr,&u2,nx,ny,nz,sx,sy,sz,.5f,.5f,.5f,g,0);for(size_t o=0;o<nv;o++)pr[o]*=1;
  resamp(&d,&d1,fx,fy,fz,sx*R,sy*R,sz*R,.5f,.5f,.5f,g,1);ox=nox;oy=noy;oz=noz;h=nh;}
static F cm[3],lo[3],hi[3];static double mass;
static void bounds(void){static double mx[4096],my[4096],mz[4096];memset(mx,0,sizeof mx);memset(my,0,sizeof my);memset(mz,0,sizeof mz);
  for(int k=0;k<nz;k++)for(int j=0;j<ny;j++)for(int i=0;i<nx;i++){F q=cd[I(i,j,k)];mx[i]+=q;my[j]+=q;mz[k]+=q;}
  double*m[3]={mx,my,mz};int n[3]={nx,ny,nz};F o[3]={ox,oy,oz};mass=0;for(int i=0;i<nx;i++)mass+=mx[i];
  for(int c=0;c<3;c++){double s=0,a=0;int l=0,r=n[c]-1;for(int i=0;i<n[c];i++){a+=m[c][i]*(i+.5);}cm[c]=o[c]+h*a/(mass+1e-9);
    for(s=0;l<n[c]&&(s+=m[c][l])<.0015*mass;l++);for(s=0;r>0&&(s+=m[c][r])<.0015*mass;r--);lo[c]=o[c]+l*h;hi[c]=o[c]+(r+1)*h;}}
static F rn(void){static unsigned s=0;if(!s)s=(unsigned)P("seed",1)*2654435761u+12345;s^=s<<13;s^=s>>17;s^=s<<5;return s*(1.f/4294967296.f);}
typedef struct{F x,y,z,vx,vy,vz,r,t0,t1;}Src;static Src sr[256];static int ns;
int main(int c,char**v){ac=c;av=v;int n=P("n",96);R=P("R",2);nx=n*P("ax",1);ny=n*P("ay",1);nz=n*P("az",1);nx=nx/8*8;ny=ny/8*8;nz=nz/8*8;
  fx=nx*R;fy=ny*R;fz=nz*R;nv=(size_t)nx*ny*nz;nf=(size_t)fx*fy*fz;bx=fx/B;by=fy/B;bz=fz/B;
  for(int i=0;i<3;i++){u[i]=al(nv*4);ut[i]=al(nv*4);}u2=al(nv*4);pr=al(nv*4);rhs=al(nv*4);cd=al(nv*4);cdt=al(nv*4);V4=al(nv*16);W4=al(nv*16);d=al(nf*4);d1=al(nf*4);d2=al(nf*4);D3=al(nf*12);act=al(bx*by*bz);
  noi=al(64*64*64*16);FILE*f=fopen(S("noise","noise.bin"),"rb");if(!f||fread(noi,16,64*64*64,f)!=64*64*64)return 1;fclose(f);
  const char*out=S("out",".");char fn[512];snprintf(fn,512,"%s/log.txt",out);FILE*lg=fopen(fn,"w");fprintf(lg,"# %d %d %d\n",fx,fy,fz);
  int mode=P("mode",0);F w0=P("width",2.2);h=w0/nx;F nseed=P("seed",1);
  F jet=P("jet",14),rad=P("rad",.42),tb=P("burst",.09),up=P("up",.15),buoy=P("buoy",3),cool=P("cool",.35),turb=P("turb",.5),eps=P("eps",.25),drag=P("drag",.12),infl=P("infl",3),inflT=P("inflT",.35),lump=P("lump",1.2),shear=P("shear",0),force=P("force",0),fscale=P("fscale",1.2),cfl=P("cfl",2.2),tend=P("tend",8),growth=P("fill",.74),fade=P("fade",.0),bk=P("bk",0),flat=P("flat",1),spread=P("spread",.25),fdelay=P("fdelay",0);
  floorOn=P("floor",0);floorY=P("floorY",0);
  if(mode==0){ /* one gun: a few overlapping slugs so that the head is never round */
    ox=-w0*.28;oy=-.5f*h*ny;oz=-.5f*h*nz;
    sr[ns++]=(Src){0,0,0,jet,jet*up,0,rad,0,tb};
    int m=P("slugs",5);for(int i=0;i<m;i++){F a=6.2831853f*(i+rn())/m,q=rad*(.45f+.5f*rn()),sp=jet*(.35f+.75f*rn());sr[ns++]=(Src){-.1f+spread*rn(),q*cosf(a),q*sinf(a),sp,sp*(up+.16f*cosf(a)),sp*.16f*sinf(a),rad*(.35f+.4f*rn()),tb*.4f*rn(),tb*(.6f+.9f*rn())};}
  }else if(mode==1){ /* bank: guns in a line, firing past and towards the viewer */
    int m=P("slugs",9);F L=P("len",6);ox=-.5f*w0;oy=floorOn?-3*h:-.3f*h*ny;oz=-.5f*h*nz;
    for(int i=0;i<m;i++){F a=(i+.5f+.6f*(rn()-.5f))/m-.5f,sp=jet*(.5f+.7f*rn()),t=tb*.8f*rn();sr[ns++]=(Src){a*L,rad*(.75f+(1-3*a*a)*2.1f*rn()),(rn()-.5f)*.9f,sp*.8f*(2*rn()-1),sp*up*(.2f+2*rn()),sp*(i&1?.55f:-.55f)*(.4f+rn()),rad*(.6f+.9f*rn()),t,t+tb*(.6f+.9f*rn())};}
  }else{ /* wisp: loose clots that the forcing pulls into veils */
    ox=-.5f*w0;oy=-.5f*h*ny;oz=-.5f*h*nz;int m=P("slugs",7);
    for(int i=0;i<m;i++){F q=w0*.36f*(2*rn()-1),y=w0*.2f*(2*rn()-1),z=w0*.15f*(2*rn()-1),g=.5f*(rn()-.5f),r=rad*(.6f+.8f*rn());int l=2+3*rn();
      for(int e=0;e<l;e++)sr[ns++]=(Src){q+e*r*1.1f,y+e*r*g,z+e*r*(rn()-.5f),jet*(2*rn()-.6f),jet*(rn()-.5f),jet*(rn()-.5f),r*(1-.15f*e),0,tb*(.4f+rn())};}
  }
  F t=0,next=P("t0",.05),ratio=P("ratio",1.09),dmin=P("dmin",.02);int fr=0,it=P("it",30);
  for(int st=0;t<tend;st++){
    centre();F mx=t<tb*8?jet*jet*(t<tb?1:.05f):.1f;for(size_t o=0;o<nv;o++){F*q=V4+4*o;F a=q[0]*q[0]+q[1]*q[1]+q[2]*q[2];if(a>mx)mx=a;}mx=sqrtf(mx);
    F dt=cl(cfl*h/mx,1e-4f,P("dtmax",.05));F ft=t<inflT?1-t/inflT:0;
    /* sources: soft-edged capsules, broken up by noise */
    F hf=h/R;for(int s=0;s<ns;s++)if(t>=sr[s].t0&&t<sr[s].t1+dt*.5f){Src*q=sr+s;F r=q->r;int a0=cl((q->x-r*1.7f-ox)/hf,0,fx-1),a1=cl((q->x+r*1.7f-ox)/hf,0,fx-1),b0=cl((q->y-r*1.7f-oy)/hf,0,fy-1),b1=cl((q->y+r*1.7f-oy)/hf,0,fy-1),c0=cl((q->z-r*1.7f-oz)/hf,0,fz-1),c1=cl((q->z+r*1.7f-oz)/hf,0,fz-1);
      for(int k=c0;k<=c1;k++)for(int j=b0;j<=b1;j++)for(int i=a0;i<=a1;i++){F x=ox+(i+.5f)*hf,y=oy+(j+.5f)*hf,z=oz+(k+.5f)*hf;F X=x-q->x,Y=y-q->y,Z=z-q->z;F e=sqrtf(X*X+Y*Y+Z*Z)/r;if(e>1.7f)continue;
        F S0=8/(r*1.1f);F m[4]__attribute__((aligned(16)));_mm_store_ps(m,_mm_add_ps(n4(x*S0+nseed*13.7f+t*90,y*S0+s*9.1f,z*S0),_mm_mul_ps(_mm_set1_ps(.5f),n4(x*S0*2.1f+nseed*5.3f,y*S0*2.1f+t*170,z*S0*2.1f))));
        F g=cl((1.f-e+.22f*m[3])*6,0,1);if(g<=0)continue;size_t o=J(i,j,k);if(d[o]<g)d[o]=g;
        if(i%R==0&&j%R==0&&k%R==0){size_t O=I(i/R,j/R,k/R);F w=.6f*g;u[0][O]+=w*(q->vx+.3f*jet*m[0]-u[0][O]);u[1][O]+=w*(q->vy+.3f*jet*m[1]-u[1][O]);u[2][O]+=w*(q->vz+.3f*jet*m[2]-u[2][O]);}}}
    if(floorOn){int e=cl((floorY-oy)/hf,0,fy);for(int k=0;k<fz;k++)memset(d+J(0,0,k),0,(size_t)e*fx*4);}
    coarse();
    /* forces */
    confine(eps,dt);F bu=buoy*expf(-cool*t)*dt,dk=expf(-drag*dt);
    F ls=8/P("lsize",.9)/(h*nx*.5f/1.0f);/* lobes ~ a fixed fraction of the cloud */
    for(int k=1;k<nz-1;k++)for(int j=1;j<ny-1;j++)for(int i=1;i<nx-1;i++){size_t o=I(i,j,k);F q=cd[o];F y=oy+(j+.5f)*h;
      if(q>.003f){F x=ox+(i+.5f)*h,z=oz+(k+.5f)*h;F m[4]__attribute__((aligned(16)));_mm_store_ps(m,n4(x*ls+nseed*3.3f,y*ls+t*2,z*ls));
        F b=bu*q*(1+.8f*m[3]);u[1][o]+=.5f*b;u[1][o+nx]+=.5f*b;F e=m[3],es;
        _mm_store_ps(m,n4(x*ls*2.3f+7,y*ls*2.3f-t*3,z*ls*2.3f+nseed));es=.8f*m[3];_mm_store_ps(m,n4(x*ls*4.7f-t*5,y*ls*4.7f+3,z*ls*4.7f+nseed*2));es+=.9f*m[3];
        cdt[o]=q*(infl*ft*(1+lump*(e+es))+bk*es/(t+.25f));  /* swelling, and small lobes that keep budding */
      }else cdt[o]=0;
      if(force>0){F s0=8/fscale;F x=ox+(i+.5f)*h,z=oz+(k+.5f)*h;F m[4]__attribute__((aligned(16)));F D=t*.9f;_mm_store_ps(m,_mm_add_ps(n4(x*s0+D+nseed*7,y*s0,z*s0-D),_mm_mul_ps(_mm_set1_ps(.6f),n4(x*s0*2-D,y*s0*2+nseed*4,z*s0*2+D))));
        F w=force*dt*(fdelay>0?cl(t/fdelay-.25f,0,1):1);u[0][o]+=w*m[0];u[1][o]+=w*m[1]*flat;u[2][o]+=w*m[2];}
      if(shear!=0){F w=1-expf(-dt*.8f);u[0][o]+=w*(shear*cl(y,0,4)-u[0][o])*.5f;}
    }
    for(int q=0;q<3;q++)for(size_t o=0;o<nv;o++)u[q][o]*=dk;
    /* sponge at the open sides, so nothing builds up there */
    for(int k=0;k<nz;k++)for(int j=0;j<ny;j++)for(int i=0;i<nx;i++){int e=i<nx-1-i?i:nx-1-i,a=j<ny-1-j?j:ny-1-j;if(a<e)e=a;a=k<nz-1-k?k:nz-1-k;if(a<e)e=a;if(e<4){size_t o=I(i,j,k);F w=.8f+.05f*e;for(int q=0;q<3;q++)u[q][o]*=w;}else if(i<nx-5)i=nx-5;}
    project(st<5?it*3:it);centre();
    active();advden(dt,turb,t);advvel(dt);
    if(fade>0){F k=fade*dt;for(size_t o=0;o<nf;o++){F q=d[o]-k*(1.f-d[o]*.7f);d[o]=q>0?q:0;}}
    t+=dt;coarse();bounds();
    /* keep the grid on the cloud */
    F ex=(hi[0]-lo[0])/nx,ey=(hi[1]-lo[1])/ny,ez=(hi[2]-lo[2])/nz,e=ex>ey?ex:ey;if(ez>e)e=ez;F nh=e/growth;
    F mxx=.5f*(lo[0]+hi[0]),myy=.5f*(lo[1]+hi[1]),mzz=.5f*(lo[2]+hi[2]);F gx=mxx-ox-.5f*h*nx,gy=myy-oy-.5f*h*ny,gz=mzz-oz-.5f*h*nz;F off=fabsf(gx)/nx;if(fabsf(gy)/ny>off)off=fabsf(gy)/ny;if(fabsf(gz)/nz>off)off=fabsf(gz)/nz;
    if(nh>h*1.0f||off>.06f*h){F g=nh>h?nh*1.07f:h;regrid(mxx-.5f*g*nx,myy-.5f*g*ny,mzz-.5f*g*nz,g);coarse();}
    if(t>=next){snprintf(fn,512,"%s/%03d.raw",out,fr);FILE*g=fopen(fn,"wb");static unsigned char ln[4096];for(size_t o=0;o<nf;o+=fx){for(int i=0;i<fx;i++)ln[i]=(unsigned char)(255*cbrtf(cl(d[o+i],0,1))+.5f);fwrite(ln,1,fx,g);}fclose(g);
      fprintf(lg,"%d %g %g %g %g %g %g %g %g %g %g %g %g %g %g %g\n",fr,t,h/R,ox,oy,oz,cm[0],cm[1],cm[2],lo[0],hi[0],lo[1],hi[1],lo[2],hi[2],mass*h*h*h);fflush(lg);fr++;F a=next*ratio;next=a>next+dmin?a:next+dmin;}
    if(st%20==0){printf("%d t=%.3f dt=%.4f h=%.4f vmax=%.2f mass=%.3f fr=%d\n",st,t,dt,h,mx,mass*h*h*h,fr);fflush(stdout);}
  }
  return 0;}
