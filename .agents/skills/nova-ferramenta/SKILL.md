---
name: nova-ferramenta
description: Como adicionar ou mudar um controle (ajuste, textura, parâmetro de look ou de camada) no OpenPics usando o schema único de ferramentas, para que apareça igual no celular e no desktop.
---

# Adicionar ou mudar um controle

O editor tem **uma** definição de ferramentas: `src/tools/tools.ts`. O `ToolPanel` desenha a mesma lista como régua + faixa (celular) ou lista de sliders (desktop). Nunca crie um slider avulso num componente.

1. **Limites:** se o valor é novo no `recipe`, adicione o campo em `src/types/editor.ts`, o padrão em `src/effects/registry.ts` (`DEFAULT_PRE`/`DEFAULT_POST`/params do efeito) e os limites em `src/effects/controlSchemas.ts`.
2. **Ferramenta:** no builder certo (`buildAdjustTools`, `buildTextureTools`, `buildLookTools`, `buildLayerTools`), acrescente um `ToolItem`:
   - `id` estável, `label` em pt-BR com palavras inteiras, `icon` do `lucide-react`.
   - `kind`: `range` (régua), `toggle`, `choice` (opções curtas), `color` ou `action`.
   - `value/min/max/step/unit/defaultValue` vindos do passo 1; `dirty` = diferente do padrão.
   - `apply(v)` escreve pela store (`updatePre`, `updatePost`, `updateLayerParam`…). **Não** chame `commitSnapshot` aqui: o `ToolPanel` já faz isso por gesto.
   - Sub-ajustes que só fazem sentido com a ferramenta ligada vão em `children` (ex.: Grão → Tamanho).
3. **Motor:** se o valor é novo, ligue-o no shader/worker (veja a regra `motor-webgl`) e confirme que o export usa o mesmo valor.
4. **Receitas:** inclua o campo em `src/store/recipeCodec.ts` com valor padrão para links antigos e um teste de ida e volta.
5. Rode a skill `verificar`. Confira no celular que o rótulo cabe em 2 linhas no `ToolButton` (72 px).
