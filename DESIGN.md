# Design system — OpenPics

## Principle

A neutral dark workspace. The photo is the only saturated thing on screen; the interface stays grey with one fixed amber accent for "selected" and "primary".

## Brand mark

Open ring + amber dot (`src/components/ui/BrandMark.tsx`, `public/icon.svg`, PWA PNGs). Ring follows `currentColor` in the app; the dot is always `#f2b53a`.

## Colour tokens (`src/index.css`)

| Token | Value | Use |
|---|---|---|
| `--surface-0` | `#0b0b0c` | App background, stage |
| `--surface-1` | `#141415` | Panels, top bar, tab bar |
| `--surface-2` | `#1c1c1e` | Cards, inputs, chips |
| `--surface-3` | `#262628` | Selected/raised controls, toasts |
| `--ink-1` | `#f4f4f5` | Primary text |
| `--ink-2` | `#a1a1aa` | Secondary text, idle icons |
| `--ink-3` | `#8b8b94` | Hints, metadata |
| `--accent` | `#f2b53a` | Selection ring, primary button, "changed" dots |
| `--accent-ink` | `#111111` | Text on accent |
| `--danger-tone` / `--warning-tone` | — | Destructive actions, warnings only |

No colour derived from the photo or the active look. No glows, auras or gradients in the chrome.

## Type

Schibsted Grotesk for UI, IBM Plex Mono for numbers (`.font-mono-num`). Minimum 12 px. Sentence case everywhere; no uppercase tracking labels.

## Shape

`--radius-card: 10px` (thumbnails, cards), `--radius-control: 12px` (buttons, toasts), `--radius-sheet: 20px` (bottom sheets). Pills only for choice chips. The photo has square corners and no shadow.

## Layout

- **Phone (portrait):** top bar 56 px (Abrir · Desfazer · Refazer · Comparar · ⋯ · Exportar) → photo → tool panel, fixed 184 px → tab bar 56 px (Looks, Ajustar, Textura, Cortar, Camadas). The photo never resizes when switching tabs.
- **Desktop / short landscape:** same top bar; 340–360 px sidebar on the right with the tab bar on top and the panels as a vertical list.
- Toasts sit just above the tool panel (phone) or at the bottom of the stage (desktop).

## Components (`src/ui`, `src/editor`)

- `Button` (primary, secondary, ghost, danger), `IconButton`, `SegmentedControl`, `ChoiceChips`, `ToolButton`.
- `ToolPanel`: renders a `ToolItem[]`. Phone: 100 px active control (ruler, switch, choices, colour) + one strip of icon-and-word tools; tools with sub-settings replace the strip, with "Voltar". Desktop: labelled sliders, switches and segmented controls.
- Ruler (`TickDial`): fixed centre needle, drag 1:1, double tap resets.
- `LookCard`: 68 px thumbnail, accent ring when applied.
- Toast: one at a time, 4 s (6 s with an action such as "Desfazer").

## Motion

Short colour/opacity transitions only (≤150 ms). No scale bounces. Respect `prefers-reduced-motion`.
