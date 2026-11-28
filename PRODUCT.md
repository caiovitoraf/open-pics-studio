# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Photographers, visual artists, and mobile/desktop creators editing photos locally in the browser—both on smartphones (one-handed touch editing in the field) and desktop monitors (precise multi-layer grading and full-resolution export).

## Product Purpose

OpenPics Studio is a 100% local, browser-based WebGL2 photo laboratory for analog film emulation (35mm stocks), disruptive digital/glitch/tactile effects, 3D `.cube` LUT layering, per-layer spatial/luminance masks, and lossless full-resolution export without uploading images to any server.

## Positioning

Combines multi-layer WebGL2 + Web Worker CPU image processing, 35mm film physics (S-curves, highlight roll-off, halation, grain), and offline-first privacy (IndexedDB LUTs, URL/QR recipe sync, tiled full-res export, batch ZIP) in a tactile instrument interface that feels like an engineered camera tool rather than a generic SaaS web editor.

## Operating Context

- Used in dark or mixed ambient lighting on both smartphones (360–430px portrait touch screens, safe-area gesture bars) and desktop browsers (1024px+ wide monitors).
- Primary workflows: open or drop a photo, browse/stack 35mm film stocks and digital effects, dial parameters continuously while observing the unobstructed photo in real time, compare Before/After, and export in native resolution or batch ZIP.
- Users also sync parameter recipes between PC and phone via compact URL hashes and QR codes.

## Capabilities and Constraints

- Stack: React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, WebGL2 + Web Worker pipeline, PWA via `vite-plugin-pwa`.
- Language: Brazilian Portuguese (`pt-BR`) UI copy with concise photographic/hardware terminology (`35MM`, `RAW`, `EV`, `LUT`, `HD`, `GL2 16F`).
- Zero backend uploads: all rendering, LUT storage (IndexedDB), preset persistence (`localStorage`), and export stay strictly client-side.
- Theme scope (confirmed by user): Dark theme first (engineered for future theme expansion via CSS custom property tokens and switchable UI accent swatches).

## Brand Commitments

- Name: OpenPics Studio (`OPENPICS ┼`).
- Aesthetic reference & user-pinned direction: **Proposta A — MBL Grid Deck** — flat, hairline-divided (`1px`), sharp-cornered (`0–2px`) industrial camera instrument inspired by VWFNDR / MBL's engineering discipline (adapted originally to OpenPics' darkroom palette and photo-editing workflow without copying VWFNDR's light website palette verbatim).
- Anti-goals: No generic dark SaaS styling (no `Inter`, no blurred glassmorphism overlays, no soft drop-shadow ghost cards, no nested rounded boxes, no mobile bottom sheet covering the photo while sliding controls).

## Product Principles

1. **The photograph is sacred**: On both mobile and desktop, controls must never obscure the image during parameter adjustment.
2. **One-thumb precision on mobile**: Replace tall nested scroll sheets with a modular thumb-zone grid and a horizontal tactile tick-ruler dial.
3. **Zero decoration, total clarity**: Communicate hierarchy through `1px` hairlines, tabular numbers, contrast, and one surgical functional accent—never glow halos or glass blur.
4. **Native web ergonomics**: Respect touch target minimums (`44px` coarse pointers), safe-area insets, keyboard shortcuts, and native `<dialog>` / form semantics.

## Accessibility & Inclusion

- WCAG AA contrast (`>= 4.5:1` for body/labels, `>= 3:1` for interactive borders/focus rings and UI components).
- `>= 44×44px` touch targets on coarse-pointer devices; keyboard navigation and screen-reader labels on every icon button, dial, switch, and dialog.
