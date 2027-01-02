// Garment-independent donor shape correction applied only to the freshly
// gathered high-resolution render arrays. No replacement geometry or GPU
// attributes; the source pose, skeleton, mesh topology and physics stay intact.
import {donorContour} from "./donor-contour.js?v=4";
export function createDonorDeformer(data,index){
  const src=data.bSrc,vCount=data.rest.length/3;
  if(donorContour.mode!=="skinned-xyz" || vCount!==donorContour.vertexCount)throw Error("Donor contour asset mismatch");
  const offsets=new Float32Array(3*vCount),active=new Uint8Array(vCount);
  for(const [i,dx,dy,dz] of donorContour.offsets){
    if(!Number.isInteger(i)||i<0||i>=vCount||![dx,dy,dz].every(Number.isFinite)||Math.hypot(dx,dy,dz)*donorContour.unit>donorContour.maxOffset+1e-6)throw Error("Invalid donor offset");
    const at=3*i;
    offsets[at]=dx*donorContour.unit;offsets[at+1]=dy*donorContour.unit;offsets[at+2]=dz*donorContour.unit;active[i]=1;
  }
  const {skinI,skinW}=data;
  if(skinI.length!==5*vCount||skinW.length!==skinI.length)throw Error("Donor skin weight mismatch");
  const moved=[],affected=new Uint8Array(vCount);
  for(let i=0;i<src.length;i++)if(active[src[i]])moved.push(i);
  for(let i=0;i<index.length;i+=3){
    const a=src[index[i]],b=src[index[i+1]],c=src[index[i+2]];
    if(active[a]||active[b]||active[c])affected[a]=affected[b]=affected[c]=1;
  }
  const slot=new Int32Array(vCount).fill(-1);
  let count=0;for(let i=0;i<vCount;i++)if(affected[i])slot[i]=3*count++;
  const normalVerts=[],faces=[];
  for(let i=0;i<src.length;i++)if(slot[src[i]]>=0)normalVerts.push(i);
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2],x=slot[src[a]],y=slot[src[b]],z=slot[src[c]];
    if(x>=0||y>=0||z>=0)faces.push(3*a,3*b,3*c,x,y,z);
  }
  const list=Int32Array.from(faces),before=new Float32Array(count*3),after=new Float32Array(count*3);
  function sum(out,p){
    out.fill(0);
    for(let i=0;i<list.length;i+=6){
      const a=list[i],b=list[i+1],c=list[i+2];
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
      const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
      const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
      for(let j=i+3;j<i+6;j++){const k=list[j];if(k>=0){out[k]+=x;out[k+1]+=y;out[k+2]+=z;}}
    }
  }
  // Must be called after the WASM gather, not repeatedly on an already
  // corrected frame. Only render-output buffers, never body.P or body.N.
  return function apply(p,n,matrices=null){
    if(p.length!==3*src.length||n.length!==p.length)return false;
    // Reject an incomplete or invalid gather before modifying anything.
    for(const i of moved){
      const j=3*i,l=n[j]*n[j]+n[j+1]*n[j+1]+n[j+2]*n[j+2];
      if(!Number.isFinite(p[j]+p[j+1]+p[j+2])||!(l>.25&&l<2.25))return false;
    }
    sum(before,p);
    for(const i of moved){
      const j=3*i,v=src[i],at=3*v,dx=offsets[at],dy=offsets[at+1],dz=offsets[at+2];
      let x=dx,y=dy,z=dz;
      if(matrices){
        x=0;y=0;z=0;let sum=0;
        for(let k=5*v;k<5*v+5;k++){
          const m=12*skinI[k],w=skinW[k]/65535;
          if(!w||m+10>=matrices.length)continue;
          x+=w*(matrices[m]*dx+matrices[m+1]*dy+matrices[m+2]*dz);
          y+=w*(matrices[m+4]*dx+matrices[m+5]*dy+matrices[m+6]*dz);
          z+=w*(matrices[m+8]*dx+matrices[m+9]*dy+matrices[m+10]*dz);
          sum+=w;
        }
        if(sum>1e-8){x/=sum;y/=sum;z/=sum;}else{x=dx;y=dy;z=dz;}
      }
      p[j]+=x;p[j+1]+=y;p[j+2]+=z;
    }
    sum(after,p);
    for(const i of normalVerts){
      const j=3*i,k=slot[src[i]],a=Math.hypot(before[k],before[k+1],before[k+2]),b=Math.hypot(after[k],after[k+1],after[k+2]);
      if(!(a>1e-14&&b>1e-14))continue;
      const x=n[j]+after[k]/b-before[k]/a,y=n[j+1]+after[k+1]/b-before[k+1]/a,z=n[j+2]+after[k+2]/b-before[k+2]/a;
      const l=Math.hypot(x,y,z);if(!(l>1e-8&&Number.isFinite(l)))continue;
      n[j]=x/l;n[j+1]=y/l;n[j+2]=z/l;
    }
    return true;
  };
}
