import argparse,base64,gzip,hashlib,json
import numpy as np
from scipy.ndimage import gaussian_filter
from pathlib import Path
parser=argparse.ArgumentParser(description='Derive bounded, ratio-preserving torso offsets from the CC0 mannequin reference.')
parser.add_argument('--rig',type=Path,required=True,help='Original motion/data/rig.json')
parser.add_argument('--body-bin',type=Path,required=True,help='Raw decoded body.bin (from original body.bin.json using archive decoder)')
parser.add_argument('--fabric-body-js',type=Path,required=True,help='Pinned Fabric Simulator assets/body.js')
parser.add_argument('--output',type=Path,required=True,help='donor-contour.js output')
args=parser.parse_args()
meta=json.loads(args.rig.read_text());b=args.body_bin.read_bytes()
D={k:np.frombuffer(b,dtype=t,offset=o,count=n) for k,(t,o,n) in meta['bins'].items()}
target=D['rest'].reshape(-1,3).astype(float);ttri=D['tri'].reshape(-1,3)
payload=args.fabric_body_js.read_bytes()
blob=hashlib.sha1(b'blob '+str(len(payload)).encode()+b'\0'+payload).hexdigest()
if blob!='acb268451293eae072b638a5977ea4a582fffefa':raise ValueError('Unexpected source blob '+blob)
asset=json.loads(gzip.decompress(base64.b64decode(payload.decode().split("'")[1])))
donor=np.frombuffer(base64.b64decode(asset['p']),'<f4').reshape(-1,3).astype(float)
dtri=np.frombuffer(base64.b64decode(asset['f']),'<u2').reshape(-1,3).astype(np.int32)
# Intersect surface triangles with horizontal sections. Ray from the interior
# selects the torso instead of nearby arms. Coordinates: X lateral, Y up, Z front.
def segments(points,tri,y):
 v=points[tri]; m=(v[:,:,1].min(1)<y)&(v[:,:,1].max(1)>y);v=v[m]
 if len(v)==0:raise ValueError('empty slice')
 e=v[:,[1,2,0]];w=(v[:,:,1]-y)*(e[:,:,1]-y)<0
 i,j=np.where(w)
 a=v[i,j];bb=e[i,j];t=(y-a[:,1])/(bb[:,1]-a[:,1]);p=a[:,[0,2]]+(bb[:,[0,2]]-a[:,[0,2]])*t[:,None]
 good=np.bincount(i,minlength=len(v))==2
 return p[good[i]].reshape(-1,2,2)
def rays(seg,origin,directions):
 A=seg[:,0]-origin;B=seg[:,1]-seg[:,0]
 v=directions
 den=v[:,0,None]*B[None,:,1]-v[:,1,None]*B[None,:,0]
 num=A[:,0]*B[:,1]-A[:,1]*B[:,0]
 t=np.divide(num[None,:],den,out=np.zeros_like(den),where=abs(den)>1e-10)
 k=np.divide(A[None,:,0]*v[:,1,None]-A[None,:,1]*v[:,0,None],den,out=np.zeros_like(den),where=abs(den)>1e-10)
 good=(abs(den)>1e-10)&(t>0)&(k>=-1e-6)&(k<=1+1e-6)
 return np.min(np.where(good,t,np.inf),axis=1)
def center_dims(seg):
 # Use x=0 crossing to find true front and back, then radial left/right width.
 A=seg[:,0];B=seg[:,1]
 valid=A[:,0]*B[:,0]<0
 z=A[valid,1]+(B[valid,1]-A[valid,1])*(-A[valid,0])/(B[valid,0]-A[valid,0])
 if len(z)<2:
  valid=np.abs(seg[:,:,0])<1e-5;z=seg[:,:,1][valid]
 z=np.sort(z)
 if len(z)<2:raise ValueError('no midline')
 lo,hi=z[0],z[-1];center=np.array([0,(hi+lo)/2]);width=rays(seg,center,np.array([[1.,0.],[-1.,0.]]))
 return center,np.array([width.mean(),(hi-lo)/2])
ygrid=np.linspace(.918,1.318,161)
# Match the waist/hip and ribcage levels without rescaling the entire body.
mapped=np.interp(ygrid,[.918,.98,1.08,1.15,1.22,1.318],[.942,.995,1.075,1.14,1.205,1.318])
theta=np.arange(360)*2*np.pi/360
direction=np.column_stack((np.sin(theta),np.cos(theta)))
centers=[]; profiles=[]; raw=[]
for y,yd in zip(ygrid,mapped):
 tseg=segments(target,ttri,y); dseg=segments(donor,dtri,yd)
 tc,td=center_dims(tseg);dc,dd=center_dims(dseg)
 if not np.isfinite(td).all() or not np.isfinite(dd).all():raise ValueError('bad ring')
 # Normalize each cross-section to original width/depth: donor shape, target proportions.
 dseg=(dseg-dc)*td/dd+tc
 tr=rays(tseg,tc,direction);dr=rays(dseg,tc,direction)
 if not np.isfinite(tr).all() or not np.isfinite(dr).all():raise ValueError('open ring')
 centers.append(tc);profiles.append(tr);raw.append(dr-tr)
centers=np.array(centers);raw=np.array(raw);profiles=np.array(profiles)
# Smooth differences, not rendering noise. Remove low-frequency whole-body
# changes and retain the donor's localized anatomical contour residual.
fine=gaussian_filter(raw,(1.8,2.0),mode=('nearest','wrap'))
coarse=gaussian_filter(raw,(10,18),mode=('nearest','wrap'))
# Allow broader silhouette changes but keep the original body proportions.
field=.65*(fine-coarse)+.20*coarse
print('field q (mm)',np.round(np.quantile(field*1000,[0,.01,.05,.5,.95,.99,1]),3))
def sm(v):
 v=np.clip(v,0,1);return v*v*(3-2*v)
src=D['bSrc'];edge=D['bEdge'];tuck=D['bTuck']
weight=np.zeros(len(target));np.maximum.at(weight,src,np.maximum((tuck!=0)*sm((edge.astype(float)-5)/22),.78*sm((tuck.astype(float)-35)/300)))
y=target[:,1];yy=(y-ygrid[0])/(ygrid[1]-ygrid[0]);iy=np.clip(np.floor(yy).astype(int),0,len(ygrid)-2);fy=np.clip(yy-iy,0,1)
c=centers[iy]*(1-fy[:,None])+centers[iy+1]*fy[:,None]
v=target[:,[0,2]]-c
a=(np.arctan2(v[:,0],v[:,1])%(2*np.pi))*360/(2*np.pi);ia=np.floor(a).astype(int)%360;fa=a-np.floor(a);ib=(ia+1)%360
def sample(arr):
 return ((1-fy)*((1-fa)*arr[iy,ia]+fa*arr[iy,ib])+fy*((1-fa)*arr[iy+1,ia]+fa*arr[iy+1,ib]))
r=sample(profiles)
# Only true torso ring vertices, not arms or interior surfaces.
weight*=sm((.014-np.abs(np.linalg.norm(v,axis=1)-r))/.009)
weight*=sm((y-.918)/.025)*sm((1.318-y)/.045)
# Broad abdomen, lateral waist/hips, and upper back. Use only coarse
# shape on the upper front, and exclude lower front structures.
front=sm((np.cos(a*2*np.pi/360)-.12)/.55)
weight*=1-front*(1-sm((y-.956)/.038))
upperFront=front*sm((y-1.141)/.041)
weight*=1-.55*upperFront
# We use a scalar along actual rest normals. Correct radial projection so a
# surface normal diagonal to the ring does not over-amplify the donor profile.
normal=np.zeros_like(target);p=target[ttri];cr=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0])
for j in range(3):np.add.at(normal,ttri[:,j],cr)
normal/=np.maximum(np.linalg.norm(normal,axis=1)[:,None],1e-12)
rad=v/np.maximum(np.linalg.norm(v,axis=1)[:,None],1e-12)
proj=np.sum(normal[:,[0,2]]*rad,axis=1)
detail=sample(field)*(1-upperFront)+np.clip(.20*sample(coarse),-.003,.003)*upperFront
offset=np.clip(detail*np.clip(proj,0,1),-.007,.007)*weight
# Mirror exact rest-position counterparts, preserving seam source IDs.
from scipy.spatial import cKDTree
ids=np.where(weight>0)[0]
dist,other=cKDTree(target[ids]).query(target[ids]*[-1,1,1])
good=dist<.00015
offset[ids[good]]=(offset[ids[good]]+offset[ids[other[good]]])/2
# Smooth the scalar over surface adjacency (not across opposite surfaces).
edges=np.concatenate([ttri[:,[0,1]],ttri[:,[1,2]],ttri[:,[2,0]]]);edges=np.unique(np.sort(edges,axis=1),axis=0)
from scipy.sparse import coo_matrix
a,b=edges.T;length=np.linalg.norm(target[a]-target[b],axis=1);w=1/np.maximum(length,.002)
G=coo_matrix((np.r_[w,w],(np.r_[a,b],np.r_[b,a])),shape=(len(target),len(target))).tocsr();den=np.asarray(G.sum(1)).ravel()
for _ in range(2):
 mean=np.divide(G@offset,den,out=np.zeros_like(offset),where=den>0)
 offset=np.where(weight>0,.68*offset+.32*mean,0)
offset[np.abs(offset)<.000025]=0
offset=np.rint(offset*1e6)*1e-6
moved=target+normal*offset[:,None]
new=np.cross(moved[ttri[:,1]]-moved[ttri[:,0]],moved[ttri[:,2]]-moved[ttri[:,0]])
area=np.linalg.norm(cr,axis=1);newarea=np.linalg.norm(new,axis=1)
affected=np.any(offset[ttri]!=0,axis=1)&(area>1e-12)
cos=np.einsum('ij,ij->i',cr[affected],new[affected])/(area[affected]*newarea[affected])
print('offset',np.count_nonzero(offset),'range mm',np.quantile(offset[offset!=0]*1000,[0,.05,.5,.95,1]),'faces',affected.sum(),'min cosine',cos.min(),'min area ratio',(newarea[affected]/area[affected]).min())
print('changed by y',[ (round(h,3),int(np.count_nonzero((offset!=0)&(abs(y-h)<.025)))) for h in np.arange(.95,1.33,.05)])
assert cos.min()>.8 and (newarea[affected]/area[affected]).min()>.65
out={'credit':'SiroinoSotai v1.0 by Siroino Works (CC0 1.0); mannequin adapted by AiDeNier, Fabric Simulator (MIT). Derived normalized cross-section surface offsets; see source notice.','source':'https://github.com/gmmsys/Fabric-Simulator/blob/main/assets/body.js','sourceBlob':'acb268451293eae072b638a5977ea4a582fffefa','unit':1e-6,'vertexCount':len(target),'offsets':[[int(i),int(round(offset[i]*1e6))] for i in np.where(offset!=0)[0]]}
args.output.write_text('// Derived mannequin contour data — CC0 source; MIT adaptation notice in README.\nexport const donorContour='+json.dumps(out,separators=(',',':'))+';\n')

