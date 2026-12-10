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
uniform int u_cropPreviewMode;

vec2 mapCropUvRaw(vec2 outUv) {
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
  return srcUv;
}

vec2 mapCropUv(vec2 outUv) {
  return clamp(mapCropUvRaw(outUv), 0.0, 1.0);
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
  vec2 rawSrcUv = mapCropUvRaw(fullUv);
  if (u_cropPreviewMode == 1) {
    if (rawSrcUv.x < 0.0 || rawSrcUv.x > 1.0 || rawSrcUv.y < 0.0 || rawSrcUv.y > 1.0) {
      fragColor = vec4(0.043, 0.043, 0.047, 1.0);
      return;
    }
  }
  fragColor = vec4(texture(u_tex, clamp(rawSrcUv, 0.0, 1.0)).rgb, 1.0);
}
`;

/**
 * Pass 1: Crop/Rotate/Pan/Flip + Darkroom Pre-Adjustments
 * (Exposure, Contrast, Highlights, Shadows, Gamma, Vibrance, Saturation, Hue, Temp/Tint, Sharpen/Blur, 8-Band HSL, ToneCurve, Invert)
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

uniform int u_hasHsl;
uniform vec3 u_hsl[8];
uniform int u_hasCurve;
uniform sampler2D u_curveLut;

${GLSL_COMMON}

const float HSL_CENTERS[8] = float[8](0.0, 28.0, 58.0, 120.0, 185.0, 225.0, 272.0, 320.0);

float preHueBandWeight(float hDeg, float centerDeg) {
  float d = abs(mod(hDeg - centerDeg + 540.0, 360.0) - 180.0);
  float t = clamp(1.0 - d / 45.0, 0.0, 1.0);
  return 0.5 - 0.5 * cos(t * 3.14159265);
}

vec3 sampleSrc(vec2 fullOutUv) {
  return texture(u_tex, mapCropUv(fullOutUv)).rgb;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  if (u_cropPreviewMode == 1) {
    vec2 rawSrcUv = mapCropUvRaw(fullUv);
    if (rawSrcUv.x < 0.0 || rawSrcUv.x > 1.0 || rawSrcUv.y < 0.0 || rawSrcUv.y > 1.0) {
      fragColor = vec4(0.043, 0.043, 0.047, 1.0);
      return;
    }
  }
  vec2 px = 1.0 / max(u_outRes, vec2(1.0));
  vec3 col = sampleSrc(fullUv);

  // Optional pre-blur (2-ring 17-tap Gaussian-weighted to prevent 8-way ghosting on 4K exports)
  if (u_blur > 0.05) {
    float r = u_blur * (max(u_outRes.x, u_outRes.y) / 1000.0);
    float rIn = r * 0.5;
    vec3 acc = col * 0.16;
    // Inner ring (8 taps, weight 0.48)
    acc += sampleSrc(fullUv + vec2(rIn, 0.0) * px) * 0.07;
    acc += sampleSrc(fullUv - vec2(rIn, 0.0) * px) * 0.07;
    acc += sampleSrc(fullUv + vec2(0.0, rIn) * px) * 0.07;
    acc += sampleSrc(fullUv - vec2(0.0, rIn) * px) * 0.07;
    acc += sampleSrc(fullUv + vec2(rIn, rIn) * 0.707 * px) * 0.05;
    acc += sampleSrc(fullUv + vec2(-rIn, rIn) * 0.707 * px) * 0.05;
    acc += sampleSrc(fullUv + vec2(rIn, -rIn) * 0.707 * px) * 0.05;
    acc += sampleSrc(fullUv + vec2(-rIn, -rIn) * 0.707 * px) * 0.05;
    // Outer ring (8 taps, weight 0.36)
    acc += sampleSrc(fullUv + vec2(r, 0.0) * px) * 0.055;
    acc += sampleSrc(fullUv - vec2(r, 0.0) * px) * 0.055;
    acc += sampleSrc(fullUv + vec2(0.0, r) * px) * 0.055;
    acc += sampleSrc(fullUv - vec2(0.0, r) * px) * 0.055;
    acc += sampleSrc(fullUv + vec2(r, r) * 0.707 * px) * 0.035;
    acc += sampleSrc(fullUv + vec2(-r, r) * 0.707 * px) * 0.035;
    acc += sampleSrc(fullUv + vec2(r, -r) * 0.707 * px) * 0.035;
    acc += sampleSrc(fullUv + vec2(-r, -r) * 0.707 * px) * 0.035;
    col = acc;
  }

  // Optional unsharp mask sharpen (skip when strong Gaussian blur is active to prevent inverted halos)
  if (u_sharpen > 0.01 && u_blur <= 0.05) {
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

  // Gamma (epsilon-guarded against pow(0.0, y) NaN on mobile GPUs)
  col = max(col, 0.0);
  col = pow(max(col, vec3(1e-5)), vec3(1.0 / max(0.05, u_gamma))) * step(vec3(1e-5), col);

  // Vibrance (boosts muted tones while protecting already-saturated colors & skin)
  if (abs(u_vibrance) > 0.5) {
    float maxC = max(max(col.r, col.g), col.b);
    float minC = min(min(col.r, col.g), col.b);
    float sat = maxC - minC;
    float amt = (u_vibrance * 0.01) * (1.0 - sat);
    float l = luma(col);
    col = mix(vec3(l), col, 1.0 + amt);
  }

  // Hue & Saturation (scale HDR headroom proportionally so hue rotation doesn't tint highlights)
  if (abs(u_hue) > 0.5 || abs(u_saturation) > 0.5) {
    float peak = max(1.0, max(col.r, max(col.g, col.b)));
    vec3 normCol = clamp(col / peak, 0.0, 1.0);
    vec3 hsl = rgb2hsl(normCol);
    hsl.x = fract(hsl.x + u_hue / 360.0);
    hsl.y = clamp(hsl.y * (1.0 + u_saturation * 0.01), 0.0, 1.0);
    col = hsl2rgb(hsl) * peak;
  }

  // 8-band selective HSL (Vermelho..Magenta) applied BEFORE ToneCurve with smooth chroma gate
  if (u_hasHsl == 1) {
    float peak = max(1.0, max(col.r, max(col.g, col.b)));
    vec3 normCol = clamp(col / peak, 0.0, 1.0);
    vec3 hsl = rgb2hsl(normCol);
    float chromaGate = smoothstep(0.03, 0.22, hsl.y);
    if (chromaGate > 0.001) {
      float hDeg = hsl.x * 360.0;
      float dHue = 0.0;
      float dSat = 0.0;
      float dLum = 0.0;
      float sumW = 0.0;
      for (int i = 0; i < 8; i++) {
        float w = preHueBandWeight(hDeg, HSL_CENTERS[i]);
        dHue += w * u_hsl[i].x;
        dSat += w * u_hsl[i].y;
        dLum += w * u_hsl[i].z;
        sumW += w;
      }
      float norm = max(1.0, sumW);
      dHue = (dHue / norm) * chromaGate;
      dSat = (dSat / norm) * chromaGate;
      dLum = (dLum / norm) * chromaGate;
      hsl.x = fract(hsl.x + (dHue * 32.0) / 360.0);
      hsl.y = clamp(hsl.y * (1.0 + dSat), 0.0, 1.0);
      hsl.z = clamp(hsl.z + dLum * 0.35 * (0.25 + 0.75 * hsl.z) * (1.0 - hsl.z * 0.35), 0.0, 1.0);
      col = hsl2rgb(hsl) * peak;
    }
  }

  // 1D ToneCurve LUT (256x1 RGBA) preserving HDR headroom > 1.0
  if (u_hasCurve == 1) {
    vec3 cIn = clamp(col, 0.0, 1.0);
    float cr = texture(u_curveLut, vec2((cIn.r * 255.0 + 0.5) / 256.0, 0.5)).r;
    float cg = texture(u_curveLut, vec2((cIn.g * 255.0 + 0.5) / 256.0, 0.5)).g;
    float cb = texture(u_curveLut, vec2((cIn.b * 255.0 + 0.5) / 256.0, 0.5)).b;
    col = mix(col, vec3(cr, cg, cb), step(vec3(0.0), col) * (1.0 - step(vec3(1.0001), col)));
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
uniform sampler2D u_pointGlowTex;
uniform float u_pointGlow;
uniform vec2 u_res;
uniform vec2 u_fullRes;
uniform vec2 u_resolution;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;
uniform float u_resScale;

uniform mat3 u_colorMatrix;
uniform vec3 u_channelGamma;
uniform vec3 u_shadowTint;
uniform vec3 u_midtoneTint;
uniform vec3 u_highlightTint;
uniform vec3 u_fadeColor;
uniform float u_colorDepth;
uniform float u_bleachBypass;
uniform int u_hasHslAdjust;
uniform vec3 u_hueShift;
uniform vec3 u_hueSat;
uniform vec3 u_hueLuma;
uniform int u_isMono;
uniform vec3 u_monoWeights;

uniform float u_fade;
uniform float u_highlightRolloff;
uniform float u_toe;
uniform float u_shoulder;
uniform float u_filmContrast;
uniform float u_warmth;
uniform float u_filmSaturation;
uniform float u_filmHalation;
uniform float u_irFoliage;
uniform float u_filmGrain;
uniform float u_filmGrainSize;
uniform float u_filmGrainColor;
uniform float u_print;
uniform float u_age;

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

float hueBandWeight(float hDeg, float centerDeg, float widthDeg) {
  float d = abs(mod(hDeg - centerDeg + 540.0, 360.0) - 180.0);
  float t = clamp(1.0 - d / (widthDeg * 1.18), 0.0, 1.0);
  float c = 0.5 - 0.5 * cos(t * 3.14159265);
  return c * (0.65 + 0.35 * c);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  // Preserve HDR headroom (>1.0) into Highlight Roll-off before clamping!
  vec3 col = max(base, 0.0);

  // 1. Optional Digicam CCD micro-sharpen + specular highlight bloom (preserves bright skies)
  if (u_isDigicam == 1) {
    vec2 px = (1.1 * u_resScale) / max(u_res, vec2(1.0));
    vec3 n = (
      texture(u_tex, v_uv + vec2(px.x, 0.0)).rgb +
      texture(u_tex, v_uv - vec2(px.x, 0.0)).rgb +
      texture(u_tex, v_uv + vec2(0.0, px.y)).rgb +
      texture(u_tex, v_uv - vec2(0.0, px.y)).rgb
    ) * 0.25;
    col += (col - n) * (u_ccdSharpness * 0.9);
    float nLum = luma(n);
    float bright = smoothstep(0.86, 1.0, nLum);
    if (bright > 0.001 && u_ccdBloom > 0.001) {
      vec3 bloomAdd = n * bright * u_ccdBloom * 0.26;
      vec3 chromaPart = n - vec3(nLum);
      col += bloomAdd + chromaPart * (bright * u_ccdBloom * 0.14);
    }
  }

  // 1b. Selective 3-band spectral HSL response (R/Skin, G/Foliage, B/Sky)
  // Skipped on monochrome emulsions so linear spectral weights never posterize/band skies!
  if (u_hasHslAdjust == 1 && u_isMono == 0) {
    float peak = max(1.0, max(col.r, max(col.g, col.b)));
    vec3 normCol = clamp(col / peak, 0.0, 1.0);
    vec3 hsl = rgb2hsl(normCol);
    float chromaGate = smoothstep(0.02, 0.42, hsl.y);
    if (chromaGate > 0.001) {
      float hDeg = hsl.x * 360.0;
      float wR = hueBandWeight(hDeg, 12.0, 56.0);
      float wG = hueBandWeight(hDeg, 112.0, 68.0);
      float wB = hueBandWeight(hDeg, 215.0, 74.0);
      float dHue = (wR * u_hueShift.r + wG * u_hueShift.g + wB * u_hueShift.b) * chromaGate;
      float dSat = (wR * u_hueSat.r + wG * u_hueSat.g + wB * u_hueSat.b) * chromaGate;
      float dLum = (wR * u_hueLuma.r + wG * u_hueLuma.g + wB * u_hueLuma.b) * chromaGate;
      hsl.x = fract(hsl.x + dHue / 360.0);
      hsl.y = clamp(hsl.y * (1.0 + dSat), 0.0, 1.0);
      hsl.z = clamp(hsl.z + dLum * (0.25 + 0.75 * hsl.z) * (1.0 - hsl.z * 0.35), 0.0, 1.0);
      col = hsl2rgb(hsl) * peak;
    }
  }

  // 1c. Selective Infrared Foliage shift (Aerochrome): shifts green/yellow-green foliage to crimson/magenta
  // while leaving pure reds (taillights), skin tones, and neutral sky untouched.
  if (u_irFoliage > 0.001 && u_isMono == 0) {
    float peakIr = max(1.0, max(col.r, max(col.g, col.b)));
    vec3 normIr = clamp(col / peakIr, 0.0, 1.0);
    vec3 irHsl = rgb2hsl(normIr);
    float hueWin = smoothstep(0.15, 0.24, irHsl.x) * (1.0 - smoothstep(0.42, 0.52, irHsl.x));
    float satWin = smoothstep(0.06, 0.28, irHsl.y);
    float greenExcess = clamp((normIr.g - max(normIr.r, normIr.b) * 0.82) * 4.5, 0.0, 1.0);
    float irMask = clamp(hueWin * satWin * (0.35 + 0.65 * greenExcess) * u_irFoliage, 0.0, 1.0);
    if (irMask > 0.001) {
      float irLum = clamp(normIr.g * 0.88 + normIr.r * 0.22 - normIr.b * 0.12, 0.0, 1.0);
      vec3 crimson = vec3(
        clamp(irLum * 1.25 + 0.08, 0.0, 1.0),
        clamp(irLum * 0.18 + normIr.b * 0.08, 0.0, 1.0),
        clamp(irLum * 0.36 + normIr.b * 0.28, 0.0, 1.0)
      );
      col = mix(normIr, crimson, irMask) * peakIr;
    }
  }

  // 2. Emulsion 3x3 color matrix (or monochrome silver response)
  if (u_isMono == 1) {
    col = vec3(max(0.0, dot(col, u_monoWeights)));
  } else {
    col = max(u_colorMatrix * col, 0.0);
  }

  // 2b. Per-channel emulsion cross-curves (R/G/B independent gamma)
  col = pow(max(col, vec3(1e-5)), u_channelGamma) * step(vec3(1e-5), col);

  // 3. Tonal split weighting (shadows / midtones / highlights)
  float y = clamp(luma(col), 0.0, 1.0);
  float wShadow = pow(max(1.0 - y, 1e-5), 2.2) * step(1e-5, 1.0 - y);
  float wHigh = pow(max(y, 1e-5), 2.0) * step(1e-5, y);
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

  // 5b. Smooth Emulsion Shadow Toe lift (opens deep shadows gently before shoulder compression)
  col = max(col, 0.0);
  if (u_toe > 0.001) {
    vec3 colClamped = clamp(col, 0.0, 1.0);
    vec3 toeLift = u_toe * (1.0 - colClamped) * (1.0 - smoothstep(0.0, 0.45, colClamped));
    col = mix(col, col + toeLift, 0.85);
  }

  // 6. Soft Filmic Highlight Shoulder + Roll-off (asymptotic compression < 1.0 + delicate sky desaturation)
  float totalRoll = clamp(u_highlightRolloff + u_shoulder * 0.9, 0.0, 1.6);
  if (totalRoll > 0.005) {
    float p = mix(4.2, 2.1, clamp(totalRoll / 1.35, 0.0, 1.0));
    vec3 t = max(col - 0.55, vec3(0.0)) / 0.45;
    vec3 denom = pow(max(1.0 + pow(max(t, vec3(1e-5)), vec3(p)), vec3(1e-5)), vec3(1.0 / p));
    vec3 shouldered = 0.55 + 0.45 * (t / denom);
    float rollMask = smoothstep(0.0, 0.35, totalRoll);
    col = mix(col, shouldered, step(0.55, col) * rollMask);
    float hiLum = clamp(luma(col), 0.0, 1.0);
    float hiDesat = smoothstep(0.65, 1.0, hiLum) * 0.22 * clamp(totalRoll, 0.0, 1.0);
    col = mix(col, vec3(hiLum), hiDesat);
  }

  // 7. Luminance-weighted Emulsion S-Curve Contrast (0.72 luma-preserving + 0.28 per-channel)
  col = clamp(col, 0.0, 1.0);
  if (abs(u_filmContrast) > 0.001) {
    float lumBefore = max(1e-4, luma(col));
    float lumCurve = filmSCurve(vec3(lumBefore), u_filmContrast).r;
    vec3 lumaScaled = clamp(col * (lumCurve / lumBefore), 0.0, 1.0);
    vec3 chanCurve = filmSCurve(col, u_filmContrast);
    col = mix(chanCurve, lumaScaled, 0.72);
  }

  // 7b. Color Chrome dye depth (deepens heavily saturated colors like Velvia / Classic Neg / Ektar)
  if (u_isMono == 0 && abs(u_colorDepth) > 0.005) {
    float maxC = max(max(col.r, col.g), col.b);
    float minC = min(min(col.r, col.g), col.b);
    float chroma = clamp(maxC - minC, 0.0, 1.0);
    col = clamp(col * (1.0 - u_colorDepth * chroma * chroma * 0.48), 0.0, 1.0);
  }

  // 7c. Chemical Bleach Bypass (silver retention overlay + partial desaturation)
  if (u_bleachBypass > 0.005) {
    float lum = clamp(luma(col), 0.0, 1.0);
    vec3 silver = filmSCurve(vec3(lum), 0.85);
    vec3 over = mix(2.0 * col * silver, 1.0 - 2.0 * (1.0 - col) * (1.0 - silver), step(0.5, col));
    vec3 desat = mix(col, vec3(lum), 0.52 * u_bleachBypass);
    col = clamp(mix(col, mix(desat, over, 0.62), u_bleachBypass), 0.0, 1.0);
  }

  // 8. Saturation adjustment
  if (u_isMono == 0 && abs(u_filmSaturation) > 0.005) {
    float l = luma(col);
    col = mix(vec3(l), col, 1.0 + u_filmSaturation);
  }

  // 9. Authentic Shadow-only Film Base Fog Fade (keeps bright highlights clean near 1.0)
  if (u_fade > 0.001) {
    vec3 baseFloor = u_fadeColor * (u_fade * 0.85);
    float shadowFade = 1.0 - smoothstep(0.0, 0.55, luma(col));
    col = col + (1.0 - col) * baseFloor * shadowFade;
  }

  // 10. Self-contained per-layer 35mm Halation (e.g. CineStill 800T — never leaks when layer changes!)
  if (u_filmHalation > 0.005) {
    vec3 hal = texture(u_halationTex, v_uv).rgb * u_filmHalation;
    col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(hal, 0.0, 1.0));
  }

  // 10a. Point-light glow: short, warm, screen-blended, only around small light sources.
  if (u_pointGlow > 0.005) {
    vec3 pg = texture(u_pointGlowTex, v_uv).rgb * (u_pointGlow * 3.2);
    col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(pg, 0.0, 1.0));
  }

  // 10b. Photo print (enlarged onto paper). A reflection print is paper reflectance x dye, so:
  //  - colour paper cools the shadows and warms the highlights (minilab crossover);
  //  - highlights lose colour as they approach the paper;
  //  - nothing is whiter than the paper itself (cream, not #fff).
  if (u_print > 0.001) {
    col = clamp(col, 0.0, 1.0);
    float pl = luma(col);
    if (u_isMono == 0) {
      float pSh = 1.0 - smoothstep(0.0, 0.45, pl);
      float pHi = smoothstep(0.5, 1.0, pl);
      col += (vec3(-0.02, 0.004, 0.016) * pSh + vec3(0.018, 0.006, -0.024) * pHi) * u_print;
      col = clamp(col, 0.0, 1.0);
      pl = luma(col);
      col = mix(col, vec3(pl), smoothstep(0.62, 1.0, pl) * 0.38 * u_print);
    }
    vec3 paper = u_isMono == 1 ? vec3(0.972, 0.966, 0.95) : vec3(0.972, 0.958, 0.925);
    col *= mix(vec3(1.0), paper, u_print);
  }

  // 10c. Age of the print. Colour paper: the cyan dye fades first (shadows and mids drift to
  // red/magenta), magenta a little, yellow holds; colours dull. Silver paper warms a little.
  // Both: paper yellows and the print loses some density (blacks open slightly, never milky).
  if (u_age > 0.001) {
    float a = clamp(u_age, 0.0, 1.0);
    col = clamp(col, 0.0, 1.0);
    if (u_isMono == 0) {
      col.r = 1.0 - (1.0 - col.r) * (1.0 - 0.2 * a);
      col.g = 1.0 - (1.0 - col.g) * (1.0 - 0.07 * a);
      col = mix(col, vec3(luma(col)), 0.3 * a);
    } else {
      col *= mix(vec3(1.0), vec3(1.0, 0.95, 0.84), 0.6 * a);
    }
    col = 0.04 * a + col * (1.0 - 0.1 * a);
    col *= mix(vec3(1.0), vec3(1.0, 0.965, 0.85), a);
  }

  // 11. Crisp print grain: per-cell, near-Gaussian (sum of 3 hashes), no smooth low-frequency
  // octave (that one read as smoke/mottling when zoomed in).
  if (u_filmGrain > 0.001) {
    float gStep = max(1.0, u_filmGrainSize * u_resScale);
    vec2 gp = floor((fullUv * max(u_resolution, vec2(1.0))) / gStep);
    float gLum = clamp(luma(col), 0.0, 1.0);
    float grainWeight = clamp(1.0 - abs(gLum - 0.5) * 1.1, 0.1, 1.0) * (1.0 - smoothstep(0.92, 1.0, gLum) * 0.75);
    float gL = (hash12(gp) + hash12(gp + vec2(17.3, 5.1)) + hash12(gp + vec2(3.7, 41.9))) * 0.6667 - 1.0;
    vec3 grainVec = vec3(gL);
    if (u_filmGrainColor > 0.001 && u_isMono == 0) {
      float gR = (hash12(gp + vec2(11.3, 1.7)) + hash12(gp + vec2(61.1, 23.3))) - 1.0;
      float gB = (hash12(gp + vec2(29.1, 7.9)) + hash12(gp + vec2(83.9, 47.1))) - 1.0;
      vec3 gChroma = vec3(gR, gL, gB);
      grainVec = mix(grainVec, gChroma, clamp(u_filmGrainColor, 0.0, 1.0) * 0.5);
    }
    col = clamp(col + grainVec * (u_filmGrain * 0.18 * grainWeight), 0.0, 1.0);
  }

  fragColor = finishEffect(max(base, 0.0), clamp(col, 0.0, 1.0), fullUv, u_fullRes);
}
`;

/**
 * Dedicated 3D .cube LUT Layer Shader using native WebGL2 TEXTURE_3D hardware trilinear lookup
 * (supports up to 65³+ DaVinci/Premiere LUTs with 1 texture fetch and zero 2D strip limits).
 */
export const LUT_LAYER_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform sampler3D u_lutTex;
uniform float u_lutSize;
uniform vec3 u_domainMin;
uniform vec3 u_domainMax;
uniform vec2 u_fullRes;
uniform vec2 u_tileOffset;
uniform vec2 u_tileScale;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 sampleLut3D(vec3 color) {
  float size = u_lutSize;
  vec3 span = max(u_domainMax - u_domainMin, vec3(1e-5));
  vec3 c = clamp((color - u_domainMin) / span, 0.0, 1.0);
  vec3 uvw = (c * (size - 1.0) + 0.5) / size;
  return texture(u_lutTex, uvw).rgb;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = clamp(texture(u_tex, v_uv).rgb, 0.0, 1.0);
  vec3 fx = u_lutSize >= 2.0 ? sampleLut3D(base) : base;
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;
