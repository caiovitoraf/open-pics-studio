# Design system — OpenPics

## Principle

A neutral dark workspace. The photo is the only saturated thing on screen; the interface stays grey with one fixed amber accent for "selected" and "primary".

## Brand mark

A square (the photo) and a circle (the lens, the style) overlapping; only the area where they meet is amber: a style applied over the photo. No letters. `src/components/ui/BrandMark.tsx`, `public/icon.svg`, PWA PNGs. The strokes follow `currentColor` in the app; the overlap is always `#f2b53a`. Keep it to these two shapes and one amber area: no letters, gradient or extra detail.

## Colour tokens (`src/index.css`)

| Token | Value | Use |
|---|---|---|
| `--surface-0` | `#0b0b0c` | App background, stage, top bar |
| `--surface-1` | `#141415` | Panels, dialogs, tab bar |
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

- **Phone (portrait):** top bar 56 px (Abrir · Desfazer · Refazer · Comparar · ⋯ · Exportar) → photo → tool panel, fixed 184 px → tab bar 56 px (Estilos, Acabamento, Cortar, Camadas). The photo never resizes when switching tabs.
- **Desktop / short landscape:** same top bar; 340–360 px sidebar on the right with the tab bar on top and the panels as a vertical list.
- Toasts sit just above the tool panel (phone) or at the bottom of the stage (desktop).

## Components (`src/ui`, `src/editor`)

- `Button` (primary, secondary, ghost, danger), `IconButton`, `SegmentedControl`, `ChoiceChips`, `ToolButton`.
- `ToolPanel`: renders a `ToolItem[]`. Phone: 100 px active control (ruler, switch, choices, colour) + one strip of icon-and-word tools; tools with sub-settings replace the strip, with "Voltar". Desktop: labelled sliders, switches and segmented controls.
- Ruler (`TickDial`): fixed centre needle, drag 1:1, double tap resets.
- `LookCard`: 68 px thumbnail, accent ring when applied.
- Toast: one at a time, 4 s (6 s with an action such as "Desfazer").

## Motion

The interface should feel alive but never slow: motion explains what changed and where it went. Backlog items `MO-01…08` in `docs/STATUS.md`.

**Tokens** (to add in `src/index.css`, MO-01):

| Token | Value | Use |
|---|---|---|
| `--dur-press` | 100 ms | press feedback |
| `--dur-fast` | 160 ms | selection, toggles, toast out |
| `--dur-base` | 220 ms | tab content, toast in, panel resize |
| `--dur-sheet` | 280 ms | sheets / dialogs in |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | things entering, responding to touch |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | things moving between two places (tab indicator) |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | things leaving (use shorter durations) |

**Vocabulary**

- Press: `scale(0.96)` on pointer down, back on release (buttons, tool buttons, look cards, chips).
- Select: ring/indicator fades and scales in (0.9 → 1); the tab indicator slides between tabs.
- Enter: opacity 0 → 1 plus 8 px translate from the direction of travel (tab content follows tab order; toasts and sheets rise from below).
- Exit: faster than enter, opacity only.
- Stagger: at most 30 ms per item, at most 6 items (catalog cards).
- Photo: a new photo or a big change (Limpar tudo, Explorar) may crossfade ≤150 ms. **Never animate the photo while the ruler is being dragged** — it must follow the finger instantly.

**Rules**: animate only `transform` and `opacity`; nothing loops; nothing blocks input; no bounce/overshoot larger than 2 %. With `prefers-reduced-motion: reduce` every motion becomes an instant change or a ≤100 ms fade. Prefer CSS transitions and the Web Animations API; add a library (e.g. Motion) only if spring/layout animation is really needed, and keep it out of the engine bundle.
