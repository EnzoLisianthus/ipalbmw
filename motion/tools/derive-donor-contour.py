"""Register the actual Fabric Simulator mannequin to the existing animated mesh.

Each target rest vertex is matched by a 3D ray to a triangle of the
landmark-aligned donor, retaining front/back, lateral and vertical shape.
The posterior attachment transition uses axis rays onto the same donor.
Only local blending and topology-preserving relaxation are applied.
No procedural central groove or donor atlas is used.
"""
import argparse,base64,gzip,hashlib,json
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix

parser=argparse.ArgumentParser(description=__doc__)
for opt in ('rig','body-bin','fabric-body-js','output'):
    parser.add_argument('--'+opt,type=Path,required=True)
args=parser.parse_args()
meta=json.loads(args.rig.read_text());raw=args.body_bin.read_bytes()
D={k:np.frombuffer(raw,dtype=t,offset=o,count=n) for k,(t,o,n) in meta['bins'].items()}
P=D['rest'].reshape(-1,3).astype(float);T=D['tri'].reshape(-1,3)
data=args.fabric_body_js.read_bytes()
blob=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
assert blob=='acb268451293eae072b638a5977ea4a582fffefa'
donor=json.loads(gzip.decompress(base64.b64decode(data.decode().split("'")[1])))
DP=np.frombuffer(base64.b64decode(donor['p']),'<f4').reshape(-1,3).astype(float)
DT=np.frombuffer(base64.b64decode(donor['f']),'<u2').reshape(-1,3).astype(int)

from scipy.spatial import cKDTree
def smooth(x):
 x=np.clip(x,0.,1.);return x*x*(3.-2.*x)
src=np.zeros(len(P),bool);src[D['bSrc']]=True
x,y,z=P.T
# Surface-ray registration. Work in target world coordinates after a sparse
# landmark alignment. Distinct shape changes from donor are NOT normalized
# away. Each target vertex is matched to an actual donor triangle.
def cast(orig,dirs,vertices,faces):
 v=vertices[faces]
 a=v[:,0];e1=v[:,1]-a;e2=v[:,2]-a
 out=np.full(len(orig),np.inf);ids=np.full(len(orig),-1);bary=np.zeros((len(orig),2))
 for i in range(0,len(orig),32):
  o=orig[i:i+32];d=dirs[i:i+32]
  h=np.cross(d[:,None,:],e2[None,:,:])
  det=np.einsum('ij,kij->ki',e1,h)
  inv=np.divide(1.,det,out=np.zeros_like(det),where=abs(det)>1e-10)
  s=o[:,None,:]-a[None,:,:]
  u=inv*np.sum(s*h,axis=2)
  q=np.cross(s,e1[None,:,:])
  w=inv*np.einsum('ki,kji->kj',d,q)
  t=inv*np.einsum('ij,kij->ki',e2,q)
  good=(abs(det)>1e-10)&(u>=-1e-7)&(w>=-1e-7)&(u+w<=1.0000001)&(t>0)
  t=np.where(good,t,np.inf);j=np.argmin(t,axis=1);r=np.arange(len(o))
  out[i:i+len(o)]=t[r,j];ids[i:i+len(o)]=j;bary[i:i+len(o)]=np.column_stack((u[r,j],w[r,j]))
 return out,ids,bary

def fit(region):
 side=region['side']
 donor=DP.copy()
 donor[:,1]=np.interp(donor[:,1],region['donorY'],region['targetY'],left=region['targetY'][0],right=region['targetY'][-1])
 # Preserve smooth alignment around anatomical attachment landmarks.
 donor[:,0]*=np.interp(donor[:,1],region['targetY'],region['sx'])
 donor[:,2]+=np.interp(donor[:,1],region['targetY'],region['dz'])
 # Select continuous torso area, not neighboring arms or unrelated body parts.
 vv=DP[DT];good=(vv[:,:,1].min(1)<region['donorY'][-1])&(vv[:,:,1].max(1)>region['donorY'][0])
 good&=(np.abs(vv[:,:,0]).min(1)<region['donorMaxX'])
 faces=DT[good]
 # Explicit broad region: screen out back/front, taper into unmodified body.
 # A smoothly varying set of interior origins directs the rays approximately
 # along actual anatomical lobes, avoiding a single planar projection.
 weight=src*smooth((y-region['lo'])/region['lowFade'])*smooth((region['hi']-y)/region['highFade'])*smooth((region['width']-abs(x))/region['edgeFade'])
 weight*=smooth((side*(z-region['boundaryZ']))/region['depthFade'])
 ids=np.where(weight>1e-5)[0];p=P[ids]
 orig=np.column_stack((region['ox']*np.tanh(p[:,0]/region['spread']),region['oy']+(p[:,1]-region['oy'])*.85*smooth((abs(p[:,1]-region['oy'])-region['interior'])/.06),np.full(len(p),region['oz'])))
 d=p-orig;l=np.linalg.norm(d,axis=1);d/=np.maximum(l[:,None],1e-12)
 t,j,b=cast(orig,d,donor,faces)
 hit=orig+d*np.where(np.isfinite(t),t,l)[:,None]
 delta=hit-p
 # Reject rays that hit the wrong anatomical area or an excessively distant
 # surface (should not happen on the interior ray domain).
 good=np.isfinite(t)&(side*hit[:,2]>side*region['boundaryZ']-.02)&(np.linalg.norm(delta,axis=1)<region['limit'])
 print(region['name'],len(ids),good.sum(),'full match extent mm',np.round(np.quantile(delta[good]*1000,[0,.05,.5,.95,1],axis=0),1))
 delta[~good]=0.
 # Taper long rays instead of allowing abrupt registration outliers at the
 # axilla or attachment boundary. Core reference correspondences are unchanged.
 if side==1:
  delta*=smooth((.072-np.linalg.norm(delta,axis=1))/.022)[:,None]
 # At attachment transitions use axis projection onto the SAME registered
 # donor surface, not a second displaced crease from radial correspondence.
 # This retains the reference shape while avoiding excessive vertical stretch.
 core=smooth((p[:,1]-region['coreLo'])/region['coreFade'])*smooth((region['coreHi']-p[:,1])/region['coreFade'])
 trans=(core<.9999)&(side==-1)
 rayO=p[trans].copy();rayO[:,2]=side*.30
 rayD=np.zeros_like(rayO);rayD[:,2]=-side
 axisT,_,_=cast(rayO,rayD,donor,faces)
 axisHit=rayO+rayD*np.where(np.isfinite(axisT),axisT,0)[:,None]
 dx=axisHit-p[trans]
 ok=np.isfinite(axisT)&(np.linalg.norm(dx,axis=1)<.055)&(side*axisHit[:,2]>side*region['boundaryZ']-.012)
 dx[~ok]=0.
 delta[trans]=core[trans,None]*delta[trans]+(1-core[trans,None])*dx
 result=np.zeros_like(P);result[ids]=delta*weight[ids,None]
 # Report raw registration errors for visual diagnosis.
 print('rays rejected outside valid surface domain', np.count_nonzero(~good))
 return result

regions=[
 dict(name='posterior pelvis',side=-1,donorY=[.68,.848,.885,.913,.948,.977,1.027,1.075],targetY=[.68,.808,.85,.89,.925,.96,1.012,1.075],sx=[1.02,1.05,1.05,1.04,1.02,1,1,1],dz=[-.005,-.007,-.005,-.004,-.004,0,-.008,-.010],lo=.715,hi=1.06,lowFade=.084,highFade=.052,width=.195,edgeFade=.046,boundaryZ=.005,depthFade=.07,ox=.068,spread=.042,oy=.885,oz=-.012,interior=.062,coreLo=.795,coreHi=1.06,coreFade=.041,donorMaxX=.21,limit=.10),
 dict(name='anterior chest',side=1,donorY=[1.03,1.14,1.17,1.20,1.24,1.28,1.32,1.36],targetY=[1.03,1.14,1.166,1.196,1.236,1.276,1.318,1.36],sx=[.99,1.,1.02,1.02,1.02,1.02,1.01,1.],dz=[-.010,-.008,-.006,-.005,-.003,.002,.005,.008],lo=1.055,hi=1.35,lowFade=.092,highFade=.037,width=.161,edgeFade=.039,boundaryZ=.027,depthFade=.038,ox=.068,spread=.035,oy=1.212,oz=.066,interior=.061,coreLo=1.13,coreHi=1.33,coreFade=.036,donorMaxX=.17,limit=.095)
]
disp=sum(fit(r) for r in regions)
# Mild relaxation for triangle sampling noise, local only.
edges=np.unique(np.sort(np.concatenate((T[:,[0,1]],T[:,[1,2]],T[:,[2,0]])),axis=1),axis=0)
a,b=edges.T;length=np.linalg.norm(P[a]-P[b],axis=1);w=1/np.maximum(length,.002)
G=coo_matrix((np.r_[w,w],(np.r_[a,b],np.r_[b,a])),shape=(len(P),len(P))).tocsr()
den=np.asarray(G.sum(1)).ravel()
for _ in range(6):
 mean=np.divide(G@disp,den[:,None],out=np.zeros_like(disp),where=den[:,None]>0)
 disp=.74*disp+.26*mean
# Locally relax only distorted triangles. Maintain the donor surface fit
# over the rest of each patch, including the sharp anatomical transitions.
A0=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
a0=np.linalg.norm(A0,axis=1)
for _ in range(6):
 Q=P+disp
 B0=np.cross(Q[T[:,1]]-Q[T[:,0]],Q[T[:,2]]-Q[T[:,0]])
 b0=np.linalg.norm(B0,axis=1)
 cos=np.einsum('ij,ij->i',A0,B0)/np.maximum(a0*b0,1e-12)
 ratio=b0/np.maximum(a0,1e-12)
 on=np.any(np.linalg.norm(disp[T],axis=2)>1e-5,axis=1)&(a0>1e-12)
 severity=on*np.maximum(smooth((.38-ratio)/.28),smooth((.45-cos)/.40))
 v=np.zeros(len(P))
 for k in range(3):np.maximum.at(v,T[:,k],severity)
 v=np.maximum(v,.4*np.divide(G@v,den,out=np.zeros_like(v),where=den>0))
 mean=np.divide(G@disp,den[:,None],out=np.zeros_like(disp),where=den[:,None]>0)
 disp+=.38*v[:,None]*(mean-disp)
active=np.where(np.linalg.norm(disp,axis=1)>1e-5)[0]
dist,other=cKDTree(P).query(P[active],k=2)
for k,i in enumerate(active):
 j=other[k,1]
 if dist[k,1]<1e-6:disp[i]=disp[j]=(disp[i]+disp[j])/2
disp[np.linalg.norm(disp,axis=1)<.000025]=0
disp=np.rint(disp*1e6)*1e-6
moved=P+disp
A=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
B=np.cross(moved[T[:,1]]-moved[T[:,0]],moved[T[:,2]]-moved[T[:,0]])
area=np.linalg.norm(A,axis=1);area2=np.linalg.norm(B,axis=1);changed=np.any(disp[T]!=0,axis=(1,2))&(area>1e-12)
cos=np.einsum('ij,ij->i',A[changed],B[changed])/(area[changed]*area2[changed])
print('changed',np.count_nonzero(np.linalg.norm(disp,axis=1)),'max mm',np.max(np.linalg.norm(disp,axis=1))*1000,'area ratio',np.quantile(area2[changed]/area[changed],[0,.01,.05,.5,1]),'normal cosine',np.quantile(cos,[0,.01,.05,.5,1]))
bad=np.where(changed)[0][cos<.05]
print('bad faces',len(bad),np.round(P[T[bad]].mean(1)[:30],3))

assert np.all(np.isfinite(disp))
assert np.min(cos)>0.15, 'surface folding'
assert np.min(area2[changed]/area[changed])>0.25, 'collapsed surface'
assert np.max(np.linalg.norm(disp,axis=1))<.060, 'unexpected displacement'
out=dict(credit='SiroinoSotai v1.0 (Siroino Works, CC0); mannequin adaptation by AiDeNier / Fabric Simulator (MIT). Registered triangle surface correspondence.',
 source='https://github.com/gmmsys/Fabric-Simulator/blob/main/assets/body.js',sourceBlob=blob,unit=1e-6,maxOffset=.060,mode='skinned-xyz',vertexCount=len(P),
 offsets=[[int(i),*[int(v) for v in np.rint(disp[i]*1e6)]] for i in np.where(np.any(disp!=0,axis=1))[0]])
args.output.write_text('// Actual CC0 donor triangle-surface registration in bind-pose XYZ coordinates.\nexport const donorContour='+json.dumps(out,separators=(',',':'))+';\n')
