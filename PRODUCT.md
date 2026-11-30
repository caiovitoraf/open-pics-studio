# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Photographers, visual artists, and mobile/desktop creators editing photos locally in the browser—primarily on smartphones (one-handed touch editing in the field) and desktop monitors (precise multi-layer grading and full-resolution export).

## Product Purpose

OpenPics Studio is a 100% local, browser-based WebGL2 photo laboratory for analog film emulation (68 35mm stocks), disruptive digital/glitch/tactile effects, 3D `.cube` LUT layering, per-layer spatial/luminance masks, and full-resolution export without uploading images to any server.

## Positioning

Combines multi-layer WebGL2 + Web Worker CPU image processing, 35mm film physics (S-curves, highlight roll-off, halation, grain), and offline-first privacy (IndexedDB LUTs, URL/QR recipe sync, tiled full-res export, batch ZIP) inside an expressive, modern, photograph-first creative studio (**Kino Flux**).

## Operating Context

- Used in dark or mixed ambient lighting on both smartphones (360–430px portrait & landscape touch screens, safe-area gesture bars, installed PWA) and desktop browsers (1024px+ monitors).
- Primary workflows: open or drop a photo, browse 68 35mm film stocks and experimental digital effects, dial parameters smoothly while observing an unobstructed photo (~68–72% of viewport), hold photo to compare Before/After, and export in high resolution or batch ZIP.
- Users also sync parameter recipes between PC and phone via compact URL hashes and QR codes.

## Capabilities and Constraints

- Stack: React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, WebGL2 + Web Worker pipeline, PWA via `vite-plugin-pwa`.
- Language: Brazilian Portuguese (`pt-BR`) UI copy with concise photographic/optical terminology (`35MM`, `RAW`, `EV`, `LUT`, `HD`, `GL2 16F`).
- Zero backend uploads: all rendering, LUT storage (IndexedDB), preset persistence (`localStorage`), and export stay strictly client-side.
- Theme scope: Darkroom-first **Kino Flux** with dynamic **Chameleon Atmosphere** (`auto` mode deriving a subtle optical radial aura and WCAG-verified accent from the active film/effect, plus 5 manual locked accent overrides).

## Brand Commitments

- Name: OpenPics Studio (`openpics`).
- Logo: **01 · Flux Iris** — open dual-arc optical shutter iris with a luminous center pupil synced to the active film/effect atmosphere.
- Aesthetic reference & user-pinned direction: **Kino Flux** — cinema-grade, fluid, creative/experimental photo studio inspired by modern native camera craft (Halide, Kino) fused with analog 35mm light atmosphere. Soft capsule touch controls (`pill`), rounded media/cards (`12–16px`), clean modal sheets (`24px`), subtle chameleon light aura, and zero bureaucratic `1px` spreadsheet grids.

## Product Principles

1. **The photograph is sacred (~68–72% of screen)**: Controls recede into a single clean top bar and compact thumb-zone deck so the photo breathes on both portrait and landscape phones.
2. **One-thumb precision on mobile**: Place high-frequency actions (`Undo`, `Redo`, `Split`, `Histogram`, `Favorite`) inside a floating capsule utility strip in the thumb zone, hold directly on the photo for Original RAW, drag directly on the photo for Crop Pan, and dial with a 1:1 Luminous Optical Ribbon (`TickDial 2.0`).
3. **Cohesive modern craft**: Pair organic pill controls with crisp rounded media frames, Schibsted Grotesk UI copy, surgical tabular IBM Plex Mono readouts, and an adaptive chameleon glow that reflects the active emulsion.
4. **Native web & mobile ergonomics**: Enforce `>= 44×44px` touch targets, `16px` mobile inputs (zero iOS auto-zoom), `overscroll-behavior: none` (zero accidental Pull-to-Refresh), safe-area insets on all four edges, and resilient mobile export/share flows.

## Accessibility & Inclusion

- WCAG AA contrast (`>= 4.5:1` for body/labels and CTA text on all dynamic/manual accents, `>= 3:1` for interactive control borders and focus rings).
- `>= 44×44px` touch targets on coarse-pointer devices; keyboard navigation and screen-reader labels on every icon button, dial, switch, and dialog.
