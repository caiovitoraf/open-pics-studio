import { COMPOSITE_EFFECT_FOOTER, GLSL_COMMON } from './common';

export const DITHERING_FRAG = `#version 300 es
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

uniform int u_algorithm; // 0:bayer2, 1:bayer4, 2:bayer8, 3:bluenoise, 4:crosshatch
uniform int u_colorMode; // 0:palette, 1:original, 2:mono
uniform float u_scale;
uniform float u_intensity;
uniform float u_levels;
uniform vec3 u_fgColor;
uniform vec3 u_bgColor;
uniform int u_paletteLen;
uniform vec3 u_palette[16];

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

int bayer2Int(ivec2 p) {
  int i = (p.y & 1) * 2 + (p.x & 1);
  if (i == 0) return 0;
  if (i == 1) return 2;
  if (i == 2) return 3;
  return 1;
}

int bayer4Int(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  const int m[16] = int[16](
    0,  8,  2, 10,
    12, 4, 14,  6,
    3, 11,  1,  9,
    15, 7, 13,  5
  );
  return m[y * 4 + x];
}

float bayer2(ivec2 p) {
  return (float(bayer2Int(p)) + 0.5) / 4.0;
}

float bayer4(ivec2 p) {
  return (float(bayer4Int(p)) + 0.5) / 16.0;
}

float bayer8(ivec2 p) {
  // Exact unbiased 8x8 Bayer threshold (mean = 0.5): M_8(x,y) = 4 * M_4(x mod 4, y mod 4) + M_2(x>>2, y>>2)
  int v = bayer4Int(p) * 4 + bayer2Int(p >> 2);
  return (float(v) + 0.5) / 64.0;
}

float interleavedGradientNoise(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 nearestPaletteColor(vec3 c) {
  float bestD = 1e9;
  vec3 best = u_palette[0];
  for (int i = 0; i < 16; i++) {
    if (i >= u_paletteLen) break;
    vec3 diff = c - u_palette[i];
    float d = dot(diff, diff * vec3(0.3, 0.59, 0.11));
    if (d < bestD) {
      bestD = d;
      best = u_palette[i];
    }
  }
  return best;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float stepPx = max(1.0, u_scale * u_resScale);
  vec2 cellCoord = floor((fullUv * u_fullRes) / stepPx);
  vec2 snappedFullUv = (cellCoord + 0.5) * stepPx / u_fullRes;
  vec2 snappedLocalUv = clamp((snappedFullUv - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec3 col = texture(u_tex, snappedLocalUv).rgb;

  ivec2 ip = ivec2(cellCoord);
  float threshold = 0.5;
  if (u_algorithm == 0) threshold = bayer2(ip);
  else if (u_algorithm == 1) threshold = bayer4(ip);
  else if (u_algorithm == 2) threshold = bayer8(ip);
  else if (u_algorithm == 3) threshold = interleavedGradientNoise(cellCoord);
  else {
    float d1 = mod(cellCoord.x + cellCoord.y, 4.0) / 4.0;
    float d2 = mod(cellCoord.x - cellCoord.y + 4096.0, 4.0) / 4.0;
    threshold = fract((d1 + d2) * 0.5 + 0.125);
  }

  float bias = (threshold - 0.5) * u_intensity;
  vec3 fx;

  if (u_colorMode == 2) {
    float lum = luma(col) + bias * 0.85;
    fx = lum > 0.5 ? u_fgColor : u_bgColor;
  } else if (u_colorMode == 1) {
    float lv = max(2.0, u_levels);
    vec3 dithered = clamp(col + bias / (lv - 1.0), 0.0, 1.0);
    fx = floor(dithered * (lv - 1.0) + 0.5) / (lv - 1.0);
  } else {
    float spread = 0.42 * u_intensity / max(1.0, sqrt(float(u_paletteLen) * 0.5));
    vec3 perturbed = clamp(col + (threshold - 0.5) * spread, 0.0, 1.0);
    fx = nearestPaletteColor(perturbed);
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const VHS_FRAG = `#version 300 es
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

uniform float u_distortion;
uniform float u_colorBleed;
uniform float u_tracking;
uniform float u_noise;
uniform float u_scanlines;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 rgb2yiq(vec3 c) {
  return vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.596, -0.274, -0.322)),
    dot(c, vec3(0.211, -0.523, 0.312))
  );
}

vec3 yiq2rgb(vec3 y) {
  return vec3(
    y.x + 0.956 * y.y + 0.621 * y.z,
    y.x - 0.272 * y.y - 0.647 * y.z,
    y.x - 1.106 * y.y + 1.703 * y.z
  );
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float row = floor(fullUv.y * 260.0);
  float jitter = (hash12(vec2(row, u_seed)) - 0.5) * 0.012 * u_distortion;
  float wave = sin(fullUv.y * 32.0 + u_seed * 1.7) * 0.006 * u_distortion;

  float bandPos = fract(u_seed * 0.137 + 0.22);
  float bandDist = abs(fullUv.y - bandPos);
  float bandMask = smoothstep(0.08 * (0.4 + u_tracking), 0.0, bandDist) * u_tracking;
  float tear = (hash12(vec2(floor(fullUv.y * 420.0), u_seed + 3.0)) - 0.5) * 0.09 * bandMask;

  vec2 uvWarped = fullUv + vec2(jitter + wave + tear, 0.0);
  vec2 localWarped = clamp((uvWarped - u_tileOffset) / u_tileScale, 0.0, 1.0);

  float bleedPx = (2.0 + u_colorBleed * 14.0) * u_resScale / max(1.0, u_fullRes.x);
  vec3 yiqCenter = rgb2yiq(texture(u_tex, localWarped).rgb);
  vec3 yiqL = rgb2yiq(texture(u_tex, clamp((uvWarped - vec2(bleedPx, 0.0) - u_tileOffset) / u_tileScale, 0.0, 1.0)).rgb);
  vec3 yiqR = rgb2yiq(texture(u_tex, clamp((uvWarped + vec2(bleedPx * 1.4, 0.0) - u_tileOffset) / u_tileScale, 0.0, 1.0)).rgb);

  vec3 yiqOut = vec3(
    yiqCenter.x,
    mix(yiqCenter.y, (yiqL.y + yiqR.y) * 0.5, u_colorBleed * 0.9),
    mix(yiqCenter.z, yiqR.z, u_colorBleed * 0.9)
  );
  vec3 fx = clamp(yiq2rgb(yiqOut), 0.0, 1.0);

  float snow = hash12(floor(fullUv * vec2(320.0, 480.0)) + u_seed * 11.3);
  float tapeNoise = (snow - 0.5) * u_noise * 0.36;
  fx += vec3(tapeNoise);
  if (bandMask > 0.2 && snow > 0.72) {
    fx = mix(fx, vec3(0.95), bandMask * 0.85);
  }

  float scan = sin(fullUv.y * 540.0 * 3.14159) * 0.5 + 0.5;
  fx *= 1.0 - u_scanlines * 0.28 * (1.0 - scan);

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

/**
 * NEW: Rutt-Etra Analog Video Synthesizer — displaces glowing horizontal phosphor lines
 * vertically by pixel luminance with front-to-back occlusion illusion.
 */
export const RUTT_ETRA_FRAG = `#version 300 es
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

uniform float u_lines;
uniform float u_displacement;
uniform float u_thickness;
uniform float u_glow;
uniform int u_colorMode; // 0:original, 1:phosphor, 2:cyber
uniform vec3 u_lineColor;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float lineCount = max(16.0, u_lines);
  float spacing = 1.0 / lineCount;
  float bestGlow = 0.0;
  vec3 bestCol = vec3(0.0);

  // Check nearby scanline bands below & slightly above current Y that could be displaced into fullUv.y
  int searchRange = int(ceil(u_displacement / spacing)) + 2;
  int negRange = min(12, int(ceil(0.15 * u_displacement / spacing)) + 1);
  int baseLine = int(floor(fullUv.y * lineCount));

  for (int i = -12; i <= 48; i++) {
    if (i < -negRange) continue;
    if (i > searchRange) break;
    int idx = baseLine - i;
    if (idx < 0 || idx >= int(lineCount)) continue;
    float lineY = (float(idx) + 0.5) * spacing;
    vec2 sampleFullUv = vec2(fullUv.x, clamp(lineY, 0.0, 1.0));
    vec2 sampleLocalUv = clamp((sampleFullUv - u_tileOffset) / u_tileScale, 0.0, 1.0);
    vec3 sCol = texture(u_tex, sampleLocalUv).rgb;
    float lum = clamp(luma(sCol), 0.0, 1.0);

    float displacedY = lineY + (lum - 0.15) * u_displacement;
    float dist = abs(fullUv.y - displacedY) / spacing;
    float beam = exp(-dist * dist / max(0.02, u_thickness * u_thickness * 0.45));

    if (beam > bestGlow) {
      bestGlow = beam;
      if (u_colorMode == 1) {
        bestCol = u_lineColor * (0.35 + lum * 1.1);
      } else if (u_colorMode == 2) {
        bestCol = mix(vec3(0.0, 0.92, 1.0), vec3(1.0, 0.18, 0.62), lum) * (0.4 + lum * 0.95);
      } else {
        bestCol = sCol * (0.45 + lum * 0.95);
      }
    }
  }

  vec3 bg = vec3(0.02, 0.022, 0.03);
  vec3 fx = bg + bestCol * bestGlow * u_glow;
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

/**
 * NEW: Wong Kar-wai Step-Print / Directional Shutter Drag with highlight-weighted light trails.
 */
export const MOTION_TRAIL_FRAG = `#version 300 es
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
uniform float u_angle;
uniform float u_highlightBias;
uniform float u_chromaEcho;
uniform float u_ghostSteps;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float rad = radians(u_angle);
  vec2 dir = vec2(cos(rad), sin(rad)) * u_strength;
  int steps = int(clamp(floor(u_ghostSteps + 0.5), 3.0, 12.0));

  vec3 acc = base * 1.15;
  float wSum = 1.15;

  for (int i = 1; i <= 12; i++) {
    if (i > steps) break;
    float t = float(i) / float(steps);
    vec2 off = dir * t;
    vec2 uvR = clamp((fullUv - off * (1.0 + u_chromaEcho * 0.25) - u_tileOffset) / u_tileScale, 0.0, 1.0);
    vec2 uvG = clamp((fullUv - off - u_tileOffset) / u_tileScale, 0.0, 1.0);
    vec2 uvB = clamp((fullUv - off * (1.0 - u_chromaEcho * 0.25) - u_tileOffset) / u_tileScale, 0.0, 1.0);

    vec3 s = vec3(
      texture(u_tex, uvR).r,
      texture(u_tex, uvG).g,
      texture(u_tex, uvB).b
    );
    float decay = pow(1.0 - t * 0.78, 1.35);
    float hiW = mix(1.0, 0.35 + pow(luma(s), 1.6) * 2.4, u_highlightBias);
    float w = decay * hiW;
    acc += s * w;
    wSum += w;
  }

  vec3 fx = acc / max(0.001, wSum);
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const DATAMOSH_FRAG = `#version 300 es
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

uniform float u_intensity;
uniform float u_blockSize;
uniform float u_rgbShift;
uniform float u_smear;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float blk = max(4.0, u_blockSize * u_resScale);
  vec2 grid = floor((fullUv * u_fullRes) / blk);
  vec2 rnd = hash22(grid + vec2(u_seed * 3.1, u_seed * 7.7));
  float stripRnd = hash12(vec2(grid.y, u_seed * 5.3));

  vec2 uvMod = fullUv;
  if (rnd.x < u_intensity * 0.65) {
    vec2 dir = (hash22(grid + u_seed * 13.7) - 0.5) * 0.22 * u_intensity;
    uvMod += dir;
  }
  if (stripRnd < u_smear * 0.45) {
    float anchor = floor(fullUv.x * 16.0) / 16.0;
    uvMod.x = mix(uvMod.x, anchor, u_smear * 0.85);
  }

  float shiftAmt = u_rgbShift * 0.03 * (0.3 + rnd.y * 1.4);
  vec2 uvR = clamp((uvMod + vec2(shiftAmt, 0.0) - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvG = clamp((uvMod - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvB = clamp((uvMod - vec2(shiftAmt, shiftAmt * 0.35) - u_tileOffset) / u_tileScale, 0.0, 1.0);

  vec3 fx = vec3(
    texture(u_tex, uvR).r,
    texture(u_tex, uvG).g,
    texture(u_tex, uvB).b
  );
  if (rnd.y < u_intensity * 0.35) {
    fx = floor(fx * 6.0 + 0.5) / 6.0;
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const PRISM_SPLIT_FRAG = `#version 300 es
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

uniform int u_mode; // 0:radial, 1:linear, 2:spectral
uniform float u_amount;
uniform float u_angle;
uniform float u_warp;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec2 barrel(vec2 uv, float k) {
  vec2 p = uv - 0.5;
  float r2 = dot(p, p);
  return 0.5 + p * (1.0 + k * r2);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  vec2 warped = barrel(fullUv, u_warp);
  vec2 px = (u_amount * u_resScale) / max(u_fullRes, vec2(1.0));
  float rad = radians(u_angle);
  vec2 dir;

  if (u_mode == 1) {
    dir = vec2(cos(rad), sin(rad)) * px;
  } else if (u_mode == 2) {
    // Spectral prism combines radial dispersion rotated by u_angle
    mat2 rot = mat2(cos(rad), -sin(rad), sin(rad), cos(rad));
    dir = (rot * (warped - 0.5) * 1.8 + vec2(cos(rad), sin(rad)) * 0.45) * px;
  } else {
    dir = (warped - 0.5) * 2.2 * px;
  }

  vec3 fx;
  if (u_mode == 2) {
    vec3 acc = vec3(0.0);
    vec3 wSum = vec3(0.0);
    for (int i = -2; i <= 2; i++) {
      float t = float(i) / 2.0;
      vec2 suv = clamp((warped + dir * t - u_tileOffset) / u_tileScale, 0.0, 1.0);
      vec3 s = texture(u_tex, suv).rgb;
      vec3 w = vec3(
        smoothstep(-0.6, 1.0, t),
        1.0 - abs(t) * 0.75,
        smoothstep(0.6, -1.0, t)
      );
      acc += s * w;
      wSum += w;
    }
    fx = acc / max(wSum, vec3(0.001));
  } else {
    vec2 uvR = clamp((warped + dir - u_tileOffset) / u_tileScale, 0.0, 1.0);
    vec2 uvG = clamp((warped - u_tileOffset) / u_tileScale, 0.0, 1.0);
    vec2 uvB = clamp((warped - dir - u_tileOffset) / u_tileScale, 0.0, 1.0);
    fx = vec3(
      texture(u_tex, uvR).r,
      texture(u_tex, uvG).g,
      texture(u_tex, uvB).b
    );
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const WAVE_WARP_FRAG = `#version 300 es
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

uniform int u_direction;
uniform float u_amplitude;
uniform float u_frequency;
uniform float u_chaos;
uniform float u_chroma;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float n1 = valueNoise(vec2(fullUv.y * u_frequency * 0.5, u_seed));
  float n2 = valueNoise(vec2(fullUv.x * u_frequency * 0.5, u_seed + 19.3));

  float wx = sin(fullUv.y * u_frequency + u_seed + n1 * 6.0 * u_chaos) * u_amplitude;
  float wy = cos(fullUv.x * u_frequency + u_seed + n2 * 6.0 * u_chaos) * u_amplitude;

  vec2 disp = vec2(0.0);
  if (u_direction == 0) disp = vec2(wx, 0.0);
  else if (u_direction == 1) disp = vec2(0.0, wy);
  else disp = vec2(wx, wy);

  vec2 uvR = clamp((fullUv + disp * (1.0 + u_chroma * 0.45) - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvG = clamp((fullUv + disp - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvB = clamp((fullUv + disp * (1.0 - u_chroma * 0.45) - u_tileOffset) / u_tileScale, 0.0, 1.0);

  vec3 fx = vec3(
    texture(u_tex, uvR).r,
    texture(u_tex, uvG).g,
    texture(u_tex, uvB).b
  );

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const SLIT_SCAN_FRAG = `#version 300 es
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

uniform int u_direction;
uniform float u_splitPos;
uniform float u_stretch;
uniform float u_wave;
uniform int u_mirror;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  vec2 suv = fullUv;
  if (u_direction == 0) {
    float ripple = sin(fullUv.y * 14.0) * 0.04 * u_wave;
    float p = clamp(u_splitPos + ripple, 0.02, 0.98);
    if (fullUv.x > p) {
      float t = (fullUv.x - p) / max(0.001, 1.0 - p);
      suv.x = mix(fullUv.x, p + t * (1.0 - u_stretch) * 0.15, u_stretch);
    } else if (u_mirror == 1) {
      float t = (p - fullUv.x) / max(0.001, p);
      suv.x = mix(fullUv.x, p - t * (1.0 - u_stretch) * 0.15, u_stretch);
    }
  } else if (u_direction == 1) {
    float ripple = sin(fullUv.x * 14.0) * 0.04 * u_wave;
    float p = clamp(u_splitPos + ripple, 0.02, 0.98);
    if (fullUv.y < p) {
      float t = (p - fullUv.y) / max(0.001, p);
      suv.y = mix(fullUv.y, p - t * (1.0 - u_stretch) * 0.15, u_stretch);
    } else if (u_mirror == 1) {
      float t = (fullUv.y - p) / max(0.001, 1.0 - p);
      suv.y = mix(fullUv.y, p + t * (1.0 - u_stretch) * 0.15, u_stretch);
    }
  } else {
    vec2 d = fullUv - vec2(0.5);
    float dist = length(d);
    float p = u_splitPos * 0.55;
    if (dist > p) {
      float newDist = mix(dist, p + (dist - p) * (1.0 - u_stretch) * 0.25, u_stretch);
      suv = vec2(0.5) + normalize(d) * newDist;
    }
  }

  vec2 localUv = clamp((suv - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec3 fx = texture(u_tex, localUv).rgb;
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const GLASS_REFRACTION_FRAG = `#version 300 es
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

uniform int u_pattern;
uniform float u_density;
uniform float u_refraction;
uniform float u_dispersion;
uniform float u_frost;
uniform float u_angle;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float rad = radians(u_angle);
  mat2 rot = mat2(cos(rad), -sin(rad), sin(rad), cos(rad));
  mat2 invRot = mat2(cos(rad), sin(rad), -sin(rad), cos(rad));
  vec2 p = rot * (fullUv - 0.5) + 0.5;

  vec2 normal = vec2(0.0);
  float edgeSpec = 0.0;

  if (u_pattern == 0) {
    float cell = fract(p.x * u_density) * 2.0 - 1.0;
    normal = invRot * vec2(sin(cell * 3.14159) * 0.55, 0.0);
    edgeSpec = pow(abs(cell), 5.0) * 0.14;
  } else if (u_pattern == 1) {
    vec2 cell = fract(p * u_density * vec2(1.0, u_fullRes.y / max(1.0, u_fullRes.x))) * 2.0 - 1.0;
    normal = invRot * vec2(sin(cell.x * 3.14159), sin(cell.y * 3.14159)) * 0.45;
    edgeSpec = pow(max(abs(cell.x), abs(cell.y)), 6.0) * 0.16;
  } else {
    vec2 d = p - 0.5;
    float r = length(d);
    vec2 dir = r > 1e-5 ? d / r : vec2(0.0);
    normal = dir * sin(r * u_density * 3.0) * 0.45;
    edgeSpec = pow(abs(cos(r * u_density * 3.0)), 8.0) * 0.08;
  }

  vec2 offset = normal * u_refraction * 0.055;
  vec2 disp = offset * u_dispersion * 0.45;

  vec2 frostStep = vec2(u_frost * 4.5 * u_resScale) / max(u_fullRes, vec2(1.0));
  vec2 j = (hash22(fullUv * u_fullRes) - 0.5) * frostStep;

  vec2 uvR = clamp((fullUv + offset + disp + j - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvG = clamp((fullUv + offset + j - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec2 uvB = clamp((fullUv + offset - disp + j - u_tileOffset) / u_tileScale, 0.0, 1.0);

  vec3 fx = vec3(
    texture(u_tex, uvR).r,
    texture(u_tex, uvG).g,
    texture(u_tex, uvB).b
  );
  fx += vec3(edgeSpec * (0.4 + u_refraction * 0.4));

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const ASCII_FRAG = `#version 300 es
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

uniform int u_charset;
uniform int u_colorMode;
uniform float u_cellSize;
uniform float u_contrast;
uniform vec3 u_fgColor;
uniform vec3 u_bgColor;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

// Fixed, aligned 5x5 bitmap glyph masks (row y*5 + x)
float glyphBit(int glyph, int x, int y) {
  if (x < 0 || x > 4 || y < 0 || y > 4) return 0.0;
  int bit = y * 5 + x;
  int mask = 0;
  if (glyph == 0) mask = 0;                 // space
  else if (glyph == 1) mask = 4194304;      // '.' (2,4)
  else if (glyph == 2) mask = 131200;       // ':' (2,1) & (2,3) -> bit 7 + bit 17
  else if (glyph == 3) mask = 14336;        // '-' (1..3, 2)
  else if (glyph == 4) mask = 459200;       // '=' (1..3, 1) & (1..3, 3) -> bits 6,7,8 + 16,17,18
  else if (glyph == 5) mask = 4357252;      // '+'
  else if (glyph == 6) mask = 11385045;     // '*'
  else if (glyph == 7) mask = 11516778;     // '#'
  else if (glyph == 8) mask = 15255086;     // 'O' / '@'
  else mask = 33554431;                     // full block
  return float((mask >> bit) & 1);
}

float renderGlyph(int charset, float lum, vec2 cellUv) {
  if (charset == 1) {
    if (lum < 0.14) return 0.0;
    if (lum < 0.36) return step(0.5, fract((cellUv.x + cellUv.y) * 2.0));
    if (lum < 0.62) return step(0.35, fract(cellUv.x * 2.0) * fract(cellUv.y * 2.0) + 0.25);
    if (lum < 0.84) return step(0.12, cellUv.x) * step(cellUv.x, 0.88) * step(0.12, cellUv.y) * step(cellUv.y, 0.88);
    return 1.0;
  }
  if (charset == 2) {
    int gx = clamp(int(floor(cellUv.x * 5.0)), 0, 4);
    int gy = clamp(int(floor((1.0 - cellUv.y) * 5.0)), 0, 4);
    if (lum < 0.2) return 0.0;
    int mask = lum > 0.55 ? 15255086 : 4329604;
    return float((mask >> (gy * 5 + gx)) & 1);
  }
  if (charset == 3) {
    vec2 sub = vec2(floor(cellUv.x * 2.0), floor((1.0 - cellUv.y) * 4.0));
    vec2 f = fract(vec2(cellUv.x * 2.0, (1.0 - cellUv.y) * 4.0)) - 0.5;
    float idx = sub.y * 2.0 + sub.x;
    float dotOrder = mod(idx * 3.0 + 1.0, 8.0) / 8.0;
    float on = step(dotOrder, lum * 1.08);
    return on * smoothstep(0.38, 0.26, length(f));
  }
  if (charset == 4) {
    int gx = clamp(int(floor(cellUv.x * 5.0)), 0, 4);
    int gy = clamp(int(floor((1.0 - cellUv.y) * 5.0)), 0, 4);
    int g = lum < 0.18 ? 0 : lum < 0.4 ? 1 : lum < 0.65 ? 5 : lum < 0.85 ? 7 : 9;
    return glyphBit(g, gx, gy);
  }
  int gx = clamp(int(floor(cellUv.x * 5.0)), 0, 4);
  int gy = clamp(int(floor((1.0 - cellUv.y) * 5.0)), 0, 4);
  int g = int(clamp(floor(lum * 9.5), 0.0, 9.0));
  return glyphBit(g, gx, gy);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float cellPx = max(4.0, u_cellSize * u_resScale);
  vec2 gridCount = u_fullRes / vec2(cellPx * 0.8, cellPx);
  vec2 cellId = floor(fullUv * gridCount);
  vec2 cellUv = fract(fullUv * gridCount);

  vec2 centerFullUv = (cellId + 0.5) / gridCount;
  vec2 centerLocalUv = clamp((centerFullUv - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec3 sampleCol = texture(u_tex, centerLocalUv).rgb;

  float lum = clamp((luma(sampleCol) - 0.5) * u_contrast + 0.5, 0.0, 1.0);
  float glyph = renderGlyph(u_charset, lum, cellUv);

  vec3 ink;
  if (u_colorMode == 0) ink = sampleCol * 1.15;
  else if (u_colorMode == 1) ink = u_fgColor * (0.45 + 0.65 * lum);
  else ink = mix(u_fgColor, sampleCol, 0.55) * (0.5 + 0.6 * lum);

  vec3 fx = mix(u_bgColor, ink, glyph);
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const CRT_PHOSPHOR_FRAG = `#version 300 es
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

uniform int u_maskType;
uniform float u_scale;
uniform float u_maskStrength;
uniform float u_scanlines;
uniform float u_glow;
uniform float u_curve;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec2 crtCurveUv(vec2 uv, float amount) {
  vec2 p = uv * 2.0 - 1.0;
  vec2 offset = abs(p.yx) / max(0.001, (6.0 - amount * 10.0));
  p = p + p * offset * offset;
  return p * 0.5 + 0.5;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  vec2 cuv = u_curve > 0.005 ? crtCurveUv(fullUv, u_curve) : fullUv;
  if (cuv.x < 0.0 || cuv.x > 1.0 || cuv.y < 0.0 || cuv.y > 1.0) {
    fragColor = finishEffect(base, vec3(0.02), fullUv, u_fullRes);
    return;
  }

  vec2 localUv = clamp((cuv - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec3 col = texture(u_tex, localUv).rgb;

  float pxScale = max(1.0, u_scale * u_resScale);
  vec2 p = (cuv * u_fullRes) / pxScale;
  int sub = int(mod(floor(p.x), 3.0));
  vec3 mask = vec3(0.25);
  if (sub == 0) mask.r = 1.35;
  else if (sub == 1) mask.g = 1.35;
  else mask.b = 1.35;

  if (u_maskType == 1) {
    float stagger = mod(floor(p.x / 3.0), 2.0) * 0.5;
    float dotY = abs(fract(p.y * 0.5 + stagger) - 0.5);
    mask *= smoothstep(0.55, 0.25, dotY);
  } else if (u_maskType == 2) {
    float slot = smoothstep(0.08, 0.22, fract(p.y * 0.35 + mod(floor(p.x / 3.0), 2.0) * 0.5));
    mask *= mix(0.45, 1.0, slot);
  }

  vec3 fx = col * mix(vec3(1.0), mask, u_maskStrength);
  float scan = sin(p.y * 3.14159) * 0.5 + 0.5;
  fx *= mix(1.0, 0.45 + 0.7 * scan, u_scanlines);
  fx += col * col * u_glow * 0.45;

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const LCD_MATRIX_FRAG = `#version 300 es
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

uniform int u_tone;
uniform float u_pixelSize;
uniform float u_gridGap;
uniform float u_levels;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float stepPx = max(2.0, u_pixelSize * u_resScale);
  vec2 cell = floor((fullUv * u_fullRes) / stepPx);
  vec2 f = fract((fullUv * u_fullRes) / stepPx);
  vec2 centerFullUv = (cell + 0.5) * stepPx / u_fullRes;
  vec2 centerLocalUv = clamp((centerFullUv - u_tileOffset) / u_tileScale, 0.0, 1.0);
  vec3 col = texture(u_tex, centerLocalUv).rgb;

  float inPixel =
    step(u_gridGap * 0.5, f.x) * step(f.x, 1.0 - u_gridGap * 0.5) *
    step(u_gridGap * 0.5, f.y) * step(f.y, 1.0 - u_gridGap * 0.5);

  vec3 fx;
  vec3 cCol = clamp(col, 0.0, 1.0);
  float steps = max(1.0, u_levels - 1.0);
  if (u_tone == 3) {
    vec3 q = floor(cCol * steps + 0.5) / steps;
    vec3 sub = vec3(
      step(f.x, 0.34),
      step(0.33, f.x) * step(f.x, 0.67),
      step(0.66, f.x)
    );
    fx = mix(vec3(0.05), q * mix(vec3(1.0), sub * 1.45, 0.65), inPixel);
  } else {
    float lum = clamp(floor(clamp(luma(cCol), 0.0, 1.0) * (u_levels - 0.01)) / steps, 0.0, 1.0);
    vec3 dark = vec3(0.06, 0.22, 0.06);
    vec3 light = vec3(0.61, 0.74, 0.06);
    if (u_tone == 1) {
      dark = vec3(0.11, 0.13, 0.12);
      light = vec3(0.79, 0.82, 0.77);
    } else if (u_tone == 2) {
      dark = vec3(0.12, 0.06, 0.01);
      light = vec3(1.0, 0.71, 0.16);
    }
    vec3 pxCol = mix(dark, light, lum);
    vec3 gapCol = mix(dark, light, 0.78);
    fx = mix(gapCol, pxCol, inPixel);
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const HALFTONE_FRAG = `#version 300 es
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

uniform int u_mode;
uniform int u_shape;
uniform float u_dotSize;
uniform float u_angle;
uniform vec3 u_fgColor;
uniform vec3 u_bgColor;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

float patternVal(vec2 pos, float angleDeg, float freq, int shape) {
  float rad = radians(angleDeg);
  mat2 rot = mat2(cos(rad), -sin(rad), sin(rad), cos(rad));
  vec2 p = rot * pos / max(2.0, freq);
  vec2 f = fract(p) - 0.5;
  if (shape == 1) return (abs(f.x) + abs(f.y)) * 1.25;
  else if (shape == 2) return abs(f.y) * 1.9;
  return length(f) * 1.42;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 pxPos = fullUv * u_fullRes;
  float freq = max(2.0, u_dotSize * u_resScale);

  vec3 fx;
  vec3 clampedBase = clamp(base, 0.0, 1.0);
  if (u_mode == 0) {
    vec3 col = clampedBase;
    float k = 1.0 - max(max(col.r, col.g), col.b);
    float invK = max(0.001, 1.0 - k);
    float c = (1.0 - col.r - k) / invK;
    float m = (1.0 - col.g - k) / invK;
    float y = (1.0 - col.b - k) / invK;

    float dC = step(patternVal(pxPos, u_angle + 15.0, freq, u_shape), sqrt(clamp(c, 0.0, 1.0)));
    float dM = step(patternVal(pxPos, u_angle + 75.0, freq, u_shape), sqrt(clamp(m, 0.0, 1.0)));
    float dY = step(patternVal(pxPos, u_angle + 0.0, freq, u_shape), sqrt(clamp(y, 0.0, 1.0)));
    float dK = step(patternVal(pxPos, u_angle + 45.0, freq, u_shape), sqrt(clamp(k, 0.0, 1.0)));

    vec3 paper = vec3(0.95, 0.94, 0.90);
    fx = paper
      * mix(vec3(1.0), vec3(0.08, 0.72, 0.92), dC)
      * mix(vec3(1.0), vec3(0.92, 0.14, 0.58), dM)
      * mix(vec3(1.0), vec3(0.98, 0.88, 0.10), dY)
      * mix(vec3(1.0), vec3(0.12, 0.12, 0.14), dK);
  } else {
    float p = patternVal(pxPos, u_angle, freq, u_shape);
    float lum = clamp(luma(clampedBase), 0.0, 1.0);
    float ink = step(p, sqrt(max(0.0, 1.0 - lum)));
    if (u_mode == 2) fx = mix(u_bgColor, u_fgColor, ink);
    else fx = mix(vec3(0.95, 0.94, 0.91), clampedBase * 0.92, ink);
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

export const BITCRUSH_FRAG = `#version 300 es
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
uniform float u_blockSize;
uniform float u_colorDepth;
uniform float u_border;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  float stepPx = max(2.0, u_blockSize * u_resScale);
  vec2 cell = floor((fullUv * u_fullRes) / stepPx);
  vec2 f = fract((fullUv * u_fullRes) / stepPx);
  vec2 centerFullUv = (cell + 0.5) * stepPx / u_fullRes;
  vec2 centerLocalUv = clamp((centerFullUv - u_tileOffset) / u_tileScale, 0.0, 1.0);

  vec3 col = clamp(texture(u_tex, centerLocalUv).rgb, 0.0, 1.0);
  float steps = max(1.0, u_colorDepth - 1.0);
  col = floor(col * steps + 0.5) / steps;

  vec3 fx = col;
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  if (u_style == 2) {
    if (edge < u_border) fx = col * 0.2;
  } else if (u_style == 1) {
    float stud = smoothstep(0.32, 0.26, length(f - 0.5));
    float hi = smoothstep(0.0, 0.25, f.y) * smoothstep(1.0, 0.75, f.x);
    fx = col * (0.85 + 0.25 * hi) + stud * 0.1;
    if (edge < u_border * 0.8) fx *= 0.65;
  }

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

/**
 * NEW: Authentic 90s 35mm Point-and-Shoot Quartz Date Stamp (7-segment orange-red LED + optical halation)
 */
export const QUARTZ_DATE_FRAG = `#version 300 es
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

uniform int u_year;
uniform int u_month;
uniform int u_day;
uniform float u_size;
uniform float u_glow;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

// Distance to line segment
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

// 7-segment digit SDF (bits: 0=top, 1=tr, 2=br, 3=bot, 4=bl, 5=tl, 6=mid)
float digitSdf(int d, vec2 p) {
  const int masks[10] = int[10](63, 6, 91, 79, 102, 109, 125, 7, 127, 111);
  int m = masks[clamp(d, 0, 9)];
  float dist = 10.0;
  if ((m & 1) != 0) dist = min(dist, sdSeg(p, vec2(0.18, 0.90), vec2(0.82, 0.90)));
  if ((m & 2) != 0) dist = min(dist, sdSeg(p, vec2(0.85, 0.85), vec2(0.85, 0.54)));
  if ((m & 4) != 0) dist = min(dist, sdSeg(p, vec2(0.85, 0.46), vec2(0.85, 0.14)));
  if ((m & 8) != 0) dist = min(dist, sdSeg(p, vec2(0.18, 0.10), vec2(0.82, 0.10)));
  if ((m & 16) != 0) dist = min(dist, sdSeg(p, vec2(0.15, 0.46), vec2(0.15, 0.14)));
  if ((m & 32) != 0) dist = min(dist, sdSeg(p, vec2(0.15, 0.85), vec2(0.15, 0.54)));
  if ((m & 64) != 0) dist = min(dist, sdSeg(p, vec2(0.20, 0.50), vec2(0.80, 0.50)));
  return dist;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;

  // Position in bottom-right corner in resolution-independent pixel units
  float charH = 26.0 * u_size * u_resScale;
  float charW = charH * 0.62;
  float margin = 38.0 * u_resScale;

  // 9 slots: ' Y Y  M M  D D (index 0..8)
  vec2 posPx = fullUv * u_fullRes;
  float totalW = charW * 8.6;
  vec2 origin = vec2(u_fullRes.x - margin - totalW, margin);
  vec2 rel = posPx - origin;

  float dMin = 10.0;
  if (rel.x > -charW && rel.x < totalW + charW && rel.y > -charH * 0.5 && rel.y < charH * 1.5) {
    int y1 = (u_year / 10) % 10;
    int y2 = u_year % 10;
    int m1 = (u_month / 10) % 10;
    int m2 = u_month % 10;
    int d1 = (u_day / 10) % 10;
    int d2 = u_day % 10;

    // Apostrophe before year
    vec2 ap = vec2((rel.x - 0.15 * charW) / charW, rel.y / charH);
    dMin = min(dMin, sdSeg(ap, vec2(0.65, 0.92), vec2(0.55, 0.72)));

    float slots[6] = float[6](0.9, 2.0, 3.6, 4.7, 6.3, 7.4);
    int digits[6] = int[6](y1, y2, m1, m2, d1, d2);
    for (int i = 0; i < 6; i++) {
      vec2 cp = vec2((rel.x - slots[i] * charW) / charW, rel.y / charH);
      if (cp.x > -0.3 && cp.x < 1.3 && cp.y > -0.3 && cp.y < 1.3) {
        dMin = min(dMin, digitSdf(digits[i], cp));
      }
    }
  }

  float core = smoothstep(0.095, 0.045, dMin);
  float halo = exp(-dMin * 7.5) * 0.72 * u_glow;
  vec3 ledCore = vec3(1.0, 0.58, 0.16);
  vec3 ledHalo = vec3(1.0, 0.18, 0.04);

  vec3 fx = base;
  fx = 1.0 - (1.0 - clamp(fx, 0.0, 1.0)) * (1.0 - clamp(ledHalo * halo, 0.0, 1.0));
  fx = mix(fx, ledCore, core * 0.95);

  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;
