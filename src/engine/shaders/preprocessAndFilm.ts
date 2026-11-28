import { COMPOSITE_EFFECT_FOOTER, GLSL_COMMON } from './common';

const CROP_UV_HELPER = `
uniform sampler2D u_tex;
uniform vec2 u_texRes;
uniform vec2 u_outRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;

uniform vec2 u_cropScale;
uniform float u_rotationRad;
uniform float u_autoZoom;
uniform vec2 u_flip;
uniform vec2 u_panOffset;

vec2 mapCropUv(vec2 outUv) {
  vec2 p = (outUv - 0.5) * u_flip;
  p /= max(0.001, u_autoZoom);

  float outAspect = u_outRes.x / max(1.0, u_outRes.y);
  float srcAspect = u_texRes.x / max(1.0, u_texRes.y);

  // Metric space where 1 unit = outHeight pixels; add user pan inside available crop slack
  vec2 metric = vec2(p.x * outAspect + u_panOffset.x, p.y + u_panOffset.y);
  float c = cos(u_rotationRad);
  float s = sin(u_rotationRad);
  vec2 rot = vec2(metric.x * c - metric.y * s, metric.x * s + metric.y * c);

  // Source texture is uploaded top-down (UNPACK_FLIP_Y_WEBGL = 0), while WebGL output is bottom-up
  vec2 srcUv = vec2(rot.x / srcAspect, rot.y) * u_cropScale + 0.5;
  srcUv.y = 1.0 - srcUv.y;
  return clamp(srcUv, 0.0, 1.0);
}
`;

/**
 * Pass 0 (Preview only): Untouched Crop/Rotate/Pan/Flip for true "Original" & Split-Compare!
 */
export const CROP_ONLY_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

${CROP_UV_HELPER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  fragColor = vec4(texture(u_tex, mapCropUv(fullUv)).rgb, 1.0);
}
`;

/**
 * Pass 1: Crop/Rotate/Pan/Flip + Darkroom Pre-Adjustments
 * (Exposure, Contrast, Highlights, Shadows, Gamma, Vibrance, Saturation, Hue, Temp/Tint, Sharpen/Blur, Invert)
 */
export const PREPROCESS_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

${CROP_UV_HELPER}

uniform float u_exposure;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_gamma;
uniform float u_vibrance;
uniform float u_saturation;
uniform float u_hue;
uniform float u_temperature;
uniform float u_tint;
uniform float u_sharpen;
uniform float u_blur;
uniform int u_invert;

${GLSL_COMMON}

vec3 sampleSrc(vec2 fullOutUv) {
  return texture(u_tex, mapCropUv(fullOutUv)).rgb;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec2 px = 1.0 / max(u_outRes, vec2(1.0));
  vec3 col = sampleSrc(fullUv);

  // Optional pre-blur (9-tap weighted)
  if (u_blur > 0.05) {
    float r = u_blur * (max(u_outRes.x, u_outRes.y) / 1000.0);
    vec3 acc = col * 0.25;
    acc += sampleSrc(fullUv + vec2(r, 0.0) * px) * 0.125;
    acc += sampleSrc(fullUv - vec2(r, 0.0) * px) * 0.125;
    acc += sampleSrc(fullUv + vec2(0.0, r) * px) * 0.125;
    acc += sampleSrc(fullUv - vec2(0.0, r) * px) * 0.125;
    acc += sampleSrc(fullUv + vec2(r, r) * 0.707 * px) * 0.0625;
    acc += sampleSrc(fullUv + vec2(-r, r) * 0.707 * px) * 0.0625;
    acc += sampleSrc(fullUv + vec2(r, -r) * 0.707 * px) * 0.0625;
    acc += sampleSrc(fullUv + vec2(-r, -r) * 0.707 * px) * 0.0625;
    col = acc;
  }

  // Optional unsharp mask sharpen
  if (u_sharpen > 0.01) {
    float r = 1.15 * (max(u_outRes.x, u_outRes.y) / 1000.0);
    vec3 blurN = (
      sampleSrc(fullUv + vec2(r, 0.0) * px) +
      sampleSrc(fullUv - vec2(r, 0.0) * px) +
      sampleSrc(fullUv + vec2(0.0, r) * px) +
      sampleSrc(fullUv - vec2(0.0, r) * px)
    ) * 0.25;
    col = col + (col - blurN) * (u_sharpen * 0.018);
  }

  // Exposure (preserves HDR headroom into RGBA16F for smooth film highlight roll-off)
  col *= exp2(u_exposure);

  // Highlights & Shadows selective tonal recovery
  if (abs(u_highlights) > 0.5 || abs(u_shadows) > 0.5) {
    float y = clamp(luma(col), 0.0, 1.0);
    float shadowMask = pow(1.0 - y, 2.2);
    float highMask = pow(y, 2.0);
    col += col * (u_shadows * 0.008) * shadowMask + (u_shadows * 0.0018) * shadowMask;
    col += (u_highlights * 0.0045) * highMask;
  }

  // Temperature & Tint
  float temp = u_temperature * 0.0025;
  float tint = u_tint * 0.0025;
  col.r += temp + tint * 0.5;
  col.g -= tint;
  col.b -= temp - tint * 0.5;

  // Contrast around 0.5 pivot
  float contrastFactor = (100.0 + u_contrast) / 100.0;
  contrastFactor *= contrastFactor;
  col = (col - 0.5) * contrastFactor + 0.5;

  // Gamma
  col = max(col, 0.0);
  col = pow(col, vec3(1.0 / max(0.05, u_gamma)));

  // Vibrance (boosts muted tones while protecting already-saturated colors & skin)
  if (abs(u_vibrance) > 0.5) {
    float maxC = max(max(col.r, col.g), col.b);
    float minC = min(min(col.r, col.g), col.b);
    float sat = maxC - minC;
    float amt = (u_vibrance * 0.01) * (1.0 - sat);
    float l = luma(col);
    col = mix(vec3(l), col, 1.0 + amt);
  }

  // Hue & Saturation
  if (abs(u_hue) > 0.5 || abs(u_saturation) > 0.5) {
    vec3 clamped = clamp(col, 0.0, 1.0);
    vec3 hsl = rgb2hsl(clamped);
    hsl.x = fract(hsl.x + u_hue / 360.0);
    hsl.y = clamp(hsl.y * (1.0 + u_saturation * 0.01), 0.0, 1.0);
    vec3 rgbOut = hsl2rgb(hsl);
    // Preserve any HDR highlight excess above 1.0
    col = rgbOut + max(col - 1.0, 0.0);
  }

  if (u_invert == 1) {
    col = 1.0 - clamp(col, 0.0, 1.0);
  }

  fragColor = vec4(clamp(col, 0.0, 1.45), 1.0);
}
`;

/**
 * Film Layer Shader: Authentic Analog Film Color Science, Early Digicam CCD, Split-Tone Lab
 * + Self-contained per-layer Halation + Blend Mode + Per-Layer Mask!
 */
export const FILM_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform sampler2D u_halationTex;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform mat3 u_colorMatrix;
uniform vec3 u_shadowTint;
uniform vec3 u_midtoneTint;
uniform vec3 u_highlightTint;
uniform int u_isMono;
uniform vec3 u_monoWeights;

uniform float u_fade;
uniform float u_highlightRolloff;
uniform float u_filmContrast;
uniform float u_warmth;
uniform float u_filmSaturation;
uniform float u_filmHalation;

uniform int u_splitEnabled;
uniform float u_shadowHue;
uniform float u_shadowStrength;
uniform float u_highlightHue;
uniform float u_highlightStrength;

uniform int u_isDigicam;
uniform float u_ccdSharpness;
uniform float u_ccdBloom;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 filmSCurve(vec3 x, float strength) {
  vec3 s = x * x * (3.0 - 2.0 * x);
  return mix(x, s, clamp(strength, -0.5, 1.0));
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  // Preserve HDR headroom (>1.0) into Highlight Roll-off before clamping!
  vec3 col = max(base, 0.0);

  // 1. Optional Digicam CCD micro-sharpen + bright highlight bloom
  if (u_isDigicam == 1) {
    vec2 px = (1.1 * u_resScale) / max(u_res, vec2(1.0));
    vec3 n = (
      texture(u_tex, v_uv + vec2(px.x, 0.0)).rgb +
      texture(u_tex, v_uv - vec2(px.x, 0.0)).rgb +
      texture(u_tex, v_uv + vec2(0.0, px.y)).rgb +
      texture(u_tex, v_uv - vec2(0.0, px.y)).rgb
    ) * 0.25;
    col += (col - n) * (u_ccdSharpness * 0.9);
    float bright = smoothstep(0.74, 1.0, luma(n));
    col += n * bright * u_ccdBloom * 0.45;
  }

  // 2. Emulsion 3x3 color matrix (or monochrome silver response)
  if (u_isMono == 1) {
    col = vec3(dot(col, u_monoWeights));
  } else {
    col = max(u_colorMatrix * col, 0.0);
  }

  // 3. Tonal split weighting (shadows / midtones / highlights)
  float y = clamp(luma(col), 0.0, 1.0);
  float wShadow = pow(1.0 - y, 2.2);
  float wHigh = pow(y, 2.0);
  float wMid = max(0.0, 1.0 - wShadow - wHigh);
  col += u_shadowTint * wShadow + u_midtoneTint * wMid + u_highlightTint * wHigh;

  // 4. Split-Tone Lab user controls
  if (u_splitEnabled == 1) {
    vec3 shCol = hsl2rgb(vec3(u_shadowHue / 360.0, 0.72, 0.5));
    vec3 hiCol = hsl2rgb(vec3(u_highlightHue / 360.0, 0.72, 0.5));
    col = mix(col, col + (shCol - 0.5) * 0.38, wShadow * u_shadowStrength);
    col = mix(col, col + (hiCol - 0.5) * 0.38, wHigh * u_highlightStrength);
  }

  // 5. Warmth shift
  col.r += u_warmth * 0.08;
  col.g += u_warmth * 0.02;
  col.b -= u_warmth * 0.09;

  // 6. Highlight Roll-off (compresses HDR >1.0 + harsh digital highlights smoothly like 35mm shoulder)
  col = max(col, 0.0);
  if (u_highlightRolloff > 0.01) {
    float roll = u_highlightRolloff * 0.72;
    vec3 soft = col / (1.0 + col * roll) * (1.0 + roll * 0.85);
    col = mix(col, soft, smoothstep(0.42, 1.15, luma(col)));
  }

  // 7. Film S-Curve Contrast
  col = clamp(col, 0.0, 1.0);
  col = filmSCurve(col, u_filmContrast);

  // 8. Saturation adjustment
  if (u_isMono == 0 && abs(u_filmSaturation) > 0.005) {
    float l = luma(col);
    col = mix(vec3(l), col, 1.0 + u_filmSaturation);
  }

  // 9. Analog Lifted Blacks (Fade)
  if (u_fade > 0.001) {
    col = mix(vec3(u_fade * 0.85, u_fade * 0.88, u_fade * 0.92), vec3(1.0 - u_fade * 0.12), col);
  }

  // 10. Self-contained per-layer 35mm Halation (e.g. CineStill 800T — never leaks when layer changes!)
  if (u_filmHalation > 0.005) {
    vec3 hal = texture(u_halationTex, v_uv).rgb * u_filmHalation;
    col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(hal, 0.0, 1.0));
  }

  fragColor = finishEffect(clamp(base, 0.0, 1.0), clamp(col, 0.0, 1.0), fullUv, u_fullRes);
}
`;

/**
 * Dedicated 3D .cube LUT Layer Shader (can be placed anywhere in the layer stack with Blend + Mask!)
 */
export const LUT_LAYER_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform sampler2D u_lutTex;
uniform float u_lutSize;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 sampleLut3D(vec3 color) {
  float size = u_lutSize;
  vec3 c = clamp(color, 0.0, 1.0);
  float bCoord = c.b * (size - 1.0);
  float b0 = floor(bCoord);
  float b1 = min(size - 1.0, b0 + 1.0);
  float bFrac = bCoord - b0;

  float rCoord = (c.r * (size - 1.0) + 0.5) / (size * size);
  float gCoord = (c.g * (size - 1.0) + 0.5) / size;

  vec2 uv0 = vec2(b0 / size + rCoord, gCoord);
  vec2 uv1 = vec2(b1 / size + rCoord, gCoord);

  vec3 s0 = texture(u_lutTex, uv0).rgb;
  vec3 s1 = texture(u_lutTex, uv1).rgb;
  return mix(s0, s1, bFrac);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = clamp(texture(u_tex, v_uv).rgb, 0.0, 1.0);
  vec3 fx = u_lutSize >= 2.0 ? sampleLut3D(base) : base;
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;
