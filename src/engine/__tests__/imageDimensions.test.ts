import { describe, expect, it } from 'vitest';
import { readImageDimensions } from '../ImageLoader';
import { extractSanitizedExifSegment } from '../exifHelper';

function seg(marker: number, payload: number[]): number[] {
  const len = payload.length + 2;
  return [0xff, marker, len >> 8, len & 0xff, ...payload];
}

/** Little-endian EXIF APP1 payload with a single IFD0 Orientation entry. */
function exifPayload(orientation: number, type: 3 | 4 = 3): number[] {
  const value =
    type === 3 ? [orientation, 0, 0, 0] : [orientation & 0xff, (orientation >> 8) & 0xff, 0, 0];
  return [
    0x45, 0x78, 0x69, 0x66, 0, 0, // "Exif\0\0"
    0x49, 0x49, 0x2a, 0x00, 0x08, 0, 0, 0, // TIFF header, IFD0 at 8
    0x01, 0x00, // 1 entry
    0x12, 0x01, type, 0x00, 0x01, 0, 0, 0, ...value, // Orientation
    0, 0, 0, 0, // next IFD
  ];
}

const xmpPayload = [...new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')];

function jpeg(segments: number[][], width = 4000, height = 3000): Blob {
  const sof = seg(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);
  const bytes = [0xff, 0xd8, ...segments.flat(), ...sof, 0xff, 0xda, 0, 2, 0xff, 0xd9];
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

describe('readImageDimensions (JPEG)', () => {
  it('turns the size for orientation 6', async () => {
    expect(await readImageDimensions(jpeg([seg(0xe1, exifPayload(6))]))).toEqual({ width: 3000, height: 4000 });
  });

  it('keeps the EXIF orientation when an XMP APP1 follows it (phone photos)', async () => {
    const file = jpeg([seg(0xe1, exifPayload(6)), seg(0xe1, xmpPayload)]);
    expect(await readImageDimensions(file)).toEqual({ width: 3000, height: 4000 });
  });

  it('reads an orientation stored as LONG', async () => {
    expect(await readImageDimensions(jpeg([seg(0xe1, exifPayload(8, 4))]))).toEqual({ width: 3000, height: 4000 });
  });

  it('leaves an upright photo as is', async () => {
    const file = jpeg([seg(0xe1, exifPayload(1)), seg(0xe1, xmpPayload)]);
    expect(await readImageDimensions(file)).toEqual({ width: 4000, height: 3000 });
  });
});

describe('extractSanitizedExifSegment', () => {
  // The export writes upright pixels, so the copied EXIF must say "no turn" or viewers turn it again.
  const orientationOf = (seg: Uint8Array) => {
    const view = new DataView(seg.buffer, seg.byteOffset);
    const tiff = 4 + 6; // FF E1 len len + "Exif\0\0"
    const entry = tiff + 8 + 2;
    const type = view.getUint16(entry + 2, true);
    return type === 3 ? view.getUint16(entry + 8, true) : view.getUint32(entry + 8, true);
  };

  it.each([3, 4] as const)('resets the orientation to 1 (type %i)', async (type) => {
    const out = await extractSanitizedExifSegment(jpeg([seg(0xe1, exifPayload(6, type))]), 'keep-all');
    expect(out).not.toBeNull();
    expect(orientationOf(out!)).toBe(1);
  });
});
