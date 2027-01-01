// Display calibration works on the real reflected radiance. In particular,
// do not substitute the albedo for outgoingLight: that removes shadow,
// material roughness, cloth folds and the renderer's original light transport.
export const posterGradeGLSL = `
vec3 posterGrade(vec3 radiance, vec3 albedo) {
  const vec3 luminance = vec3(0.2126, 0.7152, 0.0722);
  // Reference was measured from the user's original PBR screenshot at 114%.
  vec3 lit = max(radiance, vec3(0.0)) * 1.14;
  float source = dot(lit, luminance);
  float base = max(dot(max(albedo, vec3(0.0)), luminance), 0.025);
  float irradiance = max(source / base, 0.012);
  // A bounded, monotonic relative-exposure curve. Deep shadow remains dark;
  // material hue and every actual light/shadow feature are retained.
  float gain = clamp(1.46 * pow(irradiance, -0.35), 0.86, 3.60);
  return lit * gain;
}
`;

// Standalone Force shader: a real directional key, weaker opposed fill and
// packed surface openness. It is not used to override the physical material.
export const posterStudioGLSL = `
vec3 posterStudio(vec3 albedo, vec3 n, float openness, float cloth) {
  n = normalize(n);
  float key = max(dot(n, normalize(vec3(-0.50, 0.58, 0.64))), 0.0);
  float fill = max(dot(n, normalize(vec3(0.60, 0.18, 0.78))), 0.0);
  float bounce = 0.5 + 0.5 * n.y;
  float light = 0.29 + 0.66 * key + 0.20 * fill + 0.06 * bounce;
  float contact = mix(0.55, 1.0, smoothstep(0.04, 0.72, openness));
  return max(albedo, vec3(0.0)) * light * contact;
}
`;

export function installPosterStudio(shader, kind) {
  const source = shader.fragmentShader;
  const albedo = kind === "cloth"
    ? "diffuse * (1.0 + heather(pat)) * (1.0 + thread(vSeam, fs, normalize(vNormal)))"
    : kind === "face" ? "diffuseColor.rgb"
    : "texture2D(map, vMapUv).rgb";
  if (!source.includes("#include <opaque_fragment>") || !source.includes("#include <common>"))
    throw Error("Poster grade shader anchor missing");
  shader.fragmentShader = source.replace("#include <common>",
    "#include <common>\n" + posterGradeGLSL)
    .replace("#include <opaque_fragment>", `
      // Preserve the existing final PBR/shadow/cloth/skin result.
      outgoingLight = posterGrade(outgoingLight, ${albedo});
      #include <opaque_fragment>
    `);
}
