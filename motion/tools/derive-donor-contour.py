"""Transfer visible donor surface profiles in body-local coordinates.
No garment-mask approximation or synthetic groove. The source's actual
cross-sectional surfaces determine the new target surface.
"""
import argparse,base64,gzip,hashlib,json
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.interpolate import RegularGridInterpolator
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

class Sections:
    def __init__(self,p,t):
        self.v=p[t]
        self.low=self.v[:,:,1].min(1);self.high=self.v[:,:,1].max(1)
    def at(self,y):
        v=self.v[(self.low<y)&(self.high>y)]
        e=v[:,[1,2,0]];i,j=np.where((v[:,:,1]-y)*(e[:,:,1]-y)<0)
        a=v[i,j];b=e[i,j]
        p=a[:,[0,2]]+(b[:,[0,2]]-a[:,[0,2]])*((y-a[:,1])/(b[:,1]-a[:,1]))[:,None]
        good=np.bincount(i,minlength=len(v))==2
        return p[good[i]].reshape(-1,2,2)

def envelope(seg,x,side):
    a,b=seg[:,0],seg[:,1];den=b[:,0]-a[:,0]
    q=(x[:,None]-a[None,:,0])/np.where(abs(den)>1e-12,den,1e-12)
    z=a[None,:,1]+q*(b-a)[None,:,1]
    valid=(q>=0)&(q<=1)&(abs(den)>1e-12)
    return (np.min(np.where(valid,z,np.inf),axis=1) if side==0
            else np.max(np.where(valid,z,-np.inf),axis=1))

def smooth(x):
    x=np.clip(x,0.,1.);return x*x*(3.-2.*x)

S=Sections(P,T);DS=Sections(DP,DT)
src=np.zeros(len(P),bool);src[D['bSrc']]=True
x,y,z=P.T
disp=np.zeros(len(P))
# Align hip and chest landmarks while retaining the target's lateral profile.
# Rear depth is anchored at the surrounding posterior surface; front depth is
# anchored between the central ribcage and outer contour, preserving the
# target's broad torso proportions instead of exaggerating donor dimensions.
regions=[
    dict(name='posterior pelvis',side=0,lo=.812,hi=1.012,fade=.038,width=.106,
         # target hip joint y=.904, donor leg joint y=.913 and hips y=.970
         target=[.799,.85,.89,.925,.96,1.012], donor=[.827,.876,.913,.948,.977,1.027],
         scale=.98,sy=1.8,sx=1.15,cap=.036),
    dict(name='anterior ribcage',side=1,lo=1.146,hi=1.31,fade=.039,width=.109,
         target=[1.135,1.16,1.195,1.215,1.255,1.312],donor=[1.139,1.164,1.199,1.219,1.259,1.312],
         scale=.80,sy=4.2,sx=3.0,cap=.028)
]
for R in regions:
    side=R['side'];xs=np.arange(-R['width'],R['width']+.0001,.001)
    xs=np.linspace(-R['width'],R['width'],len(xs)//2*2+1)
    ys=np.arange(R['lo'],R['hi']+.0001,.0015)
    vals=[];profiles=[];donorProfiles=[]
    for h in ys:
        dh=np.interp(h,R['target'],R['donor'])
        a=envelope(S.at(h),xs,side)
        b=envelope(DS.at(dh),xs,side)
        # Reflect the donor only, to avoid one-sided sampling artifacts.
        symmetrical=(b+b[::-1])/2
        valid=np.isfinite(a)&np.isfinite(symmetrical)
        center=np.argmin(abs(xs))
        flank=(abs(xs)>=.056)&(abs(xs)<=.081)&valid
        if not flank.any() or not valid[center]:
            vals.append(np.zeros(len(xs)));profiles.append(a);donorProfiles.append(b);continue
        ta=np.mean(a[flank]);da=np.mean(symmetrical[flank])
        if side==1:
            # Shared anchor keeps the original ribcage and outer shape balanced.
            ta=.55*ta+.45*a[center];da=.55*da+.45*symmetrical[center]
        with np.errstate(invalid='ignore'):
            desired=ta+R['scale']*(symmetrical-da)
            delta=np.where(valid,desired-a,0.)
        vals.append(delta);profiles.append(a);donorProfiles.append(desired)
    vals=np.array(vals);profiles=np.array(profiles)
    # Small smoothing in physical space; not enough to remove the donor's
    # central contour. The anterior transition is broader at the ribcage.
    vals=gaussian_filter(vals,(R['sy'],R['sx']),mode='nearest')
    xy=np.column_stack((y,x))
    profile=RegularGridInterpolator((ys,xs),profiles,bounds_error=False,fill_value=np.nan)(xy)
    delta=RegularGridInterpolator((ys,xs),vals,bounds_error=False,fill_value=0)(xy)
    outer=np.nan_to_num(smooth((.009-np.abs(z-profile))/.006),nan=0.)
    mask=src*outer*smooth((y-R['lo'])/R['fade'])*smooth((R['hi']-y)/R['fade'])*smooth((R['width']-abs(x))/.034)
    dz=np.clip(delta,-R['cap'],R['cap'])*mask
    disp+=dz
    print(R['name'],'vertices',np.count_nonzero(abs(dz)>1e-5),'depth range mm',np.round([dz.min()*1000,dz.max()*1000],2))

# Keep shared vertices and UV seams coherent. A small local graph relax
# removes discretization noise without undoing the donor silhouette.
edges=np.unique(np.sort(np.concatenate((T[:,[0,1]],T[:,[1,2]],T[:,[2,0]])),axis=1),axis=0)
a,b=edges.T;length=np.linalg.norm(P[a]-P[b],axis=1);w=1/np.maximum(length,.002)
G=coo_matrix((np.r_[w,w],(np.r_[a,b],np.r_[b,a])),shape=(len(P),len(P))).tocsr()
den=np.asarray(G.sum(1)).ravel()
for _ in range(3):
    mean=np.divide(G@disp,den,out=np.zeros_like(disp),where=den>0)
    disp=.80*disp+.20*mean
# Actual duplicate physics points must not split at a seam.
from scipy.spatial import cKDTree
active=np.where(abs(disp)>1e-5)[0]
dist,other=cKDTree(P).query(P[active],k=2)
for k,i in enumerate(active):
    j=other[k,1]
    if dist[k,1]<1e-6:
        disp[i]=disp[j]=(disp[i]+disp[j])/2
disp[abs(disp)<.000025]=0
disp=np.rint(disp*1e6)*1e-6
moved=P.copy();moved[:,2]+=disp
A=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
B=np.cross(moved[T[:,1]]-moved[T[:,0]],moved[T[:,2]]-moved[T[:,0]])
area=np.linalg.norm(A,axis=1);area2=np.linalg.norm(B,axis=1)
changed=np.any(disp[T]!=0,axis=1)&(area>1e-12)
cos=np.einsum('ij,ij->i',A[changed],B[changed])/(area[changed]*area2[changed])
print('source vertices',np.count_nonzero(disp),'max direct depth mm',np.max(abs(disp))*1000,'face area ratio',float((area2[changed]/area[changed]).min()),'normal change cosine p1/min',np.quantile(cos,[.01,0]))
# Check the profile on the actual remeshed surface, not the requested offsets.
MS=Sections(moved,T)
for label,side,h,dh in [('pelvis',0,.855,.881),('pelvis',0,.89,.913),('pelvis',0,.925,.948),('chest',1,1.195,1.199),('chest',1,1.215,1.219),('chest',1,1.25,1.254)]:
    samples=np.array([0.,.01,.025,.05,.07,.085])
    before=envelope(S.at(h),samples,side);after=envelope(MS.at(h),samples,side);ref=envelope(DS.at(dh),samples,side)
    print(label,h,'before, after, reference relative to x=.07 (mm)',*[np.round((v-v[4])*1000,1).tolist() for v in (before,after,ref)])
assert (area2[changed]/area[changed]).min()>.30
assert np.quantile(cos,.01)>.55
out=dict(credit='SiroinoSotai v1.0 (Siroino Works, CC0); mannequin adaptation by AiDeNier / Fabric Simulator (MIT). Actual surface-section depth transfer.',source='https://github.com/gmmsys/Fabric-Simulator/blob/main/assets/body.js',sourceBlob=blob,unit=1e-6,maxOffset=.036,mode='skinned-z',vertexCount=len(P),offsets=[[int(i),int(round(disp[i]*1e6))] for i in np.where(disp!=0)[0]])
args.output.write_text('// Actual CC0 mannequin surface-profile transfer, in bind-pose depth coordinates.\nexport const donorContour='+json.dumps(out,separators=(',',':'))+';\n')
