---
trigger: glob
globs: "src/store/**, src/tools/**, src/effects/**"
description: "Como funcionam a store (recipe, histórico, looks e camadas) e o schema único de ferramentas."
---

# Store e ferramentas

## Store (`src/store/useEditorStore.ts`)

- `recipe` é o documento: `layers` (até `MAX_LAYERS` = 8; tipo film | effect | lut, cada uma com opacity, blend e mask), `pre` (ajustes), `post` (textura), `crop`.
- Histórico: `past`/`future`. `commitSnapshot()` uma vez por gesto antes de `updatePre/updatePost/updateCrop/updateLayer*`. Ações discretas (`apply*Look`, `removeLayer`, `reset*`, `resetAll`, `randomizeCreative`) já empilham histórico sozinhas — não chame `commitSnapshot` antes delas.
- Looks: `applyFilmLook / applyEffectLook / applyLutLook` substituem a camada selecionada (mantendo id, opacidade, mescla e máscara); só adicionam se `addingLayer` estiver ligado ou não houver camadas. `'none'` remove.
- `setEditorTab` desliga `addingLayer` ao sair de Looks.
- Mudou o formato do `recipe`? Atualize `src/store/recipeCodec.ts` (links/QR) com migração e teste — receitas antigas precisam continuar abrindo.

## Ferramentas (`src/tools/tools.ts`)

- Builders puros: `buildAdjustTools`, `buildTextureTools`, `buildLookTools`, `buildLayerTools`. Cada `ToolItem` tem `kind` (`range | toggle | choice | color | action`), `dirty`, `apply`, e opcionalmente `children` (sub-ajustes que aparecem ao abrir a ferramenta).
- Limites e passos vêm de `src/effects/controlSchemas.ts` (`PRE_SLIDER_SPECS`, `FILM_BOUNDS`, `POST_BOUNDS`, `MASK_BOUNDS`, `CROP_BOUNDS`) e dos `params` do `registry`. Não escreva números mágicos na UI.
- Para adicionar um controle, use a skill `nova-ferramenta`.

## Testes

- Mudou store, codec ou matemática? Acrescente teste em `src/engine/__tests__/` ou `src/components/__tests__/` e rode `npm test`.
