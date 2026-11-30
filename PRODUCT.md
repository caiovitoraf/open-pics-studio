# Product

<!-- impeccable:product-schema 1 -->

## Platform

web (installable PWA), mobile first

## Users

People who want their photos to look like film, edited on the phone they took them with. Most are not photo-editing experts. A smaller group edits on a desktop browser and wants the same tools with more room.

## Product Purpose

OpenPics Studio is a photo editor that runs entirely in the browser. It offers 68 film looks, creative effects, `.cube` LUTs, layers with masks, and full-resolution export. Photos never leave the device.

## Positioning

The film looks of a pro app, with the simplicity of a phone's built-in editor, and private by design: no account, no upload, works offline.

## Operating Context

- Phones held in one hand, portrait, 360–430 px wide, often outdoors or in dim light. Desktop browsers from 1024 px.
- Core loop: open a photo → tap a look → adjust → export to the gallery.
- Edits survive reloads, app updates and accidental closes (IndexedDB session).

## Capabilities and Constraints

- Stack: React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, WebGL2 + Web Worker, `vite-plugin-pwa`.
- Language: Brazilian Portuguese, plain words. Technical terms only where a photographer expects them (LUT, JPEG, EV).
- Everything is processed on the device. No backend.

## Brand Commitments

- Name: OpenPics (OpenPics Studio in the store listing).
- Logo: an open ring (the lens) with one amber dot (the light). Fixed colours: ring `#f4f4f5`, dot `#f2b53a`, tile `#0b0b0c`. The logo never changes colour with the theme or the look.
- Look and feel: a calm, neutral dark workspace where the photo is the only colourful thing on screen.

## Product Principles

1. **The photo comes first.** It gets most of the screen and nothing tints or frames it. Controls sit in one fixed panel below it.
2. **One way to do each thing.** A look is applied by tapping it; it replaces the current one. Stacking looks is a separate, explicit action ("Adicionar camada").
3. **Same tools everywhere.** Phone and desktop render the same tool definitions (`src/tools`), only laid out differently.
4. **Nothing is lost by accident.** Every destructive action can be undone from the toast that confirms it, and the session is saved continuously.
5. **Say it plainly.** Labels are full words in sentence case; no jargon, no English badges, no ALL CAPS.

## Accessibility & Inclusion

- WCAG AA text contrast (4.5:1), 3:1 for control boundaries and focus rings.
- Touch targets at least 44 × 44 px; text at least 12 px.
- Tabs use `tablist`/`tab` semantics; every icon button has a label; dialogs are native `<dialog>` with focus handling.
- Respects `prefers-reduced-motion`.
