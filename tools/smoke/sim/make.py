"""Gun smoke sheets: simulate, bake, pack, preview.  Offline; needs gcc, numpy, scipy, Pillow.

  python3 make.py build                 compile sim.c / bake.c and make the noise tile
  python3 make.py sim   [seq ...]       run the simulations (billow0 billow1 bank wisp)   ~10-20 min each at full size
  python3 make.py bake  [seq ...]       choose 16 moments of each, light them             ~3-5 min each
  python3 make.py pack  [OUTDIR]        write gunsmoke_a.webp / gunsmoke_b.webp (default public/textures)
  python3 make.py look  [seq ...]       contact sheet /tmp/smokebake/look_SEQ.png, cells over a painted sky and sea
Volumes live in $SMOKE_TMP (default /tmp/smokebake; ~0.5 GB a sequence). QUICK=1 uses grids 0.72 times
as wide (about 2-4 min a sequence). The shipped
sheets are the full size ones.
Layout of the sheets: tools/smoke/BRIEF.md.
The sheets in public/textures use this file's billow0, bank and wisp, but the thinner, curlier billow1 of commit 347ce90 (rows 2-3):
after a new pack, paste those rows back from the old sheets, or keep the fuller billow1 made here."""
import os, subprocess, sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom
HERE=os.path.dirname(os.path.abspath(__file__)); T=os.environ.get('SMOKE_TMP','/tmp/smokebake'); Q=bool(os.environ.get('QUICK'))
TAG=os.environ.get('TAG','q' if Q else 'f')
SEQ=['billow0','billow1','bank','wisp']
SIM=dict(
 # leaner first takes (tried in game first; about half the coverage)
 thin0=dict(mode=0,seed=3,tend=9,n=112,R=2,infl=2,inflT=5,lump=1.3,turb=1,bk=2,eps=.5,drag=.7,buoy=1.6),
 thin1=dict(mode=0,seed=11,tend=9,n=112,R=2,slugs=7,up=.3,jet=11,infl=2,inflT=5,lump=1.3,turb=1,bk=2,eps=.5,drag=.7,buoy=1.6),
 # low and wide, thrown forward, no stalk; the turbulence comes in with age (fdelay) and tears it
 billow0=dict(mode=0,seed=52,slugs=10,tend=6.8,n=112,R=2,jet=8,up=.1,spread=1.3,rad=.5,infl=2.6,inflT=3,lump=1,turb=1,bk=3,eps=.5,drag=.7,buoy=1,force=1.1,fscale=2.6,fdelay=3.5),
 # taller, leaning up along the line of fire
 billow1=dict(mode=0,seed=33,slugs=7,tend=8.5,n=112,R=2,jet=9,up=.35,rad=.5,infl=2.6,inflT=3.2,lump=1,turb=1,bk=3,eps=.5,drag=.7,buoy=1.6),
 bank=dict(mode=1,seed=5,tend=9,n=160,ay=.6,az=.6,R=2,floor=1,floorY=-.35,shear=.12,width=13,fill=.84,jet=12,rad=.58,len=9.5,slugs=30,infl=.6,inflT=3,force=1.6,fscale=1.7,flat=.45,lump=1.3,turb=1,bk=3,eps=.5,drag=.7,buoy=.5,up=.3),
 wisp=dict(mode=2,seed=9,tend=3.6,ratio=1.03,t0=.6,n=112,R=2,force=1.6,fscale=2.4,shear=.0,buoy=.2,infl=.6,width=5,turb=.35,eps=.15,slugs=9,rad=.34,jet=4,ay=.8,az=.7),
)
# t: first/last sim time used; tau: optical depth across the half width, first -> last; lo: density cut (tears holes), first -> last
BAKE=dict(
 billow0=dict(cut=.004,t=(.12,6.6),tau=(34,4.4),lo=(.04,.47),hi=(.6,1.15)),
 billow1=dict(cut=.004,t=(.12,8),tau=(34,5),lo=(.04,.42),hi=(.6,1.15)),
 thin0=dict(t=(.12,8),tau=(34,5),lo=(.04,.42),hi=(.6,1.15)),
 thin1=dict(t=(.12,8),tau=(34,5),lo=(.04,.42),hi=(.6,1.15)),
 bank=dict(cut=.014,base=-.4,t=(.5,5.2),tau=(38,5.5),lo=(.04,.42),hi=(.6,1.15)),
 wisp=dict(cut=.014,t=(.9,3.4),tau=(12,2),lo=(.06,.55),hi=(.8,1.2)),
)
def sh(*a): subprocess.run([str(x) for x in a],check=True)
def build():
    os.makedirs(T,exist_ok=True)
    for n in ('sim','bake'): sh('gcc','-O3','-march=native','-ffast-math',f'{HERE}/{n}.c','-o',f'{T}/{n}.new','-lm'); os.replace(f'{T}/{n}.new',f'{T}/{n}')
    if not os.path.exists(f'{T}/noise.bin'): sh(sys.executable,f'{HERE}/noise.py',f'{T}/noise.bin')
def sim(s,**over):
    p={**SIM[s],**over}; out=f'{T}/{TAG}_{s}'; os.makedirs(out,exist_ok=True)
    if Q: p['n']=int(p['n']*float(os.environ.get('SZ','.72')))//8*8
    with open(f'{out}/run.txt','w') as f: subprocess.run([f'{T}/sim',f'noise={T}/noise.bin',f'out={out}']+[f'{k}={v}' for k,v in p.items()],check=True,stdout=f)
def log(s):
    d=f'{T}/{TAG}_{s}'; L=open(f'{d}/log.txt').read().split('\n'); n=[int(x) for x in L[0][1:].split()]
    return d,n,np.array([[float(x) for x in l.split()] for l in L[1:] if l.strip()])
def one(d,n,r,cx,cy,half,M,cz=None,**kw):
    out=f'{T}/img_{os.getpid()}.f32'; a=dict(nx=n[0],ny=n[1],nz=n[2],h=r[2],ox=r[3],oy=r[4],oz=r[5],cx=cx,cy=cy,cz=r[8] if cz is None else cz,half=half,M=M,**kw)
    a['in']=f'{d}/{int(r[0]):03d}.raw'; a['out']=out
    sh(f'{T}/bake',*[f'{k}={v}' for k,v in a.items()]); return np.fromfile(out,'<f4').reshape(6,M,M)
def bounds(a,cut=.006):
    """box of the body of the smoke: stray threads (cut of the coverage on each side) may fall outside"""
    r=[]
    for ax in (0,1): c=np.cumsum(a.sum(ax)); c/=c[-1]; r+=[np.interp(cut,c,np.arange(len(c))),np.interp(1-cut,c,np.arange(len(c)))+1]
    return r
def window(M):
    """soft picture edge: nothing within 10 px of the cell border"""
    x=(np.arange(M)+.5)*256/M; e=np.clip((np.minimum(x,256-x)-10)/16,0,1); e=e*e*(3-2*e); return e[:,None]*e[None]
def bake(s):
    d,n,L=log(s); b=BAKE[s]; L=L[(L[:,1]>=b['t'][0])&(L[:,1]<=b['t'][1])]
    lt=np.log(L[:,1]); u=(lt-lt[0])/(lt[-1]-lt[0])
    # the smoke thins as it mixes; density cuts are relative to the thick parts of the moment
    ref=[]
    for r in L:
        a=(np.fromfile(f'{d}/{int(r[0]):03d}.raw','u1')[::7]/255.)**3; ref.append(np.percentile(a[a>.03*a.max()],90))
    ref=np.exp(gaussian_filter1d(np.log(ref),1.5,mode='nearest'))
    def par(v):
        q=float(np.interp(v,u,ref)); return dict(base=b.get('base',-1e9),tau=b['tau'][0]*(b['tau'][1]/b['tau'][0])**v,ph=6*v,noise=f'{T}/noise.bin',lo=q*(b['lo'][0]+(b['lo'][1]-b['lo'][0])*v**1.5),hi=q*(b['hi'][0]+(b['hi'][1]-b['hi'][0])*v))
    M=96; fr=[]
    # 1. quick pass over every dump: where is the smoke, how fast does the picture change
    for r,v in zip(L,u):
        cx,cy=(r[9]+r[10])/2,(r[11]+r[12])/2; half=max(r[10]-r[9],r[12]-r[11])*.62
        im=one(d,n,r,cx,cy,half,M,**par(v)); x0,x1,y0,y1=bounds(im[5],b.get('cut',.006)); p=2*half/M
        fr.append((cx+((x0+x1)/2-M/2)*p,cy-((y0+y1)/2-M/2)*p,max(x1-x0,y1-y0)/2*p))
    fr=np.array(fr); sm=lambda a:gaussian_filter1d(a,1.6,mode='nearest')
    C=np.stack([sm(fr[:,0]),sm(fr[:,1]),np.exp(sm(np.log(fr[:,2])))/.84],1)
    ims=np.array([ (lambda im:im[[0,2,4]]*im[5])(one(d,n,r,*c,M,**par(v))) for r,v,c in zip(L,u,C)])
    ch=np.abs(np.diff(ims,axis=0)).mean((1,2,3))/(ims[1:].mean((1,2,3))+1e-6); cu=np.concatenate([[0],np.cumsum(ch)]); cu/=cu[-1]
    # 2. sixteen moments of even change; light them at 1.5x
    pick=[int(np.argmin(np.abs(cu-k/15))) for k in range(16)]
    for k in range(1,16): pick[k]=max(pick[k],pick[k-1]+1)
    for k in range(15,-1,-1): pick[k]=min(pick[k],len(L)-16+k)
    print(s,'frames',pick,'t',[round(float(L[i,1]),2) for i in pick]); M=256 if Q else 384; res=[]
    for i in pick:
        im=one(d,n,L[i],*C[i],M,**par(u[i]))
        if M>256: im=np.stack([np.asarray(Image.fromarray(c).resize((256,256),Image.BOX)) for c in im])
        res.append(im)
    np.save(f'{T}/{TAG}_{s}.npy',np.array(res,dtype='f4'))
def fill(l,a):
    """un-premultiply, then let the light run smoothly on past the edge"""
    w=np.clip(a,0,1); num=l.copy(); den=w.copy(); out=np.where(w>.02,l/np.maximum(w,1e-4),0); have=np.clip((w-.02)/.06,0,1); out=out*have
    for sg in (1.5,3,6,12,30,90):
        f=gaussian_filter(num,sg)/np.maximum(gaussian_filter(den,sg),1e-7); g=np.clip(gaussian_filter(den,sg)/.02,0,1)*(1-have); out+=f*g; have=have+g
    return out+(1-have)*(num.sum()/max(den.sum(),1e-6))
def grade(s):
    """-> 16 x (5 lit, opacity), normalised over the sequence: sunlit faces ~.95, deep hollows ~.2"""
    R=np.load(f'{T}/{TAG}_{s}.npy'); out=np.zeros_like(R)
    for ch in range(5):
        lo=[];hi=[];F=[]
        for f in R:
            a=f[5]; l=fill(f[ch],a); F.append(l); m=a>.35*a.max(); v=l[m]; w=a[m]; o=np.argsort(v); c=np.cumsum(w[o]); c/=c[-1]
            lo.append(v[o][np.searchsorted(c,.02)]); hi.append(v[o][np.searchsorted(c,.9)])
        lo=gaussian_filter1d(lo,2,mode='nearest'); hi=gaussian_filter1d(hi,2,mode='nearest')
        for k,l in enumerate(F):
            g=max(hi[k]-lo[k],.35); x=(l-hi[k])/g*.75+.95; out[k,ch]=np.where(x>.85,.85+.15*np.tanh((x-.85)/.15),np.where(x<.2,.08+.12*np.exp((x-.2)/.12),x))
    a=R[:,5]; out[:,5]=np.clip((a-.012)/.985,0,1)
    out[:,5]*=window(256)
    return out
def pack(dst=None):
    dst=dst or f'{HERE}/../../../public/textures'; A=np.zeros((2,2048,2048,3),'f4')
    for si,s in enumerate(SEQ):
        G=grade(s)
        for k in range(16):
            y=(2*si+k//8)*256; x=(k%8)*256; f=G[k]; A[0,y:y+256,x:x+256]=np.moveaxis(f[[0,1,2]],0,-1); A[1,y:y+256,x:x+256]=np.moveaxis(f[[3,4,5]],0,-1)
    cov=A[1,...,2]; mid=gaussian_filter(cov,2)
    for i,n in enumerate('ab'):
        # lossless (packed data hates chroma subsampling), on 6-bit steps; light is coarser still where hardly any smoke is seen
        f=np.clip(A[i],0,1)*255; q=np.zeros_like(f)
        for c in range(3):
            if i==1 and c==2: s=np.where(f[...,c]<24,2,4)          # opacity: finer steps in the thin veils
            else: s=np.where(mid>.25,4,np.where(mid>.02,8,16))
            q[...,c]=np.clip(np.round(f[...,c]/s)*s,0,255)
        q=q.astype('u1'); p=f'{dst}/gunsmoke_{n}.webp'; Image.fromarray(q).save(p,lossless=True,quality=100,method=6)
        e=np.abs(np.asarray(Image.open(p).convert('RGB')).astype(float)-f); w=cov>.02
        print(p,os.path.getsize(p)//1024,'KB  error/255 where there is smoke: mean',e[w].mean(0).round(2),'max',e[w].max(0).round(1))
def shade(f,sun=(.65,0,.65,0,.4)):
    """a stand-in for the game's shader: warm sun from a few directions, blue sky, a little sea light"""
    w=np.array(sun)**2; s=np.tensordot(w/w.sum(),f[:5],1)[...,None]; amb=(.55*f[2]+.25*f[4]+.1*(f[0]+f[1]))[...,None]
    return np.clip((s**1.25)*np.array([1.06,.97,.84])+amb*np.array([.20,.26,.36])+f[3][...,None]*np.array([.02,.03,.04]),0,1.05)
def over(f,px=256,sun=(.65,0,.65,0,.4)):
    y=np.linspace(0,1,px)[:,None,None]; sky=np.array([.30,.45,.66])*(1-y)+np.array([.66,.74,.80])*y; bg=np.where(y<.72,sky,np.array([.10,.17,.22])); bg=np.repeat(bg,px,1)
    g=np.stack([zoom(c,px/256,order=1) if px!=256 else c for c in f]); a=np.clip(g[5],0,1)[...,None]; return bg*(1-a)+np.clip(shade(g,sun),0,1)*a
def look(s):
    G=grade(s); W=np.concatenate([np.concatenate([over(G[r*4+c]) for c in range(4)],1) for r in range(4)],0)
    Image.fromarray((np.clip(W,0,1)*255).astype('u1')).save(f'{T}/look_{s}.png')
    Image.fromarray((np.concatenate([over(G[k],512) for k in (3,8)],1).clip(0,1)*255).astype('u1')).save(f'{T}/big_{s}.png')
if __name__=='__main__':
    c=sys.argv[1]; a=sys.argv[2:]
    if c=='build': build()
    elif c=='pack': pack(*a)
    else:
        for s in a or SEQ: {'sim':sim,'bake':bake,'look':look}[c](s)
