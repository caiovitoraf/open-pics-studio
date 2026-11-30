/**
 * Pure geometry for the ruler dial (régua de ajuste).
 *
 * Model: a fixed needle sits at the centre of the control and a ruler slides underneath it.
 * The value is always the ruler position under the needle. Dragging moves the ruler exactly
 * 1:1 with the finger, so dragging LEFT increases the value (the content follows the finger,
 * same as iOS Photos / Lightroom mobile).
 */

export interface RulerScale {
  /** Pixels per value unit. */
  pxPerUnit: number;
  /** Value distance between minor ticks. */
  minorStep: number;
  /** Every N-th minor tick is a major tick. */
  majorEvery: number;
}

export interface RulerTick {
  key: number;
  value: number;
  /** Offset in px from the ruler origin (`min`). */
  x: number;
  major: boolean;
}

/** Target spacing between minor ticks, in CSS px. */
const TARGET_TICK_SPACING_PX = 9;

/** Default physical length of the whole range, in CSS px. */
export function defaultRulerLength(span: number, step: number): number {
  const steps = span / Math.max(1e-6, step);
  return steps > 140 ? 640 : 480;
}

function niceStep(raw: number): { step: number; majorEvery: number } {
  const exp = Math.floor(Math.log10(raw));
  const base = Math.pow(10, exp);
  const frac = raw / base;
  if (frac <= 1) return { step: base, majorEvery: 10 };
  if (frac <= 2) return { step: 2 * base, majorEvery: 5 };
  if (frac <= 2.5) return { step: 2.5 * base, majorEvery: 4 };
  if (frac <= 5) return { step: 5 * base, majorEvery: 2 };
  return { step: 10 * base, majorEvery: 10 };
}

export function computeRulerScale(min: number, max: number, lengthPx: number): RulerScale {
  const span = Math.max(1e-6, max - min);
  const pxPerUnit = lengthPx / span;
  const { step, majorEvery } = niceStep(TARGET_TICK_SPACING_PX / pxPerUnit);
  return { pxPerUnit, minorStep: step, majorEvery };
}

/** Decimal places implied by a step (0.01 → 2). */
export function stepDecimals(step: number): number {
  return step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
}

export function snapAndClamp(raw: number, min: number, max: number, step: number): number {
  const snapped = Math.round((raw - min) / step) * step + min;
  const clamped = Math.min(max, Math.max(min, snapped));
  return Number(clamped.toFixed(stepDecimals(step)));
}

/**
 * Raw (unsnapped, unclamped) value after dragging `dx` px from `startValue`.
 * Negative dx (finger moves left) increases the value.
 */
export function rawValueFromDrag(startValue: number, dx: number, pxPerUnit: number): number {
  return startValue - dx / pxPerUnit;
}

/** Horizontal translation of the ruler origin relative to the needle, in px. */
export function rulerOffsetPx(value: number, min: number, pxPerUnit: number): number {
  return -(value - min) * pxPerUnit;
}

/**
 * Elastic overscroll (px) when a drag pushes past min/max. Grows with diminishing returns
 * and is capped, so the ruler visibly resists at the ends.
 */
export function overscrollPx(raw: number, min: number, max: number, pxPerUnit: number, cap = 24): number {
  const beyond = raw < min ? raw - min : raw > max ? raw - max : 0;
  if (beyond === 0) return 0;
  const px = Math.abs(beyond) * pxPerUnit;
  const eased = cap * (1 - Math.exp(-px / (cap * 2)));
  // Past max the ruler is pulled further left; past min further right.
  return beyond > 0 ? -eased : eased;
}

/** Ticks visible within ±halfWidthPx of the needle. */
export function visibleTicks(
  value: number,
  min: number,
  max: number,
  scale: RulerScale,
  halfWidthPx: number
): RulerTick[] {
  const { pxPerUnit, minorStep, majorEvery } = scale;
  const windowUnits = halfWidthPx / pxPerUnit;
  const lo = Math.max(min, value - windowUnits);
  const hi = Math.min(max, value + windowUnits);
  const kStart = Math.ceil(lo / minorStep - 1e-9);
  const kEnd = Math.floor(hi / minorStep + 1e-9);
  const ticks: RulerTick[] = [];
  for (let k = kStart; k <= kEnd; k++) {
    const v = k * minorStep;
    ticks.push({ key: k, value: v, x: (v - min) * pxPerUnit, major: k % majorEvery === 0 });
  }
  return ticks;
}
