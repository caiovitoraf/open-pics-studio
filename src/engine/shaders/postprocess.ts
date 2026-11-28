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
  float y = luma(col);
  float knee = 0.16;
  float soft = smoothstep(u_threshold - knee, u_threshold + knee, y);
  if (u_mode == 1) {
    vec3 halationTint = vec3(1.0, 0.24, 0.06);
    fragColor = vec4(col * soft * halationTint * 1.6, 1.0);
  } else {
    fragColor = vec4(col * soft, 1.0);
  }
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
    vec2 px = (u_chromaticOffset * u_resScale) / max(u_res, vec2(1.0));
    vec2 dir = u_chromaticRadial == 1 ? (curvedFullUv - 0.5) * 2.0 * px : vec2(px.x, 0.0);
    col = vec3(
      texture(u_tex, clamp(uv + dir, 0.0, 1.0)).r,
      texture(u_tex, uv).g,
      texture(u_tex, clamp(uv - dir, 0.0, 1.0)).b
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
    vec2 gp = floor((curvedFullUv * u_fullRes) / gStep);
    float lum = luma(col);
    float weight = 0.35 + 0.65 * (1.0 - abs(lum * 2.0 - 1.0));
    if (u_grainColor == 1) {
      vec3 g = vec3(
        hash12(gp + vec2(u_grainSeed * 11.3, 1.7)),
        hash12(gp + vec2(u_grainSeed * 17.9, 9.1)),
        hash12(gp + vec2(u_grainSeed * 23.1, 4.3))
      ) - 0.5;
      col += g * u_grainIntensity * 0.45 * weight;
    } else {
      float g = hash12(gp + vec2(u_grainSeed * 13.7, 5.3)) - 0.5;
      col += vec3(g) * u_grainIntensity * 0.45 * weight;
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
