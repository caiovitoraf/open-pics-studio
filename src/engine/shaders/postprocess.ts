import { COMPOSITE_EFFECT_FOOTER, GLSL_COMMON } from './common';

export const GLOW_EXTRACT_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform int u_mode; // 0: bloom, 1: halation
uniform float u_threshold;

${GLSL_COMMON}

void main() {
  vec3 col = texture(u_tex, v_uv).rgb;
  if (u_mode == 1) {
    float spec = max(col.r, max(col.g, col.b));
    float lo = min(max(u_threshold, 0.84), 0.96);
    float hi = max(lo + 0.03, min(u_threshold + 0.12, 0.99));
    float peakExtract = smoothstep(lo, hi, spec);
    float redExcess = clamp((col.r - max(col.g, col.b) * 0.98) * 1.4, 0.0, 1.0) * smoothstep(0.38, 0.72, col.r);
    float extract = max(peakExtract, redExcess * 1.15);
    fragColor = vec4(col * vec3(1.12, 0.48, 0.16) * extract, 1.0);
  } else {
    float y = luma(col);
    float knee = 0.16;
    float lo = max(0.0, u_threshold - knee);
    float hi = max(lo + 0.04, u_threshold + knee);
    float soft = smoothstep(lo, hi, y);
    fragColor = vec4(col * soft, 1.0);
  }
}
`;

/**
 * Point lights for the films' "Brilho das luzes" (print irradiation). Own program, so a GPU that
 * rejects it never takes Bloom/Halo down with it.
 */
export const POINT_GLOW_EXTRACT_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_texel; // 1 / input size

void main() {
  vec3 col = texture(u_tex, v_uv).rgb;
  // Only small light sources (lamps, sun glints): near-clipped AND clearly brighter than what is
  // around them. A bright sky or wall is bright all around, so it never glows (no haze).
  float spec = max(col.r, max(col.g, col.b));
  vec2 o = u_texel * 9.0;
  vec2 d = o * 0.7071;
  // How many of 8 neighbours are clearly darker. A light surrounded by darkness: 6-8. A straight
  // edge (horizon, window frame): 4, so it never glows. Inside a bright sky or wall: 0.
  // Written out sample by sample (no arrays/loops): some phone GPU compilers reject those.
  float lim = spec - 0.15;
  float darker = 0.0;
  vec3 n0 = texture(u_tex, v_uv + vec2(o.x, 0.0)).rgb;
  vec3 n1 = texture(u_tex, v_uv - vec2(o.x, 0.0)).rgb;
  vec3 n2 = texture(u_tex, v_uv + vec2(0.0, o.y)).rgb;
  vec3 n3 = texture(u_tex, v_uv - vec2(0.0, o.y)).rgb;
  vec3 n4 = texture(u_tex, v_uv + d).rgb;
  vec3 n5 = texture(u_tex, v_uv - d).rgb;
  vec3 n6 = texture(u_tex, v_uv + vec2(d.x, -d.y)).rgb;
  vec3 n7 = texture(u_tex, v_uv + vec2(-d.x, d.y)).rgb;
  darker += step(max(n0.r, max(n0.g, n0.b)), lim);
  darker += step(max(n1.r, max(n1.g, n1.b)), lim);
  darker += step(max(n2.r, max(n2.g, n2.b)), lim);
  darker += step(max(n3.r, max(n3.g, n3.b)), lim);
  darker += step(max(n4.r, max(n4.g, n4.b)), lim);
  darker += step(max(n5.r, max(n5.g, n5.b)), lim);
  darker += step(max(n6.r, max(n6.g, n6.b)), lim);
  darker += step(max(n7.r, max(n7.g, n7.b)), lim);
  float bright = smoothstep(0.7, 0.93, spec);
  float pointness = smoothstep(4.6, 6.6, darker);
  fragColor = vec4(col * vec3(1.0, 0.84, 0.62) * bright * pointness, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_dir;

void main() {
  const float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 acc = texture(u_tex, v_uv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = u_dir * float(i) * 1.4;
    acc += texture(u_tex, clamp(v_uv + off, 0.0, 1.0)).rgb * w[i];
    acc += texture(u_tex, clamp(v_uv - off, 0.0, 1.0)).rgb * w[i];
  }
  fragColor = vec4(acc, 1.0);
}
`;

export const POST_COMPOSITE_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform sampler2D u_originalTex;
uniform sampler2D u_bloomTex;
uniform sampler2D u_halationTex;

uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform int u_halationEnabled;
uniform float u_halationIntensity;

uniform int u_bloomEnabled;
uniform float u_bloomIntensity;

uniform int u_chromaticEnabled;
uniform float u_chromaticOffset;
uniform int u_chromaticRadial;

uniform int u_grainEnabled;
uniform float u_grainIntensity;
uniform float u_grainSize;
uniform int u_grainColor;
uniform float u_grainSeed;

uniform int u_scanlinesEnabled;
uniform float u_scanlinesOpacity;
uniform float u_scanlinesSpacing;
uniform float u_crtCurve;

uniform int u_vignetteEnabled;
uniform float u_vignetteIntensity;
uniform float u_vignetteRadius;

// Split-screen comparison (negative = disabled, 0..1 = divider pos, u_splitAxis: 0=vertical, 1=horizontal)
uniform float u_splitCompare;
uniform int u_splitAxis;

${GLSL_COMMON}

vec2 applyCurve(vec2 uv, float amt) {
  vec2 p = uv * 2.0 - 1.0;
  vec2 off = abs(p.yx) / max(0.5, 5.5 - amt * 9.0);
  p = p + p * off * off;
  return p * 0.5 + 0.5;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;

  if (u_splitCompare >= 0.0) {
    bool showOriginal = u_splitAxis == 1 ? (1.0 - fullUv.y) < u_splitCompare : fullUv.x < u_splitCompare;
    if (showOriginal) {
      fragColor = vec4(texture(u_originalTex, v_uv).rgb, 1.0);
      return;
    }
  }

  vec2 uv = v_uv;
  vec2 curvedFullUv = fullUv;
  if (u_scanlinesEnabled == 1 && u_crtCurve > 0.005) {
    curvedFullUv = applyCurve(fullUv, u_crtCurve);
    if (curvedFullUv.x < 0.0 || curvedFullUv.x > 1.0 || curvedFullUv.y < 0.0 || curvedFullUv.y > 1.0) {
      fragColor = vec4(0.02, 0.02, 0.03, 1.0);
      return;
    }
    uv = clamp((curvedFullUv - u_tileOffset) / u_tileScale, 0.0, 1.0);
  }

  vec3 col;
  if (u_chromaticEnabled == 1 && u_chromaticOffset > 0.05) {
    float abAmt = u_chromaticOffset <= 4.0
      ? u_chromaticOffset * (0.45 + 0.55 * (u_chromaticOffset / 4.0))
      : u_chromaticOffset;
    float maxDim = max(u_fullRes.x, max(u_fullRes.y, 1.0));
    vec2 stepUv = vec2(abAmt * 0.0011 * maxDim) / max(u_fullRes, vec2(1.0));
    vec2 radialVec = curvedFullUv - 0.5;
    float radialDist = clamp(length(radialVec) * 1.4142, 0.0, 1.0);
    vec2 dirFull = u_chromaticRadial == 1
      ? radialVec * 2.0 * (0.35 + 0.65 * radialDist) * stepUv
      : vec2(stepUv.x, 0.0);
    vec2 uvR = clamp((curvedFullUv + dirFull - u_tileOffset) / u_tileScale, 0.0, 1.0);
    vec2 uvB = clamp((curvedFullUv - dirFull - u_tileOffset) / u_tileScale, 0.0, 1.0);
    col = vec3(
      texture(u_tex, uvR).r,
      texture(u_tex, uv).g,
      texture(u_tex, uvB).b
    );
  } else {
    col = texture(u_tex, uv).rgb;
  }

  if (u_halationEnabled == 1 && u_halationIntensity > 0.005) {
    vec3 hal = texture(u_halationTex, uv).rgb * u_halationIntensity;
    col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(hal, 0.0, 1.0));
  }
  if (u_bloomEnabled == 1 && u_bloomIntensity > 0.005) {
    vec3 blm = texture(u_bloomTex, uv).rgb * u_bloomIntensity;
    col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(blm, 0.0, 1.0));
  }

  if (u_grainEnabled == 1 && u_grainIntensity > 0.005) {
    float gStep = max(1.0, u_grainSize * u_resScale);
    vec2 gp = (curvedFullUv * max(u_fullRes, vec2(1.0))) / gStep;
    float lum = clamp(luma(col), 0.0, 1.0);
    float weight = clamp(1.0 - abs(lum - 0.5) * 1.1, 0.1, 1.0) * (1.0 - smoothstep(0.92, 1.0, lum) * 0.75);
    vec2 seedOff = vec2(u_grainSeed * 13.7, u_grainSeed * 5.3);
    float oct1L = hash12(floor(gp) + seedOff) * 0.6 + valueNoise(gp * 0.92 + seedOff * 0.37) * 0.4;
    float oct2L = valueNoise(gp * 0.47 + seedOff * 0.71 + vec2(23.7, 11.3));
    float gL = (oct1L + oct2L) - 1.0;
    if (u_grainColor == 1) {
      float oct1R = hash12(floor(gp) + seedOff + vec2(11.3, 1.7)) * 0.6 + valueNoise(gp * 0.92 + seedOff * 0.37 + vec2(5.1, 2.3)) * 0.4;
      float oct2R = valueNoise(gp * 0.47 + seedOff * 0.71 + vec2(41.1, 19.7));
      float oct1B = hash12(floor(gp) + seedOff + vec2(29.1, 7.9)) * 0.6 + valueNoise(gp * 0.92 + seedOff * 0.37 + vec2(8.7, 13.1)) * 0.4;
      float oct2B = valueNoise(gp * 0.47 + seedOff * 0.71 + vec2(67.3, 31.9));
      vec3 g = vec3((oct1R + oct2R) - 1.0, gL, (oct1B + oct2B) - 1.0);
      col += g * u_grainIntensity * 0.24 * weight;
    } else {
      col += vec3(gL) * u_grainIntensity * 0.24 * weight;
    }
  }

  if (u_scanlinesEnabled == 1 && u_scanlinesOpacity > 0.005) {
    float sp = max(2.0, u_scanlinesSpacing * u_resScale);
    float scan = sin((curvedFullUv.y * u_fullRes.y / sp) * 6.283185) * 0.5 + 0.5;
    col *= 1.0 - u_scanlinesOpacity * (1.0 - scan);
  }

  // Aspect-aware optical vignette (works identically on portrait 4:5 and ultrawide 2.39:1)
  if (u_vignetteEnabled == 1 && u_vignetteIntensity > 0.005) {
    float aspect = u_fullRes.x / max(1.0, u_fullRes.y);
    vec2 d = (curvedFullUv - 0.5) * 2.0;
    vec2 norm = aspect >= 1.0 ? vec2(d.x, d.y * (1.0 / aspect) * 0.6 + d.y * 0.4) : vec2(d.x * aspect * 0.6 + d.x * 0.4, d.y);
    float dist = length(norm) * 0.72;
    float vig = smoothstep(u_vignetteRadius, u_vignetteRadius + 0.55, dist);
    col *= 1.0 - vig * u_vignetteIntensity;
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export const WORKER_BLEND_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform sampler2D u_workerTex;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec3 fx = texture(u_workerTex, v_uv).rgb;
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;
