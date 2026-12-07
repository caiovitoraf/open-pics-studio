# AGENTS.md — OpenPics Studio

Instruções para agentes (Antigravity, Claude Code, Codex, etc.). Este arquivo é carregado em toda conversa: mantenha-o curto. Detalhes ficam em `PRODUCT.md`, `DESIGN.md`, `docs/STATUS.md` e `docs/AUDITORIA-OPENPICS-2026-11-29.md`.

## O que é

App de estilos para fotos (na linha do Grainrad, **não** um Lightroom): 58 filmes e 33 efeitos gráficos lado a lado, acabamento curto, camadas com máscara. Roda 100% no navegador e funciona como PWA. A foto nunca sai do aparelho. **Mobile first**: o uso principal é no celular, com uma mão.

## Comandos

| Ação | Comando |
|---|---|
| Rodar | `npm run dev` (Vite; a config de preview usa a porta 5199) |
| Tipos | `npx tsc --noEmit -p .` |
| Testes | `npm test` (vitest) |
| Build | `npm run build` |

Uma tarefa só está pronta quando **tipos, testes e build passam** e a mudança foi vista no navegador em **375×812** e em **1280×800** (veja a skill `verificar`).

## Mapa do código

```
src/
  App.tsx                 layout (barra de cima, palco, painel/lateral), arquivos, sessão, atalhos
  editor/                 a interface do editor
    TopBar.tsx            Abrir · Desfazer · Refazer · Comparar · Explorar · Limpar tudo · ⋯ · Exportar; AppMenu; ToastHost
    EditorPanels.tsx      abas (EditorTabBar) + painéis Acabamento, Cortar, Camadas
    LooksPanel.tsx        Estilos: Filmes · Efeitos · Prontos · Meus (salvos + favoritos) e ajustes do estilo
    FilmCatalogPanel.tsx  catálogo dos filmes, embutido no painel (nunca por cima da foto)
    ToolPanel.tsx         renderiza uma lista de ToolItem (mobile: régua + uma faixa; desktop: lista)
  tools/tools.ts          FONTE ÚNICA das ferramentas (rótulo, ícone, faixa, valor, apply)
  ui/                     primitivos (Button, IconButton, SegmentedControl, ChoiceChips, ToolButton) e toast
  store/useEditorStore.ts estado (Zustand): recipe, histórico, aba atual, ações de look/camada
  store/sessionPersistence.ts  salva foto + edição no IndexedDB (sobrevive a reload/atualização)
  components/             CanvasViewport (palco, gestos, overlays), SliderControl (régua TickDial + SliderRow),
                          StudioEngineController (liga store → WebGL fora do React), ExportModal, PresetModal, StudioDialog
  engine/                 WebGL2, shaders, worker de CPU, export em blocos, LUTs, miniaturas
  effects/                catálogo de filmes (`PICKABLE_FILMS` = os que aparecem; `retired` = repetidos escondidos, mantidos para edições antigas), efeitos (registry; `PICKABLE_EFFECTS` e `retired` como nos filmes), Prontos (presets). Mudou o padrão de um efeito? Registre o antigo em `V2_EFFECT_DEFAULTS` (`recipeCodec.ts`), senão links antigos abrem diferentes, limites dos controles
```

## Modelo do editor (não quebrar)

- **Abas:** `editorTab` = `looks | texture | crop | layers` (na tela: Estilos, Acabamento, Cortar, Camadas). Trocar de aba nunca muda o tamanho da foto.
- **Foco em estilos:** ajustes globais na tela são só Brilho, Contraste, Saturação e Temperatura (`buildQuickAdjustTools`). Não traga de volta Curva, Cor por faixa, Conta-gotas, Sombras/Altas luzes nem importação de LUT sem o dono pedir. O motor ainda lê esses valores e camadas LUT de sessões antigas.
- **Looks:** tocar num look **substitui** o look da camada selecionada (`applyFilmLook`, `applyEffectLook`; retornam `applied | added | same | removed | limit`). Empilhar só acontece com `setAddingLayer(true)` ("Adicionar camada"). Não existe mais modo "1×/Pilha", prévia pendente nem botão "+".
- **Histórico:** chame `commitSnapshot()` **uma vez por gesto** (início do arrasto da régua, troca discreta). Ações como `resetPre`, `resetAll`, `removeLayer`, `applyFilmLook` já registram sozinhas.
- **Ferramentas:** para criar ou mudar um controle, edite `src/tools/tools.ts`. Mobile e desktop usam a mesma definição; não crie controles soltos em componentes (skill `nova-ferramenta`).
- **Ação destrutiva = toast com "Desfazer"** (`toast(msg, { label: 'Desfazer', run: undo })`).
- **Sem foto:** o app começa vazio, sem foto de exemplo. Painéis e Exportar só aparecem com uma foto aberta.
- **Motor:** `StudioEngineController` assina a store fora do React; não mova a renderização para dentro de componentes. Não mexa em shaders/pipeline sem necessidade clara (regra `motor-webgl`).

## Design (resumo de `DESIGN.md`)

- Fundo neutro escuro; **a foto é a única coisa colorida**. Um acento fixo âmbar `#f2b53a` (`--accent`) para seleção e ação principal. Nada de cor que muda com o look, halos, glow ou blur decorativo.
- Use os tokens de `src/index.css` (`--surface-0..3`, `--ink-1..3`, `--radius-card/control/sheet`) e os primitivos de `src/ui/`. Não invente classes de pílula novas.
- Foto sem cantos arredondados e sem sombra.
- Layout celular: barra 56 px → foto → painel fixo 184 px → abas 56 px. Desktop (≥1024 px) e celular deitado: lateral de 340–360 px com os mesmos painéis.

## Skills de design e animação (`.agents/skills/`)

- **Impeccable** (`/impeccable`, ex.: `/impeccable polish`, `/impeccable audit`, `/impeccable critique`): design e usabilidade. O lançador (`scripts/impeccable`) baixa um executável do GitHub na primeira vez; se não rodar, a skill lê `PRODUCT.md` e `DESIGN.md` direto. Os hooks automáticos dela **não** estão instalados.
- **Emil Kowalski** (animação e acabamento): `emil-design-eng`, `animate`, `choreograph`, `gestures`, `animation-performance`, `animation-vocabulary`, `find-animation-opportunities`, `improve-animations`, `review-animations`, `remove-animations`, `mobile-native`, `apple-design`, `break-ui`.
- **Precedência:** `DESIGN.md`, `PRODUCT.md` e este arquivo vencem qualquer padrão dessas skills. Valem sempre: fundo neutro, acento âmbar fixo, sem glow/blur/gradiente, só `transform`/`opacity`, tokens `--dur-*`/`--ease-*`, foto nunca anima durante o arrasto, `prefers-reduced-motion`. Não adicione biblioteca (Motion, Sonner, Base UI…) sugerida por uma skill sem pedido do dono.

## Texto e acessibilidade

- Português do Brasil, linguagem simples, **frases em caixa normal** (nada de CAIXA ALTA, nada de badge em inglês). Palavras inteiras nos rótulos ("Altas luzes", não "LUZES").
- Texto mínimo 12 px; alvos de toque ≥ 44×44 px; inputs com 16 px no celular (sem zoom do iOS).
- Todo botão só de ícone tem `aria-label`; abas usam `role="tablist"/"tab"` + `aria-selected`; estado "alterado" também vai no nome acessível.
- Animações respeitam `prefers-reduced-motion`.

## Git

- Uma branch por tarefa, commits pequenos com mensagem no formato `tipo(escopo): resumo` (ex.: `fix(crop): ...`, `feat(motion): ...`).
- Não fazer push nem abrir PR sem o dono pedir.
- Não commitar `.env`, `dist/`, dados de teste.

## Onde continuar

`docs/STATUS.md` tem o que já foi feito e o **backlog priorizado** (incluindo o plano de animações). Comece por lá e atualize o arquivo ao terminar cada item. Problemas no iPhone: regra `compat-ios` e `docs/AUDITORIA-FINAL-2026-11-30.md`.
