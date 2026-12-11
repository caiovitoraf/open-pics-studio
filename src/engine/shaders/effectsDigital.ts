import { COMPOSITE_EFFECT_FOOTER, GLSL_COMMON } from './common';

/**
 * Digital graphic effects (12/2026): Limiar, Desfoque forte, Grade de LED, Chuva digital and
 * Forma chapada. Sizes are in "pixels of a 1000 px photo" and scale with u_resScale, so the
 * preview and the full-size export look the same. Patterns are anchored to the full image
 * (u_tileOffset/u_fullRes), never to the tile, so tiled exports have no seams.
 */

const HEADER = `#version 300 es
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
`;

/**
 * Limiar (threshold): the photo becomes two flat colours split at a light level. The edge
 * between them can be hard, soft, dithered, a halftone screen or rough (photocopy / stencil).
 */
export const THRESHOLD_FRAG = `${HEADER}
uniform float u_level;
uniform int u_edge;        // 0 hard, 1 soft, 2 dither, 3 halftone, 4 rough
uniform float u_softness;  // width of the transition band
uniform float u_dotSize;
uniform float u_grit;
uniform float u_simplify;
uniform vec3 u_darkColor;
uniform vec3 u_lightColor;
uniform int u_shadowsOnly;
uniform int u_invert;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

float bayer8(vec2 p) {
  // Recursive 2x2 Bayer, three levels: 0..63 / 64, no arrays (phone compilers).
  vec2 a = mod(floor(p), 2.0);
  vec2 b = mod(floor(p / 2.0), 2.0);
  vec2 c = mod(floor(p / 4.0), 2.0);
  float va = a.x * 2.0 + a.y * 3.0 - 4.0 * a.x * a.y;
  float vb = b.x * 2.0 + b.y * 3.0 - 4.0 * b.x * b.y;
  float vc = c.x * 2.0 + c.y * 3.0 - 4.0 * c.x * c.y;
  // va,vb,vc in {0,2,3,1}; the finest level gets the largest weight.
  return (va * 16.0 + vb * 4.0 + vc + 0.5) / 64.0;
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 px = fullUv * u_fullRes;
  vec2 texel = 1.0 / max(u_res, vec2(1.0));

  // Simplify: a small blur before the cut, so skin and walls become clean shapes, not speckle.
  float lum = luma(clamp(base, 0.0, 1.0));
  if (u_simplify > 0.01) {
    float r = u_simplify * 5.0 * u_resScale;
    vec2 o = texel * r;
    vec2 d = o * 0.7071;
    float acc = lum * 2.0;
    acc += luma(clamp(texture(u_tex, v_uv + vec2(o.x, 0.0)).rgb, 0.0, 1.0));
    acc += luma(clamp(texture(u_tex, v_uv - vec2(o.x, 0.0)).rgb, 0.0, 1.0));
    acc += luma(clamp(texture(u_tex, v_uv + vec2(0.0, o.y)).rgb, 0.0, 1.0));
    acc += luma(clamp(texture(u_tex, v_uv - vec2(0.0, o.y)).rgb, 0.0, 1.0));
    acc += luma(clamp(texture(u_tex, v_uv + d).rgb, 0.0, 1.0));
    acc += luma(clamp(texture(u_tex, v_uv - d).rgb, 0.0, 1.0));
    acc += luma(clamp(texture(u_tex, v_uv + vec2(d.x, -d.y)).rgb, 0.0, 1.0));
    acc += luma(clamp(texture(u_tex, v_uv + vec2(-d.x, d.y)).rgb, 0.0, 1.0));
    lum = acc / 10.0;
  }

  // Rough edge: noise added before the cut gives the torn border of a stencil or a photocopy.
  if (u_edge == 4) {
    vec2 gp = px / max(0.5, u_resScale);
    float fine = hash12(floor(gp)) - 0.5;
    float blot = valueNoise(gp / 6.0) - 0.5;
    lum += (fine * 0.55 + blot * 0.45) * u_grit * 0.6;
  }

  float band = max(0.002, u_softness);
  float v;
  if (u_edge == 1) {
    v = smoothstep(u_level - band * 0.5, u_level + band * 0.5, lum);
  } else if (u_edge == 2) {
    float t = clamp((lum - u_level) / band + 0.5, 0.0, 1.0);
    float cell = max(1.0, u_dotSize * u_resScale);
    v = step(bayer8(px / cell), t);
  } else if (u_edge == 3) {
    float t = clamp((lum - u_level) / band + 0.5, 0.0, 1.0);
    float cell = max(2.0, u_dotSize * 2.0 * u_resScale);
    float rad = radians(45.0);
    mat2 rot = mat2(cos(rad), -sin(rad), sin(rad), cos(rad));
    vec2 f = fract(rot * px / cell) - 0.5;
    float dist = length(f) * 1.42;
    // Ink dots grow in the dark side of the band; the light side is clean paper.
    v = 1.0 - step(dist, sqrt(1.0 - t));
  } else {
    v = step(u_level, lum);
  }
  if (u_invert == 1) v = 1.0 - v;

  vec3 fx;
  if (u_shadowsOnly == 1) {
    // Only the shadows are cut to a flat colour; the rest keeps the photo's own colours.
    fx = mix(u_darkColor, clamp(base, 0.0, 1.0), v);
  } else {
    fx = mix(u_darkColor, u_lightColor, v);
  }
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

/**
 * Desfoque forte, step 1: shrink the photo into a small texture, averaging the whole footprint
 * of each output texel (an 8x8 grid of bilinear taps = 16x16 source pixels), so nothing flickers.
 */
export const HEAVY_BLUR_DOWN_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_footprint; // size of one output texel, in source uv

void main() {
  vec3 acc = vec3(0.0);
  for (int y = 0; y < 8; y++) {
    for (int x = 0; x < 8; x++) {
      vec2 o = (vec2(float(x), float(y)) - 3.5) / 8.0 * u_footprint;
      acc += texture(u_tex, clamp(v_uv + o, 0.0, 1.0)).rgb;
    }
  }
  fragColor = vec4(acc / 64.0, 1.0);
}
`;

/** Desfoque forte, last step: the blurred photo, with optional glow and extra colour. */
export const HEAVY_BLUR_FRAG = `${HEADER}
uniform sampler2D u_blurTex;
uniform float u_glow;
uniform float u_vivid;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

// Cubic B-spline read of the small blurred texture with 4 bilinear taps. Plain bilinear shows
// the small texture's grid as faint diamonds on smooth gradients of a big export.
vec3 sampleBSpline(sampler2D tex, vec2 uv) {
  vec2 size = vec2(textureSize(tex, 0));
  vec2 p = uv * size - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / size;
  vec2 h1 = (i + 1.5 + w3 / g1) / size;
  vec3 t00 = texture(tex, vec2(h0.x, h0.y)).rgb;
  vec3 t10 = texture(tex, vec2(h1.x, h0.y)).rgb;
  vec3 t01 = texture(tex, vec2(h0.x, h1.y)).rgb;
  vec3 t11 = texture(tex, vec2(h1.x, h1.y)).rgb;
  return g0.y * (g0.x * t00 + g1.x * t10) + g1.y * (g0.x * t01 + g1.x * t11);
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec3 b = max(sampleBSpline(u_blurTex, v_uv), 0.0);

  // Glow: light spills out of bright areas, like a lens smeared with vaseline.
  float y = luma(b);
  b += b * smoothstep(0.35, 0.95, y) * u_glow * 0.9;
  // Extra colour: push saturation without moving the tones.
  float g = luma(b);
  b = max(vec3(0.0), mix(vec3(g), b, 1.0 + u_vivid * 0.9));

  // A faint dither breaks the banding a smooth gradient shows on 8-bit screens.
  float n = (hash12(fullUv * u_fullRes) - 0.5) / 255.0;
  fragColor = finishEffect(base, b + n, fullUv, u_fullRes);
}
`;

/**
 * Grade de LED: the photo seen on an LED panel. Each cell lights one dot with the photo's own
 * colour; the gap between dots goes dark. Unlike "Tela LCD", colours are kept.
 */
export const LED_GRID_FRAG = `${HEADER}
uniform float u_pixelSize;
uniform int u_shape;   // 0 round, 1 square
uniform float u_gap;
uniform float u_glow;
uniform float u_darkness;
uniform float u_boost;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 px = fullUv * u_fullRes;
  float cell = max(2.0, u_pixelSize * u_resScale);

  // Colour of the cell: averaged around its centre so fine detail does not sparkle.
  vec2 cellId = floor(px / cell);
  vec2 centerPx = (cellId + 0.5) * cell;
  vec2 centerUv = v_uv + (centerPx - px) / max(u_fullRes * u_tileScale, vec2(1.0));
  vec2 q = vec2(cell * 0.25) / max(u_fullRes * u_tileScale, vec2(1.0));
  vec3 col = (
    texture(u_tex, clamp(centerUv + vec2(q.x, q.y), 0.0, 1.0)).rgb +
    texture(u_tex, clamp(centerUv + vec2(-q.x, q.y), 0.0, 1.0)).rgb +
    texture(u_tex, clamp(centerUv + vec2(q.x, -q.y), 0.0, 1.0)).rgb +
    texture(u_tex, clamp(centerUv + vec2(-q.x, -q.y), 0.0, 1.0)).rgb
  ) * 0.25;
  col = clamp(col, 0.0, 1.0);

  vec2 f = fract(px / cell) - 0.5;
  float d = u_shape == 1 ? max(abs(f.x), abs(f.y)) : length(f);
  float r = 0.5 * (1.0 - u_gap);
  float aa = 1.0 / cell;
  float dotMask = 1.0 - smoothstep(r - aa, r + aa, d);
  // Glow: a soft halo of the same colour around each dot.
  float halo = exp(-max(0.0, d - r) * 9.0) * u_glow;

  vec3 lit = col * u_boost;
  vec3 between = col * (1.0 - u_darkness);
  vec3 fx = mix(between, lit, dotMask) + col * halo * (1.0 - dotMask) * 0.8;
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

/**
 * Chuva digital: the photo rebuilt from small glyph tiles, with bright trails running down the
 * columns, like a terminal full of falling code.
 */
export const DIGITAL_RAIN_FRAG = `${HEADER}
uniform float u_cellSize;
uniform int u_tone;   // 0 green, 1 amber, 2 cyan, 3 photo colours
uniform float u_rain;
uniform float u_gap;
uniform float u_seed;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

vec3 toneColor(float v, vec3 photo) {
  if (u_tone == 3) return photo * (0.25 + v * 1.1);
  vec3 dark = vec3(0.0, 0.03, 0.005);
  vec3 mid = vec3(0.05, 0.78, 0.22);
  vec3 head = vec3(0.78, 1.0, 0.82);
  if (u_tone == 1) { dark = vec3(0.03, 0.015, 0.0); mid = vec3(0.95, 0.55, 0.08); head = vec3(1.0, 0.92, 0.72); }
  else if (u_tone == 2) { dark = vec3(0.0, 0.02, 0.04); mid = vec3(0.1, 0.72, 0.9); head = vec3(0.8, 0.97, 1.0); }
  vec3 c = mix(dark, mid, smoothstep(0.0, 0.75, v));
  return mix(c, head, smoothstep(0.78, 1.05, v));
}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 px = fullUv * u_fullRes;
  float cell = max(3.0, u_cellSize * u_resScale);
  vec2 cellId = floor(px / cell);

  vec2 centerPx = (cellId + 0.5) * cell;
  vec2 centerUv = v_uv + (centerPx - px) / max(u_fullRes * u_tileScale, vec2(1.0));
  vec3 photo = clamp(texture(u_tex, clamp(centerUv, 0.0, 1.0)).rgb, 0.0, 1.0);
  float lum = luma(photo);

  // A glyph: 3x4 grid of lit/unlit bits picked per cell, refreshed by the seed.
  vec2 inCell = fract(px / cell);
  vec2 bit = floor(inCell * vec2(3.0, 4.0));
  float glyph = step(0.42, hash12(cellId * 7.31 + bit * 1.73 + u_seed));
  vec2 g = abs(inCell - 0.5);
  float inside = 1.0 - step(0.5 - u_gap * 0.5, max(g.x, g.y));

  // Rain: each column has its own speed and phase; brightness decays up from the head.
  float colRand = hash12(vec2(cellId.x, u_seed * 3.1));
  float len = mix(8.0, 26.0, hash12(vec2(cellId.x * 1.7, 11.0 + u_seed)));
  float phase = fract(cellId.y / len + colRand);
  float trail = pow(1.0 - phase, 3.0);
  float head = step(0.97, 1.0 - phase);
  float drops = step(0.35, hash12(vec2(cellId.x, 5.0 + u_seed)));

  float v = lum * mix(0.55, 1.0, glyph);
  v *= mix(1.0, 0.35 + trail * 1.1, u_rain * drops);
  v += head * u_rain * drops * 0.6 * step(0.08, lum);
  v *= inside;

  vec3 fx = toneColor(clamp(v, 0.0, 1.1), photo);
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;

/** Forma chapada: one flat shape of solid colour over the photo (rectangle, circle or band). */
export const SHAPE_FRAG = `${HEADER}
uniform int u_shape;   // 0 rectangle, 1 circle, 2 band
uniform vec3 u_color;
uniform vec2 u_center;
uniform vec2 u_size;
uniform float u_angle;

${GLSL_COMMON}
${COMPOSITE_EFFECT_FOOTER}

void main() {
  vec2 fullUv = u_tileOffset + v_uv * u_tileScale;
  vec3 base = texture(u_tex, v_uv).rgb;
  vec2 px = fullUv * u_fullRes;
  vec2 c = u_center * u_fullRes;
  float shortSide = min(u_fullRes.x, u_fullRes.y);
  float aa = 1.0;

  float inside;
  if (u_shape == 1) {
    float r = u_size.x * shortSide * 0.5;
    inside = 1.0 - smoothstep(r - aa, r + aa, length(px - c));
  } else if (u_shape == 2) {
    float rad = radians(u_angle);
    vec2 n = vec2(-sin(rad), cos(rad));
    float halfW = u_size.y * shortSide * 0.5;
    inside = 1.0 - smoothstep(halfW - aa, halfW + aa, abs(dot(px - c, n)));
  } else {
    vec2 halfSize = u_size * u_fullRes * 0.5;
    vec2 d = abs(px - c) - halfSize;
    float dist = max(d.x, d.y);
    inside = 1.0 - smoothstep(-aa, aa, dist);
  }

  vec3 fx = mix(base, u_color, inside);
  fragColor = finishEffect(base, fx, fullUv, u_fullRes);
}
`;
