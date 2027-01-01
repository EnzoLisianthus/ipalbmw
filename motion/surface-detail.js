// Local diffuse and signed normal-slope refinement for the previously covered surface.
// The original texture, skin weights and vertex topology are not overwritten.
const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp01(x);return x*x*(3-2*x);};

function hash(x,y,seed){
  let h=Math.imul(x,374761393)^Math.imul(y,668265263)^seed;
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967295-.5;
}
function noise(x,y,cell,seed){
  const a=Math.floor(x/cell),b=Math.floor(y/cell);
  const u=smooth(x/cell-a),v=smooth(y/cell-b);
  const p=hash(a,b,seed)*(1-u)+hash(a+1,b,seed)*u;
  const q=hash(a,b+1,seed)*(1-u)+hash(a+1,b+1,seed)*u;
  return p*(1-v)+q*v;
}

// Rasterize only the body material's covered UV triangles. Reject long atlas
// jumps (including original neck seam bridge triangles), not spatial edges.
export function buildCoveredMask(data, geometry, size, flipY){
  const raw=document.createElement("canvas");
  raw.width=raw.height=size;
  const ctx=raw.getContext("2d");
  const {bUv:uv,bTuck:tuck,bEdge:edge}=data;
  const idx=geometry.index.array;
  const paths=Array.from({length:16},()=>new Path2D());
  // bEdge records the deep garment interior, but can be zero at the
  // upper torso even when a real garment tuck exists. Include the actual
  // tuck displacement and feather it before rasterization.
  const weight=Float32Array.from(edge,(e,i)=>tuck[i]?Math.max(smooth((e-6)/21),.78*smooth((tuck[i]-35)/300)):0);
  const xy=i=>[uv[2*i]/65535*size,(flipY?1-uv[2*i+1]/65535:uv[2*i+1]/65535)*size];
  for(const group of geometry.groups){
    if(group.materialIndex!==0)continue;
    for(let j=group.start;j<group.start+group.count;j+=3){
      const a=idx[j],b=idx[j+1],c=idx[j+2];
      const level=Math.round(15*(weight[a]+weight[b]+weight[c])/3);
      if(!level)continue;
      const A=xy(a),B=xy(b),C=xy(c);
      if(Math.max(Math.hypot(A[0]-B[0],A[1]-B[1]),Math.hypot(B[0]-C[0],B[1]-C[1]),Math.hypot(C[0]-A[0],C[1]-A[1]))>size*.06)continue;
      const p=paths[level];p.moveTo(...A);p.lineTo(...B);p.lineTo(...C);p.closePath();
    }
  }
  // One fill per level prevents excessive rasterization cost.
  ctx.fillStyle="#fff";
  for(let i=1;i<16;i++){ctx.globalAlpha=i/15;ctx.fill(paths[i]);}
  const feather=document.createElement("canvas");
  feather.width=feather.height=size;
  const fc=feather.getContext("2d",{willReadFrequently:true});
  fc.filter="blur(1.5px)";
  fc.drawImage(raw,0,0);
  return fc.getImageData(0,0,size,size).data;
}

export function applySkinDetail(pixels,width,height,mask,size){
  // Deterministic, low-amplitude multiscale grain: not an invented anatomical
  // feature. Leave the original colour and alpha unchanged outside the mask.
  const scale=width/2048;
  let changed=0;
  for(let y=0;y<height;y++){
    const my=Math.min(size-1,Math.floor(y*size/height));
    for(let x=0;x<width;x++){
      const mx=Math.min(size-1,Math.floor(x*size/width));
      const w=mask[4*(my*size+mx)+3]/255;
      if(w<.01)continue;
      const xx=x/scale,yy=y/scale;
      const fine=hash(Math.floor(xx),Math.floor(yy),19433);
      const grain=2.8*noise(xx,yy,3,8429)+3.8*noise(xx,yy,17,19763)+1.7*fine;
      const warmth=1.8*noise(xx,yy,29,7311);
      const i=4*(y*width+x);
      pixels[i]+=w*(grain+warmth);
      pixels[i+1]+=w*(grain-warmth*.25);
      pixels[i+2]+=w*(grain-warmth*.5);
      changed++;
    }
  }
  return changed;
}

// Analytic slopes of a deterministic, smooth height field. The archive
// encodes signed tangent slopes in R/G and ambient openness in B. Do not
// convert this packed texture into a conventional RGB normal map.
function gradient(x,y,cell,seed){
  const a=Math.floor(x/cell),b=Math.floor(y/cell);
  const fx=x/cell-a,fy=y/cell-b,u=smooth(fx),v=smooth(fy);
  const p=hash(a,b,seed),q=hash(a+1,b,seed),r=hash(a,b+1,seed),s=hash(a+1,b+1,seed);
  return [(q-p+(s-r-q+p)*v)*6*fx*(1-fx),
          (r-p+(s-q-r+p)*u)*6*fy*(1-fy)];
}
export function applyReliefDetail(pixels,width,height,mask,size,flipY){
  const scale=width/2048;
  let changed=0;
  for(let y=0;y<height;y++){
    const my=Math.min(size-1,Math.floor(y*size/height));
    for(let x=0;x<width;x++){
      const mx=Math.min(size-1,Math.floor(x*size/width)),i=4*(y*width+x);
      const weight=mask[4*(my*size+mx)+3]/255;
      if(weight<.01)continue;
      const w=weight*(1-smooth((Math.hypot(pixels[i]-128,pixels[i+1]-128)-3)/14));
      if(w<.01)continue;
      const a=gradient(x/scale,y/scale,3.2,24957),b=gradient(x/scale,y/scale,8.5,34157);
      const dx=Math.max(-12,Math.min(12,10*a[0]+4*b[0]));
      const dy=Math.max(-12,Math.min(12,10*a[1]+4*b[1]));
      pixels[i]+=w*dx;pixels[i+1]+=w*dy*(flipY?-1:1);
      // Preserve ambient openness and alpha exactly.
      changed++;
    }
  }
  return changed;
}

export function createCoveredSkinDetail(THREE,source,data,geometry,image=source.image,relief=false){
  const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
  if(!width||!height)throw Error("Body texture not ready");
  const size=Math.min(1024,width,height);
  const mask=buildCoveredMask(data,geometry,size,source.flipY);
  const canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.drawImage(image,0,0,width,height);
  const frame=ctx.getImageData(0,0,width,height);
  if(relief)applyReliefDetail(frame.data,width,height,mask,size,source.flipY);
  else applySkinDetail(frame.data,width,height,mask,size);
  ctx.putImageData(frame,0,0);
  const map=new THREE.CanvasTexture(canvas);
  // Keep original sampling and colour space, but do not share the source
  // object: assigning an image on a cloned Texture can mutate the original.
  for(const key of ["mapping","channel","wrapS","wrapT","magFilter","minFilter","anisotropy","generateMipmaps","premultiplyAlpha","flipY","unpackAlignment","colorSpace","rotation","matrixAutoUpdate"])map[key]=source[key];
  map.offset.copy(source.offset);map.repeat.copy(source.repeat);
  map.center.copy(source.center);map.matrix.copy(source.matrix);
  map.name=relief?"Covered surface packed relief detail":"Covered surface diffuse detail";
  map.needsUpdate=true;
  return map;
}

// The archive disposes the CPU image from its GPU-backed Texture on upload.
// A newly decoded temporary texture is owned here and never sent to WebGL.
export async function loadCoveredSkinDetail(THREE,loader,source,data,geometry,relief=false){
  const decoded=await loader.loadAsync(source.name);
  try{
    if(decoded.flipY!==source.flipY)throw Error("Body texture orientation changed");
    return createCoveredSkinDetail(THREE,source,data,geometry,decoded.image,relief);
  }finally{
    decoded.dispose();
  }
}

// Decode sequentially to keep peak memory lower, especially on iOS.
export async function loadCoveredSurfaceDetail(THREE,loader,diffuse,relief,data,geometry){
  const map=await loadCoveredSkinDetail(THREE,loader,diffuse,data,geometry);
  try{
    const normalMap=await loadCoveredSkinDetail(THREE,loader,relief,data,geometry,true);
    return {map,normalMap};
  }catch(error){map.dispose();throw error;}
}
