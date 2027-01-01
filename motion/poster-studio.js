// Neutral studio illuminance calibrated to the existing loading poster.
// Inputs are linear RGB albedo and the actual shaded world-space normal.
// The same curve is used by the physical and independently forced shader.
export const posterStudioGLSL = `
vec3 posterStudio(vec3 albedo, vec3 n, float openness, float cloth) {
  n = normalize(n);
  float key = max(dot(n, normalize(vec3(-0.48, 0.58, 0.66))), 0.0);
  float fill = max(dot(n, normalize(vec3(0.58, 0.20, 0.79))), 0.0);
  float light = 0.76 + 0.25 * key + 0.10 * fill;
  float contact = mix(0.86, 1.0, smoothstep(0.04, 0.66, openness));
  vec3 calibration = mix(vec3(1.050, 1.075, 1.075), vec3(0.92, 0.89, 0.86), cloth);
  return max(albedo, vec3(0.0)) * calibration * light * contact;
}
`;

// Three's physical material has already applied several skin/cloth energy
// compensation and ambient-occlusion stages by this point. Evaluate the
// display lighting from the original albedo instead of adding light on
// top of a diffuse component that had already been artificially reduced.
// Keep the material's normal relief, texture and a restrained real highlight.
export function installPosterStudio(shader, kind) {
  const source = shader.fragmentShader;
  const albedo = kind === "cloth"
    ? "diffuse * (1.0 + heather(pat)) * (1.0 + thread(vSeam, fs, normalize(vNormal)))"
    : kind === "face" ? "diffuseColor.rgb * vec3(0.84, 0.89, 0.95)"
    : "texture2D(map, vMapUv).rgb";
  const cloth = kind === "cloth" ? "1.0" : "0.0";
  if (!source.includes("#include <opaque_fragment>") || !source.includes("#include <common>")) {
    throw Error("Poster studio shader anchor missing");
  }
  shader.fragmentShader = source.replace("#include <common>",
    "#include <common>\n" + posterStudioGLSL)
    .replace("#include <opaque_fragment>", `
      vec3 posterAlbedo = ${albedo};
      vec3 posterWorldNormal = normalize(normal * mat3(viewMatrix));
      vec3 posterSpec = max(reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(0.0));
      outgoingLight = posterStudio(posterAlbedo, posterWorldNormal, open, ${cloth})
                     + min(posterSpec, posterAlbedo * 0.012);
      outgoingLight *= face;
      #include <opaque_fragment>
    `);
}
