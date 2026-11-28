# Design System — OpenPics Studio

## Visual World

**MBL Grid Deck** — flat darkroom camera instrument combining industrial hardware precision with Swiss technical print clarity. Hierarchy uses `1px` hairlines, tabular numerals, and one surgical accent (zero drop-shadow ghost cards or glass blur).

## Colors

Tokens in `src/index.css`:
- Surfaces: `--surface-0` `#000000`, `--surface-1` `#09090b`, `--surface-2` `#121215`, `--surface-3` `#1b1b20`
- Ink: `--ink-1` `#f2f2f4`, `--ink-2` `#a6a6b0`, `--ink-3` `#7c7c88`
- Borders: `--border-subtle` `#1f1f24`, `--border-strong` `#32323a`
- Accents (`html[data-accent]`): `amber` `#e8a838` (default), `safelight` `#e5482b`, `lime` `#bfe453`, `silver` `#ececef`, `cyan` `#38bdf8`
- Semantic: `--film-tone` `#38bdf8`, `--lut-tone` `#34d399`, `--danger-tone` `#f87171`

## Typography

Self-hosted `.woff2` in `public/fonts/`:
- UI Sans: `"Schibsted Grotesk", system-ui, sans-serif` (weights 400–900, `text-wrap: balance` on headings).
- Mono: `"IBM Plex Mono", ui-monospace, monospace` (`tabular-nums`) for numeric readouts, optical units, and cell indices.

## Components

- Radii: `0px` on grid cells, `2px` on standalone buttons, switches, selects, and `<dialog>`.
- `TickDial` (`src/components/SliderControl.tsx`): scrubbable horizontal tick-ruler dial with accent needle, keyboard support, and double-tap reset.
- `SliderRow`, `ToggleRow` (`studio-switch`), `SelectRow` (`appearance: base-select`), `StudioDialog` (`closedby="any"`).
- `CanvasViewport` (`src/components/CanvasViewport.tsx`): `36px` telemetry bar above an unobstructed `#000000` WebGL2 canvas.

## Layout

- **Mobile (`< 1024px`)**: `44px` 4-action header + unobstructed canvas + fixed `MobileGridDeck` (`01 LOOKS`, `02 DIAL`, `03 STACK`, `04 FRAME`, `>= 44px` touch cells, safe-area insets). Zero bottom-sheet occlusion.
- **Desktop (`>= 1024px`)**: full top bar + stage + flat `EffectDock` + `336–356px` right `ControlPanel` console.
