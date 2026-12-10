/**
 * The day a photo was taken, for the date stamp effect ("Data 90").
 * Reads EXIF DateTimeOriginal (then DateTimeDigitized, then DateTime) from a JPEG header;
 * falls back to the file's own date when the photo has no EXIF (screenshots, edited copies).
 */

export interface PhotoDate {
  year: number; // full year, e.g. 2026
  month: number; // 1–12
  day: number; // 1–31
}

const SCAN_BYTES = 262_144;

const TAG_EXIF_IFD = 0x8769;
const TAG_DATETIME = 0x0132;
const TAG_DATETIME_ORIGINAL = 0x9003;
const TAG_DATETIME_DIGITIZED = 0x9004;

/** "YYYY:MM:DD HH:MM:SS" → date, or null when blank/invalid ("0000:00:00 …" is common). */
export function parseExifDateString(s: string): PhotoDate | null {
  const m = /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})/.exec(s.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function readAscii(bytes: Uint8Array, start: number, count: number): string {
  let s = '';
  for (let i = 0; i < count && start + i < bytes.length; i++) {
    const c = bytes[start + i];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

/** Reads the date tags of one IFD; returns the EXIF sub-IFD offset too. */
function readIfd(
  bytes: Uint8Array,
  view: DataView,
  tiff: number,
  offset: number,
  le: boolean
): { dates: Map<number, string>; exifIfd: number | null } {
  const dates = new Map<number, string>();
  let exifIfd: number | null = null;
  const start = tiff + offset;
  if (start + 2 > bytes.length) return { dates, exifIfd };
  const count = Math.min(view.getUint16(start, le), 256);
  for (let i = 0; i < count; i++) {
    const e = start + 2 + i * 12;
    if (e + 12 > bytes.length) break;
    const tag = view.getUint16(e, le);
    const type = view.getUint16(e + 2, le);
    const n = view.getUint32(e + 4, le);
    if (tag === TAG_EXIF_IFD) {
      exifIfd = view.getUint32(e + 8, le);
    } else if ((tag === TAG_DATETIME || tag === TAG_DATETIME_ORIGINAL || tag === TAG_DATETIME_DIGITIZED) && type === 2) {
      const at = n <= 4 ? e + 8 : tiff + view.getUint32(e + 8, le);
      dates.set(tag, readAscii(bytes, at, n));
    }
  }
  return { dates, exifIfd };
}

/** Date from the EXIF block of a JPEG, or null. Exported for tests. */
export function readExifDate(bytes: Uint8Array): PhotoDate | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 2;
  while (p + 4 <= bytes.length) {
    if (bytes[p] !== 0xff) return null;
    const marker = bytes[p + 1];
    if (marker === 0xd9 || marker === 0xda) return null; // end of image / start of scan: no EXIF
    const len = view.getUint16(p + 2);
    const payload = p + 4;
    const end = Math.min(bytes.length, p + 2 + len);
    if (
      marker === 0xe1 &&
      payload + 14 <= end &&
      readAscii(bytes, payload, 4) === 'Exif' &&
      bytes[payload + 4] === 0 &&
      bytes[payload + 5] === 0
    ) {
      const tiff = payload + 6;
      const le = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
      const be = bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d;
      if (!le && !be) return null;
      const ifd0 = readIfd(bytes, view, tiff, view.getUint32(tiff + 4, le), le);
      const sub = ifd0.exifIfd != null ? readIfd(bytes, view, tiff, ifd0.exifIfd, le).dates : new Map<number, string>();
      for (const s of [sub.get(TAG_DATETIME_ORIGINAL), sub.get(TAG_DATETIME_DIGITIZED), ifd0.dates.get(TAG_DATETIME)]) {
        const d = s ? parseExifDateString(s) : null;
        if (d) return d;
      }
      return null;
    }
    p += 2 + len;
  }
  return null;
}

function fromTimestamp(ms: number): PhotoDate | null {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

/** Never throws: EXIF date → file date → null. */
export async function readPhotoDate(blob: Blob): Promise<PhotoDate | null> {
  try {
    const head = new Uint8Array(await blob.slice(0, SCAN_BYTES).arrayBuffer());
    const exif = readExifDate(head);
    if (exif) return exif;
  } catch {
    // unreadable header: use the file date
  }
  const lastModified = (blob as Partial<File>).lastModified;
  return typeof lastModified === 'number' ? fromTimestamp(lastModified) : null;
}

export function todayPhotoDate(): PhotoDate {
  return fromTimestamp(Date.now())!;
}

// ─── Mapping to the effect's params (year is stored as two digits, 00–99) ───

export function photoDateToParams(d: PhotoDate): { year: number; month: number; day: number } {
  return { year: ((d.year % 100) + 100) % 100, month: d.month, day: d.day };
}

/** Two-digit year → full year (70–99 → 19xx, 00–69 → 20xx), like the cameras that printed it. */
export function fullYear(twoDigit: number): number {
  const y = Math.round(twoDigit);
  return y >= 70 ? 1900 + y : 2000 + y;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Params → "YYYY-MM-DD" for <input type="date">. */
export function paramsToIsoDate(year: number, month: number, day: number): string {
  const y = fullYear(year);
  const m = Math.min(12, Math.max(1, Math.round(month)));
  const d = Math.min(daysInMonth(y, m), Math.max(1, Math.round(day)));
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function isoDateToPhotoDate(iso: string): PhotoDate | null {
  return parseExifDateString(iso);
}
