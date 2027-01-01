// A render-only, rig-following contour correction. Source simulation buffers,
// collision surface and skin weights are never modified.
import {torsoContour} from "./torso-contour.js?v=1";
export function createContourDeformer(THREE,data,base,near,far){
  if(data.rest.length!==3*torsoContour.vertexCount)throw Error("Contour asset mismatch");
  const src=data.bSrc, index=near.index.array;
  const offsets=new Float32Array(torsoContour.vertexCount);
  for(const [i,n] of torsoContour.offsets)offsets[i]=n*torsoContour.unit;
  const moved=[], affected=new Set(), face=[];
  for(let i=0;i<src.length;i++)if(offsets[src[i]])moved.push(i);
  for(let i=0;i<index.length;i+=3){
    const a=src[index[i]],b=src[index[i+1]],c=src[index[i+2]];
    if(offsets[a]||offsets[b]||offsets[c]){affected.add(a);affected.add(b);affected.add(c);}
  }
  const slot=new Int32Array(offsets.length).fill(-1);
  let cursor=0;for(const i of affected)slot[i]=cursor++;
  const normalVerts=[];
  for(let i=0;i<src.length;i++)if(slot[src[i]]>=0)normalVerts.push(i);
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    if(affected.has(src[a])||affected.has(src[b])||affected.has(src[c]))face.push(a,b,c);
  }
  const oldSum=new Float64Array(affected.size*3),newSum=new Float64Array(oldSum.length);
  const pos=new THREE.BufferAttribute(new Float32Array(base.attributes.position.array.length),3).setUsage(THREE.DynamicDrawUsage);
  const nrm=new THREE.BufferAttribute(new Float32Array(base.attributes.normal.array.length),3).setUsage(THREE.DynamicDrawUsage);
  for(const g of [near,far]){g.setAttribute("position",pos);g.setAttribute("normal",nrm);}
  // Sum area-weighted face normals for the changed one-ring. Add only the
  // difference to the original skinned normals; preserve its other smoothing.
  function accumulate(out,p,a,b,c){
    const i=3*a,j=3*b,k=3*c;
    const ux=p[j]-p[i],uy=p[j+1]-p[i+1],uz=p[j+2]-p[i+2];
    const vx=p[k]-p[i],vy=p[k+1]-p[i+1],vz=p[k+2]-p[i+2];
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    for(let r=0;r<3;r++){
      const id=slot[src[r===0?a:r===1?b:c]];
      if(id>=0){out[3*id]+=x;out[3*id+1]+=y;out[3*id+2]+=z;}
    }
  }
  return function update(){
    const p0=base.attributes.position.array,n0=base.attributes.normal.array,p=pos.array,n=nrm.array;
    p.set(p0);n.set(n0);
    for(const i of moved){const j=3*i,d=offsets[src[i]];p[j]+=d*n0[j];p[j+1]+=d*n0[j+1];p[j+2]+=d*n0[j+2];}
    oldSum.fill(0);newSum.fill(0);
    for(let i=0;i<face.length;i+=3){
      accumulate(oldSum,p0,face[i],face[i+1],face[i+2]);
      accumulate(newSum,p,face[i],face[i+1],face[i+2]);
    }
    for(const i of normalVerts){
      const j=3*i,k=3*slot[src[i]],a=Math.hypot(oldSum[k],oldSum[k+1],oldSum[k+2]),b=Math.hypot(newSum[k],newSum[k+1],newSum[k+2]);
      if(a<1e-14||b<1e-14)continue;
      const x=n0[j]+newSum[k]/b-oldSum[k]/a,y=n0[j+1]+newSum[k+1]/b-oldSum[k+1]/a,z=n0[j+2]+newSum[k+2]/b-oldSum[k+2]/a;
      const l=Math.hypot(x,y,z)||1;n[j]=x/l;n[j+1]=y/l;n[j+2]=z/l;
    }
    pos.needsUpdate=nrm.needsUpdate=true;
  };
}
