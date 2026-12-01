import type { AspectRatioPreset, CropSettings } from '../types/editor';

export interface CropGeometry {
  outWidth: number;
  outHeight: number;
  cropScaleX: number;
  cropScaleY: number;
  rotationRad: number;
  autoZoom: number;
  flipX: number;
  flipY: number;
  /** UV translation inside available crop slack (in output-normalized space before rotation) */
  panOffsetX: number;
  panOffsetY: number;
}

const ASPECT_MAP: Record<Exclude<AspectRatioPreset, 'original'>, number> = {
  '1:1': 1,
  '4:5': 4 / 5,
  '5:4': 5 / 4,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
  '2:3': 2 / 3,
  '3:2': 3 / 2,
  '1:2.39': 1 / 2.39,
  '2.39:1': 2.39,
};

/**
 * Computes exact output pixel dimensions and UV scale/pan factors for non-destructive
 * Crop, 90°/270° Rotation, Straighten (exact corner-safe autoZoom), Pan, and Flip.
 */
export function computeCropGeometry(
  srcWidth: number,
  srcHeight: number,
  crop: CropSettings
): CropGeometry {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const turns = ((crop.quarterTurns % 4) + 4) % 4;
  const swapped = turns % 2 === 1;
  const rotW = swapped ? safeSrcH : safeSrcW;
  const rotH = swapped ? safeSrcW : safeSrcH;
  const rotAspect = rotW / rotH;

  let outWidth = rotW;
  let outHeight = rotH;
  if (crop.aspect !== 'original') {
    const targetAspect = ASPECT_MAP[crop.aspect];
    if (rotAspect > targetAspect) {
      outHeight = rotH;
      outWidth = Math.max(1, Math.round(rotH * targetAspect));
    } else {
      outWidth = rotW;
      outHeight = Math.max(1, Math.round(rotW / targetAspect));
    }
  }

  const totalDeg = turns * 90 + crop.rotation;
  const rotationRad = (totalDeg * Math.PI) / 180;

  // In PREPROCESS_FRAG:
  // metric = (p.x * outAspect, p.y) is in units of outHeight (height = 1.0, width = outAspect).
  // Rotating metric preserves its length scale (1 unit = outHeight pixels).
  // Dividing rot.x by srcAspect converts X to units of srcWidth while rot.y stays in units of srcHeight,
  // so multiplying both by (outHeight / srcHeight) ALWAYS maps exact source pixels for 0/90/180/270°!
  const fitScale = outHeight / safeSrcH;

  // Exact corner-safe zoom so straightening never reveals black corners AND never over-zooms cropped aspects
  const theta = Math.abs((crop.rotation * Math.PI) / 180);
  let autoZoom = 1.0;
  if (theta > 0.0001) {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const reqW = outWidth * cosT + outHeight * sinT;
    const reqH = outWidth * sinT + outHeight * cosT;
    autoZoom = Math.max(1.0, reqW / rotW, reqH / rotH);
  }

  // Exact rotated bounding-box pan slack in post-straighten (rotW, rotH) coordinates,
  // then pre-rotated by -straightenRad so PREPROCESS_FRAG's R(turns*90 + straightenRad)
  // produces pure axis-aligned slack inside [0, 1] with zero corner clamping/streaking.
  const signedStraightenRad = (crop.rotation * Math.PI) / 180;
  const cosAbs = Math.cos(theta);
  const sinAbs = Math.sin(theta);
  const effectiveRotW = (outWidth * cosAbs + outHeight * sinAbs) / autoZoom;
  const effectiveRotH = (outWidth * sinAbs + outHeight * cosAbs) / autoZoom;
  const slackX = Math.max(0, (rotW - effectiveRotW) / (2 * outHeight));
  const slackY = Math.max(0, (rotH - effectiveRotH) / (2 * outHeight));
  const dx = Math.max(-1, Math.min(1, crop.panX ?? 0)) * slackX;
  const dy = Math.max(-1, Math.min(1, crop.panY ?? 0)) * slackY;
  const cS = Math.cos(signedStraightenRad);
  const sS = Math.sin(signedStraightenRad);
  const panOffsetX = dx * cS + dy * sS;
  const panOffsetY = -dx * sS + dy * cS;

  return {
    outWidth,
    outHeight,
    cropScaleX: fitScale,
    cropScaleY: fitScale,
    rotationRad,
    autoZoom,
    flipX: crop.flipH ? -1 : 1,
    flipY: crop.flipV ? -1 : 1,
    panOffsetX,
    panOffsetY,
  };
}

/**
 * Reference resolution scale normalized to 1000px longest edge.
 */
export function computeResolutionScale(width: number, height: number): number {
  return Math.max(0.12, Math.max(width, height) / 1000);
}

/**
 * Proportionally clamps (width, height) so longest edge never exceeds maxEdge without distorting aspect ratio.
 */
export function clampProportional(
  width: number,
  height: number,
  maxEdge: number
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const s = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * s)),
    height: Math.max(1, Math.round(height * s)),
  };
}
