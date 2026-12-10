import { describe, expect, it } from 'vitest';
import { fullYear, paramsToIsoDate, photoDateToParams, readExifDate, readPhotoDate } from '../photoDate';

/** Minimal JPEG: SOI + APP1 Exif (IFD0 → Exif sub-IFD with DateTimeOriginal) + EOI. */
function jpegWithDate(date: string, le = true): Uint8Array {
  const ascii = new TextEncoder().encode(date + '\0'); // 20 bytes
  const tiff = new Uint8Array(8 + 18 + 18 + ascii.length);
  const v = new DataView(tiff.buffer);
  tiff.set(le ? [0x49, 0x49] : [0x4d, 0x4d], 0);
  v.setUint16(2, 42, le);
  v.setUint32(4, 8, le);
  // IFD0: one entry → Exif IFD at 26
  v.setUint16(8, 1, le);
  v.setUint16(10, 0x8769, le);
  v.setUint16(12, 4, le);
  v.setUint32(14, 1, le);
  v.setUint32(18, 26, le);
  v.setUint32(22, 0, le);
  // Exif IFD: DateTimeOriginal, ASCII, value at 44
  v.setUint16(26, 1, le);
  v.setUint16(28, 0x9003, le);
  v.setUint16(30, 2, le);
  v.setUint32(32, ascii.length, le);
  v.setUint32(36, 44, le);
  v.setUint32(40, 0, le);
  tiff.set(ascii, 44);
  const payload = new Uint8Array(6 + tiff.length);
  payload.set([0x45, 0x78, 0x69, 0x66, 0, 0]);
  payload.set(tiff, 6);
  const out = new Uint8Array(2 + 4 + payload.length + 2);
  out.set([0xff, 0xd8, 0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
  out.set(payload, 6);
  out.set([0xff, 0xd9], out.length - 2);
  return out;
}

describe('photoDate', () => {
  it('reads DateTimeOriginal (little and big endian)', () => {
    expect(readExifDate(jpegWithDate('2026:11:27 18:42:03'))).toEqual({ year: 2026, month: 11, day: 27 });
    expect(readExifDate(jpegWithDate('2019:02:03 08:00:00', false))).toEqual({ year: 2019, month: 2, day: 3 });
  });

  it('ignores blank dates and non-JPEG data', () => {
    expect(readExifDate(jpegWithDate('0000:00:00 00:00:00'))).toBeNull();
    expect(readExifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });

  it('falls back to the file date when there is no EXIF', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'x.png', { lastModified: new Date(2024, 4, 9, 12).getTime() });
    expect(await readPhotoDate(file)).toEqual({ year: 2024, month: 5, day: 9 });
  });

  it('maps to the two-digit params and back', () => {
    expect(photoDateToParams({ year: 2026, month: 12, day: 10 })).toEqual({ year: 26, month: 12, day: 10 });
    expect(fullYear(98)).toBe(1998);
    expect(fullYear(26)).toBe(2026);
    expect(paramsToIsoDate(26, 2, 31)).toBe('2026-02-28');
  });
});
