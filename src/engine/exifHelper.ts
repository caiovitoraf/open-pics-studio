import type { ExifMode } from '../types/editor';

const EXIF_SCAN_BYTES = 262_144; // 256 KB header slice

const TIFF_TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
};

function hasExifSignature(bytes: Uint8Array, start: number, end: number): boolean {
  return (
    start + 6 <= end &&
    bytes[start] === 0x45 && // E
    bytes[start + 1] === 0x78 && // x
    bytes[start + 2] === 0x69 && // i
    bytes[start + 3] === 0x66 && // f
    bytes[start + 4] === 0x00 &&
    bytes[start + 5] === 0x00
  );
}

function hasJfifSignature(bytes: Uint8Array, start: number, end: number): boolean {
  return (
    start + 5 <= end &&
    bytes[start] === 0x4a && // J
    bytes[start + 1] === 0x46 && // F
    bytes[start + 2] === 0x49 && // I
    bytes[start + 3] === 0x46 && // F
    bytes[start + 4] === 0x00
  );
}

function zeroRangeGuarded(
  bytes: Uint8Array,
  start: number,
  length: number,
  protectedStart: number,
  protectedEnd: number
): void {
  if (length <= 0) return;
  const from = Math.max(0, start);
  const to = Math.min(bytes.length, start + length);
  for (let i = from; i < to; i++) {
    if (i >= protectedStart && i < protectedEnd) continue;
    bytes[i] = 0;
  }
}

function wipeGpsSubIfd(
  bytes: Uint8Array,
  view: DataView,
  tiffStart: number,
  gpsIfdOffset: number,
  le: boolean,
  ifd0Start: number,
  ifd0ByteEnd: number
): void {
  const gpsStart = tiffStart + gpsIfdOffset;
  if (gpsStart < tiffStart + 8 || gpsStart + 2 > bytes.length) return;
  // Never corrupt IFD0 if a malformed pointer overlaps it
  if (gpsStart >= ifd0Start && gpsStart < ifd0ByteEnd) return;

  const rawCount = view.getUint16(gpsStart, le);
  const maxPossible = Math.floor((bytes.length - (gpsStart + 2)) / 12);
  const gpsCount = Math.min(rawCount, maxPossible, 128);

  for (let i = 0; i < gpsCount; i++) {
    const entryOffset = gpsStart + 2 + i * 12;
    const type = view.getUint16(entryOffset + 2, le);
    const count = view.getUint32(entryOffset + 4, le);
    const unitSize = TIFF_TYPE_SIZES[type] ?? 0;
    const totalBytes = unitSize * count;
    if (totalBytes > 4 && totalBytes <= 65_536) {
      const valueOffset = view.getUint32(entryOffset + 8, le);
      const dataStart = tiffStart + valueOffset;
      if (dataStart >= tiffStart + 8 && dataStart < bytes.length) {
        zeroRangeGuarded(bytes, dataStart, totalBytes, ifd0Start, ifd0ByteEnd);
      }
    }
  }

  const tableBytes = 2 + gpsCount * 12 + (gpsStart + 2 + gpsCount * 12 + 4 <= bytes.length ? 4 : 0);
  zeroRangeGuarded(bytes, gpsStart, tableBytes, ifd0Start, ifd0ByteEnd);
}

function resetOrientationInIfd(
  bytes: Uint8Array,
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  le: boolean
): void {
  const ifdStart = tiffStart + ifdOffset;
  if (ifdStart < tiffStart + 8 || ifdStart + 2 > bytes.length) return;
  const rawCount = view.getUint16(ifdStart, le);
  const maxPossible = Math.floor((bytes.length - (ifdStart + 2)) / 12);
  const entryCount = Math.min(rawCount, maxPossible, 256);

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifdStart + 2 + i * 12;
    const tag = view.getUint16(entryOffset, le);
    if (tag === 0x0112) {
      const type = view.getUint16(entryOffset + 2, le);
      const count = view.getUint32(entryOffset + 4, le);
      if (count === 1 && (type === 3 || type === 4)) {
        // SHORT or LONG, the value sits inline: write 1 in the form the type expects.
        if (type === 3) {
          view.setUint16(entryOffset + 8, 1, le);
          view.setUint16(entryOffset + 10, 0, le);
        } else {
          view.setUint32(entryOffset + 8, 1, le);
        }
      }
      break;
    }
  }
}

function sanitizeCopiedApp1Segment(segCopy: Uint8Array, stripGps: boolean): boolean {
  // segCopy layout: [0xFF, 0xE1, lenHi, lenLo, 'E','x','i','f', 0, 0, ...TIFF]
  const tiffStart = 10;
  if (segCopy.length < tiffStart + 8) return false;
  if (!hasExifSignature(segCopy, 4, segCopy.length)) return false;

  const b0 = segCopy[tiffStart];
  const b1 = segCopy[tiffStart + 1];
  let le: boolean;
  if (b0 === 0x49 && b1 === 0x49) {
    le = true;
  } else if (b0 === 0x4d && b1 === 0x4d) {
    le = false;
  } else {
    return false;
  }

  const view = new DataView(segCopy.buffer, segCopy.byteOffset, segCopy.byteLength);
  if (view.getUint16(tiffStart + 2, le) !== 0x002a) return false;

  const ifd0Offset = view.getUint32(tiffStart + 4, le);
  const ifd0Start = tiffStart + ifd0Offset;
  if (ifd0Start < tiffStart + 8 || ifd0Start + 2 > segCopy.length) return false;

  const rawCount = view.getUint16(ifd0Start, le);
  const maxPossible = Math.floor((segCopy.length - (ifd0Start + 2)) / 12);
  const entryCount = Math.min(rawCount, maxPossible, 512);
  if (entryCount === 0) return true;

  const hasNextIfdField = ifd0Start + 2 + entryCount * 12 + 4 <= segCopy.length;
  const ifd0ByteEnd = ifd0Start + 2 + entryCount * 12 + (hasNextIfdField ? 4 : 0);
  const nextIfdOffset = hasNextIfdField
    ? view.getUint32(ifd0Start + 2 + entryCount * 12, le)
    : 0;

  let gpsEntryIndex = -1;
  let gpsIfdOffset = 0;
  let hasGpsPointer = false;

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifd0Start + 2 + i * 12;
    const tag = view.getUint16(entryOffset, le);

    // Orientation tag (0x0112): pixels decoded via ImageBitmap/Canvas are already upright
    if (tag === 0x0112) {
      const type = view.getUint16(entryOffset + 2, le);
      const count = view.getUint32(entryOffset + 4, le);
      if (count === 1 && (type === 3 || type === 4)) {
        // SHORT or LONG, the value sits inline: write 1 in the form the type expects.
        if (type === 3) {
          view.setUint16(entryOffset + 8, 1, le);
          view.setUint16(entryOffset + 10, 0, le);
        } else {
          view.setUint32(entryOffset + 8, 1, le);
        }
      }
    } else if (stripGps && tag === 0x8825) {
      gpsEntryIndex = i;
      const type = view.getUint16(entryOffset + 2, le);
      const count = view.getUint32(entryOffset + 4, le);
      if (count === 1 && (type === 4 || type === 3)) {
        gpsIfdOffset =
          type === 4
            ? view.getUint32(entryOffset + 8, le)
            : view.getUint16(entryOffset + 8, le);
        hasGpsPointer = true;
      }
    }
  }

  if (stripGps && gpsEntryIndex >= 0) {
    if (hasGpsPointer) {
      wipeGpsSubIfd(segCopy, view, tiffStart, gpsIfdOffset, le, ifd0Start, ifd0ByteEnd);
    }

    // Compact IFD0 by removing the 0x8825 entry and sliding following entries + nextIfdOffset up 12 bytes
    const newCount = entryCount - 1;
    view.setUint16(ifd0Start, newCount, le);

    const removedOffset = ifd0Start + 2 + gpsEntryIndex * 12;
    const afterRemovedOffset = removedOffset + 12;
    const tailBytesEnd = ifd0Start + 2 + entryCount * 12 + (hasNextIfdField ? 4 : 0);
    if (afterRemovedOffset < tailBytesEnd) {
      segCopy.copyWithin(removedOffset, afterRemovedOffset, tailBytesEnd);
    }

    const clearedStart = tailBytesEnd - 12;
    segCopy.fill(0, clearedStart, tailBytesEnd);
  }

  // Also normalize IFD1 (thumbnail) orientation if present
  if (nextIfdOffset > 0) {
    resetOrientationInIfd(segCopy, view, tiffStart, nextIfdOffset, le);
  }

  return true;
}

/**
 * Extracts and sanitizes the JPEG APP1 EXIF segment from the first ~256 KB of `sourceFile`.
 * - Resets Orientation (0x0112) to 1 because exported pixels are already upright.
 * - When `mode === 'strip-gps'`, removes GPS Info IFD Pointer (0x8825) and zeroes GPS sub-IFD bytes.
 * - Returns `null` for non-JPEG files, `'strip-all'`, missing EXIF, or malformed headers.
 */
export async function extractSanitizedExifSegment(
  sourceFile: Blob,
  mode: ExifMode
): Promise<Uint8Array | null> {
  if (mode === 'strip-all') return null;

  try {
    const slice = sourceFile.slice(0, EXIF_SCAN_BYTES);
    const buf = await slice.arrayBuffer();
    if (buf.byteLength < 16) return null;

    const bytes = new Uint8Array(buf);
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

    const view = new DataView(buf);
    let offset = 2;

    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      while (offset < bytes.length && bytes[offset] === 0xff) offset++;
      if (offset >= bytes.length) break;

      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;

      if (offset + 2 > bytes.length) break;
      const segLen = view.getUint16(offset, false);
      if (segLen < 2) break;

      const payloadStart = offset + 2;
      const segEnd = offset + segLen;
      if (segEnd > bytes.length) break;

      if (marker === 0xe1 && hasExifSignature(bytes, payloadStart, segEnd)) {
        const segCopy = new Uint8Array(2 + segLen);
        segCopy[0] = 0xff;
        segCopy[1] = 0xe1;
        segCopy.set(bytes.subarray(offset, segEnd), 2);

        const ok = sanitizeCopiedApp1Segment(segCopy, mode === 'strip-gps');
        return ok ? segCopy : null;
      }

      offset = segEnd;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Injects a sanitized APP1 EXIF segment immediately after the JPEG SOI marker (0xFF 0xD8),
 * replacing any empty canvas-generated JFIF APP0 header cleanly.
 */
export async function injectExifIntoJpegBlob(
  exportedBlob: Blob,
  sanitizedApp1Segment: Uint8Array | null
): Promise<Blob> {
  if (
    !sanitizedApp1Segment ||
    sanitizedApp1Segment.length < 18 ||
    sanitizedApp1Segment[0] !== 0xff ||
    sanitizedApp1Segment[1] !== 0xe1
  ) {
    return exportedBlob;
  }

  try {
    const buf = await exportedBlob.arrayBuffer();
    if (buf.byteLength < 4) return exportedBlob;
    const bytes = new Uint8Array(buf);
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return exportedBlob;

    let bodyStart = 2;

    // Strip canvas.toBlob's default APP0 JFIF segment so APP1 EXIF sits immediately after SOI
    if (
      bodyStart + 4 <= bytes.length &&
      bytes[bodyStart] === 0xff &&
      bytes[bodyStart + 1] === 0xe0
    ) {
      const jfifLen = (bytes[bodyStart + 2] << 8) | bytes[bodyStart + 3];
      const jfifEnd = bodyStart + 2 + jfifLen;
      if (
        jfifLen >= 2 &&
        jfifEnd <= bytes.length &&
        hasJfifSignature(bytes, bodyStart + 4, jfifEnd)
      ) {
        bodyStart = jfifEnd;
      }
    }

    const tail = bytes.subarray(bodyStart);
    const out = new Uint8Array(2 + sanitizedApp1Segment.length + tail.length);
    out[0] = 0xff;
    out[1] = 0xd8;
    out.set(sanitizedApp1Segment, 2);
    out.set(tail, 2 + sanitizedApp1Segment.length);

    return new Blob([out], { type: 'image/jpeg' });
  } catch {
    return exportedBlob;
  }
}
