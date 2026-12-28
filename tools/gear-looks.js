// Real-world surfaces for the Gear page. CAD meshes have no texture coordinates, so the fine grain is
// generated (see gear-grain.js) and projected from three sides, at true scale in millimeters.
import {
  CustomBlending, Data3DTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, RedFormat,
  RepeatWrapping, RGBAFormat, Vector3,
} from "three";

// The textures exist from the start, so shaders can be built while the grain is still being worked out.
const textures = {};
["pebble", "speckle", "grain"].forEach((name) => { textures[name] = new DataTexture(null, 1, 1, RGBAFormat); });
export function useGrain(patterns) {
  Object.keys(patterns).forEach((name) => {
    const { size, data } = patterns[name];
    const texture = textures[name];
    texture.image = { data, width: size, height: size };
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    textures[name] = texture;
  });
}

// tile: millimeters one repeat covers. bump: how deep it reads. shade: how dark the low spots go.
const SURFACES = {
  paint: { roughness: 0.5, metalness: 0, specularIntensity: 0.8, map: "speckle", tile: 6.5, bump: 0.6, shade: 0.28, vary: 0.1 },
  grip: { roughness: 0.62, metalness: 0, specularIntensity: 0.7, map: "pebble", tile: 18, bump: 0.95, shade: 0.45, vary: 0.08 },
  // The flat thumb pad on the A7C II has a finer pattern than its grip.
  leather: { roughness: 0.62, metalness: 0, specularIntensity: 0.7, map: "pebble", tile: 9, bump: 0.6, shade: 0.35, vary: 0.08 },
  rubber: { roughness: 0.74, metalness: 0, specularIntensity: 0.55, map: "grain", tile: 9, bump: 0.35, shade: 0.05, vary: 0.08 },
  satin: { roughness: 0.4, metalness: 0, specularIntensity: 0.9, map: "grain", tile: 6, bump: 0.2, shade: 0.04, vary: 0.12 },
  enamel: { roughness: 0.42, metalness: 0, specularIntensity: 0.85, map: "grain", tile: 7, bump: 0.24, shade: 0.03, vary: 0.12 },
  plastic: { roughness: 0.42, metalness: 0, map: "grain", tile: 5, bump: 0.24, shade: 0.05, vary: 0.13 },
  metal: { roughness: 0.3, metalness: 1, map: "grain", tile: 8, bump: 0.1, shade: 0 },
  mount: { roughness: 0.28, metalness: 1, map: "grain", tile: 8, bump: 0, shade: 0, turned: 0.075 },
  brass: { roughness: 0.32, metalness: 0.65, map: "grain", tile: 8, bump: 0.06, shade: 0 },
  label: { roughness: 0.6, metalness: 0, specularIntensity: 0.5 },
  glass: { roughness: 0.03, metalness: 0, ior: 1.55, clearcoat: 1, clearcoatRoughness: 0.02 },
  // Camera screens have an anti-glare coating: lamps show as a faint sheen, never as a grey sheet.
  screen: { roughness: 0.16, metalness: 0, ior: 1.5, specularIntensity: 0.27 },
  // Black-plated metal: nearly black, with only a thin bright line where an edge catches a lamp.
  polished: { roughness: 0.14, metalness: 1, map: "grain", tile: 8, bump: 0.02, shade: 0 },
  spun: { roughness: 0.36, metalness: 1, map: "grain", tile: 8, bump: 0, shade: 0, turned: 0.09 },
  engraved: { roughness: 0.8, metalness: 0, specularIntensity: 0.2 },
  // A small lamp behind frosted plastic.
  frosted: { roughness: 0.34, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.22, map: "speckle", tile: 2.4, bump: 0.35, shade: 0.5, vary: 0.1, frost: true },
  lens: { roughness: 0.03, metalness: 0, ior: 1.6, coated: true },
  sensor: { roughness: 0.2, metalness: 0.9, clearcoat: 1, clearcoatRoughness: 0.02, filter: true },
};

const VERTEX = `
varying vec3 vSpot;
varying vec3 vFacing;
attribute float _open;
varying float vOpen;
uniform float uMm;`;
const FRAGMENT = `
varying vec3 vSpot;
varying vec3 vFacing;
uniform mat3 normalMatrix;
uniform vec4 uGrain;
varying float vOpen;
uniform vec3 uCentre;
uniform vec4 uTurned;
uniform vec3 uAoSize;
uniform float uAoStep;
uniform vec3 uCoat;
uniform vec3 uCoatEdge;
uniform float uDeep;
uniform float uRings;
#ifdef GEAR_GRAIN
uniform sampler2D uRelief;
#endif
#ifdef GEAR_AO
uniform mediump sampler3D uAo;
#endif
float gearHeight = 1.0;
float gearHash(float p) { return fract(sin(p * 127.1) * 43758.5453); }
float gearNoise(float p) { float i = floor(p); float f = fract(p); return mix(gearHash(i), gearHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }`;
const NORMALS = `
#include <normal_fragment_maps>
vec3 facing = normalize(vFacing);
#ifdef GEAR_GRAIN
{
  vec3 blend = pow(abs(facing), vec3(12.0));
  blend /= blend.x + blend.y + blend.z;
  vec3 at = vSpot / uGrain.x;
  vec4 sx = texture2D(uRelief, at.zy);
  vec4 sy = texture2D(uRelief, at.xz);
  vec4 sz = texture2D(uRelief, at.xy);
  vec2 nx = sx.xy * 2.0 - 1.0;
  vec2 ny = sy.xy * 2.0 - 1.0;
  vec2 nz = sz.xy * 2.0 - 1.0;
  vec3 push = vec3(0.0, nx.y, nx.x) * blend.x + vec3(ny.x, 0.0, ny.y) * blend.y + vec3(nz.x, nz.y, 0.0) * blend.z;
  gearHeight = sx.a * blend.x + sy.a * blend.y + sz.a * blend.z;
  normal = normalize(normalMatrix * normalize(facing + push * uGrain.y));
  diffuseColor.rgb *= 1.0 - uGrain.z * (1.0 - gearHeight);
}
#endif
#ifdef GEAR_FILTER
{
  // The filter over the sensor slides from magenta to teal with the angle and across its width.
  vec3 off = vSpot - uCentre;
  float slide = 0.5 + 0.5 * sin(off.x * 0.06 - off.y * 0.05 + (1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)))) * 5.0);
  diffuseColor.rgb = mix(vec3(0.3, 0.08, 0.36), vec3(0.04, 0.3, 0.28), slide);
}
#endif
#ifdef GEAR_FROST
{
  // The pale core lies a little below the surface, so it slides as the piece turns.
  vec3 toEye = normalize(normalize(vViewPosition) * normalMatrix);
  vec3 below = vSpot - uCentre - toEye * 1.1;
  below -= facing * dot(below, facing);
  float core = 1.0 - smoothstep(0.2, 2.3, length(below));
  diffuseColor.rgb *= mix(0.3, 1.5, core);
}
#endif
if (uTurned.w > 0.0) {
  // Fine rings left by a lathe, seen only on faces that look along its axis.
  vec3 away = vSpot - uCentre;
  away -= uTurned.xyz * dot(away, uTurned.xyz);
  float r = length(away);
  float fade = 1.0 - smoothstep(0.15, 0.6, fwidth(r) * 9.0);
  float groove = (gearNoise(r * 9.0) - 0.5) + (gearNoise(r * 23.0) - 0.5) * 0.6;
  normal = normalize(normalMatrix * normalize(facing + (away / max(r, 0.001)) * groove * uTurned.w * fade * abs(dot(facing, uTurned.xyz))));
}`;
// Molded and painted surfaces never have one exact gloss. Broad, faint patches keep large flats from looking drawn.
const ROUGH = `
#include <roughnessmap_fragment>
#ifdef GEAR_GRAIN
{
  vec3 away = pow(abs(normalize(vFacing)), vec3(4.0));
  away /= away.x + away.y + away.z;
  vec3 a = vSpot / 430.0;
  vec3 b = vSpot / 97.0 + 0.37;
  float wide = dot(away, vec3(texture2D(uRelief, a.zy).a, texture2D(uRelief, a.xz).a, texture2D(uRelief, a.xy).a));
  float mid = dot(away, vec3(texture2D(uRelief, b.zy).a, texture2D(uRelief, b.xz).a, texture2D(uRelief, b.xy).a));
  float patchy = (wide * 0.65 + mid * 0.35 - 0.5) * 2.0;
  roughnessFactor = clamp(roughnessFactor * (1.0 + patchy * uGrain.w), 0.05, 1.0);
  diffuseColor.rgb *= 1.0 + patchy * uGrain.w * 0.35;
}
#endif`;
const SHINE = `
#include <lights_fragment_maps>
#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
if (uTurned.w > 0.0) {
  // Turned metal mirrors the room smeared across its rings, which makes the bright fans on a lens mount.
  vec3 off = vSpot - uCentre;
  off -= uTurned.xyz * dot(off, uTurned.xyz);
  float flatness = smoothstep(0.9, 0.99, abs(dot(facing, uTurned.xyz)));
  if (flatness > 0.0) {
    vec3 out_ = normalize(normalMatrix * off);
    vec3 fan = vec3(0.0);
    for (int i = -3; i <= 3; i++) fan += getIBLRadiance(geometryViewDir, normalize(normal + out_ * float(i) * 0.2), 0.24);
    radiance = mix(radiance, fan / 7.0 * 1.15, flatness);
  }
}
#endif`;
const OCCLUSION = `
#include <aomap_fragment>
#ifdef GEAR_AO
{
  vec3 where = (vSpot + facing * uAoStep) / uAoSize + 0.5;
  float raw = texture(uAo, where).r;
  float open = clamp(raw * 2.3, 0.0, 1.0);
  // Outside edges see more of the room than flats do. Real ones are slightly rounded and catch a soft line of light.
  float rim = smoothstep(0.56, 0.78, raw) * step(0.001, uGrain.w);
  // Between ribs it is dark for the lamps too, not only for the room.
  float groove = smoothstep(0.12, 0.85, vOpen);
  groove = mix(0.1, 1.0, groove * groove);
  open *= groove;
  reflectedLight.directDiffuse *= groove;
  reflectedLight.directSpecular *= groove;
  float seen = saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectDiffuse *= open;
  float shine = clamp(pow(seen + open, exp2(-16.0 * roughnessFactor - 1.0)) - 1.0 + open, 0.0, 1.0);
  reflectedLight.indirectSpecular *= shine * (1.0 + rim * 0.55);
  reflectedLight.indirectDiffuse *= 1.0 + rim * 0.25;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= shine;
  #endif
}
#endif`;

// What each lens coating throws back, straight on and at a glancing angle. The rest of the light passes through.
const COATINGS = [
  [/front/, [0.42, 0.5, 1.0], [0.85, 0.55, 0.95]],
  [/inner/, [1.0, 0.62, 0.36], [0.45, 0.95, 0.7]],
  [/rear/, [0.4, 0.95, 0.72], [0.7, 0.6, 1.0]],
  [/sensor/, [0.3, 0.3, 0.36], [0.35, 0.45, 0.5]],
  [/^/, [0.6, 0.6, 0.95], [0.8, 0.8, 0.95]],
];
const GLASS = `
{
  float straight = saturate(abs(dot(normal, normalize(vViewPosition))));
  // Coatings swallow the dim room and only the lamps come back, so the glass stays deep.
  float lamp = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
  vec3 thrown = totalSpecular * mix(uCoatEdge, uCoat, straight) * mix(0.07, 1.0, smoothstep(0.05, 0.35, lamp));
  thrown = mix(vec3(dot(thrown, vec3(0.33))), thrown, mix(0.45, 0.9, smoothstep(0.05, 0.5, lamp)));
  float veil = clamp(uDeep + 0.3 * pow(1.0 - straight, 4.0) + dot(thrown, vec3(0.33)), 0.0, 1.0);
  vec3 inside = vec3(0.0);
  if (uRings > 0.0) {
    // Looking into the back of a lens: edges of the elements further in, each deeper one sliding more.
    vec3 toEye = normalize(normalize(vViewPosition) * normalMatrix);
    vec3 off = vSpot - uCentre;
    float slant = 1.0 / max(abs(dot(toEye, uTurned.xyz)), 0.25);
    float light = 0.12 + 0.88 * smoothstep(-0.2, 1.0, normalize(off + vec3(0.0, 0.001, 0.0)).y);
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      vec3 at = off - toEye * slant * (2.0 + n * n * 4.0);
      at -= uTurned.xyz * dot(at, uTurned.xyz);
      float r = length(at) - uRings * (0.86 - n * 0.16 - n * n * 0.03);
      float soft = max(fwidth(r), 0.12);
      inside = mix(inside, vec3(0.0032, 0.0044, 0.0044) * (1.0 + n * 0.8), 1.0 - smoothstep(-soft, soft, r));
      inside += vec3(0.034, 0.038, 0.038) * light * (1.0 - n * 0.2) * (1.0 - smoothstep(0.1, 0.1 + soft * 1.6, abs(r)));
    }
    // Faint colored ghosts of a lamp, one from each coating.
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      vec3 at = off - toEye * slant * (6.0 + n * 9.0) - vec3(0.9 * n * (n - 1.6), uRings * (0.3 - n * 0.27), 0.0);
      at -= uTurned.xyz * dot(at, uTurned.xyz);
      vec3 tint = i == 0 ? vec3(0.28, 0.16, 0.34) : i == 1 ? vec3(0.1, 0.42, 0.2) : vec3(0.42, 0.26, 0.08);
      inside += tint * (0.4 - n * 0.1) * (1.0 - smoothstep(0.1, 1.1 - n * 0.35, length(at)));
    }
  }
  gl_FragColor = vec4(thrown + inside + totalDiffuse * 0.02, veil);
}`;

// ao is { texture, size, step } in millimeters, or null for models made without it.
export function dress(source, scale, ao) {
  const surface = SURFACES[source.name] || SURFACES.paint;
  const { map, tile, bump, shade, vary, turned, filter, coated, frost, ...physical } = surface;
  const material = new MeshPhysicalMaterial({ color: source.color.clone(), ...physical });
  if (coated) {
    // Reflections are added on top and the inside of the lens stays visible, without a second render pass.
    Object.assign(material, { transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  }
  material.name = source.name;
  // Tone mapping exaggerates faint tints in near-blacks and off-whites, which real paint does not show.
  const { r, g, b } = material.color;
  const most = Math.max(r, g, b);
  if (most - Math.min(r, g, b) < Math.max(0.006, most * 0.22) && !coated) {
    const plain = (r + g + b) / 3;
    const keep = most > 0.4 ? 0.45 : 0.12;
    material.color.setRGB(plain + (r - plain) * keep, plain + (g - plain) * keep, plain + (b - plain) * keep);
  }
  // The grain only darkens, so the paint starts lighter by the same amount and keeps its color on average.
  if (map === "speckle") material.color.multiplyScalar(1 / (1 - shade / 2));
  // Dark metal still mirrors the lamps a little more than its drawn color says.
  if (source.name === "spun") material.color.setScalar(/shutter/.test(source.userData?.part || "") ? 0.062 : 0.055);
  if (source.name === "polished") material.color.setScalar(0.016);
  if (source.name === "engraved") material.color.setScalar(0.012);
  if (frost) material.color.multiplyScalar(0.8);
  // A screen that is off is black, whatever shade the drawing gave it.
  if (source.name === "screen") material.color.setRGB(0.0035, 0.0035, 0.004);
  const notes = source.userData || {};
  const [, coat, coatEdge] = COATINGS.find(([rule]) => rule.test(notes.part || ""));
  // Contact pins are the brightest thing inside a mount, however little light gets there.
  if (coated || source.name === "brass") ao = null;
  const relief = map && bump ? textures[map] : null;
  material.defines = { ...material.defines, ...(relief ? { GEAR_GRAIN: "" } : {}), ...(ao ? { GEAR_AO: "" } : {}), ...(filter ? { GEAR_FILTER: "" } : {}), ...(frost ? { GEAR_FROST: "" } : {}) };
  material.customProgramCacheKey = () => `gear${relief ? "g" : ""}${ao ? "a" : ""}${filter ? "f" : ""}${frost ? "i" : ""}${coated ? "c" : ""}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uMm: { value: scale * 1000 },
      uGrain: { value: [tile || 1, bump || 0, shade || 0, vary || 0] },
      uRelief: { value: relief },
      uCentre: { value: new Vector3(...(notes.centre || [0, 0, 0])) },
      uTurned: { value: [...(notes.axis || [0, 0, 1]), turned && notes.centre ? turned : 0] },
      // The page must not shine through the barrel, so the last glass holds most of it back.
      uDeep: { value: /rear|eyepiece|evf_lens/.test(notes.part || "") ? 0.94 : 0.06 },
      uRings: { value: /^rear_glass/.test(notes.part || "") ? notes.across / 2 || 0 : 0 },
      uCoat: { value: new Vector3(...coat) },
      uCoatEdge: { value: new Vector3(...coatEdge) },
      uAo: { value: ao && ao.texture },
      uAoSize: { value: new Vector3(...(ao ? ao.size : [1, 1, 1])) },
      uAoStep: { value: ao ? ao.step : 0 },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>${VERTEX}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position * uMm;\nvFacing = normal;\nvOpen = _open;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${FRAGMENT}`)
      .replace("#include <normal_fragment_maps>", NORMALS)
      .replace("#include <roughnessmap_fragment>", ROUGH)
      .replace("#include <lights_fragment_maps>", SHINE)
      .replace("#include <aomap_fragment>", OCCLUSION);
    if (coated) shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", GLASS);
  };
  return material;
}

export function occlusion(bytes, info) {
  const texture = new Data3DTexture(new Uint8Array(bytes), ...info.cells);
  texture.format = RedFormat;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, size: info.cells.map((n) => n * info.cell), step: info.cell * 1.1 };
}
