// Index repair for the archived rig. No replacement vertex positions or skin weights.
// Resolve UV splits by source ID; the illustrated surface has no texture seams.
export function completeSurface({rest, bSrc, bIdx, bodyFar, tri}) {
  const n = rest.length / 3;
  if (!Number.isSafeInteger(n ** 3)) throw Error("Unsupported vertex count");
  const renderId = new Int32Array(n).fill(-1);
  bSrc.forEach((v, i) => { renderId[v] = i; });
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
    if (renderId[a]<0 || renderId[b]<0 || renderId[c]<0) continue;
    if (!seen.has(key(a,b,c))) recovered.push(renderId[a],renderId[b],renderId[c]);
  }
  // Reject a mismatched asset build instead of drawing unverified patches.
  if (recovered.length!==6336 || base.length+recovered.length!==bIdx.length)
    throw Error("Unexpected body topology");
  const far = [];
  for (let i=0; i<bodyFar.length; i+=3) {
    const a=bodyFar[i], b=bodyFar[i+1], c=bodyFar[i+2];
    if (a!==b && b!==c && a!==c) far.push(a,b,c);
  }
  // The near and far shells have the same three boundary loops.
  return {near:Uint32Array.from(base.concat(recovered)),far:Uint32Array.from(far.concat(recovered))};
}

export function createFigure(THREE, data, geometry, farGroups, originals) {
  // The original loader adds seam triangles where the head joins the neck.
  const indices = completeSurface({...data, bIdx:geometry.index.array});
  function surface(index, groups) {
    const g = new THREE.BufferGeometry();
    g.attributes = geometry.attributes;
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
