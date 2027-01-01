# Human in Motion · Touch Lab

Personal research snapshot of Human in Motion build 9bffa0b (ver. 0.01.02), captured 2027-01-01 and extended with local soft-tissue touch interaction.

## Run locally

From this directory:
```sh
python -m http.server 8000 --bind 127.0.0.1
```
Open http://127.0.0.1:8000/#still (stationary startup), or http://127.0.0.1:8000/ (original motion demo). WebGL 2, ES modules, WebAssembly, and DecompressionStream are required. Do not open index.html via file://.

The parent repository's existing index.html is untouched. This experiment is independently served at /motion/.

## Appearance

Body has independent Brightness (exposure 70–185%) and Contrast (50–160%) controls. Reset light restores 114% and 100% respectively. Contrast is applied only to the WebGL canvas.

Clothes defaults to on. Force shader defaults to off and independently selects the existing illustrated body shader when on, or the original body material when off. Changing clothing visibility does not change this selection. The face, ears, hands and feet retain their original materials in all four combinations. The body reuses the simulated vertex positions and normals. For this build, 2,112 collapsed triangles are replaced with corresponding faces from the physics surface. Restored faces choose seam-compatible, nondegenerate UV coordinates from the original texture atlas; this avoids interpolation across unrelated atlas regions. Uncovered rendering uses the complete high-resolution surface at all distances, including shadow and near-light geometry, rather than mixing a dense repair patch with a simplified shell. Full vertex simulation remains active while the garment is off. With Clothes off and Force shader off, the original body diffuse atlas is copied once and receives subtle procedural grain only in the previously covered UV areas, feathered at the boundary; the original colour and relief assets remain intact. The repaired surface also rebuilds the curvature/scattering vertex attribute from the complete topology and restores the original unweighted ambient-openness attribute, without retaining the garment-specific attenuation. The texture detail is generated asynchronously from a fresh responsive-resolution decode because the original loader releases CPU image data following GPU upload. The derived map is cached; toggling either appearance setting during generation cannot select the wrong material. Clothes on restores the unmodified diffuse texture. Force shader on retains its existing illustrated look. This is a generic surface refinement, not a reconstruction of anatomical features absent from the source rig or texture atlas. The original clothed model and data files are preserved.

## Touch Lab

On desktop, use **Touch on** in the Body section. On mobile, open the **Body** tab first. Drag or press a point on the skin mesh to excite a locally weighted damped spring. Release it to let the deformation settle. Up to four finger contacts can act independently. Frequency, radius, and damping can be adjusted; Reset clears contact state. Turn Touch off to restore the original drag/orbit behaviour. Touch Lab uses the high-resolution skin mesh while active.

The input uses ray casting against the rendered skin, maps the hit to the underlying skinning vertex, selects neighbouring bind-pose vertices, and applies a damped spring displacement to the upstream skinned body buffer before normal recalculation and the cloth pass. This is an experimental interaction layer, not a validated biomechanical or medical model.

## Sources and attribution

- Human in Motion: https://human-in-motion.ai/ — original application, anatomy, models, animation, and rendering resources. Original credits, copyright notices and terms are retained.
- Muscle/bone/soft-body assets: see licenses/muscles-and-bones.txt. The separately published OBJ is in licenses/muscles-and-bones.obj.
- Touch approach: Booboink, https://github.com/SlimeCodex/Booboink, MIT; see licenses/booboink-MIT.txt. No Booboink figure or interface is imported.
- The original music and piano samples are intentionally excluded; soundtrack synthesis/playback logic is removed, so this snapshot has no music dependency.

No external resource requests are required for the archived renderer. Explicit external links (credits) still open their respective sites. The archive adds no telemetry or server APIs. A noindex directive is included, but it is not access control.

`sha256sum -c archive.sha256` verifies the files included in this snapshot.
