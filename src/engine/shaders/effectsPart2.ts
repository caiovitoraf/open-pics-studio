import { COMPOSITE_EFFECT_FOOTER, GLSL_COMMON } from './common';

export const THERMAL_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_paletteLen;
uniform vec3 u_palette[16];
uniform float u_shift;
uniform float u_solarize;
uniform float u_bands;
uniform int u_invert;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 sampleGradient(float t) {
  int maxIdx = max(0, min(15, u_paletteLen - 1));
  if (maxIdx == 0) return u_palette[0];
  float scaled = clamp(t, 0.0, 1.0) * float(maxIdx);
  int idx = clamp(int(floor(scaled)), 0, maxIdx);
  int nextIdx = min(maxIdx, idx + 1);
  float f = fract(scaled);
  return mix(u_palette[idx], u_palette[nextIdx], f);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float lum = clamp(luma(base), 0.0, 1.0);
  if (u_solarize > 0.005) {
    float sol = abs(lum * 2.0 - 1.0);
    lum = mix(lum, 1.0 - sol, u_solarize);
  }
  // Fix: avoid fract(1.0) == 0.0 black holes in pure white highlights when shift == 0!
  if (abs(u_shift) > 0.001) {
    lum = fract(lum * 0.9995 + u_shift + 1.0);
  }
  if (u_invert == 1) lum = 1.0 - lum;
  if (u_bands >= 2.0) {
    lum = floor(lum * (u_bands - 0.001)) / max(1.0, u_bands - 1.0);
  }

  vec3 fx = sampleGradient(lum);
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

/**
 * NEW: Liquid Chrome / Holographic Foil — luminance-gradient surface normals + iridescent matcap!
 */
export const LIQUID_CHROME_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_finish; // 0:holographic, 1:mercury, 2:gold
uniform float u_relief;
uniform float u_iridescence;
uniform float u_smooth;
uniform float u_phase;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 iridescencePalette(float t) {
  return 0.52 + 0.48 * cos(6.28318 * (vec3(1.0, 0.95, 0.85) * t + vec3(0.0, 0.28, 0.58)));
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 px = max(0.5, u_smooth * u_resScale) / max(u_res, vec2(1.0));

  float hL = luma(texture(u_tex, clamp(v_uv - vec2(px.x, 0.0), 0.0, 1.0)).rgb);
  float hR = luma(texture(u_tex, clamp(v_uv + vec2(px.x, 0.0), 0.0, 1.0)).rgb);
  float hD = luma(texture(u_tex, clamp(v_uv - vec2(0.0, px.y), 0.0, 1.0)).rgb);
  float hU = luma(texture(u_tex, clamp(v_uv + vec2(0.0, px.y), 0.0, 1.0)).rgb);

  vec3 n = normalize(vec3((hL - hR) * u_relief * 2.5, (hD - hU) * u_relief * 2.5, 1.0));
  vec3 lightDir = normalize(vec3(cos(u_phase), sin(u_phase), 0.85));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 refl = reflect(-viewDir, n);

  float spec = pow(max(0.0, dot(n, normalize(lightDir + viewDir))), 18.0);
  float env = 0.5 + 0.5 * sin(refl.x * 5.0 + refl.y * 3.5 + u_phase);
  float lum = luma(base);
  float chromeCurve = smoothstep(0.05, 0.95, env * 0.65 + lum * 0.55);

  vec3 fx;
  if (u_finish == 1) {
    // Pure liquid mercury silver
    fx = mix(vec3(0.07, 0.08, 0.10), vec3(0.95, 0.97, 1.0), chromeCurve) + vec3(spec * 0.75);
  } else if (u_finish == 2) {
    // Molten liquid gold
    vec3 darkGold = vec3(0.16, 0.09, 0.02);
    vec3 midGold = vec3(0.86, 0.62, 0.18);
    vec3 hiGold = vec3(1.0, 0.95, 0.76);
    fx = chromeCurve < 0.5
      ? mix(darkGold, midGold, chromeCurve * 2.0)
      : mix(midGold, hiGold, (chromeCurve - 0.5) * 2.0);
    fx += vec3(1.0, 0.92, 0.7) * spec * 0.7;
  } else {
    // Holographic foil
    vec3 silver = mix(vec3(0.08, 0.09, 0.13), vec3(0.94, 0.96, 1.0), chromeCurve);
    vec3 irid = iridescencePalette(dot(n.xy, vec2(0.8, 0.6)) * 1.4 + lum * 0.7 + u_phase * 0.16);
    fx = mix(silver, irid * (0.5 + 0.65 * chromeCurve), clamp(u_iridescence * 0.75, 0.0, 1.0));
    fx += vec3(spec * 0.65);
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const CONTOUR_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_fillMode;
uniform float u_levels;
uniform float u_thickness;
uniform float u_smooth;
uniform vec3 u_lineColor;
uniform vec3 u_bgColor;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

float sampleSmoothLuma(vec2 uv, vec2 px) {
  if (u_smooth <= 0.1) return luma(texture(u_tex, uv).rgb);
  float r = u_smooth * u_resScale;
  float s = luma(texture(u_tex, uv).rgb) * 0.4;
  s += luma(texture(u_tex, uv + vec2(r, 0.0) * px).rgb) * 0.15;
  s += luma(texture(u_tex, uv - vec2(r, 0.0) * px).rgb) * 0.15;
  s += luma(texture(u_tex, uv + vec2(0.0, r) * px).rgb) * 0.15;
  s += luma(texture(u_tex, uv - vec2(0.0, r) * px).rgb) * 0.15;
  return s;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 px = 1.0 / max(u_res, vec2(1.0));

  float stepPx = u_thickness * u_resScale;
  float c = clamp(sampleSmoothLuma(v_uv, px), 0.0, 0.9999);
  float rx = clamp(sampleSmoothLuma(v_uv + vec2(stepPx, 0.0) * px, px), 0.0, 0.9999);
  float ry = clamp(sampleSmoothLuma(v_uv + vec2(0.0, stepPx) * px, px), 0.0, 0.9999);

  float bandC = floor(c * u_levels);
  float bandX = floor(rx * u_levels);
  float bandY = floor(ry * u_levels);
  float isEdge = (abs(bandC - bandX) > 0.5 || abs(bandC - bandY) > 0.5) ? 1.0 : 0.0;

  vec3 fx;
  if (u_fillMode == 1) {
    float q = clamp(bandC / max(1.0, u_levels - 1.0), 0.0, 1.0);
    fx = mix(u_bgColor, u_lineColor, q);
    fx = mix(fx, u_bgColor, isEdge * 0.55);
  } else if (u_fillMode == 2) {
    fx = mix(base, u_lineColor, isEdge);
  } else {
    fx = mix(u_bgColor, u_lineColor, isEdge);
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const EDGE_NEON_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_colorMode;
uniform float u_threshold;
uniform float u_gain;
uniform float u_width;
uniform vec3 u_edgeColor;
uniform vec3 u_bgColor;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 px = (u_width * u_resScale) / max(u_res, vec2(1.0));

  float tl = luma(texture(u_tex, v_uv + vec2(-px.x,  px.y)).rgb);
  float t  = luma(texture(u_tex, v_uv + vec2( 0.0,   px.y)).rgb);
  float tr = luma(texture(u_tex, v_uv + vec2( px.x,  px.y)).rgb);
  float l  = luma(texture(u_tex, v_uv + vec2(-px.x,  0.0)).rgb);
  float r  = luma(texture(u_tex, v_uv + vec2( px.x,  0.0)).rgb);
  float bl = luma(texture(u_tex, v_uv + vec2(-px.x, -px.y)).rgb);
  float b  = luma(texture(u_tex, v_uv + vec2( 0.0,  -px.y)).rgb);
  float br = luma(texture(u_tex, v_uv + vec2( px.x, -px.y)).rgb);

  float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  float mag = sqrt(gx * gx + gy * gy);
  float edge = clamp((mag - u_threshold) * u_gain, 0.0, 1.0);

  vec3 fx;
  if (u_colorMode == 0) {
    vec3 vivid = clamp(base * 1.45 + 0.1, 0.0, 1.0);
    fx = mix(u_bgColor, vivid, edge);
  } else if (u_colorMode == 2) {
    fx = mix(vec3(0.05, 0.14, 0.34), vec3(0.84, 0.94, 1.0), edge);
  } else {
    fx = mix(u_bgColor, u_edgeColor, edge);
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const VORONOI_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_cellSize;
uniform float u_jitter;
uniform float u_edgeWidth;
uniform float u_edgeDarkness;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float stepPx = max(6.0, u_cellSize * u_resScale);
  vec2 p = (fullUv * u_fullRes) / stepPx;
  vec2 n = floor(p);
  vec2 f = fract(p);

  float d1 = 8.0;
  float d2 = 8.0;
  vec2 bestCell = vec2(0.0);

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = 0.5 + (hash22(n + g + u_seed) - 0.5) * u_jitter;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bestCell = n + g + o;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }

  vec2 cellFullUv = clamp(bestCell * stepPx / u_fullRes, 0.0, 1.0);
  vec2 cellLocalUv = clamp((cellFullUv - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec3 col = texture(u_tex, cellLocalUv).rgb;

  float borderDist = sqrt(d2) - sqrt(d1);
  float edgeMask = 1.0 - smoothstep(0.0, max(0.001, u_edgeWidth), borderDist);
  vec3 fx = mix(col, col * (1.0 - u_edgeDarkness), edgeMask);

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const NOISE_WARP_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_scale;
uniform float u_strength;
uniform int u_octaves;
uniform float u_chroma;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  vec2 p = fullUv * u_scale + vec2(u_seed * 0.71, u_seed * 1.13);
  float nx = fbm(p, u_octaves) - 0.5;
  float ny = fbm(p + vec2(5.2, 1.3), u_octaves) - 0.5;
  vec2 disp = vec2(nx, ny) * u_strength * 2.0;

  vec2 uvR = clamp((fullUv + disp * (1.0 + u_chroma * 0.4) - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvG = clamp((fullUv + disp - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvB = clamp((fullUv + disp * (1.0 - u_chroma * 0.4) - u_tileOffset) / u_tileScale, 0.0, 1.0);

  vec3 fx = vec3(
    texture(u_tex, uvR).r,
    texture(u_tex, uvG).g,
    texture(u_tex, uvB).b
  );

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const KUWAHARA_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_radius;
uniform float u_sharpness;
uniform float u_posterize;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  // Scale cleanly down to thumbnail size without over-blurring
  vec2 px = max(0.3, u_resScale) / max(u_res, vec2(1.0));

  int rad = clamp(u_radius, 1, 6);
  // Adaptive stride prevents GPU watchdog timeouts (TDR / mobile TBDR) on large radii
  int stepInc = rad >= 5 ? 2 : 1;
  vec3 mean[4];
  vec3 sq[4];
  float cnt[4];
  for (int k = 0; k < 4; k++) {
    mean[k] = vec3(0.0);
    sq[k] = vec3(0.0);
    cnt[k] = 0.0;
  }

  for (int y = -6; y <= 6; y++) {
    if (y < -rad || y > rad) continue;
    if (stepInc == 2 && (y != 0) && ((y & 1) != 0)) continue;
    for (int x = -6; x <= 6; x++) {
      if (x < -rad || x > rad) continue;
      if (stepInc == 2 && (x != 0) && ((x & 1) != 0)) continue;
      vec3 c = texture(u_tex, clamp(v_uv + vec2(float(x), float(y)) * px, 0.0, 1.0)).rgb;
      if (x <= 0 && y <= 0) { mean[0] += c; sq[0] += c * c; cnt[0] += 1.0; }
      if (x >= 0 && y <= 0) { mean[1] += c; sq[1] += c * c; cnt[1] += 1.0; }
      if (x <= 0 && y >= 0) { mean[2] += c; sq[2] += c * c; cnt[2] += 1.0; }
      if (x >= 0 && y >= 0) { mean[3] += c; sq[3] += c * c; cnt[3] += 1.0; }
    }
  }

  float minVar = 1e9;
  vec3 fx = base;
  for (int k = 0; k < 4; k++) {
    vec3 m = mean[k] / max(1.0, cnt[k]);
    vec3 v = abs(sq[k] / max(1.0, cnt[k]) - m * m);
    float sigma = v.r + v.g + v.b;
    if (sigma < minVar) {
      minVar = sigma;
      fx = m;
    }
  }

  if (u_sharpness > 0.01) fx = mix(fx, fx + (fx - base) * 0.5, u_sharpness * 0.6);
  if (u_posterize >= 2.0) fx = floor(fx * u_posterize + 0.5) / u_posterize;

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const RISOGRAPH_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_duotone;
uniform float u_misalign;
uniform float u_grain;
uniform float u_paperTone;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  vec2 shift = vec2(u_misalign, -u_misalign * 0.65) * u_resScale / max(u_fullRes, vec2(1.0));
  vec2 uv1 = clamp((fullUv + shift - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uv2 = clamp((fullUv - shift - u_tileOffset) / u_tileScale, 0.0, 1.0);

  vec3 s1 = texture(u_tex, uv1).rgb;
  vec3 s2 = texture(u_tex, uv2).rgb;

  float inkA = clamp(1.0 - dot(s1, vec3(0.18, 0.42, 0.40)), 0.0, 1.0);
  float inkB = clamp(1.0 - dot(s2, vec3(0.55, 0.35, 0.10)), 0.0, 1.0);

  float g1 = hash12(floor((fullUv * u_fullRes) / max(1.0, 1.3 * u_resScale)));
  float g2 = hash12(floor((fullUv * u_fullRes) / max(1.0, 1.3 * u_resScale)) + vec2(41.7, 19.3));
  inkA = clamp(inkA + (g1 - 0.5) * u_grain * 0.65, 0.0, 1.0);
  inkB = clamp(inkB + (g2 - 0.5) * u_grain * 0.65, 0.0, 1.0);

  vec3 colA = vec3(0.06, 0.32, 0.72);
  vec3 colB = vec3(1.00, 0.24, 0.60);
  if (u_duotone == 1) {
    colA = vec3(0.02, 0.49, 0.52);
    colB = vec3(0.98, 0.42, 0.12);
  } else if (u_duotone == 2) {
    colA = vec3(0.11, 0.11, 0.13);
    colB = vec3(0.88, 0.14, 0.18);
  } else if (u_duotone == 3) {
    colA = vec3(0.15, 0.16, 0.48);
    colB = vec3(0.98, 0.76, 0.08);
  }

  float fiber = (valueNoise(fullUv * 120.0) - 0.5) * 0.06 * u_paperTone;
  vec3 paper = mix(vec3(0.97, 0.96, 0.93), vec3(0.93, 0.90, 0.83), u_paperTone) + fiber;

  vec3 layerA = mix(vec3(1.0), colA, pow(inkA, 1.15) * 0.92);
  vec3 layerB = mix(vec3(1.0), colB, pow(inkB, 1.25) * 0.88);
  vec3 fx = paper * layerA * layerB;

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const COBALT_GRAIN_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_tint;
uniform float u_grainAmount;
uniform float u_grainScale;
uniform float u_contrast;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float lum = clamp((luma(base) - 0.5) * u_contrast + 0.5, 0.0, 1.0);
  vec2 gPos = (fullUv * u_fullRes) / max(1.0, u_grainScale * u_resScale);
  float fine = hash12(floor(gPos)) - 0.5;
  float clumpy = valueNoise(gPos * 0.45) - 0.5;
  float grain = (fine * 0.65 + clumpy * 0.35) * u_grainAmount * 0.9;

  float t = clamp(lum + grain * (0.4 + 0.6 * (1.0 - abs(lum * 2.0 - 1.0))), 0.0, 1.0);

  vec3 dark = vec3(0.05, 0.14, 0.42);
  vec3 mid = vec3(0.17, 0.42, 0.78);
  vec3 light = vec3(0.94, 0.93, 0.89);

  if (u_tint == 1) {
    dark = vec3(0.09, 0.15, 0.24);
    mid = vec3(0.32, 0.46, 0.60);
    light = vec3(0.92, 0.91, 0.87);
  } else if (u_tint == 2) {
    dark = vec3(0.09, 0.20, 0.14);
    mid = vec3(0.36, 0.54, 0.36);
    light = vec3(0.93, 0.92, 0.86);
  } else if (u_tint == 3) {
    dark = vec3(0.09, 0.09, 0.10);
    mid = vec3(0.42, 0.41, 0.39);
    light = vec3(0.93, 0.91, 0.87);
  }

  vec3 fx = t < 0.5 ? mix(dark, mid, t * 2.0) : mix(mid, light, (t - 0.5) * 2.0);
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const CYANOTYPE_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_medium;
uniform float u_exposure;
uniform float u_paperFiber;
uniform float u_bleed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  vec2 px = (u_bleed * 3.5 * u_resScale) / max(u_res, vec2(1.0));
  vec3 soft = base;
  if (u_bleed > 0.02) {
    soft = (
      base * 0.4 +
      texture(u_tex, clamp(v_uv + vec2(px.x, 0.0), 0.0, 1.0)).rgb * 0.15 +
      texture(u_tex, clamp(v_uv - vec2(px.x, 0.0), 0.0, 1.0)).rgb * 0.15 +
      texture(u_tex, clamp(v_uv + vec2(0.0, px.y), 0.0, 1.0)).rgb * 0.15 +
      texture(u_tex, clamp(v_uv - vec2(0.0, px.y), 0.0, 1.0)).rgb * 0.15
    );
  }

  float fiber = (fbm(fullUv * 85.0, 3) - 0.5) * 0.18 * u_paperFiber;
  float lum = clamp(luma(soft) + u_exposure + fiber, 0.0, 1.0);
  lum = smoothstep(0.04, 0.96, lum);

  vec3 dark = vec3(0.03, 0.11, 0.29);
  vec3 mid = vec3(0.11, 0.34, 0.62);
  vec3 paper = vec3(0.95, 0.94, 0.90);

  if (u_medium == 1) {
    dark = vec3(0.05, 0.05, 0.07);
    mid = vec3(0.28, 0.29, 0.32);
    paper = vec3(0.93, 0.91, 0.86);
  } else if (u_medium == 2) {
    dark = vec3(0.18, 0.10, 0.06);
    mid = vec3(0.55, 0.37, 0.24);
    paper = vec3(0.95, 0.91, 0.83);
  }

  vec3 fx = lum < 0.55
    ? mix(dark, mid, lum / 0.55)
    : mix(mid, paper, (lum - 0.55) / 0.45);
  fx += fiber * 0.25;

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const CROSSHATCH_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_density;
uniform float u_lineWidth;
uniform float u_jitter;
uniform int u_preserveColor;
uniform vec3 u_inkColor;
uniform vec3 u_paperColor;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

float hatchLine(vec2 pos, float angleDeg, float spacing, float width, float jitter) {
  float rad = radians(angleDeg);
  mat2 rot = mat2(cos(rad), -sin(rad), sin(rad), cos(rad));
  vec2 p = rot * pos;
  float wobble = (valueNoise(p * 0.03) - 0.5) * spacing * jitter * 1.4;
  float dist = abs(mod(p.y + wobble, spacing) - spacing * 0.5);
  return 1.0 - smoothstep(width * 0.35, width * 0.65, dist);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 pos = fullUv * u_fullRes;

  float spacing = max(2.5, u_density * u_resScale);
  float width = max(0.6, u_lineWidth * u_resScale);
  float lum = luma(base);

  float ink = 0.0;
  if (lum < 0.82) ink = max(ink, hatchLine(pos, 45.0, spacing, width, u_jitter));
  if (lum < 0.60) ink = max(ink, hatchLine(pos, -45.0, spacing, width, u_jitter));
  if (lum < 0.38) ink = max(ink, hatchLine(pos, 15.0, spacing * 0.85, width, u_jitter));
  if (lum < 0.18) ink = max(ink, hatchLine(pos, 75.0, spacing * 0.75, width * 1.1, u_jitter));

  vec3 penCol = u_preserveColor == 1 ? base * 0.65 : u_inkColor;
  vec3 fx = mix(u_paperColor, penCol, ink);

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const RADIAL_ZOOM_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_strength;
uniform float u_centerX;
uniform float u_centerY;
uniform int u_samples;
uniform float u_safeRadius;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  vec2 center = vec2(u_centerX, u_centerY);
  float aspect = u_fullRes.x / max(1.0, u_fullRes.y);
  vec2 delta = fullUv - center;
  float dist = length(delta * vec2(aspect, 1.0));
  float safeLo = max(0.0, u_safeRadius * 0.45);
  float safeHi = max(safeLo + 0.05, u_safeRadius + 0.18);
  float radialMask = u_safeRadius > 0.001 ? smoothstep(safeLo, safeHi, dist) : 1.0;

  int count = clamp(u_samples, 6, 20);
  float denom = float(max(1, count - 1));
  vec3 acc = vec3(0.0);
  float wSum = 0.0;

  for (int i = 0; i < 20; i++) {
    if (i >= count) break;
    float t = float(i) / denom;
    float scale = 1.0 - t * clamp(u_strength, 0.0, 1.0) * 0.42 * radialMask;
    vec2 suv = center + delta * scale;
    vec2 localUv = clamp((suv - u_tileOffset) / u_tileScale, 0.0, 1.0);
    float w = 1.0 - t * 0.55;
    acc += texture(u_tex, localUv).rgb * w;
    wSum += w;
  }

  vec3 fx = acc / max(wSum, 0.0001);
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const JPEG_DESTROY_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_quality;
uniform float u_blockSize;
uniform float u_chromaBleed;
uniform int u_iterations;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 rgbToYuv(vec3 c) {
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  float cb = (c.b - y) * 0.564;
  float cr = (c.r - y) * 0.713;
  return vec3(y, cb, cr);
}

vec3 yuvToRgb(vec3 ycc) {
  float r = ycc.x + 1.402 * ycc.z;
  float g = ycc.x - 0.344136 * ycc.y - 0.714136 * ycc.z;
  float b = ycc.x + 1.772 * ycc.y;
  return clamp(vec3(r, g, b), 0.0, 1.0);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float q = clamp(u_quality, 0.0, 1.0);
  float destroyAmt = 1.0 - q;
  float blkBase = max(4.0, u_blockSize * u_resScale);
  vec2 pxPos = fullUv * max(u_fullRes, vec2(1.0));
  int iters = clamp(u_iterations, 1, 5);

  vec3 work = clamp(base, 0.0, 1.0);
  for (int it = 0; it < 5; it++) {
    if (it >= iters) break;
    float fIt = float(it);
    float blk = blkBase * (1.0 + fIt * 0.18);
    vec2 shift = vec2(fIt * 1.7, fIt * 2.3);
    vec2 cell = floor((pxPos + shift) / blk);
    vec2 inBlk = fract((pxPos + shift) / blk);

    vec2 centerUv = clamp(((cell + 0.5) * blk - shift) / max(u_fullRes, vec2(1.0)), 0.0, 1.0);
    vec2 subCell = floor((pxPos + shift) / max(2.0, blk * 0.5));
    vec2 subUv = clamp(((subCell + 0.5) * max(2.0, blk * 0.5) - shift) / max(u_fullRes, vec2(1.0)), 0.0, 1.0);

    vec2 bleedCell = floor((pxPos + shift + vec2(blk * (0.5 + u_chromaBleed), 0.0)) / (blk * 1.5));
    vec2 bleedUv = clamp(((bleedCell + 0.5) * (blk * 1.5) - shift) / max(u_fullRes, vec2(1.0)), 0.0, 1.0);

    vec3 cCenter = texture(u_tex, clamp((centerUv - u_tileOffset) / u_tileScale, 0.0, 1.0)).rgb;
    vec3 cSub = texture(u_tex, clamp((subUv - u_tileOffset) / u_tileScale, 0.0, 1.0)).rgb;
    vec3 cBleed = texture(u_tex, clamp((bleedUv - u_tileOffset) / u_tileScale, 0.0, 1.0)).rgb;

    vec3 yccFine = rgbToYuv(work);
    vec3 yccCenter = rgbToYuv(cCenter);
    vec3 yccSub = rgbToYuv(cSub);
    vec3 yccBleed = rgbToYuv(cBleed);

    // Blocky DCT luma quantization + subtle cosine ringing around high-contrast edges
    float blockMix = clamp(destroyAmt * (0.35 + fIt * 0.12), 0.0, 0.88);
    float subMix = clamp(destroyAmt * 0.72, 0.0, 0.92);
    float yBlock = mix(yccFine.x, mix(yccSub.x, yccCenter.x, blockMix), subMix);
    float qLevels = max(4.0, mix(64.0, 6.0, destroyAmt));
    yBlock = mix(yBlock, floor(yBlock * qLevels + 0.5) / qLevels, destroyAmt * 0.75);

    float edgeEnergy = abs(yccFine.x - yccCenter.x);
    float ring = cos(inBlk.x * 12.56637) * cos(inBlk.y * 12.56637) * edgeEnergy * destroyAmt * 0.32;
    float yOut = clamp(yBlock + ring, 0.0, 1.0);

    // 4:2:0 / 4:1:1 chroma block subsampling + horizontal chroma bleed
    float cb = mix(yccCenter.y, yccBleed.y, clamp(u_chromaBleed * 0.65, 0.0, 0.85));
    float cr = mix(yccCenter.z, yccBleed.z, clamp(u_chromaBleed * 0.55, 0.0, 0.85));
    float cLevels = max(3.0, mix(42.0, 4.0, destroyAmt));
    cb = floor(cb * cLevels + 0.5) / cLevels;
    cr = floor(cr * cLevels + 0.5) / cLevels;

    float cOutMix = clamp(0.45 + destroyAmt * 0.55, 0.0, 1.0);
    vec3 nextYcc = vec3(
      yOut,
      mix(yccFine.y, cb, cOutMix),
      mix(yccFine.z, cr, cOutMix)
    );
    work = yuvToRgb(nextYcc);
  }

  fragColor = finishEffect(base, work, fullUv, u_fullRes);
}
`;

export const DUOTONE_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_paletteIdx;
uniform float u_contrast;
uniform float u_fade;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float lum = clamp(luma(base), 0.0, 1.0);
  float s = lum * lum * (3.0 - 2.0 * lum);
  lum = clamp(mix(lum, s, clamp(u_contrast, -0.4, 0.8)), 0.0, 1.0);

  vec3 dark = vec3(0.08, 0.10, 0.28);
  vec3 light = vec3(0.98, 0.94, 0.84);
  if (u_paletteIdx == 1) {
    dark = vec3(0.04, 0.22, 0.26);
    light = vec3(0.99, 0.76, 0.34);
  } else if (u_paletteIdx == 2) {
    dark = vec3(0.22, 0.04, 0.08);
    light = vec3(0.98, 0.80, 0.84);
  } else if (u_paletteIdx == 3) {
    dark = vec3(0.05, 0.16, 0.10);
    light = vec3(0.84, 0.96, 0.86);
  } else if (u_paletteIdx == 4) {
    dark = vec3(0.07, 0.07, 0.09);
    light = vec3(0.96, 0.82, 0.44);
  }

  float fadeLift = clamp(u_fade, 0.0, 0.3) * 0.85;
  float t = clamp(fadeLift + lum * (1.0 - fadeLift), 0.0, 1.0);
  vec3 fx = mix(dark, light, t);

  // 5..8: the four-colour ramps that used to be the separate "Mapa de gradiente" effect.
  if (u_paletteIdx >= 5) {
    vec3 c0 = vec3(0.04, 0.09, 0.16);
    vec3 c1 = vec3(0.12, 0.36, 0.42);
    vec3 c2 = vec3(0.85, 0.56, 0.26);
    vec3 c3 = vec3(0.99, 0.94, 0.82);
    if (u_paletteIdx == 6) {
      c0 = vec3(0.06, 0.03, 0.14);
      c1 = vec3(0.42, 0.12, 0.48);
      c2 = vec3(0.92, 0.36, 0.32);
      c3 = vec3(1.00, 0.90, 0.78);
    } else if (u_paletteIdx == 7) {
      c0 = vec3(0.05, 0.04, 0.04);
      c1 = vec3(0.28, 0.20, 0.15);
      c2 = vec3(0.68, 0.58, 0.46);
      c3 = vec3(0.97, 0.95, 0.90);
    } else if (u_paletteIdx == 8) {
      c0 = vec3(0.03, 0.04, 0.12);
      c1 = vec3(0.08, 0.28, 0.76);
      c2 = vec3(0.18, 0.82, 0.78);
      c3 = vec3(0.98, 0.98, 0.92);
    }
    if (t < 0.33) fx = mix(c0, c1, t / 0.33);
    else if (t < 0.68) fx = mix(c1, c2, (t - 0.33) / 0.35);
    else fx = mix(c2, c3, (t - 0.68) / 0.32);
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const SOLARIZE_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_threshold;
uniform float u_amount;
uniform float u_hueShift;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec3 c = clamp(base, 0.0, 1.0);

  float thr = clamp(u_threshold, 0.1, 0.9);
  float edgeLo = max(0.0, thr - 0.055);
  float edgeHi = min(1.0, thr + 0.055);
  vec3 gate = smoothstep(vec3(edgeLo), vec3(edgeHi), c);
  vec3 sol = mix(c, 1.0 - c, gate);

  if (abs(u_hueShift) > 0.001) {
    vec3 hsl = rgb2hsl(sol);
    hsl.x = fract(hsl.x + u_hueShift);
    sol = hsl2rgb(hsl);
  }

  vec3 fx = mix(c, sol, clamp(u_amount, 0.0, 1.0));
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const GRADIENT_MAP_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_preset;
uniform float u_contrast;
uniform float u_intensity;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float lum = clamp(luma(base), 0.0, 1.0);
  float s = lum * lum * (3.0 - 2.0 * lum);
  lum = clamp(mix(lum, s, clamp(u_contrast, -0.5, 0.8)), 0.0, 1.0);

  vec3 c0 = vec3(0.04, 0.09, 0.16);
  vec3 c1 = vec3(0.12, 0.36, 0.42);
  vec3 c2 = vec3(0.85, 0.56, 0.26);
  vec3 c3 = vec3(0.99, 0.94, 0.82);

  if (u_preset == 1) {
    c0 = vec3(0.06, 0.03, 0.14);
    c1 = vec3(0.42, 0.12, 0.48);
    c2 = vec3(0.92, 0.36, 0.32);
    c3 = vec3(1.00, 0.90, 0.78);
  } else if (u_preset == 2) {
    c0 = vec3(0.05, 0.04, 0.04);
    c1 = vec3(0.28, 0.20, 0.15);
    c2 = vec3(0.68, 0.58, 0.46);
    c3 = vec3(0.97, 0.95, 0.90);
  } else if (u_preset == 3) {
    c0 = vec3(0.03, 0.04, 0.12);
    c1 = vec3(0.08, 0.28, 0.76);
    c2 = vec3(0.18, 0.82, 0.78);
    c3 = vec3(0.98, 0.98, 0.92);
  }

  vec3 gradCol = c0;
  if (lum < 0.33) {
    gradCol = mix(c0, c1, lum / 0.33);
  } else if (lum < 0.68) {
    gradCol = mix(c1, c2, (lum - 0.33) / 0.35);
  } else {
    gradCol = mix(c2, c3, (lum - 0.68) / 0.32);
  }

  vec3 fx = mix(clamp(base, 0.0, 1.0), gradCol, clamp(u_intensity, 0.0, 1.0));
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const SELECTIVE_COLOR_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_targetHue;
uniform float u_hueRange;
uniform float u_hueShift;
uniform float u_keepSaturation;
uniform float u_bgDesat;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec3 c = clamp(base, 0.0, 1.0);

  vec3 hsl = rgb2hsl(c);
  float hDeg = hsl.x * 360.0;
  float diff = abs(mod(hDeg - u_targetHue + 540.0, 360.0) - 180.0);
  float range = max(5.0, u_hueRange);
  float inHue = 1.0 - smoothstep(range * 0.45, range, diff);
  float chromaGate = smoothstep(0.04, 0.18, hsl.y);
  float sel = inHue * chromaGate;

  float desatLum = luma(c);
  vec3 bgCol = mix(c, vec3(desatLum), clamp(u_bgDesat, 0.0, 1.0));
  vec3 selCol = hsl2rgb(vec3(fract(hsl.x + u_hueShift), clamp(hsl.y * clamp(u_keepSaturation, 0.0, 1.0), 0.0, 1.0), hsl.z));
  vec3 fx = mix(bgCol, selCol, sel);

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const LIGHT_LEAK_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_style;
uniform float u_position;
uniform float u_intensity;
uniform float u_warmth;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float pos = clamp(u_position, 0.0, 1.0);
  float n1 = fbm(fullUv * vec2(2.6, 1.4) + vec2(u_seed * 0.37, u_seed * 0.71), 3);
  float n2 = fbm(fullUv * vec2(5.2, 2.2) + vec2(u_seed * 0.91, 4.7), 2);

  float fieldA = 0.0;
  float fieldB = 0.0;

  if (u_style == 1) {
    // Diagonal corner flare anchored by position along perimeter
    vec2 anchor = vec2(pos < 0.5 ? 0.0 : 1.0, fract(pos * 2.0));
    vec2 d = (fullUv - anchor) * vec2(1.0, 1.35);
    float dist = length(d) + (n1 - 0.5) * 0.22;
    fieldA = exp(-dist * 3.1);
    fieldB = exp(-length((fullUv - anchor) * vec2(1.4, 0.85)) * 2.2) * (0.55 + 0.45 * n2);
  } else if (u_style == 2) {
    // Rewind curtain streak across frame at u_position
    float dx = abs(fullUv.x - pos) + (n1 - 0.5) * 0.08;
    fieldA = exp(-dx * 8.5) * (0.65 + 0.35 * sin(fullUv.y * 4.5 + u_seed));
    fieldB = exp(-dx * 3.6) * (0.45 + 0.55 * n2);
  } else if (u_style == 3) {
    // Dual opposing edge spill (warm + magenta-violet)
    float leftEdge = exp(-(fullUv.x + (n1 - 0.5) * 0.12) * (3.2 + pos * 2.5));
    float rightEdge = exp(-((1.0 - fullUv.x) + (n2 - 0.5) * 0.12) * (3.8 + (1.0 - pos) * 2.5));
    fieldA = leftEdge;
    fieldB = rightEdge;
  } else {
    // Classic 35mm side edge burn
    float sideCoord = pos <= 0.5 ? fullUv.x : (1.0 - fullUv.x);
    float vBias = exp(-abs(fullUv.y - (0.3 + pos * 0.4)) * 1.45);
    fieldA = exp(-(sideCoord + (n1 - 0.5) * 0.11) * 4.8) * (0.55 + 0.45 * vBias);
    fieldB = exp(-(sideCoord + (n2 - 0.5) * 0.14) * 2.7) * 0.65;
  }

  float w = clamp(u_warmth, 0.0, 1.0);
  vec3 coreCol = mix(vec3(1.0, 0.38, 0.66), vec3(1.0, 0.74, 0.24), w);
  vec3 edgeCol = mix(vec3(0.55, 0.18, 0.82), vec3(0.98, 0.22, 0.05), w);
  vec3 leak = (coreCol * fieldA + edgeCol * fieldB) * clamp(u_intensity, 0.0, 1.2) * 0.95;

  vec3 fx = 1.0 - (1.0 - clamp(base, 0.0, 1.0)) * (1.0 - clamp(leak, 0.0, 1.0));
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const FILM_DUST_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform float u_density;
uniform float u_scratches;
uniform float u_size;
uniform float u_bright;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

float dustSegDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float sizeScale = max(0.5, u_size);
  // Resolution-independent 1000px-normalized coordinates so specks stay crisp (never microscopic) in full-res exports
  vec2 normPos = (fullUv * max(u_fullRes, vec2(1.0))) / max(0.25, u_resScale * sizeScale);
  float particleMask = 0.0;

  if (u_density > 0.001) {
    // Layer 1: Fine organic dust specks
    float cell1 = 26.0;
    vec2 g1 = floor(normPos / cell1);
    vec2 f1 = fract(normPos / cell1);
    vec2 r1 = hash22(g1 + vec2(u_seed * 1.13, u_seed * 0.71));
    if (r1.x < u_density * 0.36) {
      vec2 center = 0.22 + 0.56 * hash22(g1 + vec2(17.3, 9.1) + u_seed);
      vec2 d = f1 - center;
      float rad = 0.035 + 0.045 * r1.y;
      float speck = 1.0 - smoothstep(rad * 0.35, rad, length(d * vec2(1.0, 1.35)));
      particleMask = max(particleMask, speck);
    }

    // Layer 2: Short curved micro-fibers / lint hairs
    float cell2 = 64.0;
    vec2 g2 = floor(normPos / cell2);
    vec2 f2 = fract(normPos / cell2);
    vec2 r2 = hash22(g2 + vec2(u_seed * 2.41, 13.7));
    if (r2.x < u_density * 0.16) {
      vec2 p0 = 0.25 + 0.5 * hash22(g2 + vec2(3.1, 7.9) + u_seed);
      float ang = r2.y * 6.28318;
      vec2 dir = vec2(cos(ang), sin(ang)) * (0.14 + 0.14 * r2.x);
      vec2 bend = vec2(-dir.y, dir.x) * 0.35;
      vec2 mid = p0 + dir * 0.5 + bend;
      float dHair = min(dustSegDist(f2, p0, mid), dustSegDist(f2, mid, p0 + dir));
      float hair = 1.0 - smoothstep(0.012, 0.028, dHair);
      particleMask = max(particleMask, hair * 0.85);
    }
  }

  if (u_scratches > 0.001) {
    // Vertical film transport scratches
    float laneW = 18.0;
    float lane = floor(normPos.x / laneW);
    float laneRand = hash12(vec2(lane + u_seed * 3.17, 7.3));
    if (laneRand < u_scratches * 0.28) {
      float subPos = fract(normPos.x / laneW);
      float xCenter = 0.2 + 0.6 * hash12(vec2(lane, u_seed + 19.1));
      float wobble = sin(normPos.y * 0.022 + lane) * 0.018;
      float distX = abs(subPos - (xCenter + wobble)) * laneW;
      float lineMask = 1.0 - smoothstep(0.35, 1.15, distX);
      float intermittency = smoothstep(0.32, 0.68, valueNoise(vec2(lane * 3.7, normPos.y * 0.009 + u_seed)));
      particleMask = max(particleMask, lineMask * intermittency * 0.8);
    }
  }

  vec3 darkDust = clamp(base * 0.16, 0.0, 1.0);
  vec3 lightDust = vec3(0.95, 0.93, 0.89);
  vec3 dustCol = mix(darkDust, lightDust, clamp(u_bright, 0.0, 1.0));
  vec3 fx = mix(base, dustCol, clamp(particleMask, 0.0, 1.0));

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;
