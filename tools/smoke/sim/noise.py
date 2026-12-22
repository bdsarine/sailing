"""Tileable band-limited curl noise, 64^3 x 4 floats (unit rms), and a scalar tile. Written for sim.c to read."""
import numpy as np, sys
n=64; rng=np.random.default_rng(7)
f=np.fft.fftfreq(n)*n; kx,ky,kz=np.meshgrid(f,f,f,indexing='ij'); k=np.sqrt(kx**2+ky**2+kz**2)
band=np.exp(-((np.log2(np.maximum(k,.5))-np.log2(8))**2)/(2*.35**2)); band[0,0,0]=0   # wavelength ~8 cells
A=[np.fft.fftn(rng.standard_normal((n,n,n)))*band for _ in range(3)]
c=lambda a,b:np.real(np.fft.ifftn(a*1j-b*1j))
vx=c(ky*A[2],kz*A[1]); vy=c(kz*A[0],kx*A[2]); vz=c(kx*A[1],ky*A[0])
s=np.sqrt((vx**2+vy**2+vz**2).mean()/3)
sc=np.real(np.fft.ifftn(np.fft.fftn(rng.standard_normal((n,n,n)))*band)); sc/=sc.std()
# memory order [z][y][x][4]
np.stack([vx/s,vy/s,vz/s,sc],-1).transpose(2,1,0,3).astype('<f4').tofile(sys.argv[1])
