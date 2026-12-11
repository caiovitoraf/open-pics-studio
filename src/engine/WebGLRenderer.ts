import {
  buildToneCurveLutRGBA,
  hasNonDefaultHsl,
  hasNonDefaultToneCurve,
  HSL_CHANNELS_ORDER,
} from '../effects/controlSchemas';
import { getFilmStockById } from '../effects/filmStocks';
import { getPaletteById, hexToRgbNorm } from '../effects/palettes';
import type {
  BlendMode,
  CropSettings,
  EditorRecipe,
  EffectId,
  EffectLayer,
  ToneCurveSettings,
} from '../types/editor';
import { computeCropGeometry, computeResolutionScale } from './cropMath';
import type { StoredLutRecord } from './lutStorage';
import { VERTEX_SHADER } from './shaders/common';
import {
  DIGITAL_RAIN_FRAG,
  HEAVY_BLUR_DOWN_FRAG,
  HEAVY_BLUR_FRAG,
  LED_GRID_FRAG,
  SHAPE_FRAG,
  THRESHOLD_FRAG,
} from './shaders/effectsDigital';
import {
  ASCII_FRAG,
  BITCRUSH_FRAG,
  CRT_PHOSPHOR_FRAG,
  DATAMOSH_FRAG,
  DITHERING_FRAG,
  GLASS_REFRACTION_FRAG,
  HALFTONE_FRAG,
  LCD_MATRIX_FRAG,
  MOTION_TRAIL_FRAG,
  PRISM_SPLIT_FRAG,
  QUARTZ_DATE_FRAG,
  RUTT_ETRA_FRAG,
  SLIT_SCAN_FRAG,
  VHS_FRAG,
  WAVE_WARP_FRAG,
} from './shaders/effectsPart1';
import {
  COBALT_GRAIN_FRAG,
  CONTOUR_FRAG,
  CROSSHATCH_FRAG,
  CYANOTYPE_FRAG,
  DUOTONE_FRAG,
  EDGE_NEON_FRAG,
  FILM_DUST_FRAG,
  GRADIENT_MAP_FRAG,
  JPEG_DESTROY_FRAG,
  KUWAHARA_FRAG,
  LIGHT_LEAK_FRAG,
  LIQUID_CHROME_FRAG,
  NOISE_WARP_FRAG,
  RADIAL_ZOOM_FRAG,
  RISOGRAPH_FRAG,
  SELECTIVE_COLOR_FRAG,
  SOLARIZE_FRAG,
  THERMAL_FRAG,
  VORONOI_FRAG,
} from './shaders/effectsPart2';
import {
  BLUR_FRAG,
  GLOW_EXTRACT_FRAG,
  POINT_GLOW_EXTRACT_FRAG,
  POST_COMPOSITE_FRAG,
  WORKER_BLEND_FRAG,
} from './shaders/postprocess';
import {
  CROP_ONLY_FRAG,
  FILM_FRAG,
  LUT_LAYER_FRAG,
  PREPROCESS_FRAG,
} from './shaders/preprocessAndFilm';

interface FBO {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

export interface WorkerLayerOutput {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  nearest?: boolean;
}

const BLEND_INDEX: Record<BlendMode, number> = {
  normal: 0,
  screen: 1,
  multiply: 2,
  overlay: 3,
  'soft-light': 4,
  'hard-light': 5,
  difference: 6,
  exclusion: 7,
  color: 8,
};

const EFFECT_SHADERS: Partial<Record<EffectId, string>> = {
  dithering: DITHERING_FRAG,
  vhs: VHS_FRAG,
  'rutt-etra': RUTT_ETRA_FRAG,
  'motion-trail': MOTION_TRAIL_FRAG,
  datamosh: DATAMOSH_FRAG,
  'prism-split': PRISM_SPLIT_FRAG,
  'wave-warp': WAVE_WARP_FRAG,
  'slit-scan': SLIT_SCAN_FRAG,
  'glass-refraction': GLASS_REFRACTION_FRAG,
  ascii: ASCII_FRAG,
  'crt-phosphor': CRT_PHOSPHOR_FRAG,
  'lcd-matrix': LCD_MATRIX_FRAG,
  halftone: HALFTONE_FRAG,
  bitcrush: BITCRUSH_FRAG,
  'quartz-date': QUARTZ_DATE_FRAG,
  thermal: THERMAL_FRAG,
  'liquid-chrome': LIQUID_CHROME_FRAG,
  contour: CONTOUR_FRAG,
  'edge-neon': EDGE_NEON_FRAG,
  voronoi: VORONOI_FRAG,
  'noise-warp': NOISE_WARP_FRAG,
  kuwahara: KUWAHARA_FRAG,
  risograph: RISOGRAPH_FRAG,
  'cobalt-grain': COBALT_GRAIN_FRAG,
  cyanotype: CYANOTYPE_FRAG,
  crosshatch: CROSSHATCH_FRAG,
  'radial-zoom': RADIAL_ZOOM_FRAG,
  'jpeg-destroy': JPEG_DESTROY_FRAG,
  duotone: DUOTONE_FRAG,
  solarize: SOLARIZE_FRAG,
  'gradient-map': GRADIENT_MAP_FRAG,
  'selective-color': SELECTIVE_COLOR_FRAG,
  'light-leak': LIGHT_LEAK_FRAG,
  'film-dust': FILM_DUST_FRAG,
  threshold: THRESHOLD_FRAG,
  'heavy-blur': HEAVY_BLUR_FRAG,
  'led-grid': LED_GRID_FRAG,
  'digital-rain': DIGITAL_RAIN_FRAG,
  shape: SHAPE_FRAG,
};

/** Two-colour pairs of "Limiar" (dark, light). "custom" reads the layer's own colours. */
const THRESHOLD_COLORS: Record<string, [string, string]> = {
  bw: ['#000000', '#ffffff'],
  cream: ['#0e0e10', '#efe6d2'],
  green: ['#1c3326', '#eee6d0'],
  navy: ['#0c2142', '#8fb6d8'],
  wine: ['#3a0d1f', '#f2b5c4'],
};

export interface RenderOptions {
  /** Split-screen compare pos (0..1), or < 0 to disable */
  splitCompare?: number;
  /** 0 = vertical divider, 1 = horizontal divider */
  splitAxis?: 0 | 1;
  /** If set, render only this single layer from recipe.layers */
  soloLayerId?: string | null;
  targetWidth?: number;
  targetHeight?: number;
  fullWidth?: number;
  fullHeight?: number;
  tileOffset?: [number, number];
  tileScale?: [number, number];
  /** Precomputed CPU worker outputs keyed by EffectLayer.id */
  workerOutputs?: Map<string, WorkerLayerOutput>;
  /** When true (Crop tab), renders full rotated uncropped image at original post-turn aspect */
  cropPreviewMode?: boolean;
}

export interface HistogramData {
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
}

export function layerNeedsCpuWorker(
  layer: EffectLayer,
  ignoreEnabled = false
): 'pixel-sort' | 'error-diffusion' | null {
  if (layer.kind !== 'effect' || (!ignoreEnabled && !layer.enabled)) return null;
  if (layer.effectId === 'pixel-sort') return 'pixel-sort';
  if (
    layer.effectId === 'dithering' &&
    (layer.effectParams?.algorithm === 'floyd' || layer.effectParams?.algorithm === 'atkinson')
  ) {
    return 'error-diffusion';
  }
  return null;
}

export class WebGLRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  supportsFloatFbo: boolean;
  readonly maxTextureSize: number;

  private vao: WebGLVertexArrayObject | null = null;
  private programs = new Map<string, WebGLProgram>();
  private uniformCache = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private paletteScratch = new Float32Array(16 * 3);
  private hslScratch = new Float32Array(8 * 3);
  private mat3Scratch = new Float32Array(9);
  private sourceTex: WebGLTexture | null = null;
  private sourceWidth = 0;
  private sourceHeight = 0;

  private curveLutTex: WebGLTexture | null = null;
  private lastCurveKey: string | null = null;
  private sampleFbo: WebGLFramebuffer | null = null;
  private lastCrop: CropSettings | null = null;
  private lastCropPreviewMode = false;

  private workerTex: WebGLTexture | null = null;
  private lutTextures = new Map<
    string,
    {
      texture: WebGLTexture;
      size: number;
      domainMin: [number, number, number];
      domainMax: [number, number, number];
    }
  >();

  // 2-FBO Ping-Pong + Untouched Original + Glow (minimal VRAM)
  private fboOriginal: FBO | null = null;
  private fboPing: FBO | null = null;
  private fboPong: FBO | null = null;
  private fboGlowA: FBO | null = null;
  private fboGlowB: FBO | null = null;
  private fboBloom: FBO | null = null;
  private fboHalation: FBO | null = null;
  private fboPointGlow: FBO | null = null;
  private fboHeavyA: FBO | null = null;
  private fboHeavyB: FBO | null = null;
  /** Set when the point-light glow pass fails on this GPU: films render without it. */
  private pointGlowBroken = false;

  private dummyBlackTex: WebGLTexture | null = null;
  private histCanvas: HTMLCanvasElement | null = null;
  private contextLost = false;
  private onContextRestoredCb?: () => void;
  private handleLost: (e: Event) => void;
  private handleRestored: () => void;

  constructor(canvas: HTMLCanvasElement, preserveDrawingBuffer = false) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 não está disponível neste navegador.');
    }
    this.gl = gl;
    this.supportsFloatFbo = this.enableFloatExtensions();
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;

    this.initCoreResources();

    this.handleLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.handleRestored = () => {
      this.contextLost = false;
      this.supportsFloatFbo = this.enableFloatExtensions();
      this.programs.clear();
      this.uniformCache.clear();
      this.clearFbos();
      this.lutTextures.clear();
      this.workerTex = null;
      this.sourceTex = null;
      this.curveLutTex = null;
      this.lastCurveKey = null;
      this.sampleFbo = null;
      this.initCoreResources();
      this.onContextRestoredCb?.();
    };
    canvas.addEventListener('webglcontextlost', this.handleLost);
    canvas.addEventListener('webglcontextrestored', this.handleRestored);
  }

  private enableFloatExtensions(): boolean {
    const gl = this.gl;
    // In WebGL2, HALF_FLOAT (RGBA16F) textures are linearly filterable in core;
    // OES_texture_float_linear is only required for 32-bit RGBA32F.
    return Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );
  }

  setOnContextRestored(cb: () => void): void {
    this.onContextRestoredCb = cb;
  }

  private initCoreResources(): void {
    const gl = this.gl;
    this.vao = gl.createVertexArray();
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.dummyBlackTex = tex;
  }

  uploadSourceImage(source: ImageBitmap | HTMLCanvasElement): void {
    const gl = this.gl;
    if (this.contextLost) return;
    if (this.sourceTex) {
      gl.deleteTexture(this.sourceTex);
    }
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    // Keep UNPACK_FLIP_Y_WEBGL = 0 so ImageBitmap & HTMLCanvasElement behave identically (row 0 = top at v=0)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    this.sourceTex = tex;
    this.sourceWidth = source.width;
    this.sourceHeight = source.height;
  }

  isContextLost(): boolean {
    return this.contextLost || this.gl.isContextLost();
  }

  private uLoc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    let table = this.uniformCache.get(prog);
    if (!table) {
      table = new Map<string, WebGLUniformLocation | null>();
      this.uniformCache.set(prog, table);
    }
    let loc = table.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(prog, name);
      table.set(name, loc);
    }
    return loc;
  }

  private bindTex3D(unit: number, tex: WebGLTexture | null): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_3D, tex);
  }

  private releaseFbo(fbo: FBO | null): null {
    if (fbo) {
      this.gl.deleteFramebuffer(fbo.framebuffer);
      this.gl.deleteTexture(fbo.texture);
    }
    return null;
  }

  syncLuts(luts: StoredLutRecord[]): void {
    const gl = this.gl;
    if (this.contextLost) return;
    const max3D = (gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) as number) || 256;
    const keepIds = new Set(luts.map((l) => l.id));
    for (const [id, entry] of this.lutTextures.entries()) {
      if (!keepIds.has(id)) {
        gl.deleteTexture(entry.texture);
        this.lutTextures.delete(id);
      }
    }
    for (const lut of luts) {
      if (this.lutTextures.has(lut.id)) continue;
      if (lut.size < 2 || lut.size > max3D) continue;

      let data3d = lut.data;
      // Backward compatibility for legacy IndexedDB 2D strip LUTs
      if (lut.layout !== '3d') {
        const s = lut.size;
        const expectedLen = s * s * s * 4;
        if (lut.data.length === expectedLen) {
          const converted = new Uint8Array(expectedLen);
          const stripW = s * s;
          let dst = 0;
          for (let b = 0; b < s; b++) {
            for (let g = 0; g < s; g++) {
              for (let r = 0; r < s; r++) {
                const srcOff = (g * stripW + (b * s + r)) * 4;
                converted[dst++] = lut.data[srcOff];
                converted[dst++] = lut.data[srcOff + 1];
                converted[dst++] = lut.data[srcOff + 2];
                converted[dst++] = lut.data[srcOff + 3];
              }
            }
          }
          data3d = converted;
        }
      }

      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGBA8,
        lut.size,
        lut.size,
        lut.size,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data3d
      );
      gl.bindTexture(gl.TEXTURE_3D, null);
      this.lutTextures.set(lut.id, {
        texture: tex,
        size: lut.size,
        domainMin: lut.domainMin ?? [0, 0, 0],
        domainMax: lut.domainMax ?? [1, 1, 1],
      });
    }
  }

  private uploadWorkerOutput(output: WorkerLayerOutput): void {
    const gl = this.gl;
    if (!this.workerTex) {
      this.workerTex = gl.createTexture()!;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.workerTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const filter = output.nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      output.width,
      output.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      output.data
    );
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  }

  private getProgram(key: string, fragSource: string): WebGLProgram {
    const cached = this.programs.get(key);
    if (cached) return cached;

    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragSource);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Erro ao linkar shader "${key}": ${log}`);
    }
    this.programs.set(key, prog);
    return prog;
  }

  private compileShader(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`Erro ao compilar shader GLSL: ${log}`);
    }
    return sh;
  }

  private ensureFbo(current: FBO | null, width: number, height: number, useFloat = true): FBO {
    if (current && current.width === width && current.height === height) {
      return current;
    }
    const gl = this.gl;
    if (current) {
      gl.deleteFramebuffer(current.framebuffer);
      gl.deleteTexture(current.texture);
    }
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let wantFloat = useFloat && this.supportsFloatFbo;
    const allocTex = (isFloat: boolean) => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        isFloat ? gl.RGBA16F : gl.RGBA8,
        width,
        height,
        0,
        gl.RGBA,
        isFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        null
      );
    };
    allocTex(wantFloat);

    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (wantFloat && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      // Mobile GPU driver reported EXT_color_buffer_float but rejected RGBA16F attachment -> fall back cleanly!
      this.supportsFloatFbo = false;
      wantFloat = false;
      allocTex(false);
    }
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(texture);
      throw new Error(`Framebuffer WebGL incompleto (status 0x${status.toString(16)}).`);
    }

    return { framebuffer, texture, width, height };
  }

  private clearFbos(): void {
    const gl = this.gl;
    const list = [
      this.fboOriginal,
      this.fboPing,
      this.fboPong,
      this.fboGlowA,
      this.fboGlowB,
      this.fboBloom,
      this.fboHalation,
      this.fboPointGlow,
      this.fboHeavyA,
      this.fboHeavyB,
    ];
    for (const f of list) {
      if (f) {
        gl.deleteFramebuffer(f.framebuffer);
        gl.deleteTexture(f.texture);
      }
    }
    this.fboOriginal =
      this.fboPing =
      this.fboPong =
      this.fboGlowA =
      this.fboGlowB =
      this.fboBloom =
      this.fboHalation =
      this.fboPointGlow =
      this.fboHeavyA =
      this.fboHeavyB =
        null;
  }

  private drawQuad(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private bindTex(unit: number, tex: WebGLTexture | null): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex ?? this.dummyBlackTex);
  }

  private setCropUniforms(
    prog: WebGLProgram,
    recipe: EditorRecipe,
    fullW: number,
    fullH: number,
    tileOffset: [number, number],
    tileScale: [number, number],
    cropPreviewMode = false
  ): void {
    const gl = this.gl;
    const geom = computeCropGeometry(this.sourceWidth, this.sourceHeight, recipe.crop);
    this.bindTex(0, this.sourceTex);
    gl.uniform1i(this.uLoc(prog, 'u_tex'), 0);
    gl.uniform2f(this.uLoc(prog, 'u_texRes'), this.sourceWidth, this.sourceHeight);
    gl.uniform2f(this.uLoc(prog, 'u_outRes'), fullW, fullH);
    gl.uniform2f(this.uLoc(prog, 'u_tileOffset'), tileOffset[0], tileOffset[1]);
    gl.uniform2f(this.uLoc(prog, 'u_tileScale'), tileScale[0], tileScale[1]);

    if (cropPreviewMode) {
      const turns = ((recipe.crop.quarterTurns % 4) + 4) % 4;
      const swapped = turns % 2 === 1;
      const rotH = swapped ? this.sourceWidth : this.sourceHeight;
      const fitScale = rotH / Math.max(1, this.sourceHeight);
      gl.uniform2f(this.uLoc(prog, 'u_cropScale'), fitScale, fitScale);
      gl.uniform1f(this.uLoc(prog, 'u_rotationRad'), geom.rotationRad);
      gl.uniform1f(this.uLoc(prog, 'u_autoZoom'), 1.0);
      gl.uniform2f(this.uLoc(prog, 'u_flip'), geom.flipX, geom.flipY);
      gl.uniform2f(this.uLoc(prog, 'u_panOffset'), 0.0, 0.0);
      gl.uniform1i(this.uLoc(prog, 'u_cropPreviewMode'), 1);
    } else {
      gl.uniform2f(this.uLoc(prog, 'u_cropScale'), geom.cropScaleX, geom.cropScaleY);
      gl.uniform1f(this.uLoc(prog, 'u_rotationRad'), geom.rotationRad);
      gl.uniform1f(this.uLoc(prog, 'u_autoZoom'), geom.autoZoom);
      gl.uniform2f(this.uLoc(prog, 'u_flip'), geom.flipX, geom.flipY);
      gl.uniform2f(this.uLoc(prog, 'u_panOffset'), geom.panOffsetX, geom.panOffsetY);
      gl.uniform1i(this.uLoc(prog, 'u_cropPreviewMode'), 0);
    }
  }

  private setLayerCompositeUniforms(prog: WebGLProgram, layer: EffectLayer): void {
    const gl = this.gl;
    gl.uniform1f(this.uLoc(prog, 'u_effectMix'), layer.opacity);
    gl.uniform1i(this.uLoc(prog, 'u_blendMode'), BLEND_INDEX[layer.blendMode] ?? 0);
    const maskMode =
      layer.mask.mode === 'radial'
        ? 1
        : layer.mask.mode === 'linear'
          ? 2
          : layer.mask.mode === 'luma'
            ? 3
            : 0;
    gl.uniform1i(this.uLoc(prog, 'u_maskMode'), maskMode);
    gl.uniform1i(this.uLoc(prog, 'u_maskInvert'), layer.mask.invert ? 1 : 0);
    gl.uniform2f(this.uLoc(prog, 'u_maskCenter'), layer.mask.centerX, layer.mask.centerY);
    gl.uniform1f(this.uLoc(prog, 'u_maskRadius'), layer.mask.radius);
    gl.uniform1f(this.uLoc(prog, 'u_maskAngle'), layer.mask.angle);
    gl.uniform1f(this.uLoc(prog, 'u_maskFeather'), layer.mask.feather);
    gl.uniform1f(this.uLoc(prog, 'u_maskLumaMin'), layer.mask.lumaMin ?? 0.5);
    gl.uniform1f(this.uLoc(prog, 'u_maskLumaMax'), layer.mask.lumaMax ?? 1.0);
  }

  private setEffectUniforms(
    prog: WebGLProgram,
    effectId: EffectId,
    p: Record<string, number | string | boolean>
  ): void {
    const gl = this.gl;
    const num = (k: string, d = 0) => (typeof p[k] === 'number' ? (p[k] as number) : d);
    const str = (k: string, d = '') => (typeof p[k] === 'string' ? (p[k] as string) : d);
    const bool = (k: string) => (p[k] ? 1 : 0);
    const setColor = (uName: string, key: string, fallback: string) => {
      gl.uniform3fv(this.uLoc(prog, uName), hexToRgbNorm(str(key, fallback)));
    };
    const setPalette = (paletteId: string) => {
      const pal = getPaletteById(paletteId);
      const flat = this.paletteScratch;
      flat.fill(0);
      const count = Math.min(16, pal.colors.length);
      for (let idx = 0; idx < count; idx++) {
        const rgb = hexToRgbNorm(pal.colors[idx]);
        flat[idx * 3] = rgb[0];
        flat[idx * 3 + 1] = rgb[1];
        flat[idx * 3 + 2] = rgb[2];
      }
      gl.uniform1i(this.uLoc(prog, 'u_paletteLen'), count);
      gl.uniform3fv(this.uLoc(prog, 'u_palette'), flat);
    };

    switch (effectId) {
      case 'dithering': {
        const algoMap: Record<string, number> = { bayer2: 0, bayer4: 1, bayer8: 2, bluenoise: 3, crosshatch: 4 };
        const cmMap: Record<string, number> = { palette: 0, original: 1, mono: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_algorithm'), algoMap[str('algorithm', 'bayer4')] ?? 1);
        gl.uniform1i(this.uLoc(prog, 'u_colorMode'), cmMap[str('colorMode', 'palette')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_scale'), num('scale', 2));
        gl.uniform1f(this.uLoc(prog, 'u_intensity'), num('intensity', 1));
        gl.uniform1f(this.uLoc(prog, 'u_levels'), num('levels', 4));
        setColor('u_fgColor', 'fgColor', '#f4f4ec');
        setColor('u_bgColor', 'bgColor', '#0d0d12');
        setPalette(str('palette', 'gameboy'));
        break;
      }
      case 'vhs':
        gl.uniform1f(this.uLoc(prog, 'u_distortion'), num('distortion', 0.5));
        gl.uniform1f(this.uLoc(prog, 'u_colorBleed'), num('colorBleed', 0.65));
        gl.uniform1f(this.uLoc(prog, 'u_tracking'), num('tracking', 0.35));
        gl.uniform1f(this.uLoc(prog, 'u_noise'), num('noise', 0.32));
        gl.uniform1f(this.uLoc(prog, 'u_scanlines'), num('scanlines', 0.35));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 17));
        break;
      case 'rutt-etra': {
        const cmMap: Record<string, number> = { original: 0, phosphor: 1, cyber: 2 };
        gl.uniform1f(this.uLoc(prog, 'u_lines'), num('lines', 78));
        gl.uniform1f(this.uLoc(prog, 'u_displacement'), num('displacement', 0.085));
        gl.uniform1f(this.uLoc(prog, 'u_thickness'), num('thickness', 0.42));
        gl.uniform1f(this.uLoc(prog, 'u_glow'), num('glow', 1.25));
        gl.uniform1i(this.uLoc(prog, 'u_colorMode'), cmMap[str('colorMode', 'original')] ?? 0);
        setColor('u_lineColor', 'lineColor', '#38bdf8');
        break;
      }
      case 'motion-trail':
        gl.uniform1f(this.uLoc(prog, 'u_strength'), num('strength', 0.06));
        gl.uniform1f(this.uLoc(prog, 'u_angle'), num('angle', 15));
        gl.uniform1f(this.uLoc(prog, 'u_highlightBias'), num('highlightBias', 0.65));
        gl.uniform1f(this.uLoc(prog, 'u_chromaEcho'), num('chromaEcho', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_ghostSteps'), num('ghostSteps', 7));
        break;
      case 'datamosh':
        gl.uniform1f(this.uLoc(prog, 'u_intensity'), num('intensity', 0.55));
        gl.uniform1f(this.uLoc(prog, 'u_blockSize'), num('blockSize', 28));
        gl.uniform1f(this.uLoc(prog, 'u_rgbShift'), num('rgbShift', 0.55));
        gl.uniform1f(this.uLoc(prog, 'u_smear'), num('smear', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 42));
        break;
      case 'prism-split': {
        const modeMap: Record<string, number> = { radial: 0, linear: 1, spectral: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_mode'), modeMap[str('mode', 'radial')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_amount'), num('amount', 22));
        gl.uniform1f(this.uLoc(prog, 'u_angle'), num('angle', 25));
        gl.uniform1f(this.uLoc(prog, 'u_warp'), num('warp', 0.12));
        break;
      }
      case 'wave-warp': {
        const dirMap: Record<string, number> = { horizontal: 0, vertical: 1, both: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_direction'), dirMap[str('direction', 'horizontal')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_amplitude'), num('amplitude', 0.032));
        gl.uniform1f(this.uLoc(prog, 'u_frequency'), num('frequency', 28));
        gl.uniform1f(this.uLoc(prog, 'u_chaos'), num('chaos', 0.35));
        gl.uniform1f(this.uLoc(prog, 'u_chroma'), num('chroma', 0.4));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 4));
        break;
      }
      case 'slit-scan': {
        const dirMap: Record<string, number> = { horizontal: 0, vertical: 1, radial: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_direction'), dirMap[str('direction', 'horizontal')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_splitPos'), num('splitPos', 0.52));
        gl.uniform1f(this.uLoc(prog, 'u_stretch'), num('stretch', 0.65));
        gl.uniform1f(this.uLoc(prog, 'u_wave'), num('wave', 0.2));
        gl.uniform1i(this.uLoc(prog, 'u_mirror'), bool('mirror'));
        break;
      }
      case 'glass-refraction': {
        const patMap: Record<string, number> = { fluted: 0, blocks: 1, ripple: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_pattern'), patMap[str('pattern', 'fluted')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_density'), num('density', 26));
        gl.uniform1f(this.uLoc(prog, 'u_refraction'), num('refraction', 0.55));
        gl.uniform1f(this.uLoc(prog, 'u_dispersion'), num('dispersion', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_frost'), num('frost', 0.18));
        gl.uniform1f(this.uLoc(prog, 'u_angle'), num('angle', 0));
        break;
      }
      case 'ascii': {
        const csMap: Record<string, number> = { standard: 0, blocks: 1, binary: 2, braille: 3, minimal: 4 };
        const cmMap: Record<string, number> = { original: 0, mono: 1, tinted: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_charset'), csMap[str('charset', 'standard')] ?? 0);
        gl.uniform1i(this.uLoc(prog, 'u_colorMode'), cmMap[str('colorMode', 'original')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_cellSize'), num('cellSize', 10));
        gl.uniform1f(this.uLoc(prog, 'u_contrast'), num('contrast', 1.15));
        setColor('u_fgColor', 'fgColor', '#39ff88');
        setColor('u_bgColor', 'bgColor', '#07090b');
        break;
      }
      case 'crt-phosphor': {
        const mtMap: Record<string, number> = { aperture: 0, shadow: 1, slot: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_maskType'), mtMap[str('maskType', 'aperture')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_scale'), num('scale', 3.5));
        gl.uniform1f(this.uLoc(prog, 'u_maskStrength'), num('maskStrength', 0.65));
        gl.uniform1f(this.uLoc(prog, 'u_scanlines'), num('scanlines', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_glow'), num('glow', 0.55));
        gl.uniform1f(this.uLoc(prog, 'u_curve'), num('curve', 0.12));
        break;
      }
      case 'lcd-matrix': {
        const tMap: Record<string, number> = { dmg: 0, pocket: 1, amber: 2, color: 3 };
        gl.uniform1i(this.uLoc(prog, 'u_tone'), tMap[str('tone', 'dmg')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_pixelSize'), num('pixelSize', 5));
        gl.uniform1f(this.uLoc(prog, 'u_gridGap'), num('gridGap', 0.2));
        gl.uniform1f(this.uLoc(prog, 'u_levels'), num('levels', 4));
        break;
      }
      case 'halftone': {
        const mMap: Record<string, number> = { cmyk: 0, original: 1, mono: 2 };
        const sMap: Record<string, number> = { circle: 0, diamond: 1, line: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_mode'), mMap[str('mode', 'cmyk')] ?? 0);
        gl.uniform1i(this.uLoc(prog, 'u_shape'), sMap[str('shape', 'circle')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_dotSize'), num('dotSize', 8));
        gl.uniform1f(this.uLoc(prog, 'u_angle'), num('angle', 45));
        setColor('u_fgColor', 'fgColor', '#141418');
        setColor('u_bgColor', 'bgColor', '#f0ece1');
        break;
      }
      case 'bitcrush': {
        const stMap: Record<string, number> = { solid: 0, bevel: 1, outline: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_style'), stMap[str('style', 'solid')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_blockSize'), num('blockSize', 10));
        gl.uniform1f(this.uLoc(prog, 'u_colorDepth'), num('colorDepth', 6));
        gl.uniform1f(this.uLoc(prog, 'u_border'), num('border', 0.1));
        break;
      }
      case 'quartz-date':
        gl.uniform1i(this.uLoc(prog, 'u_year'), Math.round(num('year', 98)));
        gl.uniform1i(this.uLoc(prog, 'u_month'), Math.round(num('month', 11)));
        gl.uniform1i(this.uLoc(prog, 'u_day'), Math.round(num('day', 27)));
        gl.uniform1f(this.uLoc(prog, 'u_size'), num('size', 1.0));
        gl.uniform1f(this.uLoc(prog, 'u_glow'), num('glow', 0.85));
        break;
      case 'thermal':
        setPalette(str('palette', 'thermal'));
        gl.uniform1f(this.uLoc(prog, 'u_shift'), num('shift', 0));
        gl.uniform1f(this.uLoc(prog, 'u_solarize'), num('solarize', 0.15));
        gl.uniform1f(this.uLoc(prog, 'u_bands'), num('bands', 0));
        gl.uniform1i(this.uLoc(prog, 'u_invert'), bool('invert'));
        break;
      case 'liquid-chrome': {
        const fMap: Record<string, number> = { holographic: 0, mercury: 1, gold: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_finish'), fMap[str('finish', 'holographic')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_relief'), num('relief', 2.2));
        gl.uniform1f(this.uLoc(prog, 'u_iridescence'), num('iridescence', 0.85));
        gl.uniform1f(this.uLoc(prog, 'u_smooth'), num('smooth', 1.4));
        gl.uniform1f(this.uLoc(prog, 'u_phase'), num('phase', 1.2));
        break;
      }
      case 'contour': {
        const fmMap: Record<string, number> = { lines: 0, bands: 1, overlay: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_fillMode'), fmMap[str('fillMode', 'lines')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_levels'), num('levels', 10));
        gl.uniform1f(this.uLoc(prog, 'u_thickness'), num('thickness', 1.5));
        gl.uniform1f(this.uLoc(prog, 'u_smooth'), num('smooth', 1));
        setColor('u_lineColor', 'lineColor', '#f59e0b');
        setColor('u_bgColor', 'bgColor', '#0a0a0f');
        break;
      }
      case 'edge-neon': {
        const cmMap: Record<string, number> = { original: 0, mono: 1, blueprint: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_colorMode'), cmMap[str('colorMode', 'original')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_threshold'), num('threshold', 0.12));
        gl.uniform1f(this.uLoc(prog, 'u_gain'), num('gain', 2.0));
        gl.uniform1f(this.uLoc(prog, 'u_width'), num('width', 1.25));
        setColor('u_edgeColor', 'edgeColor', '#00f0ff');
        setColor('u_bgColor', 'bgColor', '#07070c');
        break;
      }
      case 'voronoi':
        gl.uniform1f(this.uLoc(prog, 'u_cellSize'), num('cellSize', 26));
        gl.uniform1f(this.uLoc(prog, 'u_jitter'), num('jitter', 0.85));
        gl.uniform1f(this.uLoc(prog, 'u_edgeWidth'), num('edgeWidth', 0.06));
        gl.uniform1f(this.uLoc(prog, 'u_edgeDarkness'), num('edgeDarkness', 0.65));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 12));
        break;
      case 'noise-warp':
        gl.uniform1f(this.uLoc(prog, 'u_scale'), num('scale', 6));
        gl.uniform1f(this.uLoc(prog, 'u_strength'), num('strength', 0.055));
        gl.uniform1i(this.uLoc(prog, 'u_octaves'), Math.round(num('octaves', 3)));
        gl.uniform1f(this.uLoc(prog, 'u_chroma'), num('chroma', 0.35));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 9));
        break;
      case 'kuwahara':
        gl.uniform1i(this.uLoc(prog, 'u_radius'), Math.round(num('radius', 4)));
        gl.uniform1f(this.uLoc(prog, 'u_sharpness'), num('sharpness', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_posterize'), num('posterize', 0));
        break;
      case 'risograph': {
        const dMap: Record<string, number> = { 'blue-pink': 0, 'teal-orange': 1, 'black-red': 2, 'indigo-gold': 3 };
        gl.uniform1i(this.uLoc(prog, 'u_duotone'), dMap[str('duotone', 'blue-pink')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_misalign'), num('misalign', 5.5));
        gl.uniform1f(this.uLoc(prog, 'u_grain'), num('grain', 0.55));
        gl.uniform1f(this.uLoc(prog, 'u_paperTone'), num('paperTone', 0.45));
        break;
      }
      case 'cobalt-grain': {
        const tMap: Record<string, number> = { cobalt: 0, denim: 1, meadow: 2, charcoal: 3 };
        gl.uniform1i(this.uLoc(prog, 'u_tint'), tMap[str('tint', 'cobalt')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_grainAmount'), num('grainAmount', 0.6));
        gl.uniform1f(this.uLoc(prog, 'u_grainScale'), num('grainScale', 1.6));
        gl.uniform1f(this.uLoc(prog, 'u_contrast'), num('contrast', 1.25));
        break;
      }
      case 'cyanotype': {
        const mMap: Record<string, number> = { cyanotype: 0, ink: 1, 'sepia-print': 2 };
        gl.uniform1i(this.uLoc(prog, 'u_medium'), mMap[str('medium', 'cyanotype')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_exposure'), num('exposure', 0.05));
        gl.uniform1f(this.uLoc(prog, 'u_paperFiber'), num('paperFiber', 0.55));
        gl.uniform1f(this.uLoc(prog, 'u_bleed'), num('bleed', 0.25));
        break;
      }
      case 'crosshatch':
        gl.uniform1f(this.uLoc(prog, 'u_density'), num('density', 8));
        gl.uniform1f(this.uLoc(prog, 'u_lineWidth'), num('lineWidth', 1.2));
        gl.uniform1f(this.uLoc(prog, 'u_jitter'), num('jitter', 0.3));
        gl.uniform1i(this.uLoc(prog, 'u_preserveColor'), bool('preserveColor'));
        setColor('u_inkColor', 'inkColor', '#16161b');
        setColor('u_paperColor', 'paperColor', '#ede8dc');
        break;
      case 'radial-zoom':
        gl.uniform1f(this.uLoc(prog, 'u_strength'), num('strength', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_centerX'), num('centerX', 0.5));
        gl.uniform1f(this.uLoc(prog, 'u_centerY'), num('centerY', 0.5));
        gl.uniform1i(this.uLoc(prog, 'u_samples'), Math.round(num('samples', 12)));
        gl.uniform1f(this.uLoc(prog, 'u_safeRadius'), num('safeRadius', 0.14));
        break;
      case 'jpeg-destroy':
        gl.uniform1f(this.uLoc(prog, 'u_quality'), num('quality', 0.25));
        gl.uniform1f(this.uLoc(prog, 'u_blockSize'), num('blockSize', 8));
        gl.uniform1f(this.uLoc(prog, 'u_chromaBleed'), num('chromaBleed', 0.65));
        gl.uniform1i(this.uLoc(prog, 'u_iterations'), Math.round(num('iterations', 2)));
        break;
      case 'duotone':
        gl.uniform1i(this.uLoc(prog, 'u_paletteIdx'), Math.round(num('palette', 0)));
        gl.uniform1f(this.uLoc(prog, 'u_contrast'), num('contrast', 0.15));
        gl.uniform1f(this.uLoc(prog, 'u_fade'), num('fade', 0.05));
        break;
      case 'solarize':
        gl.uniform1f(this.uLoc(prog, 'u_threshold'), num('threshold', 0.48));
        gl.uniform1f(this.uLoc(prog, 'u_amount'), num('amount', 0.75));
        gl.uniform1f(this.uLoc(prog, 'u_hueShift'), num('hueShift', 0.15));
        break;
      case 'gradient-map':
        gl.uniform1i(this.uLoc(prog, 'u_preset'), Math.round(num('preset', 0)));
        gl.uniform1f(this.uLoc(prog, 'u_contrast'), num('contrast', 0.1));
        gl.uniform1f(this.uLoc(prog, 'u_intensity'), num('intensity', 0.85));
        break;
      case 'selective-color':
        gl.uniform1f(this.uLoc(prog, 'u_targetHue'), num('targetHue', 0));
        gl.uniform1f(this.uLoc(prog, 'u_hueRange'), num('hueRange', 38));
        gl.uniform1f(this.uLoc(prog, 'u_hueShift'), num('hueShift', 0));
        gl.uniform1f(this.uLoc(prog, 'u_keepSaturation'), num('keepSaturation', 1));
        gl.uniform1f(this.uLoc(prog, 'u_bgDesat'), num('bgDesat', 0.85));
        break;
      case 'light-leak':
        gl.uniform1i(this.uLoc(prog, 'u_style'), Math.round(num('style', 0)));
        gl.uniform1f(this.uLoc(prog, 'u_position'), num('position', 0.25));
        gl.uniform1f(this.uLoc(prog, 'u_intensity'), num('intensity', 0.65));
        gl.uniform1f(this.uLoc(prog, 'u_warmth'), num('warmth', 0.7));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 17));
        break;
      case 'threshold': {
        const eMap: Record<string, number> = { hard: 0, soft: 1, dither: 2, halftone: 3, rough: 4 };
        gl.uniform1f(this.uLoc(prog, 'u_level'), num('level', 0.5));
        gl.uniform1i(this.uLoc(prog, 'u_edge'), eMap[str('edge', 'hard')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_softness'), num('softness', 0.22));
        gl.uniform1f(this.uLoc(prog, 'u_dotSize'), num('dotSize', 2));
        gl.uniform1f(this.uLoc(prog, 'u_grit'), num('grit', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_simplify'), num('simplify', 0.3));
        const pair = THRESHOLD_COLORS[str('colors', 'bw')];
        if (pair) {
          gl.uniform3fv(this.uLoc(prog, 'u_darkColor'), hexToRgbNorm(pair[0]));
          gl.uniform3fv(this.uLoc(prog, 'u_lightColor'), hexToRgbNorm(pair[1]));
        } else {
          setColor('u_darkColor', 'darkColor', '#101014');
          setColor('u_lightColor', 'lightColor', '#f2ead8');
        }
        gl.uniform1i(this.uLoc(prog, 'u_shadowsOnly'), bool('shadowsOnly'));
        gl.uniform1i(this.uLoc(prog, 'u_invert'), bool('invert'));
        break;
      }
      case 'heavy-blur':
        gl.uniform1f(this.uLoc(prog, 'u_glow'), num('glow', 0.3));
        gl.uniform1f(this.uLoc(prog, 'u_vivid'), num('vivid', 0.3));
        break;
      case 'led-grid':
        gl.uniform1f(this.uLoc(prog, 'u_pixelSize'), num('pixelSize', 7));
        gl.uniform1i(this.uLoc(prog, 'u_shape'), str('shape', 'round') === 'square' ? 1 : 0);
        gl.uniform1f(this.uLoc(prog, 'u_gap'), num('gap', 0.3));
        gl.uniform1f(this.uLoc(prog, 'u_darkness'), num('darkness', 0.7));
        gl.uniform1f(this.uLoc(prog, 'u_glow'), num('glow', 0.3));
        gl.uniform1f(this.uLoc(prog, 'u_boost'), num('boost', 1.15));
        break;
      case 'digital-rain': {
        const tMap: Record<string, number> = { green: 0, amber: 1, cyan: 2, original: 3 };
        gl.uniform1f(this.uLoc(prog, 'u_cellSize'), num('cellSize', 9));
        gl.uniform1i(this.uLoc(prog, 'u_tone'), tMap[str('tone', 'green')] ?? 0);
        gl.uniform1f(this.uLoc(prog, 'u_rain'), num('rain', 0.7));
        gl.uniform1f(this.uLoc(prog, 'u_gap'), num('gap', 0.12));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 7));
        break;
      }
      case 'shape': {
        const sMap: Record<string, number> = { rect: 0, circle: 1, band: 2 };
        gl.uniform1i(this.uLoc(prog, 'u_shape'), sMap[str('shape', 'rect')] ?? 0);
        setColor('u_color', 'color', '#d8361b');
        gl.uniform2f(this.uLoc(prog, 'u_center'), num('centerX', 0.5), num('centerY', 0.5));
        gl.uniform2f(this.uLoc(prog, 'u_size'), num('width', 0.28), num('height', 0.22));
        gl.uniform1f(this.uLoc(prog, 'u_angle'), num('angle', 0));
        break;
      }
      case 'film-dust':
        gl.uniform1f(this.uLoc(prog, 'u_density'), num('density', 0.45));
        gl.uniform1f(this.uLoc(prog, 'u_scratches'), num('scratches', 0.35));
        gl.uniform1f(this.uLoc(prog, 'u_size'), num('size', 1.2));
        gl.uniform1f(this.uLoc(prog, 'u_bright'), num('bright', 0.55));
        gl.uniform1f(this.uLoc(prog, 'u_seed'), num('seed', 42));
        break;
      default:
        break;
    }
  }

  /**
   * "Desfoque forte": blurs at a size that keeps working on a 48 MP export. The photo is first
   * shrunk so the wanted blur is about 6 texels wide (only along the blur's direction for
   * Vertical/Horizontal), then blurred in 5 passes of the shared 9-tap kernel. The effect shader
   * reads the small result back with a cubic B-spline, so its grid never shows.
   * Sizes divide by the tile, so tiled exports blur the same as the preview.
   */
  private runHeavyBlur(
    inputTex: WebGLTexture,
    p: Record<string, number | string | boolean>,
    w: number,
    h: number,
    resScale: number
  ): WebGLTexture {
    const gl = this.gl;
    const radius = typeof p.radius === 'number' ? p.radius : 60;
    const dir = typeof p.direction === 'string' ? p.direction : 'round';
    // Gaussian sigma in output pixels; one blur pass of BLUR_FRAG at 1-texel steps ~ 2.8 texels.
    const sigmaPx = Math.max(1, radius * resScale * 0.5);
    const factor = Math.min(128, Math.max(1, sigmaPx / 6));
    const fx = dir === 'vertical' ? Math.min(factor, 2) : factor;
    const fy = dir === 'horizontal' ? Math.min(factor, 2) : factor;
    const lw = Math.max(4, Math.round(w / fx));
    const lh = Math.max(4, Math.round(h / fy));
    this.fboHeavyA = this.ensureFbo(this.fboHeavyA, lw, lh, true);
    this.fboHeavyB = this.ensureFbo(this.fboHeavyB, lw, lh, true);

    const downProg = this.getProgram('heavy-blur-down', HEAVY_BLUR_DOWN_FRAG);
    gl.useProgram(downProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboHeavyA.framebuffer);
    gl.viewport(0, 0, lw, lh);
    this.bindTex(0, inputTex);
    gl.uniform1i(this.uLoc(downProg, 'u_tex'), 0);
    gl.uniform2f(this.uLoc(downProg, 'u_footprint'), 1 / lw, 1 / lh);
    this.drawQuad();

    // Remaining blur after shrinking, in small texels; each pass adds ~2.8 texels at step 1.
    const sigmaX = dir === 'vertical' ? 0 : sigmaPx / (w / lw);
    const sigmaY = dir === 'horizontal' ? 0 : sigmaPx / (h / lh);
    const blurProg = this.getProgram('blur', BLUR_FRAG);
    gl.useProgram(blurProg);
    gl.uniform1i(this.uLoc(blurProg, 'u_tex'), 0);
    // N passes of sigma s add up to sigma s * sqrt(N); 5 passes keep each step under ~1 texel.
    const passes = 5;
    for (let iter = 0; iter < passes; iter++) {
      const stepX = Math.max(0, sigmaX / (2.8 * Math.sqrt(passes))) / lw;
      const stepY = Math.max(0, sigmaY / (2.8 * Math.sqrt(passes))) / lh;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboHeavyB.framebuffer);
      gl.viewport(0, 0, lw, lh);
      this.bindTex(0, this.fboHeavyA.texture);
      gl.uniform2f(this.uLoc(blurProg, 'u_dir'), stepX, 0);
      this.drawQuad();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboHeavyA.framebuffer);
      this.bindTex(0, this.fboHeavyB.texture);
      gl.uniform2f(this.uLoc(blurProg, 'u_dir'), 0, stepY);
      this.drawQuad();
    }
    return this.fboHeavyA.texture;
  }

  private runGlowPass(
    inputTex: WebGLTexture,
    mode: 0 | 1 | 2,
    threshold: number,
    radius: number,
    tileW: number,
    tileH: number,
    resScale: number,
    dest: FBO
  ): void {
    const gl = this.gl;
    const gw = Math.max(16, Math.round(tileW * 0.5));
    const gh = Math.max(16, Math.round(tileH * 0.5));
    this.fboGlowA = this.ensureFbo(this.fboGlowA, gw, gh, true);
    this.fboGlowB = this.ensureFbo(this.fboGlowB, gw, gh, true);

    const extProg =
      mode === 2
        ? this.getProgram('point-glow-extract', POINT_GLOW_EXTRACT_FRAG)
        : this.getProgram('glow-extract', GLOW_EXTRACT_FRAG);
    gl.useProgram(extProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGlowA.framebuffer);
    gl.viewport(0, 0, gw, gh);
    this.bindTex(0, inputTex);
    gl.uniform1i(this.uLoc(extProg, 'u_tex'), 0);
    if (mode === 2) {
      gl.uniform2f(this.uLoc(extProg, 'u_texel'), resScale / Math.max(1, tileW), resScale / Math.max(1, tileH));
    } else {
      gl.uniform1i(this.uLoc(extProg, 'u_mode'), mode);
      gl.uniform1f(this.uLoc(extProg, 'u_threshold'), threshold);
    }
    this.drawQuad();

    const blurProg = this.getProgram('blur', BLUR_FRAG);
    gl.useProgram(blurProg);
    // FIX: Divide by tile dimensions (tileW, tileH), NOT fullW/fullH, so tiled exports have ZERO blur seams!
    const stepX = (radius * resScale * 0.5) / Math.max(1, tileW);
    const stepY = (radius * resScale * 0.5) / Math.max(1, tileH);

    for (let iter = 0; iter < 2; iter++) {
      const mult = iter === 0 ? 1.0 : 1.75;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGlowB.framebuffer);
      gl.viewport(0, 0, gw, gh);
      this.bindTex(0, this.fboGlowA.texture);
      gl.uniform1i(this.uLoc(blurProg, 'u_tex'), 0);
      gl.uniform2f(this.uLoc(blurProg, 'u_dir'), stepX * mult, 0);
      this.drawQuad();

      const target = iter === 1 ? dest : this.fboGlowA;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, target.width, target.height);
      this.bindTex(0, this.fboGlowB.texture);
      gl.uniform1i(this.uLoc(blurProg, 'u_tex'), 0);
      gl.uniform2f(this.uLoc(blurProg, 'u_dir'), 0, stepY * mult);
      this.drawQuad();
    }
  }

  private ensureCurveLutTexture(curve?: ToneCurveSettings): void {
    const gl = this.gl;
    const key = JSON.stringify(curve ?? null);
    if (this.curveLutTex && this.lastCurveKey === key) return;

    if (!this.curveLutTex) {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.curveLutTex = tex;
    } else {
      gl.bindTexture(gl.TEXTURE_2D, this.curveLutTex);
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    const lutData = buildToneCurveLutRGBA(curve);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lutData);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.lastCurveKey = key;
  }

  private runPrePass(
    recipe: EditorRecipe,
    target: FBO,
    fullW: number,
    fullH: number,
    tileOffset: [number, number],
    tileScale: [number, number],
    cropPreviewMode = false
  ): void {
    const gl = this.gl;
    const preProg = this.getProgram('preprocess', PREPROCESS_FRAG);
    gl.useProgram(preProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    this.setCropUniforms(preProg, recipe, fullW, fullH, tileOffset, tileScale, cropPreviewMode);

    gl.uniform1f(this.uLoc(preProg, 'u_exposure'), recipe.pre.exposure);
    gl.uniform1f(this.uLoc(preProg, 'u_contrast'), recipe.pre.contrast);
    gl.uniform1f(this.uLoc(preProg, 'u_highlights'), recipe.pre.highlights);
    gl.uniform1f(this.uLoc(preProg, 'u_shadows'), recipe.pre.shadows);
    gl.uniform1f(this.uLoc(preProg, 'u_gamma'), recipe.pre.gamma);
    gl.uniform1f(this.uLoc(preProg, 'u_vibrance'), recipe.pre.vibrance);
    gl.uniform1f(this.uLoc(preProg, 'u_saturation'), recipe.pre.saturation);
    gl.uniform1f(this.uLoc(preProg, 'u_hue'), recipe.pre.hue);
    gl.uniform1f(this.uLoc(preProg, 'u_temperature'), recipe.pre.temperature);
    gl.uniform1f(this.uLoc(preProg, 'u_tint'), recipe.pre.tint);
    gl.uniform1f(this.uLoc(preProg, 'u_sharpen'), recipe.pre.sharpen);
    gl.uniform1f(this.uLoc(preProg, 'u_blur'), recipe.pre.blur);
    gl.uniform1i(this.uLoc(preProg, 'u_invert'), recipe.pre.invert ? 1 : 0);

    const hasHsl = hasNonDefaultHsl(recipe.pre.hsl);
    gl.uniform1i(this.uLoc(preProg, 'u_hasHsl'), hasHsl ? 1 : 0);
    if (hasHsl) {
      for (let i = 0; i < HSL_CHANNELS_ORDER.length; i++) {
        const ch = recipe.pre.hsl?.[HSL_CHANNELS_ORDER[i]];
        this.hslScratch[i * 3] = (ch?.hue ?? 0) / 100;
        this.hslScratch[i * 3 + 1] = (ch?.saturation ?? 0) / 100;
        this.hslScratch[i * 3 + 2] = (ch?.luminance ?? 0) / 100;
      }
    } else {
      this.hslScratch.fill(0);
    }
    gl.uniform3fv(this.uLoc(preProg, 'u_hsl'), this.hslScratch);

    const hasCurve = hasNonDefaultToneCurve(recipe.pre.toneCurve);
    gl.uniform1i(this.uLoc(preProg, 'u_hasCurve'), hasCurve ? 1 : 0);
    if (hasCurve) {
      this.ensureCurveLutTexture(recipe.pre.toneCurve);
    }
    this.bindTex(1, hasCurve ? this.curveLutTex : null);
    gl.uniform1i(this.uLoc(preProg, 'u_curveLut'), 1);

    this.drawQuad();
  }

  private runSingleLayer(
    layer: EffectLayer,
    inputFbo: FBO,
    outputFbo: FBO,
    w: number,
    h: number,
    fullW: number,
    fullH: number,
    resScale: number,
    tileOffset: [number, number],
    tileScale: [number, number],
    workerOutputs?: Map<string, WorkerLayerOutput>
  ): boolean {
    const gl = this.gl;

    if (layer.kind === 'film' && layer.film && layer.film.stock !== 'none') {
      const film = layer.film;
      const stock = getFilmStockById(film.stock);
      const colorOnly = Boolean(film.colorOnly);
      const halationAmount = colorOnly ? 0 : film.halation;
      // Optional self-contained per-layer Halation (e.g., CineStill 800T)
      let halTex: WebGLTexture | null = null;
      if (halationAmount > 0.005) {
        const gw = Math.max(16, Math.round(w * 0.5));
        const gh = Math.max(16, Math.round(h * 0.5));
        this.fboHalation = this.ensureFbo(this.fboHalation, gw, gh, true);
        this.runGlowPass(inputFbo.texture, 1, 0.85, 10, w, h, resScale, this.fboHalation);
        halTex = this.fboHalation.texture;
      }
      // Short warm glow around small light sources, as light spreads in the print's emulsion.
      const pointGlowAmount = colorOnly || stock.isDigicam ? 0 : (film.glow ?? 0);
      let pointGlowTex: WebGLTexture | null = null;
      if (pointGlowAmount > 0.005 && !this.pointGlowBroken) {
        try {
          const gw = Math.max(16, Math.round(w * 0.5));
          const gh = Math.max(16, Math.round(h * 0.5));
          this.fboPointGlow = this.ensureFbo(this.fboPointGlow, gw, gh, true);
          this.runGlowPass(inputFbo.texture, 2, 0.9, 6, w, h, resScale, this.fboPointGlow);
          pointGlowTex = this.fboPointGlow.texture;
        } catch (err) {
          // A GPU that cannot run this pass still gets the film, just without the glow.
          this.pointGlowBroken = true;
          console.warn('[OpenPics] Brilho das luzes desligado neste aparelho:', err);
        }
      }

      const filmProg = this.getProgram('film', FILM_FRAG);
      gl.useProgram(filmProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, outputFbo.framebuffer);
      gl.viewport(0, 0, w, h);
      this.bindTex(0, inputFbo.texture);
      this.bindTex(1, halTex);
      gl.uniform1i(this.uLoc(filmProg, 'u_tex'), 0);
      gl.uniform1i(this.uLoc(filmProg, 'u_halationTex'), 1);
      this.bindTex(2, pointGlowTex);
      gl.uniform1i(this.uLoc(filmProg, 'u_pointGlowTex'), 2);
      gl.uniform1f(this.uLoc(filmProg, 'u_pointGlow'), pointGlowAmount);
      gl.uniform2f(this.uLoc(filmProg, 'u_res'), w, h);
      gl.uniform2f(this.uLoc(filmProg, 'u_fullRes'), fullW, fullH);
      gl.uniform2f(this.uLoc(filmProg, 'u_resolution'), fullW, fullH);
      gl.uniform2f(this.uLoc(filmProg, 'u_tileOffset'), tileOffset[0], tileOffset[1]);
      gl.uniform2f(this.uLoc(filmProg, 'u_tileScale'), tileScale[0], tileScale[1]);
      gl.uniform1f(this.uLoc(filmProg, 'u_resScale'), resScale);

      const m = stock.colorMatrix;
      const mat = this.mat3Scratch;
      mat[0] = m[0]; mat[1] = m[3]; mat[2] = m[6];
      mat[3] = m[1]; mat[4] = m[4]; mat[5] = m[7];
      mat[6] = m[2]; mat[7] = m[5]; mat[8] = m[8];
      gl.uniformMatrix3fv(this.uLoc(filmProg, 'u_colorMatrix'), false, mat);
      gl.uniform3fv(
        this.uLoc(filmProg, 'u_channelGamma'),
        stock.channelGamma ?? [1, 1, 1]
      );
      gl.uniform3fv(this.uLoc(filmProg, 'u_shadowTint'), stock.shadowTint);
      gl.uniform3fv(this.uLoc(filmProg, 'u_midtoneTint'), stock.midtoneTint);
      gl.uniform3fv(this.uLoc(filmProg, 'u_highlightTint'), stock.highlightTint);
      gl.uniform3fv(
        this.uLoc(filmProg, 'u_fadeColor'),
        stock.fadeColor ?? [0.85, 0.88, 0.92]
      );
      gl.uniform1f(this.uLoc(filmProg, 'u_colorDepth'), stock.colorDepth ?? 0);
      gl.uniform1f(this.uLoc(filmProg, 'u_bleachBypass'), stock.bleachBypass ?? 0);
      const hasHsl = Boolean(stock.hueShift || stock.hueSat || stock.hueLuma);
      gl.uniform1i(this.uLoc(filmProg, 'u_hasHslAdjust'), hasHsl ? 1 : 0);
      gl.uniform3fv(this.uLoc(filmProg, 'u_hueShift'), stock.hueShift ?? [0, 0, 0]);
      gl.uniform3fv(this.uLoc(filmProg, 'u_hueSat'), stock.hueSat ?? [0, 0, 0]);
      gl.uniform3fv(this.uLoc(filmProg, 'u_hueLuma'), stock.hueLuma ?? [0, 0, 0]);
      gl.uniform1i(this.uLoc(filmProg, 'u_isMono'), stock.monochromeWeights ? 1 : 0);
      gl.uniform3fv(
        this.uLoc(filmProg, 'u_monoWeights'),
        stock.monochromeWeights ?? [0.2126, 0.7152, 0.0722]
      );
      gl.uniform1f(this.uLoc(filmProg, 'u_fade'), film.fade);
      gl.uniform1f(this.uLoc(filmProg, 'u_highlightRolloff'), film.highlightRolloff);
      // Print look: the toe only rounds the blacks, it no longer lifts them into a milky grey.
      gl.uniform1f(this.uLoc(filmProg, 'u_toe'), (stock.toe ?? 0) * 0.3);
      gl.uniform1f(this.uLoc(filmProg, 'u_shoulder'), stock.shoulder ?? 0);
      gl.uniform1f(this.uLoc(filmProg, 'u_filmContrast'), film.contrast);
      gl.uniform1f(this.uLoc(filmProg, 'u_warmth'), film.warmth);
      gl.uniform1f(this.uLoc(filmProg, 'u_filmSaturation'), film.saturation);
      gl.uniform1f(this.uLoc(filmProg, 'u_filmHalation'), halationAmount);
      gl.uniform1f(this.uLoc(filmProg, 'u_irFoliage'), stock.irFoliage ?? 0);
      const grainIntensity = colorOnly
        ? 0
        : typeof film.grain === 'number'
          ? film.grain
          : (stock.grainHint?.intensity ?? 0);
      gl.uniform1f(this.uLoc(filmProg, 'u_filmGrain'), grainIntensity);
      gl.uniform1f(this.uLoc(filmProg, 'u_filmGrainSize'), stock.grainHint?.size ?? 1.25);
      gl.uniform1f(this.uLoc(filmProg, 'u_filmGrainColor'), stock.grainHint?.color ?? 0.35);
      // Analog films are seen as a paper print; digital cameras (CCD, MiniDV, phone) are not.
      gl.uniform1f(this.uLoc(filmProg, 'u_print'), stock.isDigicam ? 0 : 1);
      gl.uniform1f(this.uLoc(filmProg, 'u_age'), stock.isDigicam ? 0 : (film.age ?? 0));

      gl.uniform1i(this.uLoc(filmProg, 'u_splitEnabled'), film.stock === 'split-tone' ? 1 : 0);
      gl.uniform1f(this.uLoc(filmProg, 'u_shadowHue'), film.shadowHue);
      gl.uniform1f(this.uLoc(filmProg, 'u_shadowStrength'), film.shadowStrength);
      gl.uniform1f(this.uLoc(filmProg, 'u_highlightHue'), film.highlightHue);
      gl.uniform1f(this.uLoc(filmProg, 'u_highlightStrength'), film.highlightStrength);

      gl.uniform1i(this.uLoc(filmProg, 'u_isDigicam'), stock.isDigicam ? 1 : 0);
      gl.uniform1f(this.uLoc(filmProg, 'u_ccdSharpness'), film.ccdSharpness);
      gl.uniform1f(this.uLoc(filmProg, 'u_ccdBloom'), film.ccdBloom);

      this.setLayerCompositeUniforms(filmProg, layer);
      this.drawQuad();
      return true;
    }

    if (layer.kind === 'lut' && layer.lutId) {
      const lutEntry = this.lutTextures.get(layer.lutId);
      if (!lutEntry) return false;
      const lutProg = this.getProgram('lut-layer', LUT_LAYER_FRAG);
      gl.useProgram(lutProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, outputFbo.framebuffer);
      gl.viewport(0, 0, w, h);
      this.bindTex(0, inputFbo.texture);
      this.bindTex3D(1, lutEntry.texture);
      gl.uniform1i(this.uLoc(lutProg, 'u_tex'), 0);
      gl.uniform1i(this.uLoc(lutProg, 'u_lutTex'), 1);
      gl.uniform1f(this.uLoc(lutProg, 'u_lutSize'), lutEntry.size);
      gl.uniform3fv(this.uLoc(lutProg, 'u_domainMin'), lutEntry.domainMin);
      gl.uniform3fv(this.uLoc(lutProg, 'u_domainMax'), lutEntry.domainMax);
      gl.uniform2f(this.uLoc(lutProg, 'u_fullRes'), fullW, fullH);
      gl.uniform2f(this.uLoc(lutProg, 'u_tileOffset'), tileOffset[0], tileOffset[1]);
      gl.uniform2f(this.uLoc(lutProg, 'u_tileScale'), tileScale[0], tileScale[1]);
      this.setLayerCompositeUniforms(lutProg, layer);
      this.drawQuad();
      return true;
    }

    if (layer.kind === 'effect' && layer.effectId) {
      const workerOut = workerOutputs?.get(layer.id);
      if (workerOut) {
        this.uploadWorkerOutput(workerOut);
        const wbProg = this.getProgram('worker-blend', WORKER_BLEND_FRAG);
        gl.useProgram(wbProg);
        gl.bindFramebuffer(gl.FRAMEBUFFER, outputFbo.framebuffer);
        gl.viewport(0, 0, w, h);
        this.bindTex(0, inputFbo.texture);
        this.bindTex(1, this.workerTex);
        gl.uniform1i(this.uLoc(wbProg, 'u_tex'), 0);
        gl.uniform1i(this.uLoc(wbProg, 'u_workerTex'), 1);
        gl.uniform2f(this.uLoc(wbProg, 'u_fullRes'), fullW, fullH);
        gl.uniform2f(this.uLoc(wbProg, 'u_tileOffset'), tileOffset[0], tileOffset[1]);
        gl.uniform2f(this.uLoc(wbProg, 'u_tileScale'), tileScale[0], tileScale[1]);
        this.setLayerCompositeUniforms(wbProg, layer);
        this.drawQuad();
        return true;
      }

      const frag = EFFECT_SHADERS[layer.effectId];
      if (!frag) return false;
      let heavyBlurTex: WebGLTexture | null = null;
      if (layer.effectId === 'heavy-blur') {
        heavyBlurTex = this.runHeavyBlur(inputFbo.texture, layer.effectParams ?? {}, w, h, resScale);
      }
      const fxProg = this.getProgram(`fx-${layer.effectId}`, frag);
      gl.useProgram(fxProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, outputFbo.framebuffer);
      gl.viewport(0, 0, w, h);
      this.bindTex(0, inputFbo.texture);
      gl.uniform1i(this.uLoc(fxProg, 'u_tex'), 0);
      if (heavyBlurTex) {
        this.bindTex(1, heavyBlurTex);
        gl.uniform1i(this.uLoc(fxProg, 'u_blurTex'), 1);
      }
      gl.uniform2f(this.uLoc(fxProg, 'u_res'), w, h);
      gl.uniform2f(this.uLoc(fxProg, 'u_fullRes'), fullW, fullH);
      gl.uniform2f(this.uLoc(fxProg, 'u_tileOffset'), tileOffset[0], tileOffset[1]);
      gl.uniform2f(this.uLoc(fxProg, 'u_tileScale'), tileScale[0], tileScale[1]);
      gl.uniform1f(this.uLoc(fxProg, 'u_resScale'), resScale);
      this.setLayerCompositeUniforms(fxProg, layer);
      this.setEffectUniforms(fxProg, layer.effectId, layer.effectParams ?? {});
      this.drawQuad();
      return true;
    }

    return false;
  }

  /**
   * Renders Pre + all active layers BEFORE `targetLayerId` into HDR intermediate FBOs
   * (preserving full highlight roll-off before CPU layers and never thrashing main preview FBOs),
   * then blits to an RGBA8 FBO for exact `readPixels`.
   */
  readUpstreamPixelsForLayer(
    recipe: EditorRecipe,
    targetLayerId: string,
    targetW: number,
    targetH: number,
    workerOutputs?: Map<string, WorkerLayerOutput>,
    soloLayerId?: string | null,
    cropPreviewMode = false
  ): { data: Uint8ClampedArray; width: number; height: number; resScale: number } | null {
    if (!this.sourceTex || this.contextLost) return null;
    const gl = this.gl;
    const resScale = computeResolutionScale(targetW, targetH);

    // Save main glow FBO refs so upstream film halation never resizes/thrashes preview FBOs
    const savedGlowA = this.fboGlowA;
    const savedGlowB = this.fboGlowB;
    const savedHal = this.fboHalation;
    const savedPointGlow = this.fboPointGlow;
    this.fboGlowA = null;
    this.fboGlowB = null;
    this.fboHalation = null;
    this.fboPointGlow = null;

    const tempA = this.ensureFbo(null, targetW, targetH, true);
    const tempB = this.ensureFbo(null, targetW, targetH, true);
    const tempRead8 = this.ensureFbo(null, targetW, targetH, false);
    try {
      this.runPrePass(recipe, tempA, targetW, targetH, [0, 0], [1, 1], cropPreviewMode);

      let src = tempA;
      let dst = tempB;
      const activeLayers = this.getActiveLayers(recipe, soloLayerId);

      for (const layer of activeLayers) {
        if (layer.id === targetLayerId) break;
        const applied = this.runSingleLayer(
          layer,
          src,
          dst,
          targetW,
          targetH,
          targetW,
          targetH,
          resScale,
          [0, 0],
          [1, 1],
          workerOutputs
        );
        if (applied) {
          const tmp = src;
          src = dst;
          dst = tmp;
        }
      }

      // Blit HDR FBO into RGBA8 FBO for WebGL2 spec-compliant UNSIGNED_BYTE readPixels
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, tempRead8.framebuffer);
      gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, targetW, targetH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

      const raw = new Uint8Array(targetW * targetH * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tempRead8.framebuffer);
      gl.readPixels(0, 0, targetW, targetH, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      const flipped = new Uint8ClampedArray(targetW * targetH * 4);
      const stride = targetW * 4;
      for (let y = 0; y < targetH; y++) {
        const srcOff = (targetH - 1 - y) * stride;
        const dstOff = y * stride;
        flipped.set(raw.subarray(srcOff, srcOff + stride), dstOff);
      }
      return { data: flipped, width: targetW, height: targetH, resScale };
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (const tmp of [tempA, tempB, tempRead8, this.fboGlowA, this.fboGlowB, this.fboHalation, this.fboPointGlow]) {
        if (tmp) {
          gl.deleteFramebuffer(tmp.framebuffer);
          gl.deleteTexture(tmp.texture);
        }
      }
      this.fboGlowA = savedGlowA;
      this.fboGlowB = savedGlowB;
      this.fboHalation = savedHal;
      this.fboPointGlow = savedPointGlow;
    }
  }

  private getActiveLayers(recipe: EditorRecipe, soloLayerId?: string | null): EffectLayer[] {
    if (soloLayerId) {
      return recipe.layers.filter((l) => l.id === soloLayerId);
    }
    return recipe.layers.filter((l) => l.enabled);
  }

  render(recipe: EditorRecipe, options: RenderOptions = {}): void {
    if (!this.sourceTex || this.contextLost) return;
    const gl = this.gl;

    const cropPreviewMode = Boolean(options.cropPreviewMode);
    this.lastCrop = { ...recipe.crop };
    this.lastCropPreviewMode = cropPreviewMode;

    const geom = computeCropGeometry(this.sourceWidth, this.sourceHeight, recipe.crop);
    let fullW = options.fullWidth ?? geom.outWidth;
    let fullH = options.fullHeight ?? geom.outHeight;
    if (cropPreviewMode && options.fullWidth === undefined && options.fullHeight === undefined) {
      const turns = ((recipe.crop.quarterTurns % 4) + 4) % 4;
      const swapped = turns % 2 === 1;
      fullW = swapped ? this.sourceHeight : this.sourceWidth;
      fullH = swapped ? this.sourceWidth : this.sourceHeight;
    }
    const w = options.targetWidth ?? fullW;
    const h = options.targetHeight ?? fullH;
    const resScale = computeResolutionScale(fullW, fullH);
    const tileOffset = options.tileOffset ?? [0, 0];
    const tileScale = options.tileScale ?? [1, 1];
    const splitCompare = options.splitCompare ?? -1;

    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    // PASS 0 (Only when Split-Compare or Original Hold is active): untouched Crop-Only image!
    if (splitCompare >= 0) {
      this.fboOriginal = this.ensureFbo(this.fboOriginal, w, h, false);
      const cropProg = this.getProgram('crop-only', CROP_ONLY_FRAG);
      gl.useProgram(cropProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboOriginal.framebuffer);
      gl.viewport(0, 0, w, h);
      this.setCropUniforms(cropProg, recipe, fullW, fullH, tileOffset, tileScale, cropPreviewMode);
      this.drawQuad();
    } else if (this.fboOriginal) {
      this.fboOriginal = this.releaseFbo(this.fboOriginal);
    }

    // PASS 1: Darkroom Pre-Adjustments into fboPing (RGBA16F HDR)
    this.fboPing = this.ensureFbo(this.fboPing, w, h, true);
    this.fboPong = this.ensureFbo(this.fboPong, w, h, true);
    this.runPrePass(recipe, this.fboPing, fullW, fullH, tileOffset, tileScale, cropPreviewMode);

    // PASS 2..N: Ping-Pong Layer Stack Execution (Film / Disruptive Effect / LUT)
    let readFbo = this.fboPing;
    let writeFbo = this.fboPong;
    const activeLayers = this.getActiveLayers(recipe, options.soloLayerId);

    for (const layer of activeLayers) {
      const applied = this.runSingleLayer(
        layer,
        readFbo,
        writeFbo,
        w,
        h,
        fullW,
        fullH,
        resScale,
        tileOffset,
        tileScale,
        options.workerOutputs
      );
      if (applied) {
        const tmp = readFbo;
        readFbo = writeFbo;
        writeFbo = tmp;
      }
    }

    // PASS FINAL-A: Global Post-Processing Glow Buffers (Bloom & Halation)
    const gw = Math.max(16, Math.round(w * 0.5));
    const gh = Math.max(16, Math.round(h * 0.5));
    const needBloom = recipe.post.bloomEnabled && recipe.post.bloomIntensity > 0.005;
    const needHalation = recipe.post.halationEnabled && recipe.post.halationIntensity > 0.005;
    if (needBloom) {
      this.fboBloom = this.ensureFbo(this.fboBloom, gw, gh, true);
      this.runGlowPass(
        readFbo.texture,
        0,
        recipe.post.bloomThreshold,
        recipe.post.bloomRadius,
        w,
        h,
        resScale,
        this.fboBloom
      );
    } else if (this.fboBloom) {
      this.fboBloom = this.releaseFbo(this.fboBloom);
    }
    if (needHalation) {
      this.fboHalation = this.ensureFbo(this.fboHalation, gw, gh, true);
      this.runGlowPass(
        readFbo.texture,
        1,
        recipe.post.halationThreshold,
        recipe.post.halationRadius,
        w,
        h,
        resScale,
        this.fboHalation
      );
    } else if (
      this.fboHalation &&
      !activeLayers.some(
        (l) => l.kind === 'film' && !l.film?.colorOnly && (l.film?.halation ?? 0) > 0.005
      )
    ) {
      this.fboHalation = this.releaseFbo(this.fboHalation);
    }
    if (!activeLayers.some((l) => l.kind === 'effect' && l.effectId === 'heavy-blur')) {
      if (this.fboHeavyA) this.fboHeavyA = this.releaseFbo(this.fboHeavyA);
      if (this.fboHeavyB) this.fboHeavyB = this.releaseFbo(this.fboHeavyB);
    }
    if (!needBloom && !needHalation && !this.fboHalation) {
      if (this.fboGlowA) this.fboGlowA = this.releaseFbo(this.fboGlowA);
      if (this.fboGlowB) this.fboGlowB = this.releaseFbo(this.fboGlowB);
    }

    // PASS FINAL-B: Composite to Screen Canvas
    const postProg = this.getProgram('post-composite', POST_COMPOSITE_FRAG);
    gl.useProgram(postProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    this.bindTex(0, readFbo.texture);
    this.bindTex(1, this.fboOriginal?.texture ?? readFbo.texture);
    this.bindTex(2, this.fboBloom?.texture ?? null);
    this.bindTex(3, this.fboHalation?.texture ?? null);

    gl.uniform1i(this.uLoc(postProg, 'u_tex'), 0);
    gl.uniform1i(this.uLoc(postProg, 'u_originalTex'), 1);
    gl.uniform1i(this.uLoc(postProg, 'u_bloomTex'), 2);
    gl.uniform1i(this.uLoc(postProg, 'u_halationTex'), 3);

    gl.uniform2f(this.uLoc(postProg, 'u_res'), w, h);
    gl.uniform2f(this.uLoc(postProg, 'u_fullRes'), fullW, fullH);
    gl.uniform2f(this.uLoc(postProg, 'u_tileOffset'), tileOffset[0], tileOffset[1]);
    gl.uniform2f(this.uLoc(postProg, 'u_tileScale'), tileScale[0], tileScale[1]);
    gl.uniform1f(this.uLoc(postProg, 'u_resScale'), resScale);

    gl.uniform1i(this.uLoc(postProg, 'u_halationEnabled'), recipe.post.halationEnabled ? 1 : 0);
    gl.uniform1f(this.uLoc(postProg, 'u_halationIntensity'), recipe.post.halationIntensity);
    gl.uniform1i(this.uLoc(postProg, 'u_bloomEnabled'), recipe.post.bloomEnabled ? 1 : 0);
    gl.uniform1f(this.uLoc(postProg, 'u_bloomIntensity'), recipe.post.bloomIntensity);
    gl.uniform1i(this.uLoc(postProg, 'u_chromaticEnabled'), recipe.post.chromaticEnabled ? 1 : 0);
    gl.uniform1f(this.uLoc(postProg, 'u_chromaticOffset'), recipe.post.chromaticOffset);
    gl.uniform1i(this.uLoc(postProg, 'u_chromaticRadial'), recipe.post.chromaticRadial ? 1 : 0);
    gl.uniform1i(this.uLoc(postProg, 'u_grainEnabled'), recipe.post.grainEnabled ? 1 : 0);
    gl.uniform1f(this.uLoc(postProg, 'u_grainIntensity'), recipe.post.grainIntensity);
    gl.uniform1f(this.uLoc(postProg, 'u_grainSize'), recipe.post.grainSize);
    gl.uniform1i(this.uLoc(postProg, 'u_grainColor'), recipe.post.grainColor ? 1 : 0);
    gl.uniform1f(this.uLoc(postProg, 'u_grainSeed'), recipe.post.grainSeed);
    gl.uniform1i(this.uLoc(postProg, 'u_scanlinesEnabled'), recipe.post.scanlinesEnabled ? 1 : 0);
    gl.uniform1f(this.uLoc(postProg, 'u_scanlinesOpacity'), recipe.post.scanlinesOpacity);
    gl.uniform1f(this.uLoc(postProg, 'u_scanlinesSpacing'), recipe.post.scanlinesSpacing);
    gl.uniform1f(this.uLoc(postProg, 'u_crtCurve'), recipe.post.crtCurve);
    gl.uniform1i(this.uLoc(postProg, 'u_vignetteEnabled'), recipe.post.vignetteEnabled ? 1 : 0);
    gl.uniform1f(this.uLoc(postProg, 'u_vignetteIntensity'), recipe.post.vignetteIntensity);
    gl.uniform1f(this.uLoc(postProg, 'u_vignetteRadius'), recipe.post.vignetteRadius);
    gl.uniform1f(this.uLoc(postProg, 'u_splitCompare'), splitCompare);
    gl.uniform1i(this.uLoc(postProg, 'u_splitAxis'), options.splitAxis ?? 0);

    this.drawQuad();
  }

  computeHistogram(): HistogramData {
    const bins = 64;
    const r = new Array<number>(bins).fill(0);
    const g = new Array<number>(bins).fill(0);
    const b = new Array<number>(bins).fill(0);
    const luma = new Array<number>(bins).fill(0);
    if (!this.canvas.width || !this.canvas.height) return { r, g, b, luma };

    if (!this.histCanvas) {
      this.histCanvas = document.createElement('canvas');
      this.histCanvas.width = 96;
      this.histCanvas.height = 96;
    }
    const ctx = this.histCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { r, g, b, luma };
    ctx.drawImage(this.canvas, 0, 0, 96, 96);
    const data = ctx.getImageData(0, 0, 96, 96).data;

    for (let i = 0; i < data.length; i += 4) {
      const rv = data[i];
      const gv = data[i + 1];
      const bv = data[i + 2];
      const lv = Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv);
      r[rv >> 2]++;
      g[gv >> 2]++;
      b[bv >> 2]++;
      luma[lv >> 2]++;
    }
    const maxVal = Math.max(1, ...r, ...g, ...b, ...luma);
    return {
      r: r.map((v) => v / maxVal),
      g: g.map((v) => v / maxVal),
      b: b.map((v) => v / maxVal),
      luma: luma.map((v) => v / maxVal),
    };
  }

  /**
   * Samples a 5×5 neighborhood directly from `sourceTex` at normalized output canvas UV
   * (`normX` 0..1 left-to-right, `normY` 0..1 bottom-to-top, matching WebGL `v_uv` / `maskCenter`),
   * mapped through the active crop & rotation back to source texels without disrupting main FBOs.
   * Returns normalized `[r, g, b]` in `0..1`, or `null` if unavailable or outside source bounds.
   */
  sampleSourceRgbAt(normX: number, normY: number): [number, number, number] | null {
    if (!this.sourceTex || this.contextLost || this.sourceWidth <= 0 || this.sourceHeight <= 0) {
      return null;
    }

    const u = Math.min(1, Math.max(0, normX));
    const v = Math.min(1, Math.max(0, normY));
    const crop: CropSettings = this.lastCrop ?? {
      aspect: 'original',
      rotation: 0,
      quarterTurns: 0,
      flipH: false,
      flipV: false,
      panX: 0,
      panY: 0,
    };

    const geom = computeCropGeometry(this.sourceWidth, this.sourceHeight, crop);
    let outW = geom.outWidth;
    let outH = geom.outHeight;
    let cropScaleX = geom.cropScaleX;
    let cropScaleY = geom.cropScaleY;
    let autoZoom = geom.autoZoom;
    let panX = geom.panOffsetX;
    let panY = geom.panOffsetY;

    if (this.lastCropPreviewMode) {
      const turns = ((crop.quarterTurns % 4) + 4) % 4;
      const swapped = turns % 2 === 1;
      outW = swapped ? this.sourceHeight : this.sourceWidth;
      outH = swapped ? this.sourceWidth : this.sourceHeight;
      cropScaleX = outH / Math.max(1, this.sourceHeight);
      cropScaleY = cropScaleX;
      autoZoom = 1.0;
      panX = 0;
      panY = 0;
    }

    const px = ((u - 0.5) * geom.flipX) / Math.max(0.001, autoZoom);
    const py = ((v - 0.5) * geom.flipY) / Math.max(0.001, autoZoom);
    const outAspect = outW / Math.max(1, outH);
    const srcAspect = this.sourceWidth / Math.max(1, this.sourceHeight);
    const mx = px * outAspect + panX;
    const my = py + panY;
    const c = Math.cos(geom.rotationRad);
    const s = Math.sin(geom.rotationRad);
    const rx = mx * c - my * s;
    const ry = mx * s + my * c;
    const rawSrcU = (rx / srcAspect) * cropScaleX + 0.5;
    const rawSrcV = 1.0 - (ry * cropScaleY + 0.5);

    if (this.lastCropPreviewMode && (rawSrcU < 0 || rawSrcU > 1 || rawSrcV < 0 || rawSrcV > 1)) {
      return null;
    }

    const srcU = Math.min(1, Math.max(0, rawSrcU));
    const srcV = Math.min(1, Math.max(0, rawSrcV));
    const cx = Math.round(srcU * Math.max(0, this.sourceWidth - 1));
    const cy = Math.round(srcV * Math.max(0, this.sourceHeight - 1));
    const x0 = Math.max(0, cx - 2);
    const y0 = Math.max(0, cy - 2);
    const x1 = Math.min(this.sourceWidth - 1, cx + 2);
    const y1 = Math.min(this.sourceHeight - 1, cy + 2);
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (bw <= 0 || bh <= 0) return null;

    const gl = this.gl;
    if (!this.sampleFbo) {
      this.sampleFbo = gl.createFramebuffer();
      if (!this.sampleFbo) return null;
    }

    const prevReadFbo = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sampleFbo);
      gl.framebufferTexture2D(
        gl.READ_FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.sourceTex,
        0
      );
      if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        return null;
      }
      const buf = new Uint8Array(bw * bh * 4);
      gl.readPixels(x0, y0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      const count = bw * bh;
      for (let i = 0; i < buf.length; i += 4) {
        rSum += buf[i];
        gSum += buf[i + 1];
        bSum += buf[i + 2];
      }
      const denom = count * 255;
      return [rSum / denom, gSum / denom, bSum / denom];
    } finally {
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevReadFbo);
    }
  }

  dispose(releaseContext = false): void {
    const gl = this.gl;
    this.canvas.removeEventListener('webglcontextlost', this.handleLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleRestored);
    this.clearFbos();
    if (this.sampleFbo) {
      gl.deleteFramebuffer(this.sampleFbo);
      this.sampleFbo = null;
    }
    if (this.curveLutTex) {
      gl.deleteTexture(this.curveLutTex);
      this.curveLutTex = null;
    }
    this.lastCurveKey = null;
    this.lastCrop = null;
    if (this.sourceTex) {
      gl.deleteTexture(this.sourceTex);
      this.sourceTex = null;
    }
    if (this.workerTex) {
      gl.deleteTexture(this.workerTex);
      this.workerTex = null;
    }
    if (this.dummyBlackTex) {
      gl.deleteTexture(this.dummyBlackTex);
      this.dummyBlackTex = null;
    }
    for (const entry of this.lutTextures.values()) {
      gl.deleteTexture(entry.texture);
    }
    this.lutTextures.clear();
    if (this.vao) {
      gl.deleteVertexArray(this.vao);
      this.vao = null;
    }
    for (const p of this.programs.values()) {
      gl.deleteProgram(p);
    }
    this.programs.clear();
    this.uniformCache.clear();
    if (this.histCanvas) {
      this.histCanvas.width = 0;
      this.histCanvas.height = 0;
      this.histCanvas = null;
    }
    if (releaseContext) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
}
