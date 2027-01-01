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
  function surface(index, groups) {
    const g = new THREE.BufferGeometry();
    g.attributes = {...geometry.attributes};
    g.setIndex(new THREE.BufferAttribute(index,1));
    // Only the body group has collapsed faces. Preserve the original hand and
    // foot index ranges, then draw the appended repair as part of the body.
    const end=index.length-6336;
    let offset=end-groups.slice(1).reduce((sum,[,count])=>sum+count,0);
    g.addGroup(0,offset,groups[0][0]);
    for (const [slot,count] of groups.slice(1)) {
      g.addGroup(offset,count,slot);
      offset+=count;
    }
    g.addGroup(end,index.length-end,groups[0][0]);
    return g;
  }
  const material = new THREE.ShaderMaterial({
    name:"Illustrated figure",
    vertexShader:`
      varying vec3 vN;
      varying vec3 vView;
      void main(){
        vec4 pos = modelViewMatrix * vec4(position,1.);
        vN = normalMatrix * normal;
        vView = -pos.xyz;
        gl_Position = projectionMatrix * pos;
      }`,
    fragmentShader:`
      varying vec3 vN;
      varying vec3 vView;
      void main(){
        vec3 n=normalize(vN), v=normalize(vView);
        float light=dot(n,normalize(vec3(-.46,.68,.61)));
        float a=clamp(dot(n,v),0.,1.);
        float w=max(fwidth(light)*.7,.025);
        vec3 c=mix(vec3(.115,.042,.065),vec3(.335,.135,.12),smoothstep(-.28-w,-.28+w,light));
        c=mix(c,vec3(.65,.315,.205),smoothstep(.19-w,.19+w,light));
        c=mix(c,vec3(.94,.615,.406),smoothstep(.74-w,.74+w,light));
        c+=vec3(.36,.23,.16)*pow(1.-a,3.)*max(0.,n.x);
        c=mix(vec3(.055,.022,.036),c,smoothstep(.035,.18,a));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  return {
    near:surface(indices.near,geometry.groups.map(g=>[g.materialIndex,g.count])),
    far:surface(indices.far,farGroups),
    material:[material,...originals.slice(1)]
  };
}
