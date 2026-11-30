# Auditoria completa — OpenPics Studio

**Data:** 29/11/2026 · **Escopo:** UX, design visual, logo, bugs, acessibilidade, performance de UI, arquitetura de front-end e PWA · **Foco:** uso no celular (390×844), com desktop como secundário.

**Método:** leitura integral da UI (`src/App.tsx`, todos os componentes, store, atmosfera, CSS) e leitura dirigida do motor (render, export, loader, shaders de máscara); app rodando localmente e inspecionado em 390×844 (mobile) e 1440×900 (desktop); medições via DOM; `tsc` e `vitest` executados; detector da skill **Impeccable v4.11.1** (`impeccable audit` + `impeccable critique`) executado no código-fonte. Detalhes e limites do método no fim do documento.

---

## 0. Como usar este relatório (instruções para o agente que vai implementar)

Cole isto no Antigravity junto com o arquivo:

> Leia `docs/AUDITORIA-OPENPICS-2026-11-29.md` inteiro antes de mexer em qualquer coisa. Execute **uma fase por vez, na ordem** (Fase 0 → 5), uma branch/PR por fase. Cada item tem um ID (ex.: `B2`, `UX-07`), o arquivo e as linhas onde está o problema, o porquê e o critério de aceite. Não altere shaders nem o pipeline de render/export (`src/engine/**`) exceto onde um item mandar explicitamente. Ao terminar cada fase: `npm test`, `npx tsc -b`, `npm run build`, e teste manual em viewport 390×844 **e** num celular de verdade. Quando um item conflitar com o `DESIGN.md` atual, **este relatório vence** — o `DESIGN.md` será reescrito na Fase 1 (item `DS-10`). Use a skill Impeccable com os comandos indicados em cada fase.

Regras gerais para toda a refatoração:

1. **A foto é o produto.** Nenhum controle pode mudar o tamanho da foto ao trocar de aba ou de ferramenta.
2. **Um toque = uma ação previsível.** Nada de "modos invisíveis" que mudam o que o mesmo toque faz.
3. **O que se vê é o que se exporta.** Prévia, export, link de receita e preset salvo usam exatamente o mesmo estado.
4. **Palavras, não códigos.** Nada de "MIX", "CAOS", "SANG.", "Acab.", "1×", "HD".
5. **Interface neutra, cor só onde significa algo.** A cor da UI não muda conforme o filme.

---

## 1. Resumo executivo

### 1.1 Notas

**Impeccable `audit` (técnico) — 10/20 · Aceitável (trabalho significativo necessário)**

| # | Dimensão | Nota | Achado principal |
|---|---|---|---|
| 1 | Acessibilidade | 2/4 | Rótulos em código (`MIX`, `CAOS`), 42 ocorrências de texto 11px mono, estado só por cor (pontinhos), abas sem semântica de tab, menu mobile sem foco gerenciado |
| 2 | Performance | 3/4 | Motor muito bem isolado do React; mas o deck mobile (2.086 linhas) re-renderiza inteiro a cada tick do dial e há 17 `backdrop-blur` sobre um canvas WebGL vivo |
| 3 | Theming | 2/4 | Tokens existem, mas o acento muda a cada filme (Camaleão), superfícies azuladas, 10 usos de `amber-*` hardcoded, 20 hex literais em componentes |
| 4 | Responsivo / toque | 2/4 | Dial principal com mapeamento errado (bug que você notou), foto pula de tamanho ao trocar de aba (deck varia de 233 a 373 px), faixas horizontais cortando itens |
| 5 | Integridade da implementação | 1/4 | Duas UIs paralelas (mobile e desktop) duplicando toda a lógica de controles; `DESIGN.md` promete coisas que o código não entrega ("foto 68–72%" → medido 54%; "ribbon 1:1" → falso; "zero layout shift" → falso) |
| | **Total** | **10/20** | **Aceitável** |

**Impeccable `critique` (heurísticas de Nielsen) — 17/40 · Ruim (reforma grande de UX necessária)**

| # | Heurística | Nota | Problema-chave |
|---|---|---|---|
| 1 | Visibilidade do estado | 2 | O app tem estados invisíveis (modo Simples/Pilha, "prévia pendente") que mudam o comportamento do toque |
| 2 | Linguagem do mundo real | 1 | Abreviações e jargão por toda parte; mistura PT/EN ("Highlight Roll-off", "Split", "DISRUPT", "ORIGINAL RAW") |
| 3 | Controle e liberdade | 2 | Undo/redo bons; mas trocar Pilha→1× apaga camadas, tocar fora do sheet cancela export, não existe "Original" na faixa de Looks |
| 4 | Consistência | 1 | Cor da UI muda a cada filme; o mesmo toque faz 3 coisas diferentes conforme o modo; mobile e desktop são produtos diferentes |
| 5 | Prevenção de erros | 2 | A prévia pendente aparece na tela mas não é exportada |
| 6 | Reconhecer em vez de lembrar | 1 | Gestos escondidos (segurar foto, duplo toque no dial), códigos de 4 letras, catálogo "68" |
| 7 | Flexibilidade e eficiência | 3 | Atalhos, receitas, QR, lote, favoritos — o poder existe |
| 8 | Estética minimalista | 1 | "Sopa de pílulas": 4 faixas horizontais empilhadas, tudo com o mesmo peso visual, glow e blur decorativos |
| 9 | Recuperação de erros | 2 | Error boundary que salva a receita é ótimo; "Tentar novamente" do motor não recria o WebGL |
| 10 | Ajuda | 2 | Tela de gestos existe mas está enterrada no menu "⋯"; não há primeira experiência guiada |
| | **Total** | **17/40** | **Ruim** |

**Carga cognitiva: ALTA.** Falha em 6 de 8 itens do checklist (parede de opções, navegação escondida, jargão, ruído visual uniforme, padrão inconsistente, troca de contexto no catálogo).

### 1.2 Os 10 problemas que mais pesam

| # | Problema | Prioridade | Seção |
|---|---|---|---|
| 1 | O dial (régua de ajuste) está quebrado: o traço destacado sai de baixo da agulha e o movimento não acompanha o dedo | P0 | `B1`, `CMP-01` |
| 2 | Prévia ≠ exportação: no modo Pilha o look "em prévia" aparece na tela mas não vai pro arquivo exportado, nem pro link, nem pro preset | P0 | `B2` |
| 3 | Modelo mental confuso: modo "1×" vs "Pilha" + "prévia pendente" + botão "+" — o mesmo toque substitui, pré-visualiza ou troca a camada selecionada, sem aviso | P0 | `UX-01` |
| 4 | A cor da interface muda a cada filme escolhido (Camaleão) + halo colorido atrás da foto → app parece inconsistente e atrapalha julgar cor | P1 | `DS-01`, `DS-02` |
| 5 | A foto muda de tamanho toda vez que você troca de aba (painel de 233 a 373 px) | P1 | `B9`, `UX-03` |
| 6 | Códigos e abreviações no lugar de palavras (`MIX`, `MESCL.`, `CALOR`, `CAOS`, `Acab.`, `Másc.`, `1×`, `68`, `HD`) | P1 | `CP-01` |
| 7 | "Sopa de pílulas": até 4 faixas horizontais de chips empilhadas, todas com o mesmo estilo e peso | P1 | `DS-04`, `UX-04` |
| 8 | Perda de sessão: nada é salvo; uma atualização do PWA ou o iOS descarregando a aba faz você perder foto e edição | P1 | `B6` |
| 9 | Overlay da máscara não corresponde à máscara real (círculo vira elipse e com tamanho errado) | P1 | `B3` |
| 10 | Logo lê como ícone de "atualizar/sincronizar" e muda de cor; ícone do PWA tem outra cor | P1 | `LG-01` |

### 1.3 Diagnóstico de raiz (por que o app parece confuso e feio)

O problema não é falta de recurso — o motor é forte e o catálogo é rico. O problema é que **a interface foi construída por acúmulo de remendos**, e cada remendo trouxe um padrão novo:

1. **Estado invisível dirige o comportamento.** `studioMode`, `addLayerArmed` e `pendingLayer` (`src/store/useEditorStore.ts`) fazem o mesmo toque num look ter três resultados diferentes. O usuário não tem como saber em qual está.
2. **Não existe um sistema de componentes.** O padrão "selecionado = borda accent + fundo accent-soft" está copiado à mão **35 vezes**; `rounded-full` aparece **104 vezes**; `kino-pill` **59 vezes**. Cada tela reinventa o próprio chip, a própria lista, o próprio cabeçalho. Por isso o design parece "inconsistente".
3. **Duas UIs paralelas.** `MobileGridDeck.tsx` (2.086 linhas) e `ControlPanel.tsx` + `EffectDock.tsx` (1.857 linhas) definem os mesmos controles duas vezes, com rótulos e ordens diferentes.
4. **Decoração no lugar de hierarquia.** Glow, blur, halo colorido, sombra dupla, mono em caixa alta como "fantasia técnica". Quando tudo brilha, nada é importante.
5. **Documentação que mente.** O `DESIGN.md`/`PRODUCT.md` e os comentários em CAIXA ALTA no código ("ZERO LAYOUT SHIFT!", "NEVER PUSHES CANVAS!", "Moves 1:1 WITH the finger") afirmam propriedades que o código não tem. Isso engana o próximo agente que lê o projeto. Tem que ser corrigido junto.

---

## 2. Bugs confirmados

Legenda de evidência: **[navegador]** reproduzido no app rodando · **[medido]** medido via DOM · **[código]** confirmado lendo o código · **[inferido]** dedução do código, não reproduzido.

### B1 · P0 · Dial: o traço destacado não fica embaixo da agulha e o movimento não é 1:1 — **[navegador]**

- **Onde:** `src/components/SliderControl.tsx:188` (offset), `:193` (sweep), `:220` (cálculo do valor), `:371-386` (ticks), `:390-394` (agulha), `:357-363` (ponto de padrão).
- **O que acontece:** a régua tem 25 traços fixos. O destaque (cor accent e traços mais altos) é calculado pelo **índice do traço no array** (`dist = |i - 12|`), não pela distância até a agulha. A régua inteira só se desloca entre −68 px e +68 px (`offsetPx = ((pct-50)/50)*68`). Resultado: com Opacidade em 100%, a agulha fica no centro e o grupo destacado fica deslocado à direita, com um buraco vazio à esquerda. É exatamente o que você descreveu: "a linha ressaltada não fica no mesmo lugar".
- **Não é 1:1:** o valor anda `dx / sweepPx` (210–280 px para o range inteiro) mas a régua anda no máximo 136 px para o range inteiro. Medido: arrastei ~91 px, o valor caiu de 100% para 57%, a régua andou ~58 px. O dedo e a régua se descolam.
- **Metáfora invertida:** arrastar para a direita aumenta o valor e move os traços para a direita — então o traço sob a agulha representa um valor *menor*. Numa régua de verdade (iOS Fotos, Lightroom, Halide), você arrasta a régua e o número que passa sob a agulha é o valor.
- **Correção:** reescrever como régua real — ver especificação completa em `CMP-01`.
- **Aceite:** com qualquer valor, o traço sob a agulha é sempre o destacado; arrastar N px move a régua exatamente N px; não existe área vazia dentro da faixa; padrão marcado com ponto no próprio traço do valor padrão.

### B2 · P0 · Prévia pendente aparece na tela mas não é exportada — **[código]**

- **Onde:** a prévia é desenhada em `src/components/StudioEngineController.tsx:186-188` (`recipe + pendingLayer`). O export lê só `recipe` em `src/components/ExportModal.tsx:60` → `renderFullResolutionExport(...)`. O mesmo vale para `buildRecipeShareUrl(recipe)` (`src/components/PresetModal.tsx:61`, `:104`) e `saveCustomPreset` (`src/store/useEditorStore.ts:969-995`).
- **Repro:** Looks → toque em "1×" para virar "Pilha" → toque num filme (fica "PRÉVIA") → toque em "HD" → Baixar. O arquivo sai sem o filme que estava na tela.
- **Correção:** eliminar o conceito de prévia pendente (ver `UX-01`). Se por algum motivo ele ficar, export/link/preset devem bloquear com uma pergunta ("Adicionar Portra 400 antes de exportar?").
- **Aceite:** não existe nenhum estado em que a tela mostre algo que o export não inclua.

### B3 · P1 · Overlay da máscara radial/linear não bate com a máscara real — **[código]**

- **Onde:** overlay em `src/components/CanvasViewport.tsx:674-712` (SVG `viewBox="0 0 100 100"` com `preserveAspectRatio="none"` e `r = radius * 70`). Shader em `src/engine/shaders/common.ts:143-154` usa distância corrigida por aspecto, em unidades da altura da imagem.
- **Efeito:** em qualquer foto não quadrada o círculo desenhado vira elipse e com raio diferente do efeito aplicado; o ângulo da máscara linear também distorce. O usuário posiciona a máscara "no olho" e o efeito cai em outro lugar.
- **Correção:** desenhar o overlay em pixels reais do frame (SVG com `viewBox` = largura×altura do frame, sem `preserveAspectRatio="none"`), raio = `radius * frameHeight`, e desenhar também o anel de feather (raio ± feather/2) e qual lado recebe o efeito. Para a linear, usar o mesmo vetor `dir` do shader.
- **Aceite:** num retrato 4:5 e numa paisagem 16:9, o círculo desenhado coincide com a transição visível do efeito (teste com Feather mínimo).

### B4 · P1 · Prévia da moldura (passe-partout) mostra a foto **sem edição** e sempre em 4:5 — **[código]**

- **Onde:** `src/App.tsx:325-344` desenha `src.proxyBitmap` (a imagem original carregada) no thumbnail; `src/components/ExportModal.tsx:499` força `aspect-[4/5]` com `object-cover`, ignorando a escolha Auto/1:1/4:5.
- **Correção:** gerar o thumb a partir do render atual (o renderer usa `preserveDrawingBuffer: false`, então chamar um render dedicado em baixa resolução — o pipeline de export já tem isso — ou capturar dentro do mesmo frame do `render`). A caixa da prévia deve usar a proporção real da saída com a moldura escolhida.
- **Aceite:** ao mudar filme e abrir Exportar, a prévia mostra o filme; trocar Auto/1:1/4:5 muda a proporção da prévia.

### B5 · P1 · Trocar "Pilha" → "1×" apaga todas as camadas menos uma, sem aviso — **[código]**

- **Onde:** `src/store/useEditorStore.ts:352-369` (ramo `single` de `setStudioMode`), acionado pelo botão em `src/components/MobileGridDeck.tsx:1078-1098`.
- **Efeito:** um toque num chip de aparência inofensiva destrói o trabalho. Existe undo, mas ninguém espera que um "alternar modo" apague coisas.
- **Correção:** remover os modos (ver `UX-01`). Enquanto não for removido: pedir confirmação quando houver mais de uma camada, com o texto "Manter só ‘Portra 400’ e remover as outras 2 camadas?".

### B6 · P1 · Perda de sessão (foto + edição) — **[inferido]**

- **Onde:** nada persiste o `recipe` nem a imagem aberta. `src/main.tsx:8-11` recarrega a página em `vite:preloadError`; `vite.config.ts:51-53` usa `skipWaiting` + `clientsClaim` + `cleanupOutdatedCaches`.
- **Cenário:** você está editando; sai um deploy novo; o service worker novo ativa e limpa o cache antigo; você abre Exportar (chunk lazy com hash antigo) → falha de import → `location.reload()` → foto e edição perdidas. No iOS, trocar para o Instagram e voltar pode descarregar o PWA da memória com o mesmo resultado.
- **Correção:**
  1. Persistir a sessão: `recipe` (e histórico curto) em `localStorage`/IndexedDB com debounce de ~500 ms, e o arquivo da foto aberta (Blob) em IndexedDB. Ao abrir o app, restaurar e mostrar um toast "Edição anterior restaurada · Desfazer".
  2. Trocar o reload silencioso por um aviso "Nova versão disponível · Atualizar" quando houver edição em andamento; só recarregar sozinho quando não houver nada aberto.
- **Aceite:** recarregar a página no meio de uma edição volta exatamente para a mesma foto e o mesmo estado.

### B7 · P1 · Um toque fora do sheet (ou Esc/voltar) cancela uma exportação em andamento — **[código]**

- **Onde:** `src/components/StudioDialog.tsx:86` (`closedby="any"` + fallback de clique fora) e `src/components/ExportModal.tsx:109-118` (`handleClose` aborta).
- **Correção:** `StudioDialog` ganha a prop `dismissible={false}` usada enquanto `busy`; durante o export, o fechar vira "Cancelar exportação" explícito.

### B8 · P2 · Não dá para voltar ao "Original" pela faixa de Looks — **[código]**

- **Onde:** `src/components/MobileGridDeck.tsx:277-298` exclui `none` dos filmes rápidos; não há chip "Original". A única saída é "Limpar todas as edições" escondido no menu "⋯" (`src/App.tsx:701-714`), que também zera cor/acabamento/corte.
- **Correção:** primeiro item fixo da faixa de Looks = "Original" (thumbnail da foto sem look). Tocar nele remove o look da camada atual, sem mexer em Ajustes/Corte.

### B9 · P2 · A foto muda de tamanho ao trocar de aba — **[medido]**

- **Medição (390×844):** altura do painel inferior por aba: Looks **233 px**, Pilha **299 px**, Ajuste **327 px**, Corte **331 px**, Ajuste›Acab. **373 px**. A foto encolhe/estica a cada troca. O histograma mobile também empurra a foto (`src/components/CanvasViewport.tsx:518-552`).
- **Correção:** painel de ferramentas com **altura fixa** igual para todas as abas (ver `UX-03`); histograma vira overlay flutuante sobre a foto (canto superior), nunca uma barra que empurra layout.

### B10 · P2 · Zoom é só CSS em cima de um canvas de no máximo 1600 px — **[código]**

- **Onde:** canvas dimensionado no tamanho do proxy (`src/engine/WebGLRenderer.ts:1189-1192`, proxy de 1600 px em `src/engine/ImageLoader.ts:129`); zoom por `transform: scale()` em `src/components/CanvasViewport.tsx:637-643`.
- **Efeito:** num celular 3× DPR, a 2.2× (duplo toque) a imagem já está ampliada além dos pixels reais → borrada. Impossível avaliar grão e nitidez, que é justamente o que um app de filme precisa.
- **Correção:** ao estabilizar o zoom (>1.3×), renderizar a região visível em resolução nativa (o pipeline de tiles do export já sabe renderizar recortes com `tileOffset/tileScale`) e trocar o canvas; no gesto, manter o CSS scale.

### B11 · P2 · O app abre com CineStill 800T aplicado e mantém o look quando você abre sua foto — **[código]**

- **Onde:** `src/store/useEditorStore.ts:260-264` (`INITIAL_RECIPE`); `installImageSource` em `src/App.tsx:203-220` não mexe na receita.
- **Efeito:** a primeira coisa que o usuário vê da própria foto já está filtrada, e o chip "Looks" fica com o pontinho de "alterado" para sempre (`src/components/MobileGridDeck.tsx:1066`).
- **Decisão sugerida:** abrir sempre em "Original"; mostrar 800T só na foto de exemplo. Manter a receita ao trocar de foto é útil, mas tem que ser explícito: toast "Look ‘Portra 400’ mantido · Remover".

### B12 · P2 · Grupo de Acabamento abre num interruptor, não no ajuste — **[código]**

- **Onde:** `src/components/MobileGridDeck.tsx:627-901`: o primeiro controle de cada grupo (Grão, Halo, Bloom…) é o toggle "Ativar…", e ele ocupa o slot de 100 px sozinho, cheio de espaço vazio. Arrastar a intensidade já liga o efeito, então o toggle é redundante.
- **Correção:** cada efeito de acabamento é **uma ferramenta** com o dial de intensidade (0 = desligado). Parâmetros secundários (tamanho, limiar, raio) num "Mais opções" dentro da mesma ferramenta.

### B13 · P2 · Rótulos duplicados e conceitos repetidos — **[código]**

- `LUZES` é o código de "Altas Luzes" (`src/effects/controlSchemas.ts:22`) **e** de "Highlight Roll-off" (`src/components/MobileGridDeck.tsx:424`).
- Existem dois "Contraste" (global e "Curva S" do filme), dois "Saturação" (global e "de Emulsão"), dois "Halation" (do filme e global no Acabamento). O usuário não sabe qual mexer.
- **Correção:** no nível do filme, renomear para o que o controle faz sobre aquele look: "Intensidade do look", "Calor do filme", "Cor do filme", "Contraste do filme", "Desbotado", "Suavizar altas luzes", "Halo do filme". Halation global e do filme: manter só um ponto de controle visível (o global some quando houver filme com halation, ou vice-versa).

### B14 · P2 · Catálogo de filmes cobre a foto e fecha ao escolher — **[código]**

- **Onde:** `src/components/ui/FilmCatalogModal.tsx:150-155` (escolher = fechar), sheet de 90% da altura.
- **Efeito:** para comparar Portra 400 com Gold 200 na sua foto você abre, escolhe, fecha, olha, abre de novo, rola de novo.
- **Thumbnails borrados:** gerados a partir de um bitmap de 180 px (`src/engine/ImageLoader.ts:140`) e exibidos em cards de ~170 px CSS a 2–3× DPR, recortados no centro (`h-24 object-cover`) — vários filmes parecem iguais.
- **Correção:** ver `SC-05`.

### B15 · P2 · Corte "às cegas" e faixa de proporções cortada — **[navegador]**

- Ao arrastar para enquadrar, você só vê o que já está dentro do corte; não vê o que vai ficar de fora. O chip "2.39" fica cortado na borda direita (`src/components/MobileGridDeck.tsx:1760-1782`).
- **Correção:** ver `SC-06`.

### B16 · P2 · Segurar na foto para comparar é invisível e mal nomeado — **[código]**

- `src/components/CanvasViewport.tsx:283-291` (220 ms) e o selo "ORIGINAL RAW" em `:897-907`. Não é RAW; é o original. No mobile não há nenhum indício visual do gesto (só na tela de ajuda dentro do menu).
- **Correção:** botão de comparar dedicado na barra superior (segurar = original) + manter o gesto na foto; selo "Original".

### B17 · P2 · Toast cobre o topo da foto e dispara para quase tudo — **[código]**

- `src/App.tsx:799-812` posiciona logo abaixo do header, sobre a foto. Há **66 chamadas** de toast (`onToast`/`showToast`), inclusive para trocar cor de acento, resetar seção e empilhar camada.
- **Correção:** toast só para (a) resultado de tarefa assíncrona (export, import), (b) erro, (c) ação destrutiva com botão "Desfazer". Posição: acima do painel inferior, nunca sobre a foto. Componente com ação (`Toast` em `CMP-07`).

### B18 · P2 · "Tentar novamente" do erro de WebGL não recria o motor — **[código]**

- `src/components/CanvasViewport.tsx:593-601` chama `onRetrySample` = `loadInitialSample` (`src/App.tsx:223-238`), que só recarrega a imagem de exemplo. Se o contexto WebGL falhou, nada muda.
- **Correção:** o botão deve remontar o `StudioEngineController` (trocar a `key`) e, se falhar de novo, mostrar instrução concreta ("Ative a aceleração de hardware" / "Seu navegador não suporta WebGL2").

### B19 · P3 · Detalhes menores — **[código]**

- `src/App.tsx:722`: ternário morto `isCompactLandscape ? 'flex-row' : 'flex-row'`.
- `src/components/ExportModal.tsx:103-107`: estimativa de tamanho pode dar "~0.0 MB" em JPEG 70%.
- `src/components/ExportModal.tsx:380-385`: selo "OK" sem explicação.
- `src/effects/registry.ts:542`: "Thermal / Acid Map" está na categoria Geometria.
- `src/components/ExportModal.tsx:332`: no mobile o botão Copiar vira só ícone, sem rótulo.

---

## 3. UX: modelo de interação e arquitetura de informação

### UX-01 · P0 · Acabar com os modos "1×/Pilha", a "prévia pendente" e o botão "+"

**Hoje** (`src/store/useEditorStore.ts:341-616`, `src/components/MobileGridDeck.tsx:1078-1158`): tocar num look pode (a) substituir a única camada, (b) criar uma prévia que só vale após "+", ou (c) substituir a camada selecionada — conforme estados que não aparecem na tela.

**Novo modelo (padrão VSCO/Lightroom, que todo mundo já conhece):**

- Sempre existe uma **pilha** de camadas; na maior parte do tempo ela tem 0 ou 1 camada e o usuário nem pensa nisso.
- **Looks** edita a **camada selecionada** (por padrão, a de cima). Tocar num look **aplica na hora**. Tocar de novo no look já aplicado **abre os controles dele** (intensidade + parâmetros). Tocar em "Original" remove o look.
- Para empilhar: aba **Camadas** → "Adicionar camada" → abre o seletor de looks com um banner fixo "Escolha um look para a camada 2". Escolheu, adicionou. Sem "+" de confirmação.
- Quando há mais de uma camada, o topo do painel Looks mostra "Editando: Camada 2 · Portra 400 ▾" (toque abre a pilha).
- **Store:** remover `studioMode`, `addLayerArmed`, `pendingLayer`, `confirmPendingLayer`, `clearPendingLayer`, `setStudioMode`, `setAddLayerArmed`. Novo estado de UI: `layerPicker: { target: 'replace' | 'add' } | null`. As ações viram: `applyLook(layerId, look)`, `addLayer(look)`, `removeLook(layerId)`.
- **Aceite:** em qualquer estado, tocar num look tem sempre o mesmo resultado (aplica na camada indicada na tela). Não existe nenhum chip "1×"/"Pilha".

### UX-02 · P0 · Nova estrutura de navegação mobile

Abas inferiores, **com ícone + rótulo** (hoje são só texto, `src/components/MobileGridDeck.tsx:2028-2057`):

| Aba | Conteúdo | Substitui |
|---|---|---|
| **Looks** | Filmes, efeitos digitais, receitas salvas, favoritos | Looks + parte do menu "⋯" (Receitas) |
| **Ajustar** | Luz e cor globais: Exposição, Contraste, Altas luzes, Sombras, Temperatura, Tom, Vibrância, Saturação, Nitidez, Desfoque… | Ajuste › Cor |
| **Textura** | Grão, Halo, Bloom, Vinheta, Aberração, Linhas CRT | Ajuste › Acab. |
| **Cortar** | Proporção, endireitar, girar, espelhar | Corte |
| **Camadas** | Lista, ordem, visibilidade, opacidade, mesclagem, **máscara** da camada | Pilha + Ajuste › Camada + Ajuste › Másc. |

Por quê: hoje "Ajuste" mistura controles **da camada** (Camada, Máscara) com controles **globais** (Cor, Acabamento), em três níveis de faixas horizontais. Separar "o que é da foto" de "o que é de uma camada" resolve metade da confusão. Máscara é por camada, então mora em Camadas.

### UX-03 · P1 · Layout mobile com zonas fixas

```
┌──────────────────────────────────────┐  safe-area top
│ [Abrir]     [↶] [↷]     [◐] [Exportar]│  44 px   barra superior
├──────────────────────────────────────┤
│                                      │
│                                      │
│              FOTO                    │  flex-1  (nunca muda ao trocar de aba)
│        (sem cantos arredondados,     │
│         fundo cinza neutro)          │
│                                      │
├──────────────────────────────────────┤
│  Temperatura                 +12     │  ┐
│  ┊┊┊┊┊┊┊┊┊┊┊┊┊┊┃┊┊┊┊┊┊┊┊┊┊┊┊┊┊┊┊┊   │  │ PAINEL DE FERRAMENTA
│                                      │  │ altura FIXA ~176 px
│  (☀)   (◑)   (▲)   (▼)   (🌡)   (◐)  │  │ (igual em todas as abas)
│  Expos Contr Altas Sombr Temp  Tom   │  ┘
├──────────────────────────────────────┤
│ Looks  Ajustar  Textura Cortar Camadas│  56 px  + safe-area bottom
└──────────────────────────────────────┘
```

- **Barra superior:** Abrir foto · Desfazer/Refazer (saem da cápsula flutuante) · Comparar (segurar = original; o ícone indica) · **Exportar** (botão primário, texto). Menu "⋯" só se for necessário (ver `SC-08`).
- **Remover a cápsula flutuante** (`src/components/MobileGridDeck.tsx:1882-1990`): ela adiciona uma terceira faixa, duplica o nome do look e esconde comportamentos (o nome "800T" ora abre o catálogo, ora troca de aba). Histograma e Split vão para o menu "⋯" ou para um toggle no painel Ajustar.
- **Painel de ferramenta com altura fixa:** em todas as abas o painel tem a mesma altura. Ferramenta selecionada em cima (nome + valor + régua), lista de ferramentas embaixo (ícone + palavra). Em Looks, a mesma altura acomoda a faixa de thumbnails grandes + filtros.
- **Foto:** remover cantos arredondados de 16 px, ring e sombra do canvas (`src/components/CanvasViewport.tsx:652-655`) — o arredondamento esconde os cantos reais da imagem exportada (vinheta, moldura). Margem de 8 px, fundo neutro.
- **Aceite:** trocar entre as 5 abas não altera `getBoundingClientRect()` do canvas em 1 px sequer; foto ocupa ≥ 60% da altura em 390×844 (hoje 54%).

### UX-04 · P1 · No máximo **uma** faixa horizontal rolável por tela

Hoje, Ajuste › Acab. empilha 4 faixas: domínios (Camada/Cor/Acab./Másc.) + grupos (Grão/Halo/Bloom/Cromát./Vinheta/CRT) + slot + parâmetros (`src/components/MobileGridDeck.tsx:1325-1535`). Com a nova IA:

- Ajustar e Textura: **uma** faixa de ferramentas (ícone + palavra) e a régua acima.
- Sub-parâmetros (ex.: Grão → Tamanho, Cor) aparecem como uma segunda linha **substituindo** a faixa enquanto a ferramenta está "expandida", com botão "‹ Grão" para voltar. Nunca duas faixas ao mesmo tempo.
- Looks: filtros como **segmented control** de 3–4 opções que cabem na largura (Filmes · Efeitos · Receitas · ★), não uma faixa rolável de 6 chips + um chip de modo.

### UX-05 · P1 · Ferramentas de filme/efeito dentro do próprio look

Quando o look ativo é tocado de novo, o painel Looks mostra os controles dele no mesmo padrão de ferramenta: **Intensidade** (= opacidade da camada, primeira e padrão), depois os parâmetros do filme/efeito, com nomes em português claro. Mesclagem fica em Camadas (é coisa de usuário avançado, não precisa estar na frente de todo mundo). "‹ Looks" volta para a faixa.

### UX-06 · P2 · Primeira experiência

- Sem foto aberta (primeiro acesso): tela vazia de verdade com "Abrir foto" grande + "Usar foto de exemplo" pequeno, e uma linha de valor ("Filmes analógicos no seu celular. Nada sai do seu aparelho."). Hoje o app carrega uma foto sintética com 800T e não explica nada.
- Dicas contextuais de uma vez só (coach marks discretos, dispensáveis), no primeiro uso: "Segure ◐ para ver o original", "Toque duas vezes na régua para zerar". Guardar em `localStorage` que já foram vistas.
- A tela de "Gestos e atalhos" continua, mas acessível pelo menu e pelo `?`.

### UX-07 · P2 · Ações destrutivas e feedback

- "Restaurar original" (hoje "Limpar todas as edições", `src/App.tsx:701-714`): manter um toque, mas com toast "Edições removidas · Desfazer" de 5 s. Mesmo para remover camada e excluir preset/LUT.
- Excluir LUT da biblioteca (`src/App.tsx:315-323`) remove camadas silenciosamente → confirmar quando a LUT estiver em uso.

---

## 4. Sistema visual (design system)

Direção: **manter** o escuro, a fotografia em primeiro lugar, o espírito de laboratório analógico, Schibsted Grotesk e IBM Plex Mono. **Trocar** a decoração por hierarquia e consistência. O tom-alvo é "ferramenta profissional calma" (Halide, Darkroom, Lightroom mobile), não "painel gamer".

### DS-01 · P1 · Remover o Camaleão (acento que muda com o filme)

- **Onde:** `src/effects/atmosphere.ts:123-169`, assinatura em `src/components/StudioEngineController.tsx:67-85`, seletor de "Atmosfera" em `src/App.tsx:513-569` e `:665-699`, `UI_ACCENTS` na store.
- **Por quê:** (1) o botão primário, a seleção e a régua mudam de cor a cada filme → é a principal causa da sensação de "design inconsistente"; (2) num editor de cor, a cor da UI enviesa a percepção da foto; (3) a cor derivada às vezes fica feia (ex.: CineStill gera um teal acinzentado `#42909e` no botão principal).
- **Correção:** um único acento fixo. Recomendação: âmbar quente (algo como `#F2B53A`, o "Âmbar" atual), usado **só** para: botão primário, valor ativo na régua, agulha, indicador de seleção. Remover o seletor de 6 acentos da interface (se quiser manter, vai para uma tela de Configurações, não para o menu principal).
- A identidade do filme aparece **no próprio card/chip do filme** (as 3 cores da emulsão), não na UI inteira.

### DS-02 · P1 · Remover o halo colorido atrás da foto e o blur decorativo

- **Onde:** `.kino-stage-aura` em `src/index.css:147-154`; 17 usos de `backdrop-blur` em componentes; `box-shadow` de glow em `src/components/MobileGridDeck.tsx:1150` e `:1927`, agulha em `src/components/SliderControl.tsx:393`.
- **Por quê:** o halo tinge a área em volta da foto com a cor do filme (atrapalha julgar cor); glow de sombra sem deslocamento é decoração ("halo colorido de offset zero" é proibido pelo craft-floor da Impeccable); blur sobre um canvas WebGL que re-renderiza a cada tick custa GPU no celular.
- **Correção:** fundo do palco cinza neutro sólido; painéis sólidos; blur só no backdrop do sheet (onde ajuda a focar).

### DS-03 · P1 · Paleta neutra (sem tinta azulada)

Hoje as superfícies são azuladas (`#111218`, `#181a22`, `#222531` em `src/index.css:59-95`). Para avaliar cor, o ambiente deve ser neutro.

| Token | Valor sugerido | Uso |
|---|---|---|
| `--bg` | `#0B0B0C` | palco da foto, fundo do app |
| `--surface-1` | `#141415` | barras e painel de ferramenta |
| `--surface-2` | `#1C1C1E` | sheets, cards |
| `--surface-3` | `#262628` | hover/pressed, chips selecionados |
| `--line` | `rgba(255,255,255,0.08)` | divisores |
| `--line-strong` | `rgba(255,255,255,0.16)` | bordas de input/foco |
| `--text-1` | `#F4F4F5` | texto principal |
| `--text-2` | `#A1A1AA` | secundário |
| `--text-3` | `#71717A` | terciário (≥ 4.5:1 só em texto ≥ 18 px; para texto pequeno usar `--text-2`) |
| `--accent` | `#F2B53A` | primário, seleção, régua |
| `--on-accent` | `#111111` | texto sobre accent |
| `--danger` | `#F87171` | destrutivo |
| `--success` | `#4ADE80` | sucesso |

- Verificar contraste de cada par com uma ferramenta (o `contrastRatio` de `atmosphere.ts` pode virar um teste unitário dos tokens).
- Remover os hardcodes: `amber-400/amber-200/amber-500` (10 usos, ex. `src/components/MobileGridDeck.tsx:1381-1390`, `src/components/ControlPanel.tsx:245-257`), `bg-white/[0.13|0.14|0.15]` (7), `bg-black/55|70|75` (5), `bg-blue-400` (2), e os 20 hex literais em componentes. Criar token `--warning` para o aviso de camada oculta.

### DS-04 · P1 · Acabar com a "sopa de pílulas": hierarquia de componentes

Hoje quase todo controle é uma pílula `rounded-full` com borda de 1 px e fundo branco 7,5% (`.kino-pill`, 59 usos) — botão primário, secundário, filtro, aba, ferramenta e parâmetro têm a mesma forma. Sem forma diferente, não há hierarquia.

| Elemento | Forma | Estado selecionado |
|---|---|---|
| Botão primário (Exportar, Salvar) | retângulo 12 px de raio, fundo accent, texto escuro | — |
| Botão secundário | retângulo 12 px, fundo `--surface-3`, sem borda | — |
| Botão de ícone | 44×44 sem fundo; fundo `--surface-3` só no pressed | ícone `--text-1` + fundo `--surface-3` |
| Aba inferior | ícone 22 px + rótulo 11–12 px, sem fundo | ícone e texto `--text-1` + traço/ponto accent de 3 px |
| Ferramenta (Exposição, Grão…) | ícone 22 px em círculo 44 px + palavra embaixo | círculo com anel accent; valor ≠ padrão mostra ponto accent |
| Filtro (Filmes · Efeitos · Receitas · ★) | **segmented control** (um trilho, segmentos internos) | segmento `--surface-3` |
| Chip de filtro (famílias no catálogo) | pílula — único lugar onde pílula é a forma certa | fundo `--text-1`, texto escuro |
| Card de look | thumbnail 64–72 px, raio 10 px, nome embaixo | borda accent 2 px |

O padrão "borda accent + fundo accent-soft + texto accent" (35 cópias) some; seleção vira **um** padrão por tipo de componente.

### DS-05 · P1 · Tipografia

- Escala mobile: **12** (legenda/valor pequeno) · **13** (rótulos de ferramenta, abas) · **15** (texto, botões) · **17** (títulos de sheet) · **28–32** (valor grande da régua, mono). Desktop pode descer 1 px nos rótulos.
- **Mono só para números e unidades** (valores, dimensões, EV, °). Hoje o mono em caixa alta é usado como fantasia "técnica" em rótulos (`MIX`, `35MM`, `PRÉVIA`, `ANTES`, `DEPOIS`, `RGB HIST`, `ORIGINAL RAW`) — 50 usos de `font-mono-num`, muitos em texto. O craft-floor da Impeccable classifica isso como "monospace como fantasia".
- Fim da caixa alta com tracking em rótulos (`FILM_FAMILIES` em caixa alta em `src/effects/filmStocks.ts:11-22` vs. sentence case no resto). Tudo em sentence case.
- Eliminar `text-[11px]` (42 usos) e `text-[10px]` em favor da escala acima; nada de texto de interface < 12 px no mobile.

### DS-06 · P2 · Ícones

- `lucide-react` está ok. Padronizar: 22 px no mobile, 18 px no desktop, stroke 1.75. Hoje são 14–16 px com stroke 1.5 → finos demais no celular.
- Cada ferramenta precisa de um ícone (Exposição ☀, Contraste ◑, Altas luzes, Sombras, Temperatura 🌡, Tom, Vibrância, Saturação, Nitidez, Desfoque, Grão, Halo, Bloom, Vinheta, Aberração, CRT, Girar, Espelhar…). Definir no schema (`ARC-02`).

### DS-07 · P2 · Raios e elevação

- Foto: 0 px. Cards/thumbnails: 10 px. Botões: 12 px. Sheets: 20 px no topo. Pílula só em chips de filtro.
- Elevação declarada uma vez: sheets e menus com sombra **ou** borda, nunca as duas (hoje `dialog.studio-dialog` tem borda 1 px + sombra de 70 px, o "ghost card" que a Impeccable proíbe — `src/index.css:206-217`).

### DS-08 · P2 · Movimento

- Transições 150–200 ms, `ease-out`. Manter o `:active` sutil só em botões, não em tudo (`active:scale` aparece 26 vezes, inclusive em cards e chips).
- Sheet com entrada de baixo (já existe) e arrasto para fechar pela alça (hoje a alça em `src/components/StudioDialog.tsx:91-93` é decorativa).
- `prefers-reduced-motion`: hoje cobre só 5 seletores (`src/index.css:483-491`); garantir que todas as transições de UI respeitem, mantendo spinners.

### DS-09 · P2 · Estados completos

Todo componente interativo com: default, pressed, focus-visible, disabled, loading. Loading de thumbnails com skeleton do tamanho final (hoje o fallback é um gradiente com as cores do filme, que parece "o look" e confunde). Empty states que ensinam (ex.: Camadas vazia → "Sua foto ainda não tem camadas. Adicione um look para começar." + botão).

### DS-10 · P1 · Reescrever `DESIGN.md` e corrigir `PRODUCT.md`

- O `DESIGN.md` atual descreve "Chameleon Atmosphere", "Luminous Optical Ribbon 1:1", "zero layout shift", "foto ~65–70%". Nada disso é verdade no código. Depois da Fase 1, regenerar com `$impeccable document` refletindo os tokens e componentes novos.
- No `PRODUCT.md`, trocar o "Brand Commitments" (Kino Flux / Flux Iris / Camaleão) pela nova direção e remover as métricas falsas.
- Remover dos comentários do código as afirmações em CAIXA ALTA com "!" ("ZERO LAYOUT SHIFT!", "NEVER PUSHES CANVAS!", "100% consistent & symmetric!") — elas induzem o próximo agente a acreditar que o problema não existe.

---

## 5. Logo e identidade

### LG-01 · P1 · Diagnóstico do logo atual

- **Onde:** `src/components/ui/BrandMark.tsx`, `public/icon.svg`, PNGs em `public/`.
- **Problemas:**
  1. Dois arcos opostos com pontas arredondadas = o glifo universal de **"atualizar/sincronizar"**. Lê como um botão de recarregar, não como marca de foto/filme.
  2. O segundo arco a 52% de opacidade parece "desabilitado"; o anel a 48% some em 24 px. Em favicon (16 px) vira uma bolinha com borrão.
  3. O núcleo usa `var(--accent)` → **o logo muda de cor** a cada filme. Marca que muda de cor não é marca.
  4. `public/icon.svg` usa coral `#ff5a47`, o app abre em âmbar ou teal → o ícone instalado e o app não combinam.
  5. Três nomes para uma coisa: "OpenPics Studio", "Kino Flux", "Flux Iris" (+ "Camaleão", "Atmosfera"). Nomes internos vazaram para a interface.
  6. Wordmark "openpics" em 14 px semibold com tracking 0.12em não tem nenhum desenho próprio.

### LG-02 · Três direções para o novo símbolo (escolha uma)

1. **Fotograma** — um retângulo de proporção 3:2 (o fotograma 35 mm) com uma fileira de perfurações de cada lado; dentro, o "o" de *open* como abertura. Fala "filme" na hora, funciona em 16 px como um retângulo com furinhos.
2. **Diafragma** — uma íris de 6 lâminas desenhada como geometria de verdade (hexágono vazado), sólida, uma cor. Fala "lente/foto", é robusta em qualquer tamanho e não lê como "atualizar".
3. **Wordmark-first** — "openpics" desenhado sob medida, com o primeiro "o" como lente/fotograma e o pingo do "i" como uma luz de laboratório (safelight). O "o" sozinho vira o ícone do app.

**Requisitos para qualquer direção:** uma cor de forma + no máximo o accent fixo; nada de opacidades parciais; testado em 16, 24, 32, 48, 180 (apple-touch), 192, 512; área segura de 80% para o ícone `maskable`; PNGs gerados a partir do SVG final (não desenhados à parte); a mesma cor em `icon.svg`, `apple-touch-icon.png`, `icon-192/512`, `icon-maskable-512`, `theme_color` e no `BrandMark`.

**Nome:** usar só "OpenPics" na interface. "Kino Flux" pode ficar como nome interno do sistema de design, nunca na UI.

---

## 6. Componentes (especificações)

### CMP-01 · P0 · Régua de ajuste (substitui `TickDial`)

Comportamento:

- **Agulha fixa no centro.** A régua (traços) desliza por baixo. O valor é sempre o do traço sob a agulha.
- **Mapeamento 1:1 real:** `pxPorUnidade` fixo por ferramenta; arrastar `dx` px muda o valor em `-dx / pxPorUnidade` (arrastar para a esquerda aumenta, como iOS Fotos/Lightroom: o conteúdo acompanha o dedo). Comprimento total da régua ≈ 1,5× a largura da tela para ranges de −100 a 100 (ajuste fino sem precisar de dois dedos); ranges pequenos (0–1) usam o mesmo comprimento físico.
- **Traços desenhados pelo valor, não por índice:** traço menor a cada passo "bonito" (ex.: 1 ou 5 unidades), traço maior a cada 10%/25%, rótulos numéricos discretos nos maiores (−100, −50, 0, 50, 100). Renderizar só os traços visíveis (virtualizar) com uma `translateX` única no contêiner.
- **Destaque calculado pela distância até a agulha** (em px), não pelo índice: o traço sob a agulha é sempre o mais forte; o fade das bordas é uma máscara fixa nas laterais do contêiner.
- **Padrão:** traço do valor padrão marcado com ponto; ímã de ±1,5% do range ao passar pelo padrão + `navigator.vibrate(8)` uma vez.
- **Valor** grande acima da agulha (mono 28–32 px), com sinal para bipolares; nome da ferramenta à esquerda; botão "Zerar" só aparece quando ≠ padrão (com o espaço reservado).
- **Duplo toque** zera (manter), mas também mostrar a dica na primeira vez.
- **Extremos:** a régua para no mínimo/máximo; um "elástico" de até 24 px e volta.
- **Inércia** opcional (fase 2): ao soltar com velocidade, desacelera em ~300 ms.
- **Acessibilidade:** manter `role="slider"`, `aria-valuetext` com unidade, setas (passo), Shift+setas (5 passos), PageUp/Down, Home/End; `touch-action: none`; limpar arrasto em `pointercancel`/`lostpointercapture` (já existe).
- **Desfazer:** um snapshot por gesto (manter a lógica de `onStartDrag`, mas movida para a store — `ARC-04`).
- **Aceite:** teste unitário da função `valueFromDrag(startValue, dx, pxPorUnidade, min, max, step)`; teste manual: arraste 100 px → a régua andou 100 px e o número sob a agulha é o exibido.

### CMP-02 · Barra de ferramentas (ToolStrip)

Faixa horizontal de botões ícone+palavra (44 px de alvo, 64 px de largura), com scroll-snap, o selecionado centralizado ao tocar. Ponto accent quando o valor ≠ padrão. Um único componente usado em Ajustar, Textura, controles de look e Corte.

### CMP-03 · Sheet (substitui o uso atual de `StudioDialog` no mobile)

- Pontos de parada: 50% (meia altura, com a foto visível em cima — usado no catálogo e nas receitas) e 90%.
- Arrastar a alça para fechar/expandir.
- `dismissible` configurável (falso durante export, `B7`).
- Footer fixo com safe-area (já existe e é bom).

### CMP-04 · Segmented control

Para Filmes · Efeitos · Receitas · ★, formatos de export (JPEG · PNG · WebP), escala (Original · 2× · Largura), cor da moldura.

### CMP-05 · Card de look

Thumbnail **gerado a partir do proxy da foto em 2× do tamanho exibido** (≥ 144 px), recortado no centro da foto **inteira** (não 180 px ampliado), nome do filme embaixo em 12–13 px, sem "35MM" repetido em cada card. Estado aplicado: borda accent 2 px. Favorito: estrela pequena no canto, só quando favoritado (a ação de favoritar vai para o long-press ou para dentro dos controles do look).

### CMP-06 · Barra de abas inferior

5 itens, ícone + rótulo, altura 56 px + safe-area, fundo `--surface-1` sólido. Ponto de "alterado" só onde tem significado (Ajustar/Textura/Cortar com valores ≠ padrão). Usar `role="tablist"`/`tab`/`aria-selected` (hoje `aria-current="page"`).

### CMP-07 · Toast com ação

Uma linha, acima do painel inferior, 4 s (6 s se tiver ação), botão opcional "Desfazer"/"Ver". Fila de no máximo 1.

### CMP-08 · Biblioteca de primitivos

Criar `src/ui/` com: `Button` (primary/secondary/ghost/danger × sm/md), `IconButton`, `Chip`, `SegmentedControl`, `Sheet`, `Toast`, `TabBar`, `ToolStrip`, `RulerDial`, `Slider` (desktop), `Switch`, `Select` nativo estilizado. Nenhum componente de tela escreve classes de seleção à mão.

---

## 7. Tela a tela (mobile)

### SC-01 · Barra superior (`src/App.tsx:419-717`)

| Hoje | Problema | Novo |
|---|---|---|
| Logo + "openpics" | Ocupa ~110 px num app que é ferramenta; logo lê como "atualizar" | Sem logo no editor (logo só na tela vazia/splash) |
| "Foto" | Verbo ausente; não diz o que faz | Ícone "Abrir" (ImagePlus) com `aria-label="Abrir foto"` |
| "⋯" | Gaveta de bagunça (ver SC-08) | Mantido, enxuto |
| "HD ↗" | "HD" não é verbo; a seta ↗ sugere link externo; cor muda com o filme | "Exportar" (botão primário, accent fixo) |
| — | Undo/redo estão na cápsula flutuante | ↶ ↷ na barra superior |
| — | Comparar só por gesto escondido | Botão ◐ (segurar = original) |

### SC-02 · Palco da foto (`src/components/CanvasViewport.tsx`)

- Sem cantos arredondados/ring/sombra (`:652-655`); fundo neutro; sem aura.
- Selo de comparação: "Original" (não "ORIGINAL RAW").
- Split: rótulos "Antes"/"Depois" em sentence case.
- Histograma: overlay translúcido no canto superior esquerdo, nunca barra que empurra a foto (`:518-552`).
- Indicador de processamento CPU: manter, mas em sentence case e menor.
- Zoom: pílula de 100% ok; corrigir nitidez (`B10`).
- Máscara: corrigir overlay (`B3`); mostrar só na aba Camadas › Máscara.

### SC-03 · Looks (`src/components/MobileGridDeck.tsx:1073-1319`)

- Topo: segmented **Filmes · Efeitos · Receitas · ★** (substitui chip "1×" + 6 categorias + chip "68").
- Faixa: **Original** (primeiro, fixo) + thumbnails grandes. Filmes: favoritos primeiro, depois os destacados, por fim **"Ver todos (68)"** como último card da faixa.
- Efeitos: subfiltro por categoria dentro do catálogo de efeitos (não na faixa principal). Renomear categorias: Glitch · Retrô · Geometria · Impressão (em vez de "Geo"/"Tátil"); mover "Thermal" para a categoria certa.
- Tocar no look aplicado → controles do look (`UX-05`).
- Remover os três blocos de JSX de card duplicados (`:1186-1224`, `:1233-1271`, `:1277-1312`) em favor de `LookCard`.

### SC-04 · Ajustar e Textura (`src/components/MobileGridDeck.tsx:1321-1538`)

- Régua (`CMP-01`) + ToolStrip (`CMP-02`). Rótulos completos (`CP-01`).
- Sem domínios "Camada/Cor/Acab./Másc." — essas coisas mudaram de lugar (`UX-02`).
- Botão "Zerar tudo" da aba fica no fim da ToolStrip como última ferramenta ("Redefinir"), não como ícone solto ao lado dos domínios.
- O aviso "Camada #2 está oculta" (`:1380-1393`) vai para Camadas.

### SC-05 · Catálogo de filmes (`src/components/ui/FilmCatalogModal.tsx`)

- Abrir como sheet de **meia altura**: a foto continua visível em cima.
- Tocar num filme **aplica na hora sem fechar**; "Pronto" fecha. Assim dá para comparar filmes na sua foto.
- Lista em 3 colunas no mobile com thumbs reais e nítidos (`CMP-05`); descrição longa e era só no card expandido/selecionado (hoje cada card tem nome + era + 2 linhas de descrição → muito texto, pouca foto).
- Famílias como chips em sentence case ("Negativo", "Fuji", "Cinema", "Slide", "P&B", "Instantâneo", "Experimental", "Câmera digital"), sem contadores em mono.
- Busca mantém 16 px (bom).

### SC-06 · Cortar (`src/components/MobileGridDeck.tsx:1757-1868`)

- Enquanto a aba Cortar está ativa, mostrar a foto **inteira** com a área fora do corte escurecida (60%) e a moldura do corte com alças nos cantos (corte livre) + grade de terços durante o arrasto.
- Proporções como segmented rolável que caiba inteiro ou com fade indicando mais (hoje "2.39" cortado). Rótulos: "Original · Livre · 1:1 · 4:5 · 9:16 · 3:2 · 16:9 · 2.39:1".
- "Endireitar" com a régua (`CMP-01`), Girar 90°, Espelhar H/V como ToolStrip.
- Dimensões de saída visíveis (já existe, manter).

### SC-07 · Camadas (`src/components/MobileGridDeck.tsx:1540-1754`)

- Lista vertical, camada de cima no topo (já é assim), cada linha: thumbnail, nome, visibilidade, e "⋯" com Duplicar/Remover/Solo. Reordenar por arrasto (alça) — os botões ↑↓ podem ficar no "⋯".
- Ao tocar numa camada: painel mostra **Intensidade**, **Mesclagem** (segmented com os 4 mais usados + "Mais"), **Máscara** (Nenhuma · Radial · Linear · Luz).
- "Adicionar camada" como botão primário no topo da lista → seletor de looks no modo "add" (`UX-01`).
- LUTs `.cube`: dentro do seletor de looks como aba "LUTs", com "Importar .cube".
- Hoje a lista tem `max-h-[164px]` (`:1601`) com scroll interno dentro de um painel — scroll dentro de scroll no celular. Com o painel de altura fixa, a lista é o próprio conteúdo rolável.

### SC-08 · Menu "⋯" (`src/App.tsx:614-716`)

Hoje mistura navegação, configuração e ação destrutiva: Receitas & QR, Explorar, Trocar Exemplo, Gestos & Ajuda, **6 cores de acento**, Limpar edições. Novo:

- Receitas e sincronizar
- Surpreenda-me (era "Explorar")
- Comparação dividida (toggle)
- Histograma (toggle)
- Outra foto de exemplo (só quando a foto atual for exemplo)
- Gestos e atalhos
- Restaurar original (vermelho, com desfazer)

Implementar como sheet/popover com foco gerenciado (hoje é um `div` absoluto sem foco preso; `Esc` fecha mas o foco não vai para dentro).

### SC-09 · Exportar (`src/components/ExportModal.tsx`)

- **Primário no mobile:** "Salvar na galeria" (usa `navigator.share` com o arquivo → no iOS o usuário toca "Salvar imagem"; no Android abre o compartilhamento). Secundário: "Baixar arquivo". Terciário: "Copiar". No desktop o primário continua "Baixar".
- Resumo no topo: prévia real (`B4`) + "1600 × 2000 px · JPEG · ~1,4 MB".
- "Opções" recolhido por padrão: Formato (segmented), Qualidade (só JPEG/WebP), Tamanho (Original · 2× para pixel/dither · Largura personalizada).
- "Moldura" como seção própria com prévia real e proporção correta.
- "Exportar várias fotos (ZIP)" fora do fluxo principal — mover para o menu "⋯" ou um link discreto no fim ("Aplicar em várias fotos…").
- Durante o export: não fecha ao tocar fora (`B7`), barra de progresso, botão "Cancelar".
- Título "Exportar" (não "Exportar em Alta Resolução"); subtítulo curto que não trunca: "Processado no seu aparelho."

### SC-10 · Receitas (`src/components/PresetModal.tsx`)

- Receitas viram uma aba dentro de Looks (com thumbnails das receitas aplicadas à foto atual, igual aos filmes).
- Sheet de "Salvar receita" (nome + salvar) acessível por um botão "Salvar look atual" no fim da faixa de Receitas.
- Sincronizar (link/QR) e Importar/Exportar JSON numa seção "Sincronizar" separada, para quem precisa.
- Mostrar aviso de LUT local não incluída **antes** de gerar o link, não só no toast.

### SC-11 · Estados de carregamento e erro

- "Decodificando negativo…" → "Abrindo foto…" (o texto atual é fofo mas confunde quem abriu um JPG).
- Erro de WebGL com ação que funciona (`B18`).
- Error boundary compacto (`src/components/AppErrorBoundary.tsx`) — bom; só ajustar a cópia ("Não foi possível abrir este painel" está ok).

---

## 8. Desktop

O desktop está razoável (painel à direita de 336 px, dock embaixo), mas herda os mesmos problemas de modelo e visual:

- **DT-01 · P1** — Usar o mesmo schema de ferramentas do mobile (`ARC-02`), com a mesma ordem, nomes e agrupamento. Hoje as abas são "Ajuste · Cor · Acab. · Másc. · Pilha · Corte" (`src/components/ControlPanel.tsx:162-173`) e o dock tem "Todos · 35MM (68) · Glitch · Retrô · Geometria · Tátil" (`src/components/EffectDock.tsx:16-23`).
- **DT-02 · P1** — Mesma IA: Looks (dock inferior) · Ajustar · Textura · Cortar · Camadas (painel direito com seções recolhíveis, não 6 abas em grade 3×2).
- **DT-03 · P2** — Sliders: no desktop manter slider clássico, mas com **campo numérico editável** ao clicar no valor (power user quer digitar "+12").
- **DT-04 · P2** — Barra superior desktop tem 9 botões (Foto, Exemplo, Receitas, ↶, ↷, Explorar, Reset, Atmosfera, Ajuda, HD). Reduzir para: Abrir · ↶ ↷ · Comparar · ⋯ · Exportar.
- **DT-05 · P3** — Faixa de telemetria (`src/components/CanvasViewport.tsx:398-515`) com "GL2 16F", nome do arquivo e cadeia de camadas: mover para um tooltip/painel de informações; manter só Original/Split/Histograma.

---

## 9. Microtexto (copy)

### CP-01 · P1 · Tabela de troca

| Hoje | Onde | Novo |
|---|---|---|
| HD ↗ | `App.tsx:602-609` | Exportar |
| Foto | `App.tsx:433-440` | Abrir (ícone) / "Abrir foto" no vazio |
| 1× / Pilha N | `MobileGridDeck.tsx:1097` | (removido) |
| 68 (botão de grade) | `MobileGridDeck.tsx:1169-1179` | Ver todos |
| 35MM (sob cada filme) | `MobileGridDeck.tsx:1220`, `:1267` | (remover) |
| PRÉVIA | `MobileGridDeck.tsx:1220` | (removido com UX-01) |
| Acab. / Másc. / Cromát. | `MobileGridDeck.tsx:120, 1331, 1334`; `ControlPanel.tsx:165-168` | Textura / Máscara / Aberração |
| Camada / Cor (domínios) | `MobileGridDeck.tsx:1329-1330` | (reorganizado, UX-02) |
| MIX · MESCL. · CALOR · SAT. · CURVA · FADE · LUZES · HALO | `MobileGridDeck.tsx:349-441` | Intensidade · Mesclagem · Calor · Cor · Contraste · Desbotado · Suavizar luzes · Halo |
| CAOS · SANG. · OIT. · REL. · TINTA1 · CÉL. · PASS. … | `controlSchemas.ts:136-235` | Aleatoriedade · Sangria · Detalhe · Relevo · Tinta 1 · Célula · Amostras … (palavra inteira, até ~12 caracteres; ícone ajuda) |
| ON/OFF · SIM/NÃO · RAD./LIN. · COR/MONO | `MobileGridDeck.tsx` (chips) | Ligado/Desligado como switch; Radial/Linear; Colorido/P&B |
| Explorar | `App.tsx:497`, `:638` | Surpreenda-me |
| Receitas & QR | `App.tsx:626` | Receitas |
| Trocar Exemplo | `App.tsx:649` | Outra foto de exemplo |
| Gestos & Ajuda | `App.tsx:660` | Gestos e atalhos |
| Atmosfera & Acento UI / Atmosfera Kino Flux / Camaleão | `App.tsx:527, 667`; `atmosphere.ts:18` | (removido) |
| Limpar todas as edições | `App.tsx:712` | Restaurar original |
| ORIGINAL RAW | `CanvasViewport.tsx:905` | Original |
| ANTES / DEPOIS | `CanvasViewport.tsx:816, 822` | Antes / Depois |
| Decodificando negativo… | `CanvasViewport.tsx:609` | Abrindo foto… |
| Highlight Roll-off | `MobileGridDeck.tsx:424`; `ControlPanel.tsx:402` | Suavizar altas luzes |
| Ativar Pro-Mist / Bloom | `MobileGridDeck.tsx:731` | Bloom (difusão) |
| Suavização (Feather) | `MobileGridDeck.tsx:965` | Suavidade da borda |
| Split | `CanvasViewport.tsx:481` | Dividir |
| Orig · 2.39 | `controlSchemas.ts:126, 132` | Original · 2.39:1 |
| Exportar em Alta Resolução / "Renderização dedicada na GPU — 100% local, sem upload." | `ExportModal.tsx:356-357` | Exportar / "Processado no seu aparelho." |
| Baixar HD | `ExportModal.tsx:320` | Salvar na galeria (mobile) / Baixar (desktop) |
| Enviar | `ExportModal.tsx:344` | Compartilhar |
| Selos de efeito em inglês: DISRUPT, SIGNAL, SYNTH, CINEMA, ART, OPTIC, TERM, ACID, METAL, PRINT | `registry.ts` (`badge`) | Não exibir na UI |
| Famílias em CAIXA ALTA (TODOS, NEGATIVO, FUJI / CULT, SLIDE E-6, P&B PRATA…) | `filmStocks.ts:11-22` | Sentence case: Todos, Negativo, Fuji, Slide, P&B… |

### CP-02 · Regras de escrita

- Botões são verbos ("Exportar", "Abrir", "Salvar receita"), nunca siglas.
- Português em toda a interface. Termos técnicos de fotografia que não têm tradução boa podem ficar (ISO, LUT), mas com explicação curta onde aparecem pela primeira vez.
- Toasts curtos, sem jargão de motor ("GPU", "WebGL2", "Blocos", "tiling") — isso pode ir para um "Detalhes" opcional.
- Mensagens de erro dizem o problema e a saída ("Este navegador não abre HEIC. Converta para JPG ou use o Safari." — essa já está boa, `src/engine/ImageLoader.ts:113`).

---

## 10. Acessibilidade

| ID | Prioridade | Problema | Onde | Correção |
|---|---|---|---|---|
| A11Y-01 | P1 | Chips de parâmetro anunciam só o código + valor ("MIX 100%") | `MobileGridDeck.tsx:1503-1532` | `aria-label="Opacidade, 100%"` — resolvido de vez com CP-01 |
| A11Y-02 | P1 | 42 textos de 11 px (muitos em mono caixa alta) | vários | Escala DS-05; mínimo 12 px no mobile |
| A11Y-03 | P2 | Estado "alterado" só por cor (pontinho) | abas e domínios | Incluir no nome acessível ("Ajustar, alterado") |
| A11Y-04 | P2 | Abas com `aria-current="page"` em vez de `tablist/tab/aria-selected` | `MobileGridDeck.tsx:2004, 2039`; `ControlPanel.tsx:204` | Semântica de tabs + setas para navegar |
| A11Y-05 | P2 | Menu "⋯" e seletor de acento são `div`s absolutos sem foco gerenciado | `App.tsx:525-567`, `:614-716` | Popover API ou `dialog`, foco no primeiro item, retorno de foco |
| A11Y-06 | P2 | Gestos sem alternativa visível no mobile (segurar para comparar, duplo toque para zerar) | `CanvasViewport.tsx:283-291`; `SliderControl.tsx:248-259` | Botão Comparar (SC-01) e botão Zerar (já existe) |
| A11Y-07 | P2 | `prefers-reduced-motion` parcial | `index.css:483-491` | DS-08 |
| A11Y-08 | P3 | Pontos de clipping do histograma só por cor e `title` | `CanvasViewport.tsx:522-529` | Texto alternativo "Sombras estouradas" |

Pontos positivos a manter: `<dialog>` nativo com `showModal`, rótulos em quase todos os botões de ícone, alvos de 44 px na maior parte, inputs de 16 px (sem zoom no iOS), safe-areas, `role="slider"` com teclado no dial.

---

## 11. Performance da interface

- **PF-01 · P1** — `MobileGridDeck` assina o `recipe` inteiro (`src/components/MobileGridDeck.tsx:184-233`) e recalcula todas as definições de controle (`:343-1002`) a cada tick da régua. Com o schema (`ARC-02`), cada ferramenta assina só o próprio valor (`useEditorStore(s => s.recipe.pre.exposure)`), e a régua lê/escreve fora do ciclo de render durante o arrasto (atualiza o DOM via ref e só comita no store por rAF).
- **PF-02 · P1** — 17 `backdrop-blur` (header, painel, cápsula, toast, badges) sobre um canvas WebGL que redesenha a cada tick: custo de GPU dobrado no celular. Remover (DS-02).
- **PF-03 · P2** — Thumbnails de todos os 68 filmes + 27 efeitos gerados ao abrir cada foto (`src/engine/ThumbnailGenerator.ts`): gerar sob demanda (os visíveis primeiro, `IntersectionObserver`) e em resolução certa (CMP-05).
- **PF-04 · P2** — Zoom nítido (B10) com render de recorte só quando o gesto para.
- Manter: o `StudioEngineController` (assinatura fora do React, rAF coalescendo, worker com cache por chave, tiles no export, recuperação de contexto perdido) é a melhor parte do projeto. Não reescrever.

---

## 12. Arquitetura de front-end (refatoração)

### ARC-01 · P1 · Quebrar os monólitos

- `MobileGridDeck.tsx` (2.086 linhas) → `mobile/MobileEditor.tsx` (layout) + `panels/LooksPanel.tsx`, `AdjustPanel.tsx`, `TexturePanel.tsx`, `CropPanel.tsx`, `LayersPanel.tsx`. Meta: nenhum arquivo de tela > 300 linhas.
- `ControlPanel.tsx` (1.322) + `EffectDock.tsx` (535) → os **mesmos** painéis renderizados no layout desktop (`desktop/DesktopEditor.tsx`).
- `App.tsx` (817) → `App` só monta providers/layout; header vira `TopBar`; lógica de arquivos/LUTs vai para hooks (`useImageSource`, `useLutLibrary`).

### ARC-02 · P1 · Schema único de ferramentas

Criar `src/tools/schema.ts` com uma lista declarativa:

```ts
interface ToolDef {
  id: string;                 // 'pre.exposure'
  group: 'adjust' | 'texture' | 'look' | 'crop' | 'layer';
  label: string;              // 'Exposição'
  icon: LucideIcon;
  kind: 'range' | 'toggle' | 'choice' | 'color';
  min?: number; max?: number; step?: number; unit?: string; bipolar?: boolean;
  default: number | boolean | string;
  read: (doc: EditorRecipe, layer?: EffectLayer) => number | boolean | string;
  write: (value) => RecipePatch;          // patch puro, aplicado pela store
  visibleWhen?: (ctx) => boolean;
  children?: ToolDef[];                   // sub-parâmetros (ex.: Grão → Tamanho)
}
```

`PRE_SLIDER_SPECS`, `FILM_BOUNDS`, `POST_BOUNDS`, `MASK_BOUNDS` e os `params` do `registry` alimentam esse schema. Mobile e desktop só renderizam. Isso apaga ~1.000 linhas duplicadas e garante nomes/ordem iguais nas duas plataformas.

### ARC-03 · P1 · Separar documento de UI na store

- `useDocumentStore`: `recipe`, `history`, ações de edição. Persistido (B6).
- `useUiStore`: aba atual, ferramenta selecionada, sheets abertos, comparar, histograma, zoom.
- Remover da store os estados de modo (`UX-01`) e `activeTab` sincronizado à mão entre mobile/desktop (`src/components/MobileGridDeck.tsx:309-340`).

### ARC-04 · P1 · Histórico por gesto dentro da store

Hoje a UI precisa lembrar de chamar `commitSnapshot()` antes de editar (37 chamadas espalhadas; `updatePre/updatePost/updateCrop` não registram histórico sozinhos, `src/store/useEditorStore.ts:864-871`). Trocar por `beginGesture()` / `endGesture()` (régua, arrasto de máscara, pan de corte) e ações discretas que registram sozinhas. Esquecer um `commitSnapshot` deixa de ser possível.

### ARC-05 · P2 · Layout por CSS, não por troca de árvore

`useViewportLayout` (`src/App.tsx:53-78`) troca componentes inteiros por `matchMedia` + `resize`. Ao girar o celular, a árvore desmonta e remonta (perde scroll, ferramenta selecionada). Com os painéis compartilhados, o layout muda por CSS (grid areas) e o estado vive na `useUiStore`.

### ARC-06 · P2 · PWA

- B6 (persistência + aviso de atualização).
- Manifest: `orientation: 'any'` ok; adicionar `screenshots` e `shortcuts` ("Abrir foto") para a instalação ficar mais "app".
- Garantir que todos os chunks lazy que podem ser abertos durante a edição (Export, Receitas, Catálogo) estejam no precache e que um erro de import mostre "Atualize para continuar" em vez de recarregar sozinho.

### ARC-07 · P2 · Testes

Hoje: 2 arquivos, 19 testes, todos no motor (passam; `tsc` limpo). Adicionar:

- Unitários: `valueFromDrag` da régua, schema de ferramentas (read/write ida e volta), reducer de camadas sem modos, persistência de sessão.
- Componentes (Testing Library): trocar de aba não muda o tamanho do palco; aplicar look → export recebe o mesmo `recipe`.
- E2E (Playwright, viewport 390×844 com toque): abrir foto → aplicar filme → ajustar exposição pela régua → exportar.

---

## 13. Roteiro de execução

Cada fase = uma branch + PR. Não começar a próxima sem a anterior testada no celular.

### Fase 0 — Bugs que quebram confiança (sem redesign)
`B1` régua (versão nova já com CMP-01) · `B2` prévia ≠ export · `B3` overlay de máscara · `B4` prévia da moldura · `B5` troca de modo destrutiva (paliativo: confirmação) · `B7` export cancelado por toque fora · `B6` persistência de sessão + aviso de atualização · `B18` retry do motor.
**Impeccable:** `$impeccable harden` (estados de erro, borda e persistência).
**Aceite:** os critérios de cada item + `npm test` + teste em celular real.

### Fase 1 — Fundação visual
`DS-01` remover Camaleão · `DS-02` remover aura/blur/glow · `DS-03` tokens neutros · `DS-05` tipografia · `DS-06` ícones · `DS-07` raios/elevação · `CMP-08` primitivos em `src/ui/` · `DS-10` reescrever `DESIGN.md`/`PRODUCT.md`.
**Impeccable:** `$impeccable quieter` → `$impeccable typeset` → `$impeccable document`.

### Fase 2 — Nova experiência mobile
`UX-01` sem modos · `UX-02` nova IA · `UX-03` zonas fixas · `UX-04` uma faixa por tela · `UX-05` controles do look · `CMP-01..07` · `SC-01..07` · `ARC-01..04` (os painéis nascem já sobre o schema).
**Impeccable:** `$impeccable shape` (planejar o fluxo antes do código) → `$impeccable layout` → `$impeccable adapt` → `$impeccable distill`.

### Fase 3 — Fluxos secundários
`SC-08` menu · `SC-09` exportar · `SC-10` receitas · `SC-05` catálogo · `SC-11` estados · `UX-07` destrutivos com desfazer · `B8`–`B17`.
**Impeccable:** `$impeccable distill` → `$impeccable clarify`.

### Fase 4 — Desktop no mesmo sistema
`DT-01..05` · `ARC-05` · `PF-01..04`.
**Impeccable:** `$impeccable adapt` → `$impeccable optimize`.

### Fase 5 — Identidade, copy, onboarding e polimento
`LG-01/02` logo + ícones PWA · `CP-01/02` copy completa · `UX-06` primeira experiência · `A11Y-01..08` · `ARC-06/07`.
**Impeccable:** `$impeccable clarify` → `$impeccable onboard` → `$impeccable polish` → reexecutar `$impeccable audit` e `$impeccable critique` para comparar com 10/20 e 17/40.

---

## 14. Checklist de QA manual (celular, ao fim de cada fase)

1. Abrir uma foto da galeria (JPG retrato 4:5 e paisagem 3:2; HEIC no iPhone).
2. Trocar entre todas as abas: a foto não muda de tamanho.
3. Aplicar um filme, tocar de novo, ajustar Intensidade pela régua: o traço sob a agulha é sempre o destacado e acompanha o dedo.
4. Duplo toque na régua → volta ao padrão.
5. Segurar ◐ → aparece "Original"; soltar → volta.
6. Adicionar segunda camada pela aba Camadas; aplicar máscara radial; o círculo desenhado coincide com o efeito.
7. Cortar 4:5, endireitar 3°, arrastar o enquadramento vendo a área de fora.
8. Exportar → "Salvar na galeria" → conferir que o arquivo tem exatamente o que estava na tela, incluindo moldura.
9. Tocar fora do sheet durante o export → não cancela.
10. Trocar para outro app por 1 minuto e voltar / recarregar a página → mesma foto e mesma edição.
11. Undo/redo em cada tipo de edição (um passo por gesto).
12. Girar para paisagem e voltar: ferramenta selecionada continua a mesma.
13. VoiceOver/TalkBack: abas, ferramentas e régua anunciam nome e valor.

---

## 15. O que está bom (manter)

- **Motor gráfico:** `StudioEngineController` fora do ciclo do React, coalescência por rAF, worker com cache para efeitos CPU, export em tiles sem emenda, recuperação de contexto WebGL perdido, proxy de 1600 px para fluidez.
- **Privacidade e offline:** tudo local, LUTs em IndexedDB, receita compactada em link/QR, saneamento de receitas (`recipeCodec`).
- **Conteúdo:** 68 filmes com era, descrição e cores da emulsão — é a alma do produto; o redesign deve dar mais espaço visual a isso, não menos.
- **Detalhes de plataforma:** `<dialog>` nativo, inputs de 16 px, safe-areas, `overscroll-behavior: none`, alvos de 44 px, fluxo de "Compartilhar agora" quando a ativação do usuário expira no iOS, mensagem clara para HEIC.
- **Robustez:** error boundary que salva a receita, histórico com snapshot por gesto (a ideia é boa; só precisa morar na store).
- **Saúde atual:** `tsc` sem erros; 19/19 testes passando.

---

## 16. Notas de execução da auditoria

- **Skill:** Impeccable v4.11.1 (`audit` + `critique`). Contexto carregado com `impeccable context` (PRODUCT.md e DESIGN.md do projeto). Existe versão mais nova (v4.12.0) — rode `npx impeccable update` antes de começar a implementação.
- **Independência das avaliações:** feito em contexto único (sem sub-agentes), revisão de design e evidências de navegador/detector cruzadas por mim. Não houve sub-agentes isolados como a skill sugere para o `critique`.
- **Detector:** `impeccable detect --json src` → **0 achados**. O detector lê marcação; em TSX com Tailwind ele não pega a maior parte dos problemas acima — "0 achados" não significa "limpo". Overlay do detector no navegador **não** foi injetado.
- **Navegador:** Chromium do app Claude, emulação 390×844 (DPR 2) e 1440×900. Interações por clique/arrasto de mouse; **toque real não foi sintetizado**. **Não testado:** iPhone/Safari real, Android real, PWA instalado, export de arquivo grande, HEIC, LUT `.cube`, lote ZIP, QR entre aparelhos.
- **Medições:** alturas do painel por aba e do canvas via `getBoundingClientRect`; mapeamento da régua medido arrastando ~91 px (valor 100% → 57%; régua andou ~58 px).
- **Verificações de código:** `npx tsc -b --noEmit` (ok) e `npx vitest run` (2 arquivos, 19 testes, ok).
- **Arquivo criado fora do relatório:** `.claude/launch.json` (config para subir o servidor de dev na porta 5199 durante a auditoria).
