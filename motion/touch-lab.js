/*
 * Touch Lab — local interactive soft-tissue experiment.
 * Inspired by the damped spring / pointer impulse approach in Booboink
 * (c) 2026 SlimeCodex, MIT. See licenses/booboink-MIT.txt.
 * Adapts the technique to the Human in Motion vertex pipeline; does not
 * import the original figure, textures, or interface.
 */
const STEP_HZ = 240;
const DRAG_GAIN = 6;
const MAX_TRAVEL = 0.065;
const MAX_CONTACTS = 4;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function advanceSpring(s, dt, hz, damping) {
  const n = Math.max(1, Math.ceil(Math.min(dt, 0.05) * STEP_HZ));
  const h = Math.min(dt, 0.05) / n;
  const w = 2 * Math.PI * hz;
  for (let i = 0; i < n; i++) {
    const stretch = 1 + (s.x.length() / MAX_TRAVEL) ** 2;
    s.force.copy(s.target).addScaledVector(s.x, -1)
      .multiplyScalar(w * w * stretch)
      .addScaledVector(s.v, -2 * damping * w);
    s.v.addScaledVector(s.force, h);
    s.x.addScaledVector(s.v, h).clampLength(0, MAX_TRAVEL);
    s.v.clampLength(0, 2);
  }
}

export function createTouchLab({THREE, canvas, camera, mesh, body, source, viewport = ()=>[1,1], canTouch}) {
  const pointers = new Map(), patches = [];
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const delta = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const normal = new THREE.Vector3(), normalMat = new THREE.Matrix3();
  const btn = document.getElementById("touch-toggle");
  const hzInput = document.getElementById("touch-hz");
  const radiusInput = document.getElementById("touch-radius");
  const dampingInput = document.getElementById("touch-damping");
  const clearBtn = document.getElementById("touch-reset");
  const indicator = document.getElementById("touch-indicator");
  let enabled = false, endAt = -Infinity, frameCount = 0, peak = 0, lastPicked = -1;
  let hz = 3.2, damping = .32, radius = .09;

  function updateUI() {
    btn.setAttribute("aria-pressed", String(enabled));
    btn.textContent = enabled ? "Touch on" : "Touch off";
    indicator.hidden = !enabled;
    canvas.style.cursor = enabled ? "crosshair" : "";
  }
  function reset() {
    for (const id of pointers.keys()) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    pointers.clear();
    patches.length = 0;
    peak = 0;
  }
  function setEnabled(on) { enabled = !!on; if (!enabled) reset(); updateUI(); }
  btn.addEventListener("click", () => setEnabled(!enabled));
  clearBtn.addEventListener("click", reset);
  hzInput.addEventListener("input", () => {
    hz = +hzInput.value; document.getElementById("touch-hz-value").textContent = hz.toFixed(1) + " Hz";
  });
  radiusInput.addEventListener("input", () => {
    radius = +radiusInput.value / 100; document.getElementById("touch-radius-value").textContent = radiusInput.value + " cm";
  });
  dampingInput.addEventListener("input", () => {
    damping = +dampingInput.value; document.getElementById("touch-damping-value").textContent = damping.toFixed(2);
  });

  function pick(e) {
    if (!enabled || !canTouch() || !mesh.visible || !mesh.material) return null;
    const rect = canvas.getBoundingClientRect();
    const [fx,fy] = viewport() || [1,1];
    const w=rect.width*fx,h=rect.height*fy;
    const dx=e.clientX-rect.left,dy=e.clientY-rect.top;
    if(dx<0||dy<0||dx>w||dy>h||w<=0||h<=0)return null;
    ndc.set(2*dx/w-1,1-2*dy/h);
    mesh.updateWorldMatrix(true, false);
    mesh.geometry.computeBoundingSphere();
    if(mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit?.face) return null;
    const indices = source();
    let nearest = hit.face.a, best = Infinity;
    const pos = mesh.geometry.attributes.position;
    const check = new THREE.Vector3();
    for (const index of [hit.face.a, hit.face.b, hit.face.c]) {
      check.fromBufferAttribute(pos, index).applyMatrix4(mesh.matrixWorld);
      const d = check.distanceToSquared(hit.point);
      if (d < best) { nearest = index; best = d; }
    }
    const anchor = indices[nearest];
    if (!Number.isInteger(anchor) || anchor < 0 || anchor >= body.rig.nV) return null;
    normalMat.getNormalMatrix(mesh.matrixWorld);
    normal.copy(hit.face.normal).applyNormalMatrix(normalMat);
    return {anchor, normal:normal.clone(), depth:hit.distance};
  }

  function makePatch(hit, e) {
    // Select neighbouring surface vertices in the bind pose, so the
    // pressure footprint follows moving limbs instead of sliding in world space.
    const rest = body.rig.b.rest, a = 3 * hit.anchor;
    const cx = rest[a], cy = rest[a+1], cz = rest[a+2];
    const indices = [], weights = [], rr = radius*radius;
    for (let j = 0; j < rest.length; j += 3) {
      const d2 = (rest[j]-cx)**2 + (rest[j+1]-cy)**2 + (rest[j+2]-cz)**2;
      if (d2 >= rr) continue;
      const t = 1 - Math.sqrt(d2 / rr);
      indices.push(j); weights.push(t*t*(3-2*t));
    }
    const pressure = e.pointerType === "mouse" ? .5 : clamp(e.pressure || .5, .1, 1);
    const target = hit.normal.clone().multiplyScalar(-.014 * pressure);
    return {
      anchor:hit.anchor, normal:hit.normal, depth:hit.depth,
      indices:Uint32Array.from(indices), weights:Float32Array.from(weights),
      x:new THREE.Vector3(), v:new THREE.Vector3(), target,
      force:new THREE.Vector3(), held:true, px:e.clientX, py:e.clientY
    };
  }
  const capture = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  canvas.addEventListener("pointerdown", e => {
    if (e.button > 0 || e.shiftKey || pointers.size >= MAX_CONTACTS) return;
    const hit = pick(e); if (!hit) return;
    capture(e);
    if (patches.length >= 12) {
      const index = patches.findIndex(p=>!p.held);
      if (index >= 0) patches.splice(index,1);
    }
    const s = makePatch(hit,e);
    if (!s.indices.length) return;
    lastPicked = s.anchor;
    patches.push(s); pointers.set(e.pointerId,s);
    canvas.setPointerCapture(e.pointerId);
  }, {capture:true, passive:false});
  canvas.addEventListener("pointermove", e => {
    const s = pointers.get(e.pointerId); if (!s) return;
    capture(e);
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld,0).normalize();
    up.setFromMatrixColumn(camera.matrixWorld,1).normalize();
    const rect = canvas.getBoundingClientRect();
    const distance = Math.max(.1, camera.position.distanceTo(delta.fromArray(body.P,3*s.anchor)));
    const mpp = 2 * Math.tan(camera.fov * Math.PI / 360) * distance / Math.max(rect.height*(viewport()?.[1]||1),1);
    const dx = (e.clientX-s.px)*mpp, dy = (s.py-e.clientY)*mpp;
    delta.copy(right).multiplyScalar(dx).addScaledVector(up,dy);
    s.v.addScaledVector(delta,DRAG_GAIN).clampLength(0,2);
    s.target.addScaledVector(delta,.65).clampLength(0,MAX_TRAVEL*.65);
    s.px=e.clientX; s.py=e.clientY;
  }, {capture:true, passive:false});
  function release(e) {
    const s = pointers.get(e.pointerId); if (!s) return;
    pointers.delete(e.pointerId); s.held=false; s.target.set(0,0,0); endAt=performance.now();
    if (e.type !== "lostpointercapture") capture(e);
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) canvas.addEventListener(type,release,{capture:true,passive:false});
  canvas.addEventListener("click",e=>{if(enabled && performance.now()-endAt<350)capture(e);},{capture:true,passive:false});
  addEventListener("blur",()=>{for(const s of pointers.values()){s.held=false;s.target.set(0,0,0);}pointers.clear();});
  function apply(dt) {
    if (!enabled || !canTouch() || !patches.length) return;
    dt=clamp(Number.isFinite(dt)?dt:0,0,.05);
    // body.P has just been regenerated by the upstream skinning pass.
    // Apply local damped displacements before normals and cloth are advanced.
    peak = 0;
    for (const s of patches) {
      advanceSpring(s,dt,hz,damping);
      peak=Math.max(peak,s.x.length());
      for(let i=0;i<s.indices.length;i++){
        const j=s.indices[i],w=s.weights[i];
        body.P[j]   += s.x.x*w;
        body.P[j+1] += s.x.y*w;
        body.P[j+2] += s.x.z*w;
      }
    }
    for(let i=patches.length-1;i>=0;i--){
      const s=patches[i];
      if(!s.held && s.x.lengthSq()<1e-8 && s.v.lengthSq()<1e-6)patches.splice(i,1);
    }
    frameCount++;
  }
  updateUI();
  return {get enabled(){return enabled;},get active(){return enabled&&patches.length>0;},setEnabled,reset,apply,
    get stats(){return {enabled,contacts:pointers.size,patches:patches.length,frameCount,peakDisplacement:peak,lastPicked};}};
}
