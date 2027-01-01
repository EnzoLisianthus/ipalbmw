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

Clothes defaults to on. Force shader defaults to off and independently selects a soft, illustrative body shader rather than the original physical skin material. Both modes sample the actual diffuse atlas and packed tangent-space relief; the Force shader uses bounded soft key/fill, not the previous hard dark-rim palette. The face, ears, hands and feet retain their original materials. Desktop studio lighting removes inherited lens attenuation (dimensionless dim=2.3), which previously extrapolated past its intended blend range. The lens blend is clamped in both film passes. Default exposure remains 114%; existing key/fill strength, contrast controls and mobile dim=0 are unchanged.

With Clothes off, 2,112 previously collapsed triangles are restored from the physics surface and use seam-compatible nondegenerate UV coordinates. Full-resolution geometry is retained, including shadow and near-light passes. A render-only torso contour correction follows current skinned normals: the existing licensed superficial muscle surfaces are ray-intersected from rest-pose skin vertices; local muscle-to-skin distance contrast is smoothed and limited to 1.5 mm. Only 2,924 source vertices in a feathered mid-torso region are affected. The correction does not modify skinning, collision geometry, or simulation; adjacent face-normal changes are accumulated per source vertex to avoid UV-seam cracks. It is an approximation of existing underlying geometry, not a reconstruction of missing anatomical structures.

Both diffuse and packed relief maps receive bounded procedural detail only in previously covered UV regions. Original B-channel ambient openness and alpha are preserved; R/G encode signed tangent slopes. Maps are decoded sequentially, cached, and selected independently of Force shader, even when toggled during loading. Clothes on restores both original maps, garment tint and original geometry. The repaired surface restores original unweighted ambient openness; garment-derived capsule tint is disabled only while Clothes is off. All original source assets remain unchanged.

## Touch Lab

On desktop, use **Touch on** in the Body section. On mobile, open the **Body** tab first. Drag or press a point on the skin mesh to excite a locally weighted damped spring. Release it to let the deformation settle. Up to four finger contacts can act independently. Frequency, radius, and damping can be adjusted; Reset clears contact state. Turn Touch off to restore the original drag/orbit behaviour. Touch Lab uses the high-resolution skin mesh while active.

The input uses ray casting against the rendered skin, maps the hit to the underlying skinning vertex, selects neighbouring bind-pose vertices, and applies a damped spring displacement to the upstream skinned body buffer before normal recalculation and the cloth pass. This is an experimental interaction layer, not a validated biomechanical or medical model.

## Sources and attribution

- Human in Motion: https://human-in-motion.ai/ — original application, anatomy, models, animation, and rendering resources. Original credits, copyright notices and terms are retained.
- Muscle/bone/soft-body assets: see licenses/muscles-and-bones.txt. The separately published OBJ is in licenses/muscles-and-bones.obj. The derived torso-contour data is CC BY-SA 4.0: Écorché (Charleeh/ecorche), based on BodyParts3D (Database Center for Life Science, CC BY 4.0) and Z-Anatomy (Gauthier Kervyn, CC BY-SA 4.0), reshaped for the original body. The source anatomy checksum and method are included in torso-contour.js. See https://creativecommons.org/licenses/by-sa/4.0/.
- Touch approach: Booboink, https://github.com/SlimeCodex/Booboink, MIT; see licenses/booboink-MIT.txt. No Booboink figure or interface is imported.
- The original music and piano samples are intentionally excluded; soundtrack synthesis/playback logic is removed, so this snapshot has no music dependency.

No external resource requests are required for the archived renderer. Explicit external links (credits) still open their respective sites. The archive adds no telemetry or server APIs. A noindex directive is included, but it is not access control.

`sha256sum -c archive.sha256` verifies the files included in this snapshot.
