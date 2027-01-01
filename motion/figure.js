// Index repair for the archived rig. No replacement vertex positions or skin weights.
// Resolve UV splits per face, preserving the existing body texture atlas.
export function completeSurface({rest, bSrc, bIdx, bUv, bodyFar, tri}) {
  const n = rest.length / 3;
  if (!Number.isSafeInteger(n ** 3)) throw Error("Unsupported vertex count");
  if (!bUv || bUv.length !== 2*bSrc.length) throw Error("Missing body UVs");
  const renderIds = new Map();
  bSrc.forEach((v, i) => {
    let list=renderIds.get(v);
    if (!list) renderIds.set(v,list=[]);
    list.push(i);
  });
  // Source vertices can have multiple atlas coordinates at a seam.
  // Select a non-degenerate triangle with the smallest UV edge span,
  // instead of arbitrarily using the last duplicate of each vertex.
  function uvDistance2(a,b) {
    return (bUv[2*a]-bUv[2*b])**2+(bUv[2*a+1]-bUv[2*b+1])**2;
  }
  function chooseFace(a,b,c) {
    let best=null, bestMax=Infinity, bestSum=Infinity;
    for (const i of renderIds.get(a)) for (const j of renderIds.get(b)) for (const k of renderIds.get(c)) {
      const area=(bUv[2*j]-bUv[2*i])*(bUv[2*k+1]-bUv[2*i+1])-
                 (bUv[2*j+1]-bUv[2*i+1])*(bUv[2*k]-bUv[2*i]);
      if (!area) continue;
      const ab=uvDistance2(i,j),bc=uvDistance2(j,k),ca=uvDistance2(k,i);
      const max=Math.max(ab,bc,ca),sum=ab+bc+ca;
      if (max<bestMax || (max===bestMax && sum<bestSum)) {
        best=[i,j,k]; bestMax=max; bestSum=sum;
      }
    }
    if (!best) throw Error("Restored face has no valid atlas coordinates");
    return best;
  }
  function key(a,b,c) {
    const lo = Math.min(a,b,c), hi = Math.max(a,b,c);
    return (lo*n + (a+b+c-lo-hi))*n + hi;
  }
  const seen = new Set();
  const base = [];
  for (let i=0; i<bIdx.length; i+=3) {
    const a=bIdx[i], b=bIdx[i+1], c=bIdx[i+2];
    if (a===b || b===c || a===c) continue;
    seen.add(key(bSrc[a],bSrc[b],bSrc[c]));
    base.push(a,b,c);
  }
  const recovered = [];
  for (let i=0; i<tri.length; i+=3) {
    const a=tri[i], b=tri[i+1], c=tri[i+2];
    if (!renderIds.has(a) || !renderIds.has(b) || !renderIds.has(c)) continue;
    if (!seen.has(key(a,b,c))) recovered.push(...chooseFace(a,b,c));
  }
  // Reject a mismatched asset build instead of drawing unverified patches.
  if (recovered.length!==6336 || base.length+recovered.length!==bIdx.length)
    throw Error("Unexpected body topology");
  const far = [];
  for (let i=0; i<bodyFar.length; i+=3) {
    const a=bodyFar[i], b=bodyFar[i+1], c=bodyFar[i+2];
    if (a!==b && b!==c && a!==c) far.push(a,b,c);
  }
  // Keep the original far index set available, but the uncovered renderer
  // uses the complete high-resolution shell at all distances.
  return {near:Uint32Array.from(base.concat(recovered)),far:Uint32Array.from(far.concat(recovered))};
}

export function createFigure(THREE, data, geometry, farGroups, originals) {
  // The original loader adds seam triangles where the head joins the neck.
  const indices = completeSurface({...data, bIdx:geometry.index.array});
  // Keep the original draw order and material ranges. Only replace collapsed
  // slots in the body group, so the actual renderer can retain g0 and its
  // original live WASM-backed position/normal BufferAttributes.
  const stableIndex=geometry.index.array.slice();
  const repaired=indices.near.subarray(indices.near.length-6336);
  const body=geometry.groups[0];
  let at=0;
  for(let i=0;i<stableIndex.length;i+=3){
    const a=stableIndex[i],b=stableIndex[i+1],c=stableIndex[i+2];
    if(a!==b&&b!==c&&a!==c)continue;
    if(i<body.start||i>=body.start+body.count||at>=repaired.length)
      throw Error("Unexpected collapsed body face");
    stableIndex.set(repaired.subarray(at,at+3),i);
    at+=3;
  }
  if(at!==repaired.length)throw Error("Incomplete body index repair");
  // Metadata-only geometry for texture rasterization and attribute generation.
  // It is not substituted for g0 at draw time.
  const near=new THREE.BufferGeometry();
  near.attributes={...geometry.attributes};
  near.setIndex(new THREE.BufferAttribute(stableIndex,1));
  for(const g of geometry.groups)near.addGroup(g.start,g.count,g.materialIndex);
  // Independent illustrative material, lit from the actual skin colour and
  // tangent-space relief rather than a fixed, nearly black rim palette.
  const material = new THREE.ShaderMaterial({
    name:"Force shader — soft studio",
    uniforms:{
      uSkinMap:{value:originals[0].map},
      uReliefMap:{value:originals[0].normalMap}
    },
    vertexShader:`
      varying vec3 vN;
      varying vec3 vView;
      varying vec2 vSkinUV;
      void main(){
        vec4 pos = modelViewMatrix * vec4(position,1.);
        vN = normalMatrix * normal;
        vView = -pos.xyz;
        vSkinUV=uv;
        gl_Position = projectionMatrix * pos;
      }`,
    fragmentShader:`
      uniform sampler2D uSkinMap,uReliefMap;
      varying vec3 vN;
      varying vec3 vView;
      varying vec2 vSkinUV;
      void main(){
        vec3 n=normalize(vN), v=normalize(vView);
        vec3 p=-vView;
        vec3 px=dFdx(p),py=dFdy(p);
        vec2 ux=dFdx(vSkinUV),uy=dFdy(vSkinUV);
        vec3 a=cross(py,n),b=cross(n,px);
        vec3 t=a*ux.x+b*uy.x,bt=a*ux.y+b*uy.y;
        float mag=max(dot(t,t),dot(bt,bt));
        vec3 relief=texture2D(uReliefMap,vSkinUV).rgb;
        if(mag>1.e-16){
          vec2 slopes=(relief.rg*255.-128.)/127.;
          n=normalize(n+(t*slopes.x+bt*slopes.y)*inversesqrt(mag));
        }
        vec3 key=normalize(vec3(-.46,.68,.61));
        float diffuse=max(dot(n,key),0.);
        float fill=max(dot(n,normalize(vec3(.62,.16,.77))),0.);
        float bands=.5*diffuse+.5*smoothstep(.12,.84,diffuse);
        float rim=pow(1.-max(dot(n,v),0.),3.)*max(n.x,0.);
        vec3 skin=texture2D(uSkinMap,vSkinUV).rgb;
        float openness=mix(.82,1.,relief.b);
        vec3 color=skin*(.68+.28*bands+.12*fill)*openness;
        color+=skin*.09*rim;
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  return {near,material:[material,...originals.slice(1)]};
}
