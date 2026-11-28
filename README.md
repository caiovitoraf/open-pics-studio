# OpenPics Studio

Estúdio web **100% local (client-side)** e instalável como PWA para aplicar **efeitos digitais disruptivos** e **simulação autêntica de filmes retrô** rodando direto na GPU via **WebGL2 + Web Workers**, com exportação na resolução original da foto.

## Principais Recursos

- **100% Privado & Offline-First (PWA):** suas fotos nunca saem do dispositivo. Nenhum upload, nenhum backend, nenhum rastreamento.
- **Motor Gráfico WebGL2 + Web Workers:** shaders customizados com pipeline em 16-bit float (com fallback automático para 8-bit) e suporte estável em Desktop e Mobile (incluindo Android Chrome).
- **Simulação de Filmes Retrô (Color Science pura):** perfis tonais com highlight roll-off, fade de sombras, matriz de cor, split-toning e halation sem overlays artificiais.
- **Efeitos Digitais Disruptivos:** Dithering avançado (Ordered/Error Diffusion), Pixel Sorting, ASCII ao vivo, Halftone/Retícula, VHS Tape, Datamosh, CRT Phosphor, LCD Matrix, Rutt-Etra, Slit-Scan, Fluted Glass, Wave/Noise Warp, Thermal, Prism Split e mais.
- **Modo Simples e Modo Camadas:** empilhe até 8 camadas (Filmes, Efeitos Digitais e `.cube` 3D LUTs) com opacidade, modos de mesclagem, máscara radial/linear/luminosidade e modo Solo.
- **Exportação em Alta Resolução:** exportação individual ou em lote (`.zip`), preservação de aspecto, opção `2x Crisp` e moldura tipo galeria.
- **Sync sem Servidor (PC ↔ Celular):** compartilhe ou sincronize receitas via link compactado (`#recipe=...`) ou QR Code.

## Rodando Localmente

```bash
npm install
npm run dev
```

### Testes e Build

```bash
npm test
npm run build
```

## Stack

- React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- Zustand para gerenciamento de estado e histórico (Undo/Redo)
- WebGL2 (GLSL ES 3.00) + Offscreen/Web Workers
- Vite PWA (Workbox)
