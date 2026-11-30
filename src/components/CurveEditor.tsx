import { RotateCcw } from 'lucide-react';
import {
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  DEFAULT_CURVE_POINTS,
  evaluateCurveChannel,
  hasNonDefaultToneCurve,
  isIdentityCurveChannel,
} from '../effects/controlSchemas';
import type { ToneCurveChannel, ToneCurvePoint, ToneCurveSettings } from '../types/editor';
import { Button, SegmentedControl } from '../ui/primitives';

export interface CurveEditorProps {
  toneCurve?: ToneCurveSettings;
  variant: 'mobile' | 'desktop';
  onChangeChannel: (channel: ToneCurveChannel, points: ToneCurvePoint[]) => void;
  onReset: () => void;
  onStartDrag?: () => void;
  onEndDrag?: () => void;
}

const CHANNEL_META: { id: ToneCurveChannel; label: string; stroke: string }[] = [
  { id: 'rgb', label: 'RGB', stroke: '#f4f4f5' },
  { id: 'r', label: 'Vermelho', stroke: '#e04f4f' },
  { id: 'g', label: 'Verde', stroke: '#58b368' },
  { id: 'b', label: 'Azul', stroke: '#4c84e8' },
];

const CURVE_PRESETS: { id: string; label: string; points: ToneCurvePoint[] }[] = [
  {
    id: 'linear',
    label: 'Linear',
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'soft-contrast',
    label: 'Contraste leve',
    points: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.2 },
      { x: 0.75, y: 0.8 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'matte',
    label: 'Fosco',
    points: [
      { x: 0, y: 0.08 },
      { x: 0.25, y: 0.23 },
      { x: 0.75, y: 0.78 },
      { x: 1, y: 0.94 },
    ],
  },
];

const MAX_CURVE_POINTS = 10;
const MIN_X_GAP = 0.025;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function round3(v: number): number {
  return Number(clamp01(v).toFixed(3));
}

function normalizePoints(pts?: ToneCurvePoint[]): ToneCurvePoint[] {
  if (!pts || pts.length < 2) return DEFAULT_CURVE_POINTS.map((p) => ({ ...p }));
  return pts.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) })).sort((a, b) => a.x - b.x);
}

function buildCurvePath(pts: ToneCurvePoint[]): string {
  const steps = 64;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const y = evaluateCurveChannel(pts, x);
    const sx = (x * 100).toFixed(2);
    const sy = ((1 - y) * 100).toFixed(2);
    d += i === 0 ? `M ${sx} ${sy}` : ` L ${sx} ${sy}`;
  }
  return d;
}

export function CurveEditor({
  toneCurve,
  variant,
  onChangeChannel,
  onReset,
  onStartDrag,
  onEndDrag,
}: CurveEditorProps) {
  const [channel, setChannel] = useState<ToneCurveChannel>('rgb');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const dragRef = useRef<{ idx: number; started: boolean } | null>(null);
  const lastTapRef = useRef<{ time: number; idx: number; x: number; y: number }>({
    time: 0,
    idx: -1,
    x: 0,
    y: 0,
  });

  const points = useMemo(() => normalizePoints(toneCurve?.[channel]), [toneCurve, channel]);
  const activeMeta = CHANNEL_META.find((c) => c.id === channel) ?? CHANNEL_META[0];
  const anyDirty = hasNonDefaultToneCurve(toneCurve);
  const activePath = useMemo(() => buildCurvePath(points), [points]);

  const inactivePaths = useMemo(
    () =>
      CHANNEL_META.filter((c) => c.id !== channel && !isIdentityCurveChannel(toneCurve?.[c.id])).map((c) => ({
        id: c.id,
        stroke: c.stroke,
        d: buildCurvePath(normalizePoints(toneCurve?.[c.id])),
      })),
    [channel, toneCurve]
  );

  const clientToUv = (clientX: number, clientY: number): ToneCurvePoint => {
    const el = svgRef.current;
    if (!el) return { x: 0.5, y: 0.5 };
    const rect = el.getBoundingClientRect();
    const x = clamp01((clientX - rect.left) / Math.max(1, rect.width));
    const y = clamp01(1 - (clientY - rect.top) / Math.max(1, rect.height));
    return { x: round3(x), y: round3(y) };
  };

  const findHitIndex = (clientX: number, clientY: number): number => {
    const el = svgRef.current;
    if (!el) return -1;
    const rect = el.getBoundingClientRect();
    const hitPx = variant === 'mobile' ? 20 : 14;
    let bestIdx = -1;
    let bestDist = hitPx;
    points.forEach((pt, idx) => {
      const px = rect.left + pt.x * rect.width;
      const py = rect.top + (1 - pt.y) * rect.height;
      const d = Math.hypot(clientX - px, clientY - py);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  };

  const removeInteriorPoint = (idx: number) => {
    if (idx <= 0 || idx >= points.length - 1) return;
    onStartDrag?.();
    const next = points.filter((_, i) => i !== idx);
    onChangeChannel(channel, next);
    onEndDrag?.();
    setSelectedIdx(null);
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button === 2) return;
    e.preventDefault();
    e.stopPropagation();

    const hitIdx = findHitIndex(e.clientX, e.clientY);
    const now = Date.now();

    if (hitIdx >= 0) {
      const isDoubleTap =
        now - lastTapRef.current.time < 320 &&
        lastTapRef.current.idx === hitIdx &&
        Math.hypot(e.clientX - lastTapRef.current.x, e.clientY - lastTapRef.current.y) < 18;

      if (isDoubleTap && hitIdx > 0 && hitIdx < points.length - 1) {
        lastTapRef.current = { time: 0, idx: -1, x: 0, y: 0 };
        removeInteriorPoint(hitIdx);
        return;
      }

      lastTapRef.current = { time: now, idx: hitIdx, x: e.clientX, y: e.clientY };
      setSelectedIdx(hitIdx);
      dragRef.current = { idx: hitIdx, started: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    lastTapRef.current = { time: 0, idx: -1, x: 0, y: 0 };
    if (points.length >= MAX_CURVE_POINTS) return;

    const pt = clientToUv(e.clientX, e.clientY);
    // Keep new interior point strictly inside (0, 1) away from existing neighbors
    const clampedX = Math.min(1 - MIN_X_GAP, Math.max(MIN_X_GAP, pt.x));
    const tooClose = points.some((p) => Math.abs(p.x - clampedX) < MIN_X_GAP);
    if (tooClose) return;

    const next = [...points, { x: round3(clampedX), y: round3(pt.y) }].sort((a, b) => a.x - b.x);
    const newIdx = next.findIndex((p) => p.x === round3(clampedX) && p.y === round3(pt.y));

    onStartDrag?.();
    onChangeChannel(channel, next);
    setSelectedIdx(newIdx >= 0 ? newIdx : null);
    dragRef.current = { idx: newIdx >= 0 ? newIdx : 1, started: true };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.preventDefault();
    e.stopPropagation();

    const uv = clientToUv(e.clientX, e.clientY);
    const idx = drag.idx;
    if (idx < 0 || idx >= points.length) return;

    let nextX = points[idx].x;
    if (idx === 0) {
      nextX = 0;
    } else if (idx === points.length - 1) {
      nextX = 1;
    } else {
      const lo = points[idx - 1].x + MIN_X_GAP;
      const hi = points[idx + 1].x - MIN_X_GAP;
      nextX = Math.min(hi, Math.max(lo, uv.x));
    }

    const nextPt = { x: round3(nextX), y: round3(uv.y) };
    const curr = points[idx];
    if (curr.x === nextPt.x && curr.y === nextPt.y) return;

    if (!drag.started) {
      drag.started = true;
      onStartDrag?.();
    }
    const next = points.map((p, i) => (i === idx ? nextPt : p));
    onChangeChannel(channel, next);
  };

  const endPointer = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.started) {
      onEndDrag?.();
    }
  };

  const handleContextMenu = (e: ReactMouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    const hitIdx = findHitIndex(e.clientX, e.clientY);
    if (hitIdx > 0 && hitIdx < points.length - 1) {
      removeInteriorPoint(hitIdx);
    }
  };

  const applyPreset = (presetPts: ToneCurvePoint[]) => {
    onStartDrag?.();
    onChangeChannel(channel, presetPts.map((p) => ({ ...p })));
    onEndDrag?.();
    setSelectedIdx(null);
  };

  const plotSvg = (
    <svg
      ref={svgRef}
      role="application"
      aria-label={`Editor de curva de tons (${activeMeta.label})`}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onLostPointerCapture={endPointer}
      onContextMenu={handleContextMenu}
      className="h-full w-full cursor-crosshair touch-none overflow-visible select-none"
    >
      {/* 4x4 grid */}
      {[25, 50, 75].map((pos) => (
        <g key={pos}>
          <line x1={pos} y1={0} x2={pos} y2={100} stroke="rgba(255,255,255,0.08)" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
          <line x1={0} y1={pos} x2={100} y2={pos} stroke="rgba(255,255,255,0.08)" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
        </g>
      ))}

      {/* Identity diagonal */}
      <line
        x1={0}
        y1={100}
        x2={100}
        y2={0}
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1"
        strokeDasharray="3 3"
        vectorEffect="non-scaling-stroke"
      />

      {/* Other modified channels in background */}
      {inactivePaths.map((p) => (
        <path
          key={p.id}
          d={p.d}
          fill="none"
          stroke={p.stroke}
          strokeWidth="1.25"
          strokeOpacity="0.28"
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {/* Active spline */}
      <path
        d={activePath}
        fill="none"
        stroke={activeMeta.stroke}
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />

      {/* Control points */}
      {points.map((pt, idx) => {
        const cx = pt.x * 100;
        const cy = (1 - pt.y) * 100;
        const isSel = selectedIdx === idx;
        return (
          <circle
            key={`${idx}-${pt.x}`}
            cx={cx}
            cy={cy}
            r={variant === 'mobile' ? 4.2 : 3.2}
            fill={isSel ? 'var(--accent)' : 'var(--surface-0)'}
            stroke={isSel ? 'var(--ink-1)' : activeMeta.stroke}
            strokeWidth="1.75"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );

  if (variant === 'mobile') {
    return (
      <div className="flex h-[100px] w-full items-center gap-2.5 px-3 py-1 select-none">
        <div className="h-[92px] w-[124px] shrink-0 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-0)] p-2">
          {plotSvg}
        </div>
        <div className="flex h-[92px] min-w-0 flex-1 flex-col justify-between">
          <div role="radiogroup" aria-label="Canal da curva" className="dock-scroll flex h-[44px] items-center gap-1 overflow-x-auto">
            {CHANNEL_META.map((c) => {
              const sel = c.id === channel;
              const chDirty = !isIdentityCurveChannel(toneCurve?.[c.id]);
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={sel}
                  onClick={() => {
                    setChannel(c.id);
                    setSelectedIdx(null);
                  }}
                  className="flex h-11 shrink-0 touch-manipulation items-center justify-center rounded-full"
                >
                  <span
                    className={`relative flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors ${
                      sel
                        ? 'bg-[var(--ink-1)] text-[var(--surface-0)]'
                        : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: c.stroke }}
                    />
                    <span>{c.label}</span>
                    {chDirty && !sel && (
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="dock-scroll flex h-[44px] items-center gap-1 overflow-x-auto">
            {CURVE_PRESETS.filter((p) => p.id !== 'linear').map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.points)}
                className="flex h-11 shrink-0 touch-manipulation items-center justify-center rounded-full"
              >
                <span className="flex h-8 items-center rounded-full bg-[var(--surface-2)] px-2.5 text-xs font-medium text-[var(--ink-2)] active:bg-[var(--surface-3)]">
                  {preset.label}
                </span>
              </button>
            ))}
            <button
              type="button"
              disabled={!anyDirty}
              onClick={() => {
                onReset();
                setSelectedIdx(null);
              }}
              aria-label="Zerar curva de tons"
              className="flex h-11 shrink-0 touch-manipulation items-center justify-center rounded-full disabled:opacity-35"
            >
              <span className="flex h-8 items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 text-xs font-semibold text-[var(--ink-1)]">
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Zerar</span>
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-[var(--ink-2)]">Curva de tons</span>
        <Button
          variant="ghost"
          size="sm"
          icon={RotateCcw}
          disabled={!anyDirty}
          onClick={() => {
            onReset();
            setSelectedIdx(null);
          }}
        >
          Zerar
        </Button>
      </div>

      <SegmentedControl
        label="Canal da curva"
        value={channel}
        options={CHANNEL_META.map((c) => ({
          value: c.id,
          label: (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.stroke }} aria-hidden="true" />
              <span className="truncate">{c.label}</span>
            </span>
          ),
          ariaLabel: c.label,
        }))}
        onChange={(v) => {
          setChannel(v);
          setSelectedIdx(null);
        }}
      />

      <div className="aspect-square max-h-[220px] w-full rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-0)] p-3">
        {plotSvg}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CURVE_PRESETS.map((preset) => (
          <Button key={preset.id} variant="secondary" size="sm" onClick={() => applyPreset(preset.points)}>
            {preset.label}
          </Button>
        ))}
      </div>

      <p className="text-xs text-[var(--ink-3)]">Toque para adicionar ponto; clique duas vezes ou com botão direito para remover.</p>
    </div>
  );
}
