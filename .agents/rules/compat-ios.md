---
trigger: glob
description: Compatibilidade com iPhone/iOS (WebKit) ao mexer em motor, carregamento de imagem, export, PWA ou CSS global.
globs: src/engine/**, src/components/StudioEngineController.tsx, src/components/CanvasViewport.tsx, src/components/ExportModal.tsx, src/store/sessionPersistence.ts, src/App.tsx, src/main.tsx, src/index.css, index.html, vite.config.ts
---

# Compatibilidade iOS

- No iPhone **todo navegador é WebKit** (Safari, Chrome, Firefox, Edge). Mínimo alvo: iOS 16.4 (Tailwind v4).
- O iOS **mata a aba sem aviso** quando falta memória. Pense em megapixels: bytes ≈ largura × altura × 4 (RGBA8) ou × 8 (RGBA16F).
  - Nunca decodifique a foto inteira só para fazer a prévia; a edição usa a prévia de 1600 px.
  - Canvas 2D no iOS: no máximo ~16 MP (`getSafeCanvasMaxArea`). Não suba para a GPU mais pixels do que a saída vai usar.
  - Ao terminar com um canvas: `width = 0; height = 0` (`releaseCanvas`). Feche `ImageBitmap` com `close()`.
  - Evite contextos WebGL extras; libere o das miniaturas antes de exportar.
- `navigator.share` só funciona logo depois de um toque. Se houver trabalho longo antes, ofereça um segundo botão ("Salvar agora") — o padrão já existe no `ExportModal`.
- Área de transferência no Safari: crie o `ClipboardItem` **dentro do toque**, passando uma `Promise<Blob>`.
- Não use API que o Safari 16.4 não tem sem checar antes (`if ('x' in window)`), e não confie em `user-scalable=no` (o iOS ignora).
- Sem `backdrop-filter`/blur novo: custa memória de GPU no iPhone.
- Mudou motor, carregamento ou export? Descreva o pico de memória esperado para uma foto de 24 MP e 48 MP no resumo da tarefa. Detalhes e backlog: `docs/AUDITORIA-FINAL-2026-11-30.md` (itens `IOS-*`).
