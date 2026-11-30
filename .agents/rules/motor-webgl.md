---
trigger: glob
globs: "src/engine/**, src/components/StudioEngineController.tsx, src/components/CanvasViewport.tsx"
description: "Cuidados com o motor WebGL2/worker, export e o palco da foto."
---

# Motor e palco

- O motor é a parte mais sólida do projeto. **Não reescreva**; mexa só no mínimo necessário e explique por quê.
- `StudioEngineController` assina a store fora do React e coalesce renders com rAF. Não traga a renderização para dentro de componentes nem assine o `recipe` inteiro em componentes de UI.
- **O que se vê = o que se exporta.** O export (`ExportPipeline.ts`) usa o mesmo `recipe`; qualquer coisa só de pré-visualização (comparar, "ver só esta camada", split) não pode vazar para o export, e vice-versa.
- Shaders em `src/engine/shaders/`: mudanças precisam de comparação visual antes/depois e não podem quebrar o export em blocos (tiles) nem a recuperação de contexto perdido.
- `CanvasViewport`: os overlays (máscara, corte, split) usam a mesma geometria do motor (`computeCropGeometry`). Gestos: segurar = comparar, pinça = zoom, arrastar no Cortar = enquadrar.
- O canvas fica invisível quando não há foto (estado vazio com "Abrir foto").
