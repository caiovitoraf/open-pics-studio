export interface PixelSortParams {
  direction: 'vertical' | 'horizontal' | 'diagonal';
  sortBy: 'brightness' | 'hue' | 'saturation';
  threshold: number;
  upperThreshold: number;
  streakLength: number;
  randomness: number;
  reverse: boolean;
}

export interface ErrorDiffusionParams {
  algorithm: 'floyd' | 'atkinson';
  colorMode: 'palette' | 'original' | 'mono';
  palette: string;
  scale: number;
  intensity: number;
  levels: number;
  fgColor: string;
  bgColor: string;
}

export function toPixelSortParams(
  raw: Record<string, number | string | boolean> = {}
): PixelSortParams {
  const dir = raw.direction;
  const sort = raw.sortBy;
  return {
    direction: dir === 'horizontal' || dir === 'diagonal' ? dir : 'vertical',
    sortBy: sort === 'hue' || sort === 'saturation' ? sort : 'brightness',
    threshold:
      typeof raw.threshold === 'number' && Number.isFinite(raw.threshold) ? raw.threshold : 0.28,
    upperThreshold:
      typeof raw.upperThreshold === 'number' && Number.isFinite(raw.upperThreshold)
        ? raw.upperThreshold
        : 0.88,
    streakLength:
      typeof raw.streakLength === 'number' && Number.isFinite(raw.streakLength)
        ? raw.streakLength
        : 140,
    randomness:
      typeof raw.randomness === 'number' && Number.isFinite(raw.randomness)
        ? raw.randomness
        : 0.25,
    reverse: Boolean(raw.reverse),
  };
}

export function toErrorDiffusionParams(
  raw: Record<string, number | string | boolean> = {}
): ErrorDiffusionParams {
  const cm = raw.colorMode;
  return {
    algorithm: raw.algorithm === 'atkinson' ? 'atkinson' : 'floyd',
    colorMode: cm === 'original' || cm === 'mono' ? cm : 'palette',
    palette: typeof raw.palette === 'string' && raw.palette ? raw.palette : 'gameboy',
    scale: typeof raw.scale === 'number' && Number.isFinite(raw.scale) ? raw.scale : 2,
    intensity:
      typeof raw.intensity === 'number' && Number.isFinite(raw.intensity) ? raw.intensity : 1,
    levels: typeof raw.levels === 'number' && Number.isFinite(raw.levels) ? raw.levels : 4,
    fgColor:
      typeof raw.fgColor === 'string' && raw.fgColor.startsWith('#') ? raw.fgColor : '#f4f4ec',
    bgColor:
      typeof raw.bgColor === 'string' && raw.bgColor.startsWith('#') ? raw.bgColor : '#0d0d12',
  };
}
