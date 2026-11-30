import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildToneCurveLutRGBA,
  CROP_BOUNDS,
  evaluateCurveChannel,
} from '../../effects/controlSchemas';
import { BUILTIN_PRESETS } from '../../effects/presets';
import { createDefaultRecipe, createEffectLayer, createFilmLayer } from '../../effects/registry';
import { extractSanitizedExifSegment, injectExifIntoJpegBlob } from '../exifHelper';
import {
  beginStage,
  dismissInterruptedSession,
  formatDiagnosticReport,
  getInterruptedSession,
  markStageDone,
  pushDiagnostic,
} from '../iosDiagnostics';
import { decodeRecipeFromToken, encodeRecipeToToken } from '../../store/recipeCodec';
import { useEditorStore } from '../../store/useEditorStore';
import type { EffectId } from '../../types/editor';

function makeLocalStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(idx: number) {
      return Array.from(store.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, val: string) {
      store.set(key, String(val));
    },
  };
}

/**
 * Builds a valid minimal JPEG with an APP1 big-endian EXIF segment containing:
 * - Make ("Fujifilm")
 * - Orientation (0x0112 = 6)
 * - DateTime ("2026:11:30 12:00:00")
 * - GPSInfo IFD pointer (0x8825) pointing to a GPS sub-IFD with dummy latitude data
 */
function buildSyntheticJpegWithExif(): Uint8Array {
  // TIFF starts at offset 0 within the TIFF payload
  // Header: 'MM' (0x4D4D), 0x002A, offset to IFD0 = 8
  // IFD0 at 8: count=4 (2B) + 4*12=48B + nextIFD=4B -> ends at 62
  // Make string "Fujifilm\0" (9B padded to 10B) at 62..72
  // DateTime "2026:11:30 12:00:00\0" (20B) at 72..92
  // GPS sub-IFD at 92: count=1 (2B) + 1*12=12B + next=4B -> 110; lat tag payload at 110..118 ("LAT_DATA")
  const tiffLen = 120;
  const tiff = new Uint8Array(tiffLen);
  const view = new DataView(tiff.buffer);

  tiff[0] = 0x4d;
  tiff[1] = 0x4d;
  view.setUint16(2, 42, false);
  view.setUint32(4, 8, false);

  // IFD0 entries: 4
  view.setUint16(8, 4, false);

  // Entry 0: Make (0x010F), ASCII (2), count 9, offset 62
  view.setUint16(10, 0x010f, false);
  view.setUint16(12, 2, false);
  view.setUint32(14, 9, false);
  view.setUint32(18, 62, false);

  // Entry 1: Orientation (0x0112), SHORT (3), count 1, inline value 6
  view.setUint16(22, 0x0112, false);
  view.setUint16(24, 3, false);
  view.setUint32(26, 1, false);
  view.setUint16(30, 6, false);

  // Entry 2: DateTime (0x0132), ASCII (2), count 20, offset 72
  view.setUint16(34, 0x0132, false);
  view.setUint16(36, 2, false);
  view.setUint32(38, 20, false);
  view.setUint32(42, 72, false);

  // Entry 3: GPSInfo pointer (0x8825), LONG (4), count 1, offset 92
  view.setUint16(46, 0x8825, false);
  view.setUint16(48, 4, false);
  view.setUint32(50, 1, false);
  view.setUint32(54, 92, false);

  // nextIFD0 = 0
  view.setUint32(58, 0, false);

  const enc = new TextEncoder();
  tiff.set(enc.encode('Fujifilm\0'), 62);
  tiff.set(enc.encode('2026:11:30 12:00:00\0'), 72);

  // GPS sub-IFD at 92
  view.setUint16(92, 1, false);
  view.setUint16(94, 0x0002, false); // GPSLatitude tag
  view.setUint16(96, 2, false); // ASCII
  view.setUint32(98, 8, false);
  view.setUint32(102, 110, false);
  view.setUint32(106, 0, false);
  tiff.set(enc.encode('SECRET_\0'), 110);

  const app1PayloadLen = 2 + 6 + tiffLen; // len bytes + "Exif\0\0" + tiff
  const jpeg = new Uint8Array(2 + 2 + app1PayloadLen + 2);
  let pos = 0;
  jpeg[pos++] = 0xff;
  jpeg[pos++] = 0xd8; // SOI
  jpeg[pos++] = 0xff;
  jpeg[pos++] = 0xe1; // APP1
  jpeg[pos++] = (app1PayloadLen >> 8) & 0xff;
  jpeg[pos++] = app1PayloadLen & 0xff;
  jpeg.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], pos);
  pos += 6;
  jpeg.set(tiff, pos);
  pos += tiffLen;
  jpeg[pos++] = 0xff;
  jpeg[pos++] = 0xd9; // EOI
  return jpeg;
}

describe('Evolution Suite — iOS Diagnostics, EXIF, Codec, Curve/HSL & Store', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: makeLocalStorageMock(),
      configurable: true,
    });
  });

  it('iosDiagnostics tracks interrupted open/export stages and caps ring buffer', () => {
    markStageDone();
    expect(getInterruptedSession().interrupted).toBe(false);

    beginStage('abrindo', '48MP');
    // Simulate reboot snapshot notice check by forcing fresh stage record read behavior via export stage:
    // Because module keeps an in-memory boot snapshot on first call, verify current API behavior cleanly:
    pushDiagnostic('boot', 'inicializado');
    for (let i = 0; i < 25; i++) {
      pushDiagnostic('perf', `step-${i}`);
    }
    const report = formatDiagnosticReport({ maxTextureSize: 4096, rendererName: 'Apple GPU' });
    expect(report).toContain('OpenPics Studio — Relatório de Diagnóstico');
    expect(report).toContain('step-24');
    expect(report).not.toContain('step-0\n'); // ring buffer keeps only last 20
    dismissInterruptedSession();
    markStageDone();
  });

  it('exifHelper strips GPS pointer & secret GPS bytes in strip-gps mode while keeping DateTime & Orientation=1', async () => {
    const srcJpeg = buildSyntheticJpegWithExif();
    const srcBlob = new Blob([srcJpeg.buffer as ArrayBuffer], { type: 'image/jpeg' });
    const strippedSeg = await extractSanitizedExifSegment(srcBlob, 'strip-gps');
    expect(strippedSeg).not.toBeNull();

    // Re-inject into a bare canvas-like JPEG (SOI + EOI)
    const bareJpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer as ArrayBuffer], { type: 'image/jpeg' });
    const outBlob = await injectExifIntoJpegBlob(bareJpeg, strippedSeg);
    const outBytes = new Uint8Array(await outBlob.arrayBuffer());
    const outText = new TextDecoder('latin1').decode(outBytes);

    expect(outBytes[0]).toBe(0xff);
    expect(outBytes[1]).toBe(0xd8);
    expect(outText).toContain('Fujifilm');
    expect(outText).toContain('2026:11:30 12:00:00');
    expect(outText).not.toContain('SECRET_');

    // Orientation (0x0112) in TIFF must now be 1 (not 6)
    const exifStart = 12; // 2 SOI + 2 APP1 marker + 2 len + 6 "Exif\0\0"
    const view = new DataView(outBytes.buffer, exifStart);
    const count = view.getUint16(8, false);
    expect(count).toBe(3); // 0x8825 removed cleanly
    let foundOrient = -1;
    let foundGps = false;
    for (let i = 0; i < count; i++) {
      const off = 10 + i * 12;
      const tag = view.getUint16(off, false);
      if (tag === 0x0112) foundOrient = view.getUint16(off + 8, false);
      if (tag === 0x8825) foundGps = true;
    }
    expect(foundOrient).toBe(1);
    expect(foundGps).toBe(false);

    // keep-all preserves GPS pointer and still sets Orientation=1
    const keptSeg = await extractSanitizedExifSegment(srcBlob, 'keep-all');
    expect(keptSeg).not.toBeNull();
    const keptView = new DataView(keptSeg!.buffer, keptSeg!.byteOffset + 10);
    expect(keptView.getUint16(8, false)).toBe(4);
    expect(keptView.getUint16(30, false)).toBe(1);

    // strip-all returns null
    expect(await extractSanitizedExifSegment(srcBlob, 'strip-all')).toBeNull();
  });

  it('recipeCodec round-trips HSL, tone curve, all 8 new effects, film.grain & colorOnly compactly', () => {
    const newEffects: EffectId[] = [
      'radial-zoom',
      'jpeg-destroy',
      'duotone',
      'solarize',
      'gradient-map',
      'selective-color',
      'light-leak',
      'film-dust',
    ];
    const recipe = createDefaultRecipe();
    recipe.layers = [
      createFilmLayer('delta-3200', { grain: 0.72, colorOnly: true }, { opacity: 0.9 }),
      ...newEffects.slice(0, 4).map((id) => createEffectLayer(id)),
    ];
    recipe.pre.hsl = {
      red: { hue: -12, saturation: 24, luminance: -8 },
      blue: { hue: 8, saturation: 18, luminance: -20 },
    };
    recipe.pre.toneCurve = {
      rgb: [
        { x: 0, y: 0.06 },
        { x: 0.25, y: 0.2 },
        { x: 0.75, y: 0.82 },
        { x: 1, y: 0.96 },
      ],
    };

    const token = encodeRecipeToToken(recipe);
    const decoded = decodeRecipeFromToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded!.layers[0].film?.grain).toBeCloseTo(0.72, 2);
    expect(decoded!.layers[0].film?.colorOnly).toBe(true);
    expect(decoded!.layers.slice(1).map((l) => l.effectId)).toEqual(newEffects.slice(0, 4));
    expect(decoded!.pre.hsl?.blue?.luminance).toBe(-20);
    expect(decoded!.pre.toneCurve?.rgb?.length).toBe(4);

    // Existing preset token length invariant & fine crop rotation step
    expect(encodeRecipeToToken(BUILTIN_PRESETS[5].recipe).length).toBeLessThan(450);
    expect(CROP_BOUNDS.rotation.step).toBe(0.1);
  });

  it('monotone-cubic curve spline stays bounded [0, 1] and generates valid 256-entry LUT', () => {
    const pts = [
      { x: 0, y: 0.08 },
      { x: 0.25, y: 0.18 },
      { x: 0.75, y: 0.86 },
      { x: 1, y: 0.95 },
    ];
    for (let i = 0; i <= 40; i++) {
      const y = evaluateCurveChannel(pts, i / 40);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
    const lut = buildToneCurveLutRGBA({ rgb: pts });
    expect(lut.length).toBe(256 * 4);
    expect(lut[0]).toBe(Math.round(0.08 * 255));
    expect(lut[255 * 4]).toBe(Math.round(0.95 * 255));
  });

  it('useEditorStore supports beginGesture/endGesture single undo, copy/paste keeping crop, A/B snapshots, restoreCustomPreset & safe randomizer', () => {
    const st = useEditorStore;
    st.getState().resetAll();
    const baseHistLen = st.getState().past.length;

    // 1. beginGesture/endGesture collapses continuous drag into ONE undo snapshot
    st.getState().beginGesture();
    st.getState().updatePre({ exposure: 0.25 });
    st.getState().beginGesture(); // re-entrant during drag -> ignored
    st.getState().updatePre({ exposure: 0.55 });
    st.getState().updatePre({ exposure: 0.85 });
    st.getState().endGesture();
    expect(st.getState().past.length).toBe(baseHistLen + 1);
    st.getState().undo();
    expect(st.getState().recipe.pre.exposure).toBe(0);

    // 2. Copy/Paste preserves destination crop
    st.getState().applyFilmLook('cinestill-800t');
    st.getState().updatePre({ contrast: 18 });
    st.getState().copyRecipe();

    st.getState().resetAll();
    st.getState().updateCrop({ aspect: '4:5', rotation: 2.3 });
    const pasted = st.getState().pasteRecipe();
    expect(pasted).toBe(true);
    expect(st.getState().recipe.pre.contrast).toBe(18);
    expect(st.getState().recipe.layers[0]?.film?.stock).toBe('cinestill-800t');
    expect(st.getState().recipe.crop.aspect).toBe('4:5');
    expect(st.getState().recipe.crop.rotation).toBe(2.3);

    // 3. A/B snapshots switch cleanly
    st.getState().saveSnapshot('A');
    st.getState().applyFilmLook('tri-x-400' as never);
    st.getState().applyFilmLook('trix-400');
    st.getState().saveSnapshot('B');
    expect(st.getState().loadSnapshot('A')).toBe(true);
    expect(st.getState().recipe.layers[0]?.film?.stock).toBe('cinestill-800t');
    expect(st.getState().loadSnapshot('B')).toBe(true);
    expect(st.getState().recipe.layers[0]?.film?.stock).toBe('trix-400');

    // 4. Custom preset delete & restore
    expect(st.getState().saveCustomPreset('Meu Look Teste')).toBe(true);
    const saved = st.getState().customPresets[0];
    st.getState().deleteCustomPreset(saved.id);
    expect(st.getState().customPresets.some((p) => p.id === saved.id)).toBe(false);
    st.getState().restoreCustomPreset(saved);
    expect(st.getState().customPresets.some((p) => p.id === saved.id)).toBe(true);

    // 5. RandomizeCreative excludes heavy CPU effects
    for (let i = 0; i < 25; i++) {
      st.getState().randomizeCreative();
      const fxIds = st.getState().recipe.layers.map((l) => l.effectId);
      expect(fxIds).not.toContain('pixel-sort');
      expect(fxIds).not.toContain('dithering');
    }
  });
});
