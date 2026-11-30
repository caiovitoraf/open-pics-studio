# Status do redesign — OpenPics

Atualizado em 30/11/2026. Os IDs vêm de `docs/AUDITORIA-OPENPICS-2026-11-29.md` (a auditoria cita arquivos antigos — `MobileGridDeck`, `ControlPanel`, `EffectDock` — que já foram substituídos por `src/editor/*`; veja o mapa no `AGENTS.md`). Itens `MO-*` são novos (animação) e estão descritos aqui.

Ao terminar um item: mova-o para **Feito** com uma linha do que mudou e o commit.

## Feito

| Fase / commit | O que entrou |
|---|---|
| Fase 0 · `74fc9b8` | B1 régua 1:1 · B2 tela = export · B3 overlay da máscara · B4 prévia da moldura · B6 sessão salva (IndexedDB) · B7 export não cancela por toque fora · B18 "Tentar novamente" recria o motor |
| Fase 1 · `d3ac33e` | DS-01 sem Camaleão · DS-02 sem halo/aura · DS-03 tokens neutros · DS-07 raios · foto sem cantos |
| Fase 2 · `2889965` | UX-01 sem modos/prévia pendente · UX-02/03/04 abas + painel fixo + uma faixa · UX-05 ajustes dentro do look · ARC-02 schema único (`src/tools`) · CMP-01/02/04/05/06/07/08 · B5 · B8 · B9 · B11 · B12 · B16 · B17 |
| Fase 3 · `50416ac` | SC-08 menu ⋯ · SC-09 textos e "Salvar na galeria" · B14 catálogo não fecha ao escolher · toasts com Desfazer |
| Fase 4 · `4fdc4ce` | Desktop com lateral e os mesmos painéis · telemetria reduzida · atalhos 1–5 |
| Fase 5 · `03ece9b` | LG novo logo de cor fixa + ícones PWA · CP-01 textos · A11Y-02 mínimo 12 px · A11Y-04 `tablist` · UX-06 dica de primeiro uso · DS-10 `DESIGN.md`/`PRODUCT.md` |
| Ajustes · `038e784` | Slider desktop com captura de ponteiro (barra não some em arrasto rápido) · catálogo de filmes **dentro do painel** (foto visível) · Explorar e Limpar tudo na barra · app começa **sem foto de exemplo** |
| Ajustes · `e209b3b` | Faixa de proporções do Cortar não é mais espremida · Exportar vira ícone abaixo de 360 px · setup para agentes (`AGENTS.md`, `.agents/`) |
| Skills · (este commit) | Impeccable (design/UX) e skills de animação do Emil Kowalski em `.agents/skills/`, com regra de precedência no `AGENTS.md` |

## Backlog (ordem sugerida)

### P1

- [ ] **Teste em celular real** (iOS Safari e Android Chrome): "Salvar na galeria" (share sheet), instalar como app, reabrir e ver a sessão restaurada, régua com o dedo.
- [ ] **MO-01 · Tokens de motion** — ver seção Motion do `DESIGN.md`. Base para os itens MO seguintes.
- [ ] **MO-02 · Troca de aba** — conteúdo do painel entra com fade + deslize curto na direção da aba; o indicador âmbar desliza entre as abas.
- [ ] **MO-03 · Toque e seleção** — `ToolButton`, `LookCard`, `IconButton` e chips com "press" (escala 0,96) e seleção animada (anel aparece com escala/opacidade; ponto "alterado" entra com pop).
- [ ] **MO-04 · Toast e diálogos** — toast sobe 8 px com fade e sai com fade; `StudioDialog` sobe do fundo no celular e faz fade+escala no desktop; fundo escurece com fade.
- [ ] **PF-01 · Régua sem re-render da árvore** — hoje cada passo da régua escreve na store e reconstrói a lista de ferramentas. Atualizar o DOM da régua por ref e comitar na store por rAF; cada ferramenta assina só o próprio valor.
- [ ] **ARC-04 · Histórico por gesto na store** — trocar os `commitSnapshot()` espalhados por `beginGesture()/endGesture()`.
- [ ] **PF-02 · Tirar os `backdrop-blur` restantes** (8 ocorrências) — custo de GPU no celular.
- [ ] **SC-09/SC-10 · Exportar e Receitas no visual novo** — ainda usam bordas, pílulas e `kino-pill` antigos; refazer com os primitivos de `src/ui/`.

### P2

- [ ] **MO-05 · Catálogo e painel** — painel do celular cresce/encolhe com animação ao abrir/fechar o catálogo de filmes; cards entram em cascata curta.
- [ ] **MO-06 · Régua com inércia** — ao soltar rápido a régua continua e desacelera; vibração curta (`navigator.vibrate`, Android) ao passar pelo valor padrão.
- [ ] **MO-07 · Feedback das ações rápidas** — dado de Explorar gira; Limpar tudo e Restaurar original com transição suave da foto (crossfade de 150 ms usando um snapshot do canvas); foto nova entra com fade.
- [ ] **MO-08 · Estado vazio** — logo com o ponto âmbar "acendendo" uma vez; botão Abrir foto com destaque ao arrastar arquivo por cima.
- [ ] **PF-03 · Miniaturas sob demanda** — gerar só as visíveis primeiro (IntersectionObserver).
- [ ] **B10/PF-04 · Zoom nítido** — re-render do recorte quando o gesto de zoom para.
- [ ] **ARC-01 · Enxugar `App.tsx`** — extrair `useImageSource` e `useLutLibrary`.
- [ ] **ARC-03 · Separar estado de UI** (aba, comparar, histograma) do documento.
- [ ] **ARC-05 · Layout por CSS** em vez de trocar a árvore com `matchMedia` (girar o celular não deve perder o estado do painel).
- [ ] **ARC-06 · PWA** — `shortcuts` ("Abrir foto"), `screenshots` no manifest; erro de chunk mostra "Atualize para continuar".
- [ ] **ARC-07 · Testes** — componentes (trocar de aba não muda o palco) e E2E com Playwright em 390×844 (abrir foto → filme → régua → exportar).
- [ ] **A11Y-04** setas do teclado entre abas · **A11Y-07** revisar `prefers-reduced-motion` depois dos itens MO.

### P3 / limpeza

- [ ] Remover código morto: `src/effects/atmosphere.ts` (+ teste em `auditHardening.test.ts`), `SAMPLES`/fotos de exemplo em `ImageLoader.ts`, `saveSessionSample` em `sessionPersistence.ts`, classe `.kino-pill`.
- [ ] Apagar LUT usa `window.confirm` → trocar por confirmação no próprio app.
- [ ] **A11Y-08** pontos de clipping do histograma com texto ("Sombras estouradas").
- [ ] B19 · detalhes menores da auditoria.
