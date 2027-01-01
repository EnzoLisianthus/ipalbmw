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

Clothes defaults to on. Force shader defaults to off and independently selects a soft, illustrative body shader rather than the original physical skin material. Both modes sample the actual diffuse atlas and packed tangent-space relief. The original skin/cloth lighting accumulated capsule openness, screen-space contact, floor and grazing-angle attenuation; a bounded secondary studio softbox now supplies missing diffuse irradiance **after** those stages, using the actual shaded normal and albedo, preserving existing highlights and attenuating the added fill in contact areas. Force shader uses a compatible soft key/fill balance. The key is broader, contact contrast reduced, and lens attenuation disabled; the default exposure remains 114%. The loading image is a static poster, not a live render.

With Clothes off, 2,112 previously collapsed triangles are restored in their original body-group slots using seam-compatible nondegenerate UV coordinates. The renderer retains its original geometry object, material ranges, and live WASM-backed position/normal buffers. The donor reference is the **actual SiroinoSotai-derived mannequin from Fabric Simulator**: 44,061 reference vertices, 87,984 triangles. The donor is sectioned at 161 aligned torso heights and 360 angular samples. Each section is scaled to the original body width/depth, then localized shape differences are smoothed, feathered and limited to 7 mm. 6,622 original source vertices receive a render-only normal-direction offset; affected face-normal changes are calculated from the current drawn pose. The correction runs only after a fresh full-resolution WASM gather, using the original dynamic output arrays rather than new GPU buffers. The body rest data, skin weights, collision surface and simulation remain unchanged. This is a donor-guided shape approximation rather than a wholesale replacement model or validated human anatomy. The offline derivation is reproducible with tools/derive-donor-contour.py (NumPy and SciPy; accepts the decoded original body binary, rig JSON and pinned donor asset).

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
