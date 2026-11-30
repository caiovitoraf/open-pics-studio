# Design System — OpenPics Studio (Kino Flux)

## Visual World

**Kino Flux** — expressive, modern analog-meets-digital photo studio. The photograph sits inside a deep `#07080b` optical stage bathed in an ultra-subtle chameleon radial aura derived from the active 35mm film or digital effect. Zero rigid spreadsheet grids; visual hierarchy relies on tonal depth, breathing room, fluid pill controls, and luminous optical telemetry.

## Brand Mark

**01 · Flux Iris** (`src/components/ui/BrandMark.tsx` & `public/icon.svg`): two opposing open shutter arcs embracing a luminous optical core (`var(--accent)`) with subtle aperture ring. Paired with lowercase tracked `openpics` wordmark in `Schibsted Grotesk`.

## Colors & Chameleon Atmosphere

Tokens in `src/index.css` & dynamic resolver in `src/effects/atmosphere.ts`:
- Surfaces: `--surface-0` `#07080b` (stage), `--surface-1` `#111218` (deck/panels), `--surface-2` `#181a22` (cards), `--surface-3` `#222531` (elevated hover/active).
- Translucent pill controls: `--pill-bg` `rgba(255,255,255,0.075)`, `--pill-hover` `rgba(255,255,255,0.13)`.
- Ink: `--ink-1` `#f5f6fa`, `--ink-2` `#a9aebc`, `--ink-3` `#8c91a1` (WCAG AA compliant on surfaces and tinted fills).
- Borders: `--border-subtle` `rgba(255,255,255,0.08)`, `--border-control` `rgba(255,255,255,0.22)` (`>= 3:1` interactive contrast).
- Accents (`auto` default + manual locks):
  - `auto` (Camaleão): derives `--accent`, `--aura-glow`, and luminance-verified `--accent-ink` (`>= 4.5:1`) from the active film stock `swatch` or effect category.
  - Manual locks: `amber` `#f5c438`, `safelight` `#f05436` (ink `#09090b`, `5.7:1` AA+), `lime` `#bfe453`, `silver` `#e4e7ee`, `cyan` `#38bdf8` (remaps `--film-tone` to `#a78bfa` to prevent semantic collision).
- Semantic: `--film-tone` `#38bdf8`, `--lut-tone` `#34d399`, `--status-success` `#34d399`, `--danger-tone` `#f87171`.

## Typography

Self-hosted `.woff2` in `public/fonts/` with a strict 6-step scale (`11px`, `12px`, `14px`, `16px`, `18px`, `20px` — zero `6px–9.5px` micro-text):
- UI Sans: `"Schibsted Grotesk", system-ui, sans-serif` for brand, section headings, buttons, selects, and descriptions.
- Mono: `"IBM Plex Mono", ui-monospace, monospace` (weights `400` and `700` only, `tabular-nums`) strictly for numeric readouts, optical units (`EV`, `%`, `°`, `PX`), and film/effect codes.

## Geometry & Motion

- **Touch Controls** (buttons, chips, nav tabs, thumb capsule, switches): `9999px` (`rounded-full`).
- **Media & Cards** (photo stage, film cards, layer cards): `12–16px` (`rounded-xl` / `rounded-2xl`).
- **Modals & Bottom Sheets**: `24px` (`rounded-3xl` mobile top sheet, `rounded-2xl` desktop dialog).
- **Motion**: Optical ease-out `cubic-bezier(0.22, 1, 0.36, 1)`, subtle `:active` press (`scale(0.96)`), `@starting-style` dialog entrance, and selective `prefers-reduced-motion` (preserving loading spinners).

## Signature Components

- `TickDial` 2.0 (`src/components/SliderControl.tsx`): 1:1 scrubbable Luminous Optical Ribbon moving WITH the finger, center detent pin with haptic pulse, fixed `96px` slot (zero layout shift), bipolar fill from center `0`.
- `FilmCatalogModal` (`src/components/ui/FilmCatalogModal.tsx`): 2-column searchable catalog for all 68 35mm stocks (`16px` search input, family counts, emulsion swatches, era, description, favorites).
- `ExportModal`: Live photo preview inside Gallery Passe-Partout (`Branco` / `Creme` / `Preto`), sticky footer CTA, mobile-first JPEG 95% default.

## Layout

- **Mobile Portrait (`< 1024px`)**: Single `48px` header + unobstructed photo (`~65–70%`) + floating capsule Thumb-Zone Utility Strip (`Undo`, `Redo`, active look, `Split`, `Hist`, `Fav`) + compact Kino Flux deck (`Looks`, `Ajuste`, `Pilha`, `Corte`, all touch targets `>= 44px`, safe-area insets).
- **Mobile Landscape (`max-height: 520px` & landscape)**: Photo on the left (`~64%` width) + scrollable `264px` right side console with `.px-safe`.
- **Desktop (`>= 1024px`)**: Airy `48px` top bar + immersive chameleon stage + floating bottom capsule dock + clean `336px` right console (compact active emulsion card instead of duplicated 68-film grid; grouped `COR` sections).
