import { describe, expect, it } from 'vitest';
import {
  computeRulerScale,
  overscrollPx,
  rawValueFromDrag,
  rulerOffsetPx,
  snapAndClamp,
  visibleTicks,
} from '../rulerMath';

describe('ruler dial geometry', () => {
  it('moves the ruler exactly as far as the finger (1:1)', () => {
    const { pxPerUnit } = computeRulerScale(0, 1, 480);
    const start = 0.5;
    const raw = rawValueFromDrag(start, -100, pxPerUnit);
    const moved = rulerOffsetPx(raw, 0, pxPerUnit) - rulerOffsetPx(start, 0, pxPerUnit);
    expect(moved).toBeCloseTo(-100, 6);
  });

  it('dragging left increases the value', () => {
    const { pxPerUnit } = computeRulerScale(-100, 100, 480);
    expect(rawValueFromDrag(0, -48, pxPerUnit)).toBeGreaterThan(0);
    expect(rawValueFromDrag(0, 48, pxPerUnit)).toBeLessThan(0);
  });

  it('always keeps the current value under the needle (tick x + offset = 0)', () => {
    const scale = computeRulerScale(0, 1, 480);
    for (const value of [0, 0.2, 0.5, 1]) {
      const ticks = visibleTicks(value, 0, 1, scale, 200);
      const under = ticks.find((t) => Math.abs(t.value - value) < 1e-9);
      expect(under).toBeDefined();
      expect(under!.x + rulerOffsetPx(value, 0, scale.pxPerUnit)).toBeCloseTo(0, 6);
    }
  });

  it('generates ticks only inside the range', () => {
    const scale = computeRulerScale(0, 1, 480);
    const ticks = visibleTicks(1, 0, 1, scale, 400);
    expect(ticks.every((t) => t.value >= 0 && t.value <= 1 + 1e-9)).toBe(true);
    expect(ticks.length).toBeGreaterThan(5);
  });

  it('uses comfortable tick spacing', () => {
    for (const [min, max] of [
      [0, 1],
      [-100, 100],
      [-45, 45],
      [0, 360],
    ] as const) {
      const s = computeRulerScale(min, max, 480);
      const spacing = s.minorStep * s.pxPerUnit;
      expect(spacing).toBeGreaterThanOrEqual(6);
      expect(spacing).toBeLessThanOrEqual(20);
    }
  });

  it('snaps and clamps to step', () => {
    expect(snapAndClamp(0.1234, 0, 1, 0.01)).toBe(0.12);
    expect(snapAndClamp(1.4, 0, 1, 0.01)).toBe(1);
    expect(snapAndClamp(-3, 0, 1, 0.01)).toBe(0);
  });

  it('resists at the ends with capped elastic overscroll', () => {
    const { pxPerUnit } = computeRulerScale(0, 1, 480);
    expect(overscrollPx(0.5, 0, 1, pxPerUnit)).toBe(0);
    const past = overscrollPx(2, 0, 1, pxPerUnit);
    expect(past).toBeLessThan(0);
    expect(Math.abs(past)).toBeLessThanOrEqual(24);
    expect(overscrollPx(-2, 0, 1, pxPerUnit)).toBeGreaterThan(0);
  });
});
