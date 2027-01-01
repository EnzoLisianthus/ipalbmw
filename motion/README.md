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

Body has independent Brightness (exposure 70–185%) and Contrast (50–160%) controls. Reset light restores 100% and 100% respectively. Contrast is applied only to the WebGL canvas.

Clothes defaults to on. Force shader defaults to off and is independent of garment visibility. The loading image is a static poster, not a live render. The previous poster lighting replacement suppressed actual shadows by substituting studio illumination for the final physically shaded radiance. The default physical material now retains the original light transport, reflected diffuse/specular, local occlusion and fabric shading; a bounded monotonic relative-exposure curve grades the final radiance without replacing it. The original material base color acts only as a relative-exposure reference. In a pixel-domain replay of the user's original live screenshot, the median face RGB changes from 148/121/110 to 204/167/153 (poster 205/166/152); the top from 101/100/108 to 138/137/148 (poster 141/139/147). This replay is a color-calibration approximation, not a screenshot of the revised live scene. The Force shader separately retains directional key and fill and packed relief/openness; an EGL/OpenGL ES 3 render of the actual Force fragment on the original mesh yielded exposed-leg median 212/169/148, compared with representative poster 212/172/152. The default exposure remains 100%. Complete browser/iOS scene rendering remains unverified.

With Clothes off, 2,112 previously collapsed triangles are restored in their original body-group slots using seam-compatible nondegenerate UV coordinates. The renderer retains its original geometry object, material ranges, and live WASM-backed position/normal buffers. The donor reference is the **actual SiroinoSotai-derived mannequin from Fabric Simulator**: 44,061 reference vertices, 87,984 triangles. The new fit directly intersects the reference triangle surface at anatomically aligned horizontal sections. It transfers front/back signed depths after aligning lateral landmarks to the target body, instead of applying scaled radial or normal-direction offsets. Depth corrections affect 2,505 source vertices, up to 25.637 mm in the verified rest mesh. At +0.890m height, the posterior midline depth relative to the adjacent surface 70mm from center is 9.5mm originally, 31.1mm after correction, and 37.6mm in the aligned reference. At +1.215m, the anterior section has a 56.3mm midline-to-lateral surface difference after correction versus 39.5mm originally. Neutral-clay before/after software renders and triangle-area and orientation checks were used to reject an earlier fit with abrupt transitions. The correction runs only after a fresh full-resolution WASM gather, rotates the bind-pose correction with the original skin-weighted bone matrices, and updates affected normals on the original dynamic output arrays rather than new GPU buffers. The body rest data, collision surface and simulation remain unchanged; the visible geometry is a donor-guided approximation, not a wholesale model replacement or validated human anatomy. The offline derivation is reproducible with tools/derive-donor-contour.py (NumPy and SciPy; accepts the decoded original body binary, rig JSON and pinned donor asset).

Both diffuse and packed relief maps receive bounded detail in previously covered UV regions. The texture mask combines the deep-garment edge field and actual tuck displacement, allowing refinement on the upper torso as well. Original B-channel ambient openness and alpha are preserved; R/G encode signed tangent slopes. The maps are decoded, cached, and selected independently of Force shader, even when toggled during loading. Clothes on restores the original maps, tint, indices and uncorrected geometry. Full-resolution rendering while Clothes is off is retained.

## Touch Lab

On desktop, use **Touch on** in the Body section. On mobile, open the **Body** tab first. Drag or press a point on the skin mesh to excite a locally weighted damped spring. Release it to let the deformation settle. Up to four finger contacts can act independently. Frequency, radius, and damping can be adjusted; Reset clears contact state. Turn Touch off to restore the original drag/orbit behaviour. Touch Lab uses the high-resolution skin mesh while active.

The input uses ray casting against the rendered skin, maps the hit to the underlying skinning vertex, selects neighbouring bind-pose vertices, and applies a damped spring displacement to the upstream skinned body buffer before normal recalculation and the cloth pass. This is an experimental interaction layer, not a validated biomechanical or medical model.

## Sources and attribution

- Human in Motion: https://human-in-motion.ai/ — original application, anatomy, models, animation, and rendering resources. Original credits, copyright notices and terms are retained.
- Muscle/bone/soft-body assets: see licenses/muscles-and-bones.txt. The separately published OBJ is in licenses/muscles-and-bones.obj. The derived torso-contour data is CC BY-SA 4.0: Écorché (Charleeh/ecorche), based on BodyParts3D (Database Center for Life Science, CC BY 4.0) and Z-Anatomy (Gauthier Kervyn, CC BY-SA 4.0), reshaped for the original body. The source anatomy checksum and method are included in torso-contour.js. See https://creativecommons.org/licenses/by-sa/4.0/.
- Donor mannequin: [SiroinoSotai v1.0 by Siroino Works](https://booth.pm/ja/items/8268676), CC0 1.0; fitted mannequin adaptation by [AiDeNier / Fabric Simulator](https://github.com/gmmsys/Fabric-Simulator), MIT. Source: [assets/body.js](https://github.com/gmmsys/Fabric-Simulator/blob/main/assets/body.js), blob acb268451293eae072b638a5977ea4a582fffefa. Only normalized, fitted contour offsets are incorporated, not the simulator or its clothing. See [its third-party notices](https://github.com/gmmsys/Fabric-Simulator/blob/main/THIRD_PARTY_NOTICES.md) and licenses/fabric-simulator-MIT.txt. No endorsement is implied.
- Touch approach: Booboink, https://github.com/SlimeCodex/Booboink, MIT; see licenses/booboink-MIT.txt. No Booboink figure or interface is imported.
- The original music and piano samples are intentionally excluded; soundtrack synthesis/playback logic is removed, so this snapshot has no music dependency.

No external resource requests are required for the archived renderer. Explicit external links (credits) still open their respective sites. The archive adds no telemetry or server APIs. A noindex directive is included, but it is not access control.

`sha256sum -c archive.sha256` verifies the files included in this snapshot.
