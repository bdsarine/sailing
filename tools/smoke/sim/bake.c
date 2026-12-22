/* Light baker. One dumped volume -> six float images (right, left, above, below, front light, opacity), M x M.
   Light is swept through the volume slice by slice in three "octaves" of multiple scattering: each octave sees thinner smoke
   and spreads sideways as it goes, so hollows glow softly instead of going black.
   usage: bake in=vol out=img nx= ny= nz= h= cx= cy= cz= half= tau= M= lo= hi= ...  (grid origin ox oy oz; tau = optical depth of
   dense smoke across the half width of the picture) */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define F float
static int ac; static char**av;
static double P(const char*k,double d){size_t l=strlen(k);for(int i=1;i<ac;i++)if(!strncmp(av[i],k,l)&&av[i][l]=='=')return atof(av[i]+l+1);return d;}
static const char*S(const char*k,const char*d){size_t l=strlen(k);for(int i=1;i<ac;i++)if(!strncmp(av[i],k,l)&&av[i][l]=='=')return av[i]+l+1;return d;}
static int M,D;static F*rho,*Lt;
static void blur(F*a,F*t,int w,int h,F k){F q=1-2*k;
  for(int j=0;j<h;j++){F*s=a+j*w,*d=t+j*w;d[0]=s[0]*(1-k)+k*s[1];d[w-1]=s[w-1]*(1-k)+k*s[w-2];
    #pragma GCC ivdep
    for(int i=1;i<w-1;i++)d[i]=q*s[i]+k*(s[i-1]+s[i+1]);}
  for(int j=0;j<h;j++){F*s=t+j*w,*u=t+(j?j-1:0)*w,*v=t+(j<h-1?j+1:j)*w,*d=a+j*w;
    #pragma GCC ivdep
    for(int i=0;i<w;i++)d[i]=q*s[i]+k*(u[i]+v[i]);}}
/* axis: 0 x, 1 y, 2 z; dir +1: light travels towards + */
static F OA[3],OS[3],OB[3];
static void sweep(int ax,int dir){int n[3]={M,M,D};size_t st[3]={1,M,(size_t)M*M};int a=ax==0?1:0,b=ax==2?1:2;int w=n[a],h=n[b];
  F*r=malloc(w*h*4),*t=malloc(w*h*4),*o=malloc(w*h*4),*I[3];for(int q=0;q<3;q++){I[q]=malloc(w*h*4);for(int i=0;i<w*h;i++)I[q][i]=1;}
  for(int m=0;m<n[ax];m++){int s=dir>0?m:n[ax]-1-m;F any=0;
    for(int j=0;j<h;j++){F*p=rho+s*st[ax]+j*st[b];for(int i=0;i<w;i++){r[j*w+i]=p[i*st[a]];any+=r[j*w+i];}}
    memset(o,0,w*h*4);
    for(int q=0;q<3;q++){F*L=I[q],c=OS[q],A=OA[q];
      if(any>0)
      #pragma GCC ivdep
      for(int i=0;i<w*h;i++){F e=expf(-.5f*c*r[i]);F l=L[i]*e;o[i]+=A*l;L[i]=l*e;}
      else for(int i=0;i<w*h;i++)o[i]+=A*L[i];
      F k=OB[q];while(k>.22f){blur(L,t,w,h,.22f);k-=.22f;}blur(L,t,w,h,k);}
    for(int j=0;j<h;j++){F*p=Lt+s*st[ax]+j*st[b];for(int i=0;i<w;i++)p[i*st[a]]=o[j*w+i];}}
  free(r);free(t);free(o);for(int q=0;q<3;q++)free(I[q]);}
static F tri(const F*n,F x,F y,F z){F X=floorf(x),Y=floorf(y),Z=floorf(z);int i=(int)X&63,j=(int)Y&63,k=(int)Z&63,i1=(i+1)&63,j1=(j+1)&63,k1=(k+1)&63;F a=x-X,b=y-Y,c=z-Z;a*=a*(3-2*a);b*=b*(3-2*b);c*=c*(3-2*c);
  #define V_(i,j,k) n[4*((((k)*64)+(j))*64+(i))+3]
  F p=V_(i,j,k)*(1-a)+V_(i1,j,k)*a,q=V_(i,j1,k)*(1-a)+V_(i1,j1,k)*a,r=V_(i,j,k1)*(1-a)+V_(i1,j,k1)*a,s=V_(i,j1,k1)*(1-a)+V_(i1,j1,k1)*a;p+=(q-p)*b;r+=(s-r)*b;return p+(r-p)*c;}
/* smooth (cubic B-spline: no voxel terraces on hard faces) resampling, one axis at a time */
static void taps(F x,int n,int*e,F*w){int i=floorf(x);F t[4]={1+x-i,x-i,1-x+i,2-x+i};for(int q=0;q<4;q++){F a=t[q],a2=a*a,a3=a2*a;w[q]=a<1?(3*a3-6*a2+4)/6:(2-a)*(2-a)*(2-a)/6;int k=i-1+q;e[q]=k;if(k<0||k>=n){e[q]=0;w[q]=0;}}}
static F*resample(unsigned char*V,int nx,int ny,int nz,F g,F ax,F ay,F az){
  F*A=calloc((size_t)M*ny*nz,4),*B;for(int i=0;i<M;i++){int e[4];F w[4];taps((i+.5f)*g+ax-.5f,nx,e,w);for(size_t r=0;r<(size_t)ny*nz;r++){unsigned char*q=V+r*nx;A[r*M+i]=(w[0]*q[e[0]]+w[1]*q[e[1]]+w[2]*q[e[2]]+w[3]*q[e[3]])*(1/255.f);}}
  B=calloc((size_t)M*M*nz,4);for(int j=0;j<M;j++){int e[4];F w[4];taps((j+.5f)*g+ay-.5f,ny,e,w);for(int k=0;k<nz;k++){F*o=B+((size_t)k*M+j)*M;for(int q=0;q<4;q++){F*s=A+((size_t)k*ny+e[q])*M,W=w[q];for(int i=0;i<M;i++)o[i]+=W*s[i];}}}free(A);
  A=calloc((size_t)M*M*D,4);for(int k=0;k<D;k++){int e[4];F w[4];taps((k+.5f)*g+az-.5f,nz,e,w);F*o=A+(size_t)k*M*M;for(int q=0;q<4;q++){F*s=B+(size_t)e[q]*M*M,W=w[q];if(W!=0)for(int i=0;i<M*M;i++)o[i]+=W*s[i];}}free(B);return A;}
int main(int c,char**v){ac=c;av=v;int nx=P("nx",0),ny=P("ny",0),nz=P("nz",0);F h=P("h",1),ox=P("ox",0),oy=P("oy",0),oz=P("oz",0),cx=P("cx",0),cy=P("cy",0),cz=P("cz",0),half=P("half",1);M=P("M",256);D=P("D",M);
  unsigned char*V=malloc((size_t)nx*ny*nz);FILE*f=fopen(S("in",""),"rb");if(!f||fread(V,(size_t)nx*ny,nz,f)!=(size_t)nz)return 1;fclose(f);
  size_t N=(size_t)M*M*D;Lt=malloc(N*4);F lo=P("lo",.03),hi=P("hi",.5),tau=P("tau",40),ds=tau/(M*.5f),px=2*half/M;
  rho=resample(V,nx,ny,nz,px/h,(cx-M*.5f*px-ox)/h,(cy-M*.5f*px-oy)/h,(cz-D*.5f*px-oz)/h);free(V);
  /* density curve: soft body (light enters a few pixels deep) + a thin veil from the faintest smoke; small buds (|noise|: round
     bumps, sharp creases) push the skin in and out where the smoke is neither empty nor solid. The noise is tied to the frame
     of the picture and drifts slowly with `ph`, so neighbouring frames share it. */
  {F il=1/(hi-lo),veil=P("veil",.05),bud=P("bud",.3),ph=P("ph",0),sc=256.f/M*8/P("budsize",15),base=P("base",-1e9),band=P("band",.2)*half;F*no=malloc(64*64*64*16);f=fopen(S("noise","noise.bin"),"rb");if(!f||fread(no,16,64*64*64,f)!=64*64*64)return 1;fclose(f);
  for(int k=0;k<D;k++)for(int j=0;j<M;j++){F*o=rho+((size_t)k*M+j)*M;for(int i=0;i<M;i++){F q=o[i];if(q<.02f){o[i]=0;continue;}q=q*q*q;if(base>-1e8f){F y=(cy+(j+.5f-M*.5f)*px-base)/band;if(y<2){y-=.35f*(1+tri(no,i*sc*.35f+ph,j*sc*.5f,k*sc*.35f));y=y<0?0:y>1?1:y;q*=y*y*(3-2*y);}}F v=q/hi;q=(q-lo)*il;
      if(q>-.02f&&q<1.5f&&bud>0){F x=i*sc,y=j*sc,z=k*sc,n=fabsf(tri(no,x+ph,y+.37f*z,z-.31f*y))+.5f*fabsf(tri(no,2.17f*x-.4f*z,2.17f*y+1.6f*ph,2.17f*z+.4f*x))+.28f*fabsf(tri(no,4.3f*y+9,4.3f*z,4.3f*x-2*ph));F s=(q+.02f)*2.8f;s=s<0?0:s>1?1:s;s*=s*(3-2*s);n-=1.05f;q+=bud*s*n;}
      q=q<0?0:q>1?1:q;v=v>1?1:v;o[i]=ds*(q*(.35f+.65f*q)+veil*v*v*(3-2*v));}}
  free(no);}
  F res=M/256.f; OA[0]=P("a0",.44);OA[1]=P("a1",.33);OA[2]=P("a2",.23);OS[0]=P("s0",1);OS[1]=P("s1",.28);OS[2]=P("s2",.07);OB[0]=P("b0",.04)*res;OB[1]=P("b1",.4)*res;OB[2]=P("b2",1.2)*res;
  F*img=calloc((size_t)M*M*6,4);F*T=malloc(M*M*4);
  int A[5]={0,0,1,1,2},Dr[5]={-1,1,-1,1,-1};F ve=P("view",1);
  for(int l=0;l<5;l++){sweep(A[l],Dr[l]);for(int i=0;i<M*M;i++)T[i]=1;F*im=img+(size_t)l*M*M;
    for(int k=D-1;k>=0;k--){F*r=rho+(size_t)k*M*M,*L=Lt+(size_t)k*M*M;
      #pragma GCC ivdep
      for(int i=0;i<M*M;i++){F e=expf(-ve*r[i]),q=T[i]*(1-e);im[i]+=q*L[i];T[i]*=e;}}
    for(int i=0;i<M*M;i++)img[5*(size_t)M*M+i]=1-T[i];}
  f=fopen(S("out","img"),"wb");for(int l=0;l<6;l++)for(int j=M-1;j>=0;j--)fwrite(img+((size_t)l*M+j)*M,4,M,f);fclose(f);return 0;}
