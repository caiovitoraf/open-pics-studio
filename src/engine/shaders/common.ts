export const VERTEX_SHADER = `#version 300 es
precision highp float;

const vec2 POSITIONS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

out vec2 v_uv;

void main() {
  vec2 pos = POSITIONS[gl_VertexID];
  v_uv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const GLSL_COMMON = `
float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p, int octaves) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    value += amp * valueNoise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return value;
}

vec3 rgb2hsl(vec3 c) {
  float maxc = max(max(c.r, c.g), c.b);
  float minc = min(min(c.r, c.g), c.b);
  float h = 0.0;
  float s = 0.0;
  float l = (maxc + minc) * 0.5;
  if (maxc != minc) {
    float d = maxc - minc;
    s = l > 0.5 ? d / max(0.0001, 2.0 - maxc - minc) : d / max(0.0001, maxc + minc);
    if (maxc == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxc == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = hsl.x, s = hsl.y, l = hsl.z;
  if (s <= 0.0001) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

vec3 applyBlendMode(vec3 base, vec3 blend, int mode) {
  vec3 b = clamp(base, 0.0, 1.0);
  vec3 f = clamp(blend, 0.0, 1.0);
  if (mode == 1) { // screen
    return 1.0 - (1.0 - b) * (1.0 - f);
  } else if (mode == 2) { // multiply
    return b * f;
  } else if (mode == 3) { // overlay
    return mix(2.0 * b * f, 1.0 - 2.0 * (1.0 - b) * (1.0 - f), step(0.5, b));
  } else if (mode == 4) { // soft-light
    return mix(
      2.0 * b * f + b * b * (1.0 - 2.0 * f),
      sqrt(max(b, 0.0)) * (2.0 * f - 1.0) + 2.0 * b * (1.0 - f),
      step(0.5, f)
    );
  } else if (mode == 5) { // hard-light
    return mix(2.0 * b * f, 1.0 - 2.0 * (1.0 - b) * (1.0 - f), step(0.5, f));
  } else if (mode == 6) { // difference
    return abs(b - f);
  } else if (mode == 7) { // exclusion
    return b + f - 2.0 * b * f;
  } else if (mode == 8) { // color
    vec3 bh = rgb2hsl(b);
    vec3 fh = rgb2hsl(f);
    return hsl2rgb(vec3(fh.x, fh.y, bh.z));
  }
  return blend;
}

float computeSpatialMask(
  vec2 uv,
  vec2 fullRes,
  vec3 baseCol,
  int maskMode,
  int maskInvert,
  vec2 center,
  float radius,
  float angleDeg,
  float feather,
  float lumaMin,
  float lumaMax
) {
  if (maskMode == 0) return 1.0;
  float aspect = fullRes.x / max(1.0, fullRes.y);
  float m = 1.0;
  float f = max(0.005, feather);
  if (maskMode == 1) {
    // Radial: center clean by default, outer ring receives effect (invert flips)
    vec2 d = (uv - center) * vec2(aspect, 1.0);
    float dist = length(d);
    m = smoothstep(radius - f * 0.5, radius + f * 0.5, dist);
  } else if (maskMode == 2) {
    // Linear gradient plane (aspect-corrected so angles & feather match visual geometry)
    float rad = radians(angleDeg);
    vec2 dir = vec2(cos(rad), sin(rad));
    vec2 d = (uv - center) * vec2(aspect, 1.0);
    float proj = dot(d, dir);
    m = smoothstep(-f * 0.5, f * 0.5, proj);
  } else if (maskMode == 3) {
    // Luminance range mask (bypass outer ramps at 0.0 / 1.0 so pure black/white stay at 1.0!)
    float y = clamp(luma(baseCol), 0.0, 1.0);
    float lo = min(lumaMin, lumaMax);
    float hi = max(lumaMin, lumaMax);
    float lowEdge = lo <= 0.001 ? 1.0 : smoothstep(lo - f * 0.4, lo + f * 0.4, y);
    float highEdge = hi >= 0.999 ? 1.0 : 1.0 - smoothstep(hi - f * 0.4, hi + f * 0.4, y);
    m = lowEdge * highEdge;
  }
  return maskInvert == 1 ? 1.0 - m : m;
}
`;

export const COMPOSITE_EFFECT_FOOTER = `
uniform float u_effectMix;
uniform int u_blendMode;
uniform int u_maskMode;
uniform int u_maskInvert;
uniform vec2 u_maskCenter;
uniform float u_maskRadius;
uniform float u_maskAngle;
uniform float u_maskFeather;
uniform float u_maskLumaMin;
uniform float u_maskLumaMax;

vec4 finishEffect(vec3 baseCol, vec3 fxCol, vec2 fullUv, vec2 fullRes) {
  vec3 blended = applyBlendMode(baseCol, clamp(fxCol, 0.0, 1.45), u_blendMode);
  float mask = computeSpatialMask(
    fullUv,
    fullRes,
    baseCol,
    u_maskMode,
    u_maskInvert,
    u_maskCenter,
    u_maskRadius,
    u_maskAngle,
    u_maskFeather,
    u_maskLumaMin,
    u_maskLumaMax
  );
  vec3 outCol = mix(baseCol, blended, clamp(u_effectMix * mask, 0.0, 1.0));
  return vec4(outCol, 1.0);
}
`;
