# Auditoria de evolução — OpenPics Studio

**Data:** 30/11/2026 · **Escopo:** só leitura (nenhum código alterado; `docs/STATUS.md` intacto) · **Base avaliada:** commit `bb4b8e1` · **Verificação técnica:** `npx tsc --noEmit -p .` limpo; `npm test` 3 arquivos, 26/26 testes passando; app testado ao vivo em Chromium (`http://localhost:5198`) em 375×812*, 320×568 e 1280×800; colorimetria dos 68 filmes medida nos pixels das duas fotos de teste (`carro-deserto.jpg` e `retrato.jpg`, esta última processada só em memória, sem cópia e sem captura).

---

## Resumo em 5 linhas

1. **O salto desde 29/11 é real e visível:** o editor neutro de painel fixo (0 px de salto de layout entre abas), sem Camaleão, sem modos "1×/Pilha" e com schema único (`src/tools/tools.ts`) já parece uma ferramenta séria (Impeccable `audit` subiu de **10/20 → 15/20**; `critique` de **17/40 → 29/40**).
2. **O maior problema hoje está na alma do produto — os filtros:** o catálogo de 68 filmes tem clones quase idênticos (diferença < 1% de RGB entre 6 neutros e 5 P&Bs), nenhum filme traz grão próprio, a curva S em sRGB estoura céus e satura demais a pele (Gold 65%, Ektar 67%, Velvia 73%), o halation do 800T/50D/Portra 800 ignora lanternas vermelhas e mancha de laranja objetos escuros contra o céu, `Acros +R` destrói céus com faixas/manchas e `Aerochrome` deixa a lanterna vermelha verde-limão.
3. **Segundo maior problema — buracos de uso no celular:** o botão de comparar some abaixo de 640 px, os sub-controles de máscara ficam escondidos no celular até tocar em "Máscara" uma segunda vez, não há `ToastHost` montado na tela vazia mobile (erros ao abrir foto somem em silêncio) e o corte continua "às cegas" (sem ver o que fica fora do enquadramento).
4. **Terceiro maior problema — memória e fluidez no iPhone (WebKit):** além dos itens `IOS-*` já mapeados, faltam três riscos graves descobertos no código (blocos de export de 3072 px em RGBA16F passando de 200 MB de VRAM, 96 miniaturas compilando ~30 shaders já ao abrir a foto e risco de loop de travamento ao restaurar foto gigante do IndexedDB).
5. **Próximo passo certo:** instrumentar e blindar iPhone (`IOS-05/03/01/02/13`), consertar os bugs reais de UI/máscara/régua (`PF-01`), elevar a ciência de cor + 12 filmes essenciais com grão/halation corrigidos e só então entrar em animações (`MO-*`) e novas features.

---

## 1. Saúde atual do editor (comparação com 29/11)

### 1.1 Notas Impeccable (`audit` e `critique`)

**`impeccable audit` (técnico): 15/20 · Bom** *(era 10/20 em 29/11)*

| # | Dimensão | 29/11 | Hoje | Principal achado restante |
|---|---|---|---|---|
| 1 | Acessibilidade | 2/4 | **3/4** | Falta `ariaLabel` no segmento `★`, setas no `tablist`, `prefers-reduced-motion` só cobre 5 seletores, `opacity-60` nos contadores do catálogo falha contraste (~3,2:1), rótulos `ANTES`/`DEPOIS` em caixa alta + mono |
| 2 | Performance | 3/4 | **3/4** | Motor WebGL isolado continua excelente; mas `PF-01` (régua re-renderiza árvore), 9 `backdrop-blur` (8 no palco + 1 no backdrop do dialog), `will-change-transform` fixo no palco e 96 miniaturas geradas de uma vez no boot da foto |
| 3 | Theming | 2/4 | **3/4** | Paleta neutra e acento âmbar funcionando muito bem; mas `ExportModal` e `PresetModal` ainda usam visual antigo (`kino-pill`, bordas accent), `MenuGroup` (`--surface-2`) some em cima do `StudioDialog` (`--surface-2`), e restam hex/cores soltos (`#2f2f32`, `bg-white`, `bg-blue-400`, `bg-black/55`) |
| 4 | Responsivo / toque | 2/4 | **3/4** | Zero layout shift entre as 5 abas e 320 px sem overflow horizontal; mas alvos < 44 px em `SegmentedControl` (32 px), `ChoiceChips` (36 px), `Button sm` (36 px) e estrela do catálogo (36 px); falta `touch-action: manipulation` e `select-none` nos botões |
| 5 | Integridade | 1/4 | **3/4** | Schema único real em `src/tools/tools.ts`, mesma UI em celular e desktop; mas 3 bugs funcionais ativos (máscara no celular, menu ⋯ ativo sem foto, `ToastHost` ausente na tela vazia mobile) e divergência entre `DESIGN.md` e código (`TopBar` em `--surface-0`, `ExportModal` antigo) |

> **Nota do detector automático:** `impeccable detect --json` foi executado sobre `src`, `http://localhost:5198` (375×812) e `http://localhost:5198` (1280×800), retornando `[]` em todos (em TSX + Tailwind e na tela inicial vazia o detector estático não captura os problemas estruturais; todos os achados abaixo vêm de leitura de código, testes ao vivo no navegador e medição de DOM/pixels).

**`impeccable critique` (Nielsen): 29/40 · Bom** *(era 17/40 em 29/11)*

| # | Heurística | 29/11 | Hoje | Problema-chave restante |
|---|---|---|---|---|
| 1 | Visibilidade do estado | 2 | **3** | Muito melhor sem prévia pendente; mas aplicar um look é silencioso demais (sem nome/ficha nem transição), `Textura` pula para sub-menu ao tocar em `Grão` zerado e `Mais opções` funciona sem foto |
| 2 | Linguagem do mundo real | 1 | **3** | Barra e abas limpas em pt-BR; mas 27 efeitos, 18 receitas prontas e vários filmes ainda usam nomes em inglês/barras (`Dithering Studio`, `Toy Cam / Holga Lo-Fi`, `ANTES`/`DEPOIS` em caixa alta) |
| 3 | Controle e liberdade | 2 | **3** | Desfazer/Refazer + toasts com Desfazer ótimos; mas apagar receita salva (`PresetModal`) não oferece Desfazer, comparar some abaixo de 640 px e corte ainda é "às cegas" |
| 4 | Consistência e padrões | 1 | **3** | Excelente no editor principal; mas `ExportModal` e `PresetModal` destoam do resto, `MenuSwitch` tem desenho diferente de `studio-switch`, e TopBar diz "Explorar"/"Limpar tudo" enquanto o menu ⋯ diz "Surpreenda-me"/"Restaurar original" |
| 5 | Prevenção de erros | 2 | **3** | Sessão no IndexedDB e export `dismissible={false}` são ótimos; mas `AppMenu` deixa mutar receita sem foto, e `ExportModal` exibe `~-0.0 MB` em 70% |
| 6 | Reconhecer em vez de lembrar | 1 | **2** | Sub-controles da máscara ficam ocultos até um 2º toque em `Máscara`; não há indicação visual de quais ferramentas têm sub-ajustes; `Empilhar outro look` só aparece no desktop |
| 7 | Flexibilidade e eficiência | 3 | **3** | Atalhos 1–5, receitas/QR, lote ZIP e favoritos existem; faltam copiar/colar edição entre fotos, digitar número nos sliders do desktop e filtrar os 27 efeitos por categoria |
| 8 | Estética minimalista | 1 | **3** | Palco limpo, foto sem cantos nem sombra, hierarquia calma; mas barra mobile tem 7 controles apertados, `Ver todos (...` e `Importar .c...` truncam nos cards de 72 px |
| 9 | Recuperação de erros | 2 | **3** | Error boundary + retry de motor funcionam bem; mas na tela vazia mobile erros de abertura de arquivo não exibem toast (`ToastHost` não montado) e falta diagnóstico de queda no iOS (`IOS-05`) |
| 10 | Ajuda e documentação | 2 | **3** | Dica de comparar no primeiro uso + tela de gestos no menu ajudam; falta explicar a máscara (círculo atua fora por padrão) e mostrar ficha de 1 linha do filme |

**Carga cognitiva:** caiu de **ALTA (6/8 falhas)** para **MODERADA (2/8 falhas)** — os dois pontos abertos são a parede de 68 filmes (e 27 efeitos sem filtro de categoria) e a descoberta de sub-ferramentas/máscaras.

### 1.2 Sinais de alerta por persona (`critique-rubric`)

- **Casey (celular com uma mão, interrompido):** tenta comparar antes/depois na barra superior → o botão de olho sumiu (< 640 px) e a dica de segurar só aparece uma vez aos 2,5 s; quer empilhar um efeito sobre o filme → precisa sair de `Looks`, ir em `Camadas`, tocar `Adicionar` e voltar; tenta ajustar o raio da máscara `Círculo` → escolhe `Círculo` e não vê controle nenhum de tamanho.
- **Jordan (primeira vez):** abre o app → vê tela vazia bem seca ("Abra uma foto para começar"), sem ver o que o editor entrega nem poder testar com uma foto de exemplo; abre `Ver todos (68)` e vê 12 miniaturas quase iguais com nomes truncados (`Kodak UltraMax ...`, `Fujicolor Superi...`) e sem explicação do que cada filme faz.
- **Alex (usuário avançado / desktop):** clica no número `+0.35 EV` no slider para digitar `+0.5` → nada acontece; abre `Efeitos` e encara 27 cards sem filtro de categoria; abre `Exportar` no desktop e o padrão ainda é `PNG` (pesado para fotografia).
- **Riley (caçador de bordas / `break-ui`):** abre `⋯` sem foto e consegue ligar `Antes e depois` em cima da tela vazia; baixa qualidade para 70% e vê `~-0.0 MB`; importa LUT de 55 caracteres e vê o card quebrar altura e a miniatura na aba `Camadas` ficar preta.

---

## 2. Achados com ID

> Convenção de esforço: **P** (< ½ dia) · **M** (1–2 dias) · **G** (3+ dias). Não repito itens já descritos no `docs/STATUS.md`, exceto quando encontrei novo sintoma, bug não listado ou discordo da prioridade.

### 2.1 UX e fluxos (`UX-*`)

#### `UX-10` · P0 · Sub-controles de máscara não abrem no celular após escolher `Círculo`, `Degradê` ou `Por luz`
- **O que vi:** `src/editor/ToolPanel.tsx:59-63` e `src/tools/tools.ts:464-474`, reproduzido ao vivo no navegador (375×812). Com `mask.mode === 'none'`, `layer.mask` não tem `children`. Ao tocar em `Máscara` e escolher `Círculo`, o overlay aparece na foto, mas a faixa inferior continua mostrando `[Camadas, Intensidade, Mesclagem, Máscara, Descer, Duplicar, Ver só esta, Remover]`. Os controles `Tamanho`, `Suavidade da borda` e `Inverter` (ou `Ângulo` / `A partir de` / `Até`) só aparecem se o usuário descobrir sozinho que precisa tocar no botão já selecionado `Máscara` uma segunda vez.
- **Por que importa:** a máscara espacial e por luz é um dos maiores diferenciais do OpenPics (sobretudo para misturar filme + efeito digital), mas hoje parece "sem controles" no celular.
- **Proposta:** ao trocar `layer.mask` de `'none'` para qualquer modo ativo no celular, entrar automaticamente no sub-nível (`setParentId('layer.mask')`), mantendo os chips de tipo de máscara acessíveis no primeiro item (`Máscara`) e `Tamanho/Ângulo/Luz`, `Suavidade da borda` e `Inverter` logo ao lado.
- **Esforço:** P

#### `UX-11` · P1 · Na tela vazia do celular, nenhum toast de erro aparece
- **O que vi:** `src/App.tsx:462` (`{useSidebar && <ToastHost ... />}`) e `src/App.tsx:484-486` (`{!useSidebar && hasImage && (<section><ToastHost .../>...</section>)}`). No celular sem foto aberta (`!useSidebar && !hasImage`), **nenhum `<ToastHost>` é montado**.
- **Por que importa:** se o usuário escolher um arquivo HEIC não suportado ou imagem corrompida logo ao abrir o app no celular, `handleFileLoad` (`App.tsx:274`) chama `showToast(err.message)` e **nada aparece na tela**.
- **Proposta:** montar um único `<ToastHost>` dentro de `<main>` (acima da borda inferior quando sem foto, ou acima do painel quando com foto), eliminando o ramo condicional por `hasImage`.
- **Esforço:** P

#### `UX-12` · P1 · Menu `⋯` permite disparar ações de edição sem foto aberta
- **O que vi:** `src/editor/TopBar.tsx:105` e `:153-199`, reproduzido ao vivo no navegador. Sem foto aberta, `Mais opções` fica habilitado e `Surpreenda-me`, `Antes e depois lado a lado`, `Histograma` e `Restaurar original` são clicáveis. Tocar em `Surpreenda-me` cria camadas invisíveis e acende `Desfazer`; ligar `Antes e depois` desenha o divisor `ANTES / DEPOIS` em cima da tela vazia.
- **Por que importa:** quebra a confiança logo no primeiro contato e suja a receita antes mesmo de o usuário escolher uma foto.
- **Proposta:** passar `hasImage` para `AppMenu` e desabilitar (ou ocultar) itens que dependem de foto aberta (`Surpreenda-me`, `Antes e depois`, `Histograma`, `Restaurar original`, `Importar LUT`), deixando ativos apenas `Receitas e sincronização` (para abrir/importar receitas) e `Gestos e atalhos`.
- **Esforço:** P

#### `UX-13` · P1 · Comparar no celular some abaixo de 640 px e o gesto na foto fica escondido
- **O que vi:** `src/editor/TopBar.tsx:68` (`className="... max-sm:hidden"`), confirmado no navegador. Ao mesmo tempo, a barra mobile exibe `Explorar` (`Dices`) e `Limpar tudo` (`Eraser`), que **já existem dentro do menu `⋯`** com outros nomes (`Surpreenda-me` e `Restaurar original`, `TopBar.tsx:157, 191`).
- **Por que importa:** comparar antes/depois é uma ação usada dezenas de vezes por foto (muito mais frequente que "Limpar tudo"). Depender só de uma dica de 4 segundos na primeira abertura faz usuários nunca descobrirem como comparar no celular.
- **Proposta:** na barra mobile, trocar `Limpar tudo` (ação destrutiva rara, que já está em `⋯`) pelo botão `Comparar` (segurar = original), mantendo também o gesto de segurar na foto e padronizando o nome entre barra e menu (`Explorar` ou `Surpreenda-me`, um só).
- **Esforço:** P

#### `UX-14` · P1 · Corte ainda é "às cegas" (B15 sumiu do backlog)
- **O que vi:** `src/components/CanvasViewport.tsx:515-527` e `src/engine/shaders/preprocessAndFilm.ts:16-33`, reproduzido ao vivo em `Cortar → 1:1`. Ao escolher `1:1`, `4:5` ou endireitar, o canvas já recorta para a área final e esconde os pixels de fora. Não há moldura arrastável nos cantos nem área escurecida ao redor.
- **Por que importa:** enquadrar um retrato ou horizonte sem ver o que está sendo cortado fora é frustrante e fica bem abaixo do editor nativo do iPhone/Android. Este item era o `B15`/`SC-06` na auditoria de 29/11, mas acabou saindo do `docs/STATUS.md`.
- **Proposta:** na aba `Cortar`, renderizar o quadro inteiro (pré-corte) com scrim escuro de 60% sobre a área descartada, grade de terços visível ao arrastar e alças de corte livre (ou pelo menos enquadramento vendo o entorno).
- **Esforço:** G

#### `UX-15` · P1 · `Textura` pula para sub-menu ao tocar em ferramenta zerada; falta pista visual de sub-ajustes
- **O que vi:** `src/editor/ToolPanel.tsx:59-63` e `src/ui/primitives.tsx:151-182`, reproduzido ao vivo em `Textura`. Tocar em `Grão` (mesmo em `0`) substitui imediatamente toda a faixa por `[Voltar, Grão, Tamanho do grão, Grão colorido, Variação]`. Para experimentar Grão → Halo → Bloom → Vinheta no celular, o usuário precisa tocar `Voltar` a cada ferramenta. Além disso, `ToolButton` não tem nenhum ícone/chevron discreto indicando que a ferramenta abre sub-opções.
- **Por que importa:** adiciona 1 toque extra desnecessário para explorar as texturas (fluxo principal), enquanto no desktop (`ToolPanel.tsx:216`) os sub-ajustes só abrem quando `value > 0`.
- **Proposta:** no celular, 1º toque seleciona a ferramenta na faixa principal (mostrando a régua de intensidade); tocar **de novo** na ferramenta já selecionada (ou num botão pequeno "Opções" ao lado do valor quando `value > 0`) abre o sub-nível com `Voltar`. Acrescentar um indicador sutil (ex.: pequeno `›` ou 3 pontinhos) em `ToolButton` quando `hasChildren`.
- **Esforço:** P

#### `UX-16` · P2 · Falta atalho de mistura ("Empilhar outro look") dentro da aba `Looks` no celular e filtro de categoria em `Efeitos`
- **O que vi:** `src/editor/LooksPanel.tsx:193-207` e `:287-295`. No desktop há o botão `+ Empilhar outro look como nova camada` no fim de `Looks`, mas no celular ele não existe (exige ir a `Camadas → Adicionar → Looks`). Além disso, `Looks → Efeitos` joga os **27 efeitos** numa única fila horizontal/grade sem subfiltro por categoria (`Glitch`, `Retrô`, `Geometria`, `Impressão`).
- **Por que importa:** misturar filme + efeito digital é um prazer explícito do produto, e hoje o caminho no celular exige 4 toques e 2 trocas de aba, além de rolar 27 cards para achar `Risograph` ou `Cyanotype`.
- **Proposta:** (1) quando já existe camada, colocar uma ação discreta `+ Camada` alinhada à direita na `contextLine` do `LooksPanel` mobile (`LooksPanel.tsx:270`, onde hoje só há texto de dica); (2) ao selecionar `Efeitos`, oferecer filtro rápido de categoria (`Todos · Glitch · Retrô · Geometria · Impressão`) ou abrir catálogo embutido como nos filmes.
- **Esforço:** P/M

#### `UX-17` · P2 · Máscara circular não mostra qual lado recebe o efeito e fica visível o tempo todo na aba `Camadas`
- **O que vi:** `src/engine/shaders/common.ts:144-147` (`Radial: center clean by default, outer ring receives effect`) e `src/components/CanvasViewport.tsx:376-379, 550-559`. O SVG desenha 3 círculos âmbar sem preencher/indicar qual lado está ativo, e o overlay permanece sobre a foto sempre que `editorTab === 'layers'`, mesmo ao ajustar `Opacidade` ou `Mesclagem`.
- **Por que importa:** a maioria das pessoas assume que "Máscara: Círculo" aplica o efeito *dentro* do círculo (e não fora), e os 3 círculos + alça no centro do rosto atrapalham julgar o resultado quando se ajusta intensidade/mescla.
- **Proposta:** (1) exibir o guia da máscara apenas enquanto o usuário está editando `Máscara` (ou arrastando a alça) e ocultá-lo durante `Intensidade`/`Mesclagem`; (2) indicar a região mascarada com um leve rubylith/hachura translúcida apenas durante o arrasto da alça ou mostrar um rótulo curto (`Efeito fora do círculo` / `Efeito dentro do círculo` ao lado de `Inverter`).
- **Esforço:** P

#### `UX-18` · P2 · Apagar receita salva não tem "Desfazer" e `ExportModal` começa em PNG no desktop
- **O que vi:** `src/components/PresetModal.tsx:290-294` apaga uma receita customizada com toast sem ação `Desfazer` (viola a regra do `AGENTS.md`: ação destrutiva = toast com Desfazer). E `src/store/useEditorStore.ts:79-82` define `image/png` como formato inicial no desktop (gerando arquivos de 15–30 MB para fotos comuns).
- **Por que importa:** perder uma receita montada à mão por um toque errado dói; e PNG como padrão no desktop surpreende quem só quer exportar uma foto leve.
- **Proposta:** guardar a receita apagada em closure e oferecer `{ label: 'Desfazer', run: () => restorePreset(p) }` no toast; usar `image/jpeg` (qualidade 95%) como padrão inicial também no desktop (mantendo PNG a um toque para gráficos/dithering).
- **Esforço:** P

#### `UX-19` · P2 · Estado vazio seco demais + flash rápido de "Abrindo foto…" no boot limpo
- **O que vi:** `src/App.tsx:89, 185-206` inicia `isLoadingImage = true` antes de consultar o IndexedDB; sem foto salva, pisca um spinner antes da tela vazia. Na tela vazia (`CanvasViewport.tsx:452-470`), o logo usa `text-[var(--ink-3)]` (cinza apagado em vez de `#f4f4f5` do `PRODUCT.md:36`) e não explica o valor do app (filmes + efeitos + offline) nem dá um link discreto de teste.
- **Por que importa:** primeira impressão define retenção — quem abre o link pela primeira vez sem querer subir foto pessoal imediatamente não tem contexto nem amostra.
- **Proposta:** só mostrar `"Abrindo foto…"` se o IndexedDB realmente retornar uma imagem salva; usar `#f4f4f5` no anel do `BrandMark`; adicionar uma linha de proposta de valor simples ("68 filmes, efeitos e camadas. Tudo no seu aparelho, sem enviar nada.") e manter a tela limpa, sem auto-carregar foto falsa.
- **Esforço:** P

---

### 2.2 Design system, copy e `break-ui` (`DS-*`)

#### `DS-11` · P1 · `ExportModal` mostra `~-0.0 MB` (zero negativo) em qualidade 70%
- **O que vi:** `src/components/ExportModal.tsx:108-111`, reproduzido ao vivo no navegador (`"2240 × 1663 px · ~-0.0 MB"`). A fórmula `0.18 + (0.70 - 0.8) * 1.8` resulta em `-2.7e-17`, que `.toFixed(1)` formata como `"-0.0"`.
- **Por que importa:** parece bug grosseiro bem na hora de confiança máxima (exportação).
- **Proposta:** usar piso positivo realista (ex.: `Math.max(0.1, estMegapixels * (0.08 + Math.pow(options.quality, 4) * 0.42))`).
- **Esforço:** P

#### `DS-12` · P1 · `MenuGroup` e seções de `ShortcutsDialog` somem visualmente dentro de `StudioDialog`
- **O que vi:** `src/index.css:211` (`dialog.studio-dialog { background: var(--surface-2); }`), `src/editor/TopBar.tsx:206` (`MenuGroup` com `bg-[var(--surface-2)]`), `src/components/ui/ShortcutsDialog.tsx:42` (`bg-[var(--surface-2)]`) e `src/components/PresetModal.tsx:170, 267, 275, 324`. Cartões `--surface-2` em cima de fundo `--surface-2` ficam da mesma cor!
- **Por que importa:** perde o agrupamento visual entre itens normais, alternadores e a ação destrutiva `Restaurar original`.
- **Proposta:** usar `background: var(--surface-1)` no corpo de `dialog.studio-dialog` (para que os cards `--surface-2` se destaquem com contraste limpo, igual ao painel do editor) ou `--surface-3` nos grupos. Aproveitar o `SC-09/SC-10` para padronizar `MenuSwitch` com `studio-switch` (`TopBar.tsx:258-265` usa `bg-white` hardcoded).
- **Esforço:** P

#### `DS-13` · P2 · Truncamentos e quebras detectados no `break-ui` (320 px, LUT longa e catálogo)
- **O que vi** (todos reproduzidos ao vivo no navegador):
  1. `src/editor/LooksPanel.tsx:191, 221, 328` (`w-[72px]`): os próprios rótulos fixos do app truncam para **`"Ver todos (..."`** (desktop 1280 e mobile) e **`"Importar .c..."`** (320 px).
  2. `src/editor/LooksPanel.tsx:210-219, 354`: uma LUT com nome longo (`Kodak Vision3 500T 5219 Print 2383 D65 Rec709 Final`) faz o card ficar mais alto (`104 px` vs `88 px`) ao empurrar legenda `2³`; todas as LUTs mostram o mesmo swatch verde hardcoded (`#1f2937/#4ade80/#111827`) em vez de miniatura real; na aba `Camadas` (`EditorPanels.tsx:383, 402`), camadas de LUT ficam com **miniatura preta vazia**.
  3. `src/editor/FilmCatalogPanel.tsx:91, 149-150`: a faixa de chips `Família` corta `"Fuji e cult 9"` no seco (`"F..."`) sem `.dock-fade-right`; os cards usam `st.name` longo (`Kodak UltraMax ...`, `Fujicolor Superi...`) em 1 linha truncada; e o fallback de miniatura (`:145`) ainda usa `linear-gradient` colorido (que a auditoria de 29/11 mandou trocar por skeleton neutro em `DS-09`).
  4. `src/editor/LooksPanel.tsx:157`: quando o usuário tem 0 LUTs, não há aba `LUTs` nem card `Importar .cube` dentro de `Looks` (fica escondido no menu `⋯` e num ícone pequeno em `Camadas`). Quando importa 1 LUT, o `SegmentedControl` pula para 5 itens (`Filmes · Efeitos · Receitas · LUTs · ★`), ficando bem justo em 320 px (`57,6 px` por segmento).
- **O que aguentou bem no `break-ui`:** TopBar em 320 px (fecha exatamente em `320 px`, 0 px de overflow), `EditorTabBar` e ações de `Cortar` em 320 px, limite de 8 camadas (desabilita `Adicionar`, oculta `Duplicar`, badge mostra `8`, lista rola limpa), nome longo de LUT em `Camadas` (trunca sem espremer os botões `Ocultar`/`Ajustar`), foto panorâmica `3000×500` (renderiza proporcional em `359×59 px` sem quebrar nada).
- **Proposta:** usar `Ver todos` (sem `(68)` no card de 72 px) e `Importar` (ou `w-[76px]` + 2 linhas fixas com altura reservada); renderizar miniatura real das LUTs importadas no `ThumbnailGenerator` (ou pelo menos reutilizar o `thumbBitmap` com o shader `LUT_LAYER_FRAG`); adicionar `.dock-fade-right` na faixa de famílias do catálogo e exibir `st.shortName` (ou 2 linhas limpas) nos cards do catálogo; trocar o gradiente de fallback por `bg-[var(--surface-2)]` estático.
- **Esforço:** P/M

#### `DS-14` · P2 · Restos de caixa alta, mono em texto e tokens inconsistentes
- **O que vi:**
  - `src/components/CanvasViewport.tsx:699-708`: rótulos **`ANTES`** e **`DEPOIS`** ainda estão em **CAIXA ALTA + `font-mono-num`**; `:488` (`Processando…`) e `:788` (`Original`) também usam `font-mono-num` em palavras.
  - `index.html:2, 15`: `data-accent="auto"` morto e `text-[#f5f6fa]` azulado; `vite.config.ts:18`: descrição do PWA menciona `"GPU"`.
  - `src/ui/primitives.tsx:13`: `hover:bg-[#2f2f32]` hardcoded; `CanvasViewport.tsx:809`: `bg-blue-400`; `FilmCatalogPanel.tsx:160, 165`: `bg-black/55` e `#f4f4f5`; `SliderControl.tsx:130`: diz `"Resetar"` no desktop vs `"Zerar"` no celular (`:375`); `TopBar.tsx:54` usa `--surface-0` enquanto `DESIGN.md:16` documenta `--surface-1` (eu **manteria `--surface-0`** na `TopBar` porque casa perfeitamente com `theme-color: #0b0b0c` e a status bar do iPhone, e atualizaria a linha do `DESIGN.md`).
- **Por que importa:** pequenas inconsistências acumulam e enfraquecem o acabamento de ferramenta profissional calma.
- **Proposta:** limpar todos os pontos acima numa única passagem de higiene junto com `SC-09/SC-10`.
- **Esforço:** P

---

### 2.3 Experiência nativa no celular (`mobile-native`) e Acessibilidade (`A11Y-*`)

#### `A11Y-09` · P1 · Lacunas de sensação nativa no celular (`mobile-native`)
- **O que vi (verificado no código):**
  1. `src/ui/primitives.tsx:35, 60, 90, 123, 153` e `src/editor/EditorPanels.tsx:82`: botões, chips, abas e `ToolButton` não têm `user-select: none; -webkit-user-select: none` — segurar o dedo num botão no iOS seleciona o texto do rótulo.
  2. `src/index.css:168, 294, 395`: `:hover` no CSS manual (`.kino-pill:hover`, `.studio-range:hover`, `.studio-select:hover`) não está envolvido em `@media (hover: hover) and (pointer: fine)` → causa "hover grudado" após toque em celular. *(Nota: os `hover:` do Tailwind v4 já compilam com `@media (hover: hover)` automaticamente, mas os estilos manuais em `index.css` não.)*
  3. `index.html:5`: falta `interactive-widget=resizes-content` na meta `viewport` (no Android Chrome, o teclado de `Buscar filme` ou nome de receita pode cobrir a barra inferior em vez de redimensionar `100dvh`); e `src/index.css:109` não define `-webkit-text-size-adjust: 100%`.
  4. Alvos de toque < 44 px: `SegmentedControl` (`primitives.tsx:97`, `h-8` = 32 px), `ChoiceChips` (`primitives.tsx:129`, `h-9` = 36 px), `Button size="sm"` (`primitives.tsx:19`, `h-9` = 36 px), botão de busca/limpar e estrela de favorito no catálogo (`FilmCatalogPanel.tsx:62, 84, 158`, 32–36 px).
  5. **Vibração no iOS:** `SliderControl.tsx:304` (e `MO-06` no backlog) usa `navigator.vibrate(8)`. No iOS Safari, **`navigator.vibrate` não existe** — isso funciona só no Android Chrome; no iPhone, o detent magnético visual (paradinha no ponto padrão) precisa comunicar o encaixe sozinho.
- **O que precisa de aparelho real:** confirmar ausência de sticky hover, atraso de 300 ms, comportamento do teclado virtual com `FilmCatalogPanel` aberto, safe areas em iPhone com Dynamic Island/home bar e modo PWA instalado (`standalone`).
- **Proposta:** adicionar em `src/index.css` (`@layer base`): `touch-action: manipulation` em `html, body, button, [role="button"]`, `-webkit-text-size-adjust: 100%` em `html`, `user-select: none; -webkit-user-select: none` em `button, [role="button"], [role="tab"], [role="radio"]` (nunca em `body`!), encapsular os `:hover` manuais em `@media (hover: hover) and (pointer: fine)`, incluir `interactive-widget=resizes-content` em `index.html` e subir altura de toque dos controles mobile (`SegmentedControl` e `ChoiceChips` para `h-10`/`h-11` quando `pointer: coarse`).
- **Esforço:** P

#### `A11Y-10` · P2 · Contraste baixo nos contadores do catálogo, `★` sem nome acessível e `prefers-reduced-motion` incompleto
- **O que vi:**
  - `src/editor/LooksPanel.tsx:158`: `{ value: 'favorites', label: '★' }` não passa `ariaLabel: 'Favoritos'` → leitores de tela anunciam o caractere Unicode da estrela.
  - `src/editor/FilmCatalogPanel.tsx:109`: contador `<span className="... opacity-60">` sobre `--ink-2` em `--surface-2` cai para **~3,2:1** (< 4,5:1 WCAG AA).
  - `src/index.css:484-492`: `@media (prefers-reduced-motion: reduce)` cobre só 5 seletores, deixa de fora `.animate-pulse`, `TickDial` inline `transition`, `CanvasViewport` zoom transition e `Tailwind transition-*`, além de matar com `0.01ms !important` em vez de preservar fades suaves ≤ 100 ms como pede o `DESIGN.md:75`.
- **Proposta:** passar `ariaLabel: 'Favoritos'`; remover `opacity-60` nos contadores (usar `text-[var(--ink-3)]` em chips inativos e `opacity-75` sobre `--ink-1` no ativo, conferindo ≥ 4,5:1); ampliar o bloco `prefers-reduced-motion` cobrindo todas as animações/transições de movimento e trocando por fade curto ou imediato (mantendo apenas spinners de carregamento).
- **Esforço:** P

---

### 2.4 Animação e Motion (`MO-*` — `find-animation-opportunities` + `improve-animations`)

#### Auditoria do que existe hoje no código
1. **`MO-09` · P2 · `animate-pulse` infinito em `LooksPanel.tsx:348`:** contradiz o `DESIGN.md` ("nothing loops") e não respeita `prefers-reduced-motion`. Trocar por placeholder sólido `--surface-2` com fade curto (`150 ms`) quando a miniatura chegar. (**Esforço: P**)
2. **`MO-10` · P2 · `StudioDialog` usa `@starting-style` + `allow-discrete` (`index.css:221-233`) e alça decorativa (`StudioDialog.tsx:106`):** no Safari 16.4–17.4 (piso alvo do app!), `@starting-style` não roda, então sheets abrem e fecham num corte seco, e no celular o deslocamento é só `12 px` + `scale(0.985)` (comportamento de modal central, não de bottom sheet subindo da borda). Além disso, a alça cinza no topo sugere arrastar para fechar, mas não faz nada. Integrar isso ao `MO-04` com fallback por classe/WAAPI e gesto real de arrasto para fechar pela alça (descartando por velocidade `|dy|/dt > 0,11 px/ms`, nunca só por distância). (**Esforço: M**)
3. **`MO-11` · P2 · `TickDial` trava em saltos discretos e usa `160ms ease-out` genérico (`SliderControl.tsx:252, 441`):** durante o arrasto, o offset da régua é derivado do `value` já arredondado ao `step`, fazendo os traços "pularem" em vez de deslizarem 1:1 com o dedo em ferramentas de passo maior; ao soltar, volta com `ease-out` nativo (fraco). Resolver junto com `PF-01` (atualizar `transform` por `ref` em sub-pixel durante o arrasto, comitar na store por rAF e usar `--ease-out` do `DESIGN.md`). (**Esforço: M**, parte de `PF-01`)
4. **`MO-12` · P2 · Feedback sutil ao trocar de look (oportunidade de maior alavanca que não estava explícita):** hoje tocar num filme ou efeito troca o canvas instantaneamente e acende o anel âmbar sem nenhuma confirmação tátil/visual — o usuário descreveu o app como "silencioso demais".
   - **Passa no Gate do Emil:** Frequência = dezenas/dia → exige movimento quase imperceptível e rápido (`≤ 160 ms`); Propósito = *Feedback + Indicação de estado*; Orçamento = `100 ms` press (`scale(0.96)`) + `160 ms` anel de seleção + pílula/ficha discreta do nome do filme no topo ou no cabeçalho do painel (nunca bloqueando toque rápido entre filmes!). **NÃO** fazer crossfade na foto ao trocar filmes um atrás do outro (atrapalha comparar cor em sequência rápida — crossfade ≤ 150 ms só em `Explorar`, `Limpar tudo` e foto nova, exatamente como `MO-07` já limita). (**Esforço: P**)

#### Revisão crítica dos itens `MO-01…08` do backlog (e o que rejeitar)
- **Aprovar com prioridade:** `MO-01` (tokens), `MO-02` (indicador de aba com `--ease-in-out` + troca de conteúdo por toque), `MO-03` (press `0.96` em `100 ms` — lembrando de usar timing assimétrico: rápido no toque, suave na volta), `MO-04` (toast + bottom sheet com origem na borda inferior).
- **Refinar `MO-05` (catálogo expandindo o painel):** atenção de performance! Animar `height` do painel de `184 px` para `52dvh` dispara o `ResizeObserver` do `CanvasViewport` a cada frame e redimensiona a caixa do canvas WebGL em 60 fps. Em vez de animar `height` do layout, prefira transição limpa com altura final imediata + entrada suave do conteúdo do catálogo (`opacity 0→1` + `translateY(12px)→0` em `220 ms --ease-out`), e staggers de no máximo **6 cards × 25 ms** (os visíveis na primeira dobra).
- **Candidatos REJEITADOS pelo Gate (não animar):**
  - **Troca de aba via atalho de teclado `1–5` (`App.tsx:361`):** ação iniciada por teclado (100+/dia) → **zero animação** (troca instantânea quando disparada por teclado).
  - **Arrasto da régua sobre a foto:** manipulação direta → resposta 0 ms obrigatória (já no `DESIGN.md`).
  - **Histograma em tempo real (`CanvasViewport.tsx:818`):** dado funcional → zero animação decorativa.
  - **Tooltips/rótulos em sequência na barra superior:** se houver tooltips no desktop, apenas o primeiro tem delay; os seguintes devem ser instantâneos.
  - **`Card` de filme subindo/crescendo no `:hover` no celular:** proibido sem `(hover: hover) and (pointer: fine)` e desnecessário no editor.

---

### 2.5 Performance e iPhone / iOS (`PF-*` e `IOS-*`)

#### `PF-05` · P2 · `will-change-transform` permanente no wrapper da foto
- **O que vi:** `src/components/CanvasViewport.tsx:496` mantém `will-change-transform` aplicado em repouso sobre todo o palco WebGL, mesmo com `zoom === 1`.
- **Por que importa:** força o navegador (especialmente WebKit no iOS) a manter um backing store de composição extra em tamanho de tela inteira o tempo todo.
- **Proposta:** aplicar `will-change: transform` somente quando `isInteracting || zoom > 1.02`.
- **Esforço:** P

#### Novos riscos de iPhone/iOS encontrados (acrescentar aos `IOS-01…12`)

| ID | O que acontece | Onde | Proposta | Esforço |
|---|---|---|---|---|
| **IOS-13** | No export em blocos, `tileCap` é **3072 px** (`+ pad` dinâmico até ~600 px) e cada FBO (`fboPing`/`fboPong`) usa **RGBA16F (8 bytes/px)**. Um único bloco de ~3600×3600 consome **~208 MB de VRAM** (2 FBOs) + 64 MB do canvas 2D de 16 MP + textura fonte — suficiente para o Jetsam matar a aba no iPhone mesmo após `IOS-03`. | `src/engine/ExportPipeline.ts:382`, `src/engine/WebGLRenderer.ts:466` | No iOS, reduzir `tileCap` de `3072` para `1536` (corta o pico de FBO de ~208 MB para ~45 MB com impacto mínimo de tempo) e liberar `fboOriginal`/glows antes de compor a saída. | P |
| **IOS-14** | **Loop de travamento ao restaurar sessão:** `saveSessionImageFile` salva o `File` original no IndexedDB (`App.tsx:264`) e `loadSession()` reabre a foto automaticamente no próximo boot (`App.tsx:188-194`). Se uma foto de 48 MP matar a aba do iOS ao abrir ou exportar, cada tentativa de reabrir o PWA tenta recarregar a mesma foto pesada em loop. | `src/App.tsx:187-205`, `src/store/sessionPersistence.ts:98-134` | Integrar com `IOS-05`: se a marca de etapa em andamento indicar que a última sessão caiu durante `abrindo`, **não** auto-carregar a imagem salva — abrir na tela vazia com aviso e botão "Tentar reabrir última foto" / "Limpar sessão". | P |
| **IOS-15** | `ThumbnailGenerator.generateAll()` compila ~30 shaders GLSL e gera **96 miniaturas** assim que qualquer foto abre (em um contexto WebGL separado com `preserveDrawingBuffer: true`), e o lote ZIP (`runBatchExport`) mantém todos os blobs em RAM no `JSZip`. Além disso, `readUpstreamPixelsForLayer` (`WebGLRenderer.ts:1102-1153`) aloca 3 FBOs + `raw` + `flipped` juntos (~215 MB em 3200 px para `Pixel Sort`/`Floyd`). | `ThumbnailGenerator.ts:112, 159-210`, `ExportPipeline.ts:442, 747`, `WebGLRenderer.ts:1102-1153` | Priorizar `IOS-02` + `PF-03` (gerar só os ~12 filmes visíveis e descartar o contexto das miniaturas logo em seguida); no iOS, limitar `cpuDims` de `3200` para `1600` (`ExportPipeline.ts:442`) e avisar no lote ZIP se o usuário selecionar > 10 fotos no iPhone. | M |

**Revisão da ordem dos `IOS-*` da auditoria final:** a ordem base (`IOS-05 → IOS-03 → IOS-01 → IOS-06 → IOS-02 → IOS-07`) faz muito sentido, mas sugiro inserir **`IOS-13` (tileCap 1536 no iOS)** logo junto com `IOS-03` (ambos são esforço P e atacam o mesmo pico de VRAM do export), e **`IOS-14` (evitar crash-loop)** junto com `IOS-05` (usa exatamente o mesmo marcador de etapa!). Também recomendo **subir `IOS-02` + `PF-03` (miniaturas)** antes de `IOS-07`, porque gerar 96 miniaturas compilando 27 shaders digitais logo ao abrir a foto é um pico imediato em todo aparelho, mesmo antes de exportar.

---

## 3. Auditoria de filtros, filmes e efeitos (prioridade alta)

### 3.1 Resultado dos 14+ filmes nas duas fotos de teste

> **Privacidade:** `test-photos/retrato.jpg` foi lida diretamente do disco em memória apenas para medição numérica dos pixels produzidos pelo modelo exato de `preprocessAndFilm.ts` + `postprocess.ts`, **sem cópia, sem versionamento e sem captura de imagem**. Em `carro-deserto.jpg`, a renderização foi inspecionada visualmente no app ao vivo (WebGL2) e em folhas de contato comparativas.

#### Tabela comparativa — `carro-deserto.jpg` (2000×1333)
*Original: carroceria cinza neutra `[128, 128, 128]` (S=0,2%), céu suave `[222, 227, 234]` (5,5% estourado), lanterna vermelha `[188, 10, 16]`, aerofólio escuro `[56, 54, 56]`, areia `[151, 126, 103]`.*

| Filme | Carroceria (neutro) | Céu (degradê / estouro) | Lanterna + Halo / Aerofólio | Areia e sombras | Veredito visual |
|---|---|---|---|---|---|
| **Gold 200** | Amarelo forte (`[155,138,103]`, S=21%) | Quente, **40% estourado** | Vermelho vivo, sem halo | Areia muito alaranjada | Quente nostálgico, mas tinge demais metal neutro e estoura o céu |
| **Portra 400** | Bege suave (`[147,139,127]`, S=8%) | Natural creme (**4,4% estourado**) | Vermelho suave, sem estouro | Areia equilibrada, sombras abertas | **Bom** — natural, protege o céu; leve dominante bege no metal |
| **Pro 400H** | Ciano-menta leve (`[138,148,152]`, S=6%) | Limpo frio (**5,5% estourado**) | Vermelho levemente rosado/desbotado | Areia dessaturada, sombras altas | **Bom** — bem distinto dos Kodak, pastel aéreo coerente |
| **Ektar 100** | **Rosado/magenta** (`[149,130,135]`, H=344°) | Azul vivo, **24% estourado** | Vermelho super saturado | Areia cobre forte, sombras fechadas | Forte, mas puxa cinza neutro para magenta; parece perto demais de Velvia |
| **CineStill 800T** | Azul-violeta forte (`[124,138,173]`, S=23%) | **100% estourado** rosa-branco! | **BUG:** lanterna sem halo; **aerofólio vira laranja** (`[150,86,92]`)! | Areia lavada cinza-lilás | **Quebrado em cena diurna:** halation erra a lanterna e mancha o aerofólio |
| **Vision3 500T** | Azul-ardósia (`[131,139,158]`, S=13%) | Frio, **40% estourado** | Limpo, sem mancha no aerofólio | Areia fria, sombras suaves | Coerente como tungstênio sem halation, mas céu estoura demais |
| **Velvia 50** | **Rosado/magenta** (`[155,139,143]`, H=344°) | Azul-lilás, **43,5% estourado** | Vermelho com ponta magenta | Areia cobre vibrante, sombras duras | Dramático, mas cinza neutro fica rosa e estoura muito o céu |
| **Kodachrome 64** | **Avermelhado** (`[152,127,127]`, H=0,5°) | Rosado, **41,6% estourado** | Vermelho denso | Areia quente densa | Muito parecido com Ektar/Velvia nesta cena; tinge metal de rosa |
| **Tri-X 400** | Cinza levemente quente (`134`) | Limpo (**0% estourado**) | Lanterna vira cinza médio (`71`) | Bom contraste, **zero grão** | P&B limpo, mas digital demais sem grão; quase igual ao Acros 100 |
| **Delta 3200** | Cinza claro lavado (`149`) | Limpo (**0% estourado**) | Lanterna cinza claro (`95`) | Pretos bem levantados (`mntP5=91`), **zero grão** | Parece "Tri-X desbotado", não ISO 3200 — falta grão pesado |
| **Polaroid 600** | Verde-amarelado suave (`[146,151,141]`) | Creme fosco (**0% estourado**) | Vermelho lavado (`[171,50,48]`) | Sombras muito altas esverdeadas | Personalidade clara de instantâneo, mas muito "liso" digitalmente |
| **Instax** | Levemente azulado (`[139,139,146]`) | Frio, **42% estourado** | Vermelho limpo | Contraste pop | Limpo e moderno, mas quase igual ao Agfa Precisa (diff 3,4/255) |
| **Aerochrome** | **Rosa-salmão** (`[183,116,122]`, S=32%) | **100% estourado rosa-chiclete!** | **BUG:** **lanterna vermelha vira VERDE-LIMÃO** (`[44,144,12]`)! | Areia rosada | **Quebrado fora de folhagem:** troca R↔G bruta destrói céu e lanterna |
| **Digicam CCD** | Neutro-frio (`[143,141,149]`) | **91,8% estourado branco puro!** | Vermelho estalado | Microcontraste alto | **Quebrado em céu claro:** `ccdBloom` estoura todo o céu acima de 0,74 |
| **CineStill 50D** | Quase neutro (`[140,136,134]`) | 12,8% estourado | **Mancha laranja no aerofólio** (`[100,67,62]`) | Igual ao V3 50D | Única diferença real pro `V3 50D` é a mancha laranja indesejada no aerofólio |
| **Acros +R (25A)** | Cinza neutro (`125`) | **BUG GRAVE: manchas/ilhas cinza e brancas no céu!** | Lanterna quase branca (`162`) | Montanhas bem escuras (`38`) | **Banding/posterização severa** por causa de `hueLuma: -0.42` + `chromaGate` |

#### Análise em texto — `retrato.jpg` (retrato vertical, luz suave de janela)
*Original: pele clara natural pêssego (H=19,5°, S=31,8%, L=63%), parede verde-acinzentada suave (H=103° à esquerda, 90,5° à direita, S=11%), moletom preto com detalhe preservado (p5=7,9, std=6,0), canto azul saturado no topo (H=198°, S=79%), acutância natural em olhos/barba (5,58).*

- **Portra 400 (o melhor no retrato):** mantém a pele cremosa e agradável (H=26,8°, S=43,7%, L=66,5%), levemente mais dourada sem exagerar; desloca a parede verde-acinzentada na direção clássica Kodak quente/oliva (103° → 63°) sem criar faixas visíveis; levanta o moletom preto suavemente com tom neutro-quente (p5=23,1) mantendo textura; acalma o canto azul (S=49%). `Portra 160` fica ainda mais limpo e natural (S=34,4%), enquanto `Portra 800` exagera na saturação da pele (S=63%, meio bronzeada/alaranjada).
- **Pro 400H:** desloca a parede exatamente no eixo Fuji ciano-menta (103° → 154° à esquerda, 136° à direita) sem banding, e tinge o moletom de ciano escuro suave (p5=28,5); porém **dessatura demais a pele** (S cai de 31,8% para 19,5%, deixando o rosto um pouco pálido/acinzentado).
- **Gold 200:** puxa a pele para **laranja/amarelado excessivo** — a saturação mais que dobra (31,8% → **65,0%**, H=29,5°) e a parede vira amarelo-mostarda (H=54°, S=41%). Em luz suave de janela fica artificial.
- **Ektar 100 e Velvia 50:** **estragam a pele** — `Ektar` deixa o rosto vermelho-queimado de sol (H=13,6°, **S=66,8%**) e `Velvia 50` leva ao extremo magenta-vermelho (H=8,6°, **S=73,0%**), fechando o detalhe do moletom preto (p5 cai para 5,1) e saturando o canto azul para 83–84%. `Kodachrome 64` vai no mesmo caminho avermelhado (H=16,9°, S=61,2%).
- **CineStill 800T e Vision3 500T:** em luz diurna de janela, o `800T` deixa a pele **rosa-fria/magenta pálida** (H=347,6°, L=73,7%) e cria um efeito estranho na parede: o lado claro esquerdo vira lilás-rosado (H=290°, contaminado pelo halation disparando na parede clara!) enquanto o lado direito fica azul-petróleo (H=191°), com moletom bem azulado. `Vision3 500T` é bem mais controlado (sem halation falso na parede), deixando a parede ciano uniforme (169–192°) e a pele fria-pálida (S=19,9%) — faz sentido como filme de tungstênio usado no dia.
- **Tri-X 400, Delta 3200 e Acros 100:** todos preservam bem olhos e barba sem artefatos na parede, mas **a diferença entre `Tri-X` e `Acros 100` no retrato é mínima** (pele L=66,7% vs 65,1%; moletom p5=13,1 vs 8,4), e `Delta 3200` só parece mais lavado/cinza (moletom p5=32,5) sem entregar o grão grosso que o define. `Acros +R` clareia demais a pele (L=80,6% — quase estourando a testa) e esmaga o moletom preto (p5=2,7, std cai pela metade).
- **Polaroid 600, Polaroid Expired e Instax:** `Polaroid 600` entrega pele ligeiramente amarelo-oliva contida (H=30,5°, S=28,5%), sombras do moletom fortemente levantadas em verde-petróleo (p5=38,2) e azul do topo bem apagado (S=43%). `Polaroid Expired` aquece/amagentiza o moletom (p5=41,7) e apaga quase todo o azul (S=14%). `Instax` puxa a pele para rosado vivo (H=14,6°, S=38,3%), esfria a parede para verde-menta (131°), mantém o moletom escuro-frio (p5=14,6) e preserva o azul vibrante (79%).
- **Aerochrome:** na parede verde-acinzentada suave, o canal verde vira **vermelho-carmesim quase estourado (S=97,4%)** com a pele amarelo-alaranjada (H=34,4°, S=56%) e o canto azul virando roxo (285°).
- **Digicam CCD:** **o "CCD sharpness" funciona de verdade** — a acutância em olhos e barba salta de `5,58` para **`8,58` (+54%)**, dando o aspecto crocante/digital típico de compacta 2004; a pele fica levemente mais rosada e brilhante (H=15,3°, S=46,9%, L=71,2%) e o canto azul sobe para 83,9%.

---

### 3.2 Achados estruturais dos filtros (`FL-*`)

#### `FL-01` · P0 · Halation por luminância (`GLOW_EXTRACT_FRAG`) ignora luzes vermelhas e mancha objetos escuros contra céu claro
- **O que vi:** `src/engine/shaders/postprocess.ts:18-23` (`y = luma(col); soft = smoothstep(u_threshold - 0.16, u_threshold + 0.16, y)`) e `src/engine/WebGLRenderer.ts:944` (`threshold = 0.68`, `radius = 12`). Confirmado visualmente no app ao vivo (`CineStill 800T`, `Portra 800`, `50D`).
- **Por que importa:** vermelho puro tem `luma = 0,21`, logo a lanterna vermelha do carro **não gera halation**, enquanto um céu nublado claro (`luma > 0,7`) espalha um borrão laranja artificial em cima do aerofólio escuro e até na parede clara do retrato. Além disso, `film.halation` e `post.halation` coexistem como dois controles duplicados.
- **Proposta:** (1) extrair halation combinando **pico de canal / luz especular** (`max(col.r * 0.95, luma)` ou excesso de vermelho + alto contraste local de borda), com limiar mais alto (~0,82) para luz branca de céu não sangrar em silhuetas; (2) unificar o controle de halation na UI (se o filme já tem halation, o slider em `Textura` espelha/ajusta o mesmo ou avisa que o filme já tem).
- **Esforço:** M

#### `FL-02` · P0 · `hueLuma` com `chromaGate` destrói degradês suaves (`Acros +R` e `Rollei IR`)
- **O que vi:** `src/engine/shaders/preprocessAndFilm.ts:273-291` (`chromaGate = smoothstep(0.05, 0.26, hsl.y)`) e `src/effects/filmStocks.ts:1057, 1099`. Em `carro-deserto.jpg`, `Acros +R` transformou o céu suave em manchas recortadas de cinza escuro e branco puro.
- **Por que importa:** qualquer foto com céu azul claro que vai clareando até o horizonte cruza o limiar de saturação `0,05..0,26`, produzindo posterização grosseira.
- **Proposta:** em filtros ópticos P&B (`Acros +R`, `Ortho`, `Rollei IR`), fazer a resposta espectral **direto por pesos de canal RGB suaves (ou matriz linear antes da curva)** e reduzir drasticamente `hueLuma`, substituindo `rgb2hsl` descontínuo por mistura cromática suave (Oklab/YCbCr ou distância cosseno no plano croma).
- **Esforço:** M

#### `FL-03` · P1 · Curva S única em sRGB + falta de curva própria por filme estoura céus e super-satura pele
- **O que vi:** `src/engine/shaders/preprocessAndFilm.ts:240-243, 333` (`filmSCurve` aplicado em R, G, B separados em sRGB). Nos testes: 40–43% do céu estoura em Gold 200, Velvia 50, Kodachrome 64, Instax e 500T; na pele, Gold/Ektar/Velvia/Kodachrome sobem para 61–73% de saturação; e o `fade` (`:360`) esmaga os brancos linearmente (`1.0 - u_fade * 0.12`).
- **Por que importa:** é a razão principal pela qual os filmes parecem "tintas parecidas com contraste diferente" em vez de emulsões com resposta de sombra (toe) e luz (shoulder) próprias — e explica por que `Gold`, `Ektar`, `Velvia` e `Kodachrome` deixam o rosto laranja/vermelho demais.
- **Proposta:** adicionar ao modelo de filme **parâmetros de curva tonal própria** (`toe`, `shoulder`, `blackPoint` separados do `whitePoint`, e aplicar contraste preservando luminância ou com compensação de croma nas peles/altas luzes, como curvas fílmicas reais desaturam suavemente no ombro das altas luzes).
- **Esforço:** G

#### `FL-04` · P1 · Filmes sem grão próprio (ISO 50 = ISO 3200) e grão global "quadrado"
- **O que vi:** `src/effects/filmStocks.ts:24-70` não tem nenhum campo de grão (`grainIntensity`/`grainSize`/`grainColor`). `Delta 3200`, `Tri-X 400`, `Natura 1600` e `FP4 125` saem completamente lisos. E `src/engine/shaders/postprocess.ts:152-168` gera ruído uniforme por blocos (`hash12(floor(...)) - 0.5`).
- **Por que importa:** sem grão característico, a diferença entre `FP4 125`, `Acros 100`, `Tri-X 400` e `Delta 3200` (ou entre `Portra 160` e `Natura 1600`) quase desaparece — literalmente 0,5% a 1,1% de diferença de pixel!
- **Proposta:** (1) incluir perfil de grão sugerido por filme (ex.: `grainHint: { intensity, size, color }`) e ativá-lo na opção **"Receita completa"** do filme, com um interruptor rápido **"Só a cor"** nos controles do look; (2) melhorar o grão para ruído gaussiano/multi-escala (2 oitavas de hash somadas + resposta orgânica maior nos meios-tons/sombras, sem aspecto de grade).
- **Esforço:** M

#### `FL-05` · P1 · `Aerochrome IR` e `Digicam CCD` têm defeitos claros de implementação
- **O que vi:**
  - `Aerochrome IR` (`filmStocks.ts:1261`): matriz troca R↔G de forma global → lanterna vermelha vira verde-limão e céu neutro vira rosa 100% estourado. Deveria usar máscara seletiva de folhagem/verdes (como `LomoChrome Purple` faz via `hueShift`, só que levando verdes para carmesim e escurecendo azuis sem inverter vermelhos nem tingir branco neutro!).
  - `Digicam CCD` (`preprocessAndFilm.ts:267-268`): `ccdBloom` soma `n * smoothstep(0.74, 1.0, luma(n)) * 0.45` sem desfoque → estoura **91,8%** do céu do deserto em branco chapado. O `ccdSharpness` ficou ótimo (+54% de acutância), mas o `ccdBloom` deveria usar um bloom suave real (ou limiar ~0,88 com roll-off), não soma direta sobre 0,74.
- **Esforço:** P/M

#### `FL-06` · P1 · Catálogo de 68 filmes é grande demais para uma mão e tem clones comprovados
- **O que vi (distância média L1 RGB 0–255 medida nos 68 filmes sobre ambas as fotos):**
  - **Clones práticos (< 2,5 / 255 — menos de 1% de diferença):**
    - `Fuji Reala Ace` ↔ `Vision3 50D`: **0,87** (praticamente idênticos)
    - `Ilford FP4 125` ↔ `Fuji Acros 100`: **1,35**
    - `Kodak Tri-X 400` ↔ `Silver Selenium`: **1,55**
    - `Vision3 250D` ↔ `Fuji FP-100C`: **1,68**
    - `Fuji Pro Neg. Hi` ↔ `Vision3 50D`: **1,75** (e ↔ `Reala Ace`: **2,12**)
    - `Fujicolor Superia` ↔ `Fujicolor C200`: **2,03**
  - **Cluster de 6 neutros quase iguais** (`Reala Ace`, `Vision3 50D`, `Vision3 250D`, `Pro Neg. Hi`, `Astia 100F`, `FP-100C`: todos dentro de 0,87–3,34 entre si) e **cluster de 5 P&Bs quase iguais** (`FP4`, `Acros`, `Tri-X`, `Double-X`, `Selenium`: 1,35–3,32). Até `Portra 160` ↔ `Natura 1600` (ISO 160 retrato vs ISO 1600 noturno!) diferem só **2,87/255**!
  - `Split-Tone Color Lab` está escondido dentro da família `Câmera digital antiga` (`filmStocks.ts:1536`).
- **Por que importa:** com uma mão no celular, 68 opções onde dezenas parecem iguais geram fadiga de escolha e fazem o catálogo parecer inflado artificialmente.
- **Proposta — 12 filmes essenciais na abertura da aba `Looks`** *(cada um com identidade visual realmente distinta; o restante fica em "Ver todos", podendo futuramente ser enxugado ou re-diferenciado com curvas e grãos próprios)*:
  1. **Portra 400** — retrato natural, pele cremosa, altas luzes protegidas
  2. **Gold 200** — quente nostálgico anos 90 *(após baixar saturação excessiva na pele)*
  3. **Pro 400H** — Fuji pastel, verdes ciano-menta *(após devolver leve cor à pele)*
  4. **Classic Neg** — contraste urbano marcado, sombras frias e luzes quentes
  5. **Ektar 100** — negativo vivo de paisagem *(após limpar dominante magenta nos cinzas)*
  6. **CineStill 800T** — noturno frio com halation *(após corrigir `FL-01`)*
  7. **Kodak 2383** — cinema clássico (sombras petróleo, luzes douradas)
  8. **Velvia 50** — slide saturado de natureza
  9. **Tri-X 400** — P&B clássico contrastado com grão médio
  10. **Delta 3200** — P&B noturno fosco com grão grosso (ISO 3200)
  11. **Polaroid 600** — instantâneo vintage com pretos levantados esverdeados
  12. **Digicam CCD** — compacta digital anos 2000 crocante *(após corrigir `ccdBloom`)*
  - *(Mover `Split-Tone Color Lab` para fora de `digicam` — idealmente como ferramenta "Tom dividido" em `Ajustar` ou em `Experimental`.)*
- **Esforço:** P (curadoria dos 12) / M (diferenciar ou enxugar clones)

#### `FL-07` · P2 · Organização Filme × Digital, revisão dos `FX-*` e analógicos que faltam
- **O que vi:** `src/effects/registry.ts` tem **27 efeitos** (10 Glitch, 7 Retrô, 6 Geometria, 4 Impressão) — a mistura com filmes via camadas, modos de mistura e máscaras já é poderosa, mas pouco convidativa no celular.
- **Revisão dos `FX-*` da auditoria final (concordo / discordo / acrescento):**
  - **Concordo forte (prioridade alta):** `FX-01` (Explorar com mistura controlada: filme + 1 efeito digital a 20–45% com máscara por luz/radial, evitando sortear `pixel-sort` pesado por padrão!), `FX-02` (botão "Sortear de novo" para semente em VHS/Datamosh/Pixel Sort/Wave/Voronoi), `FX-03` (receitas híbridas prontas usando máscaras — hoje **nenhuma** das 18 receitas usa máscara!), `FX-04` (extrair efeitos escondidos — **correção técnica:** `Zoom Radial` está em `slit-scan` [`registry.ts:294`], não em `motion-trail`!; `Solarização` em `thermal` e `Duotone` em `halftone`/`dithering`), `FX-05` (nomes em pt-BR simples sem `badge` em inglês), `FX-10` (Mapa de gradiente), `FX-11` (Solarização), `FX-12` (Cor seletiva), `FX-13` (JPEG destruído), `FX-23` (Vazamento de luz e difusão).
  - **Discordo / adiar para longe:** `FX-16` (Planeta pequeno), `FX-19` (Mosaico de formas), `FX-22` (Zoom infinito Droste) e `FX-30` (Loop animado GIF/vídeo) — baixa frequência de uso real ou alto risco de memória/peso no iPhone.
  - **Analógicos que ainda faltam (além de `FX-23`):**
    - **Vazamento de luz (Light Leaks):** 4–6 padrões procedurais quentes (âmbar/vermelho/magenta na borda, com posição, lado e força — 1 passe barato na GPU).
    - **Poeira, pelos e riscos de filme:** sobreposição procedural sutil de micro-riscos verticais e poeira orgânica (ideal para combinar com P&B e instantâneos — 1 passe).
    - **Difusão óptica real (Black Pro-Mist):** hoje `Textura → Bloom` já aproxima, mas falta um preset/modo "Pro-Mist" com redução sutil de microcontraste + halo amplo macio sem estourar o branco.
    - **Aberração cromática sutil:** já existe em `Textura → Aberração`, mas o padrão (`4 px` em `registry.ts:852`) já entra forte demais — ajustar curva inicial para permitir `0,5–2 px` óptico realista.
    - **Bordas analógicas reais na exportação:** além da moldura de papel atual, oferecer **borda de negativo 35 mm** (com perfurações e numeração discreta) e **moldura Polaroid clássica** (margem inferior larga).
    - **Dupla exposição (feature de alto diferencial):** permitir carregar uma 2ª foto como camada (com `Clarear`/`Sobrepor` + máscara + opacidade), reutilizando a pilha de camadas já existente!
- **Esforço:** P/M por efeito GPU; G para dupla exposição.

#### `FL-08` · P2 · Receitas completas vs "Só a cor", nomes pt-BR, ficha do filme e marcas
- **Receita completa vs "Só a cor":** faz **total sentido**! Hoje, aplicar um filme aplica só cor/contraste (e halation em 5 deles), deixando `Tri-X`, `Delta 3200` e `Polaroid` estéreis, enquanto `BUILTIN_PRESETS` duplica os mesmos filmes com grão e vinheta (`presets.ts:36-62, 178-240`). Unificar isso — cada filme essencial aplica cor + grão/vinheta/halation calibrados por padrão, com um toggle **"Só a cor"** visível nos controles do look — entrega impacto imediato no primeiro toque sem tirar o controle de quem prefere imagem limpa.
- **Nomes em pt-BR simples:** ainda violam a regra do `AGENTS.md`:
  - `filmStocks.ts`: `"Original (Sem Filme)"` → `"Original"`, `"Bleach Bypass (ENR)"` → `"Retenção de prata (Bleach)"`, `"Toy Cam / Holga Lo-Fi"` → `"Câmera de plástico"`, `"Kodak Tri-X 400 (P&B)"` vs `"Rollei Infrared 400 (B&W)"` (padronizar `P&B` ou remover o sufixo já que a família é Preto e branco), `"Expired 1995 (Base Fog)"` → `"Filme vencido 1995"`, `"Early CCD 1999 (Mavica)"` → `"Digital 1999"`, `"Split-Tone Color Lab"` → `"Tom dividido"`.
  - `presets.ts`: quase todos os 18 títulos estão em inglês (`Midnight 800T`, `Golden Hour 200`, `Broken VHS 1994`, `Holographic Foil`, `Fluted Editorial`, `Airy Pro 400H`, `Tri-X Raw Street`). Traduzir/adaptar para pt-BR natural.
  - `registry.ts`: já mapeado em `FX-05` (`Dithering Studio` → `Pontilhado`, `Edge Neon (Sobel)` → `Contorno neon`, `Liquid Chrome / Foil` → `Cromo líquido`, etc., e traduzir opções internas como `Cobalt + Fluorescent Pink` e `Color Bleed (YIQ)`).
- **Ficha do filme de 1 linha:** **sim, vale muito!** As propriedades `era` e `description` já existem em todos os 68 filmes (`filmStocks.ts`), mas hoje são **100% invisíveis** na interface! Mostrar 1 linha limpa no topo do `FilmCatalogPanel` (para o filme ativo) e no cabeçalho de "Ajustes do look" educa o usuário sem poluir a grade de miniaturas.
- **Risco de nomes de marca (aviso prático, sem parecer jurídico):** usar marcas registradas de terceiros (`Kodak`, `Portra`, `Ektar`, `Kodachrome`, `Tri-X`, `Fujifilm`, `Velvia`, `Provia`, `Instax`, `Polaroid`, `CineStill`, `Ilford`, `Leica`, `Ricoh`, `LomoChrome`, `Harman`) no título dos filtros em um produto público — especialmente se ganhar tração, monetização ou publicação em loja (App Store/Play Store/PWA directory) — expõe o app a pedido de remoção/notificação por uso de marca. É por isso que VSCO (`A6`, `C1`, `M5`), RNI e apps da App Store usam nomes próprios ou códigos curtos (`P400`, `G200`, `800T`, `V50`) em vez do nome da fabricante. Enquanto for projeto pessoal/beta, baixo atrito; antes de lançamento público aberto, vale migrar para nomes próprios inspirados nas emulsões.

#### `FL-09` · P2 · Como validar looks daqui em diante (sem "olhômetro" solto)
- **Proposta concreta:**
  1. **Kit fixo de 5 fotos de referência** (local/privado): `carro-deserto` (neutros, céu, lanterna vermelha, areia), `retrato` (pele clara, parede verde-acinzentada, sombras), + **3 fotos complementares que faltaram hoje**: (a) **cena noturna urbana** com postes de tungstênio, letreiros neon e faróis (único teste real para `800T`, `500T`, `Natura 1600`, `Delta 3200` e halation); (b) **folhagem verde viva + flores/céu** (testa `Velvia`, `Ektar`, verdes Fuji, `Aerochrome IR` e `Rollei IR`); (c) **retrato de pele retinta/escura + cartela ColorChecker 24 + escala de cinza** (testa fidelidade de pele em todos os tons e desvios de neutro).
  2. **Testes automatizados de regressão de shader** (Playwright + WebGL ou script de referência): travar invariantes objetivos por filme — ex.: `skyClip < 15%` em negativos, `neutralChroma < limite` em filmes neutros, `skinHue` dentro de `15°–28°` em filmes de retrato, `maxBandingStep` em rampa de céu (teria pego `Acros +R` na hora!), e distância mínima `ΔE` entre quaisquer dois filmes do catálogo (evita criar novos clones).
- **Esforço:** M

---

## 4. Features novas (ordenadas por Valor ÷ Esforço)

### 4.1 Básico que falta para trocar VSCO / Lightroom Mobile / Darkroom pelo OpenPics

| Ordem | ID | Feature | Valor | Esforço | Por que importa |
|---|---|---|---|---|---|
| 1 | `FT-01` | **Comparar acessível no celular** (botão na barra + gesto de segurar com dica persistente no 1º uso) | Altíssimo | **P** | Ação básica #1 em qualquer editor; hoje invisível no mobile. |
| 2 | `FT-02` | **Copiar / colar edição entre fotos** (botão "Copiar edição" / "Colar edição" no menu ou ao trocar foto) | Muito alto | **P** | Hoje só existe manter a edição automaticamente ao abrir outra foto ou salvar receita; um copiar/colar explícito (em memória + clipboard/receita) acelera muito séries de fotos. |
| 3 | `FT-03` | **Escolha de metadados EXIF na exportação** (manter data/câmera/lente, remover GPS por padrão) | Alto | **M** | Hoje `<canvas>.toBlob` apaga **100% do EXIF** (a foto perde a data na galeria do iPhone e vai pro fim do rolo!). Manter data/câmera e strip de GPS por padrão casa perfeitamente com a promessa de privacidade local (leitura/injeção de segmento APP1 EXIF em JPEG é leve, ~150 linhas sem lib pesada). |
| 4 | `FT-04` | **Balanço de branco com conta-gotas** (tocar num cinza/branco na foto para neutralizar Temperatura/Tom) | Alto | **M** | Um toque na carroceria do carro ou numa parede corrige luz mista em 1 segundo — recurso básico de Lightroom/Darkroom. |
| 5 | `FT-05` | **HSL por cor (8 faixas: vermelho, laranja, amarelo, verde, ciano, azul, roxo, magenta — matiz/sat/lum)** | Muito alto | **M** | Permite salvar pele alaranjada, ajustar azul do céu ou verde da folhagem sem mexer no resto da foto. É o que mais faz usuários voltarem ao Lightroom Mobile. |
| 6 | `FT-06` | **Curva de tons (Luminância + R/G/B)** | Muito alto | **M/G** | Controle fino de pretos foscos, contraste e color grading; um único LUT 1D de 256 amostras na GPU resolve no `PREPROCESS_FRAG` com custo quase zero. |
| 7 | `FT-07` | **Corte real vendo o entorno + grade de terços + endireitar fino (0,1°)** | Alto | **G** | Hoje o passo de endireitar é `0,5°` (grosseiro para horizontes!) e o corte é às cegas (`UX-14`). Baixar o passo para `0,1°` já é esforço P; ver o entorno é G. |
| 8 | `FT-08` | **HEIC confiável fora do Safari + tratamento limpo no iPhone** | Alto | **P/M** | No iPhone, testar remover `.heic,.heif` do `accept` (`IOS-08`) para o iOS entregar JPEG automaticamente. No Android/desktop (Chrome/Firefox), avaliar decoder WASM sob demanda (lazy) só se um `.heic` real falhar no nativo. |

### 4.2 Diferenciais (onde o OpenPics pode superar os concorrentes)

| Ordem | ID | Feature | Valor | Esforço | Por que diferencia |
|---|---|---|---|---|---|
| 1 | `FT-10` | **Intensidade do look em 1 gesto** (tocar no look ativo abre direto a régua de `Intensidade` em cima — já existe! — ou deslizar horizontal no card ativo / botão de mistura rápida) | Alto | **P** | Na verdade o "2º toque abre Intensidade" já é excelente; o que falta é torná-lo óbvio (ícone de sliders sobre o card ativo, estilo VSCO/Instagram) e dar `+ Misturar` na mesma tela. |
| 2 | `FT-11` | **Receitas como produto completo** (miniatura real da foto atual aplicada com toda a receita, renomear/editar, compartilhar por link/QR em 1 toque, e receitas híbridas prontas com máscara) | Muito alto | **M** | O codec de link/QR já existe e é raríssimo em apps mobile; hoje fica escondido num modal antigo e as miniaturas de receitas só mostram o primeiro filme (`LooksPanel.tsx:239`). |
| 3 | `FT-12` | **Versões A/B da edição (snapshots rápidos)** | Médio-Alto | **P/M** | Poder salvar "Versão A" e "Versão B" na sessão para comparar dois caminhos (ex.: Portra 400 vs Classic Neg + VHS) com um toque — aproveita `cloneRecipe` que já existe. |
| 4 | `FT-13` | **Dupla exposição** (2ª foto como camada com modos de mistura + máscara + alinhamento) | Muito alto | **G** | Diferencial criativo enorme para quem ama filme + estética experimental, reaproveitando o motor de camadas e máscaras que o OpenPics já tem pronto. |
| 5 | `FT-14` | **Aplicar receita em lote com prévia e sem travar o celular** | Médio-Alto | **M** | O lote ZIP já existe em `ExportModal.tsx:612`, mas escondido e arriscado na RAM do iOS; expor melhor no desktop e, no celular, limitar quantidade / salvar fotos individualmente via share quando forem poucas. |

---

## 5. Onde eu discordo das suspeitas (seções 3 e 4 do prompt)

1. **"A régua deve ficar fluida antes das animações (`PF-01`)" → CONCORDO TOTALMENTE, e vou além:** hoje no `docs/STATUS.md`, `MO-01…04` estão **acima** de `PF-01`! Discordo da ordem atual do `STATUS.md`: colocar animações (`MO-02/03/04`) em cima de uma árvore que re-renderiza inteira a cada passo da régua piora a percepção de peso no celular. **`PF-01` precisa vir ANTES de `MO-01…08`**, e `TickDial` precisa atualizar o `transform` direto por `ref` em sub-pixel (senão a régua continua dando "saltinhos" por `step`).
2. **"`Acros` × `Acros + filtro vermelho` como quase duplicata" → DISCORDO.** Medindo nos pixels, `Acros` e `Acros +R` são **muito diferentes** (distância 27/255 — céu cai de 231 para 174, lanterna vermelha salta de 56 para 162, pele no retrato sobe de 65% para 81%). As verdadeiras duplicatas P&B são **`FP4 125 ↔ Acros 100` (1,35/255)**, **`Tri-X 400 ↔ Silver Selenium` (1,55/255)** e **`Double-X ↔ Acros` (2,85/255)**. O problema de `Acros +R` não é duplicação — é **posterização severa no céu** (`FL-02`), além de fazer mais sentido como filtro óptico (Amarelo/Laranja/Vermelho) dentro dos controles de filmes P&B.
3. **"Intensidade do look com gesto rápido" → DISCORDO DE CRIAR GESTO NOVO ESCONDIDO.** Tocar novamente no look aplicado já abre direto a régua de `Intensidade` (`LooksPanel.tsx:91-94`), que é exatamente o padrão conhecido do VSCO/Instagram. Criar um gesto novo (ex.: deslizar vertical sobre a foto ou sobre o card) conflitaria com pan/zoom/scroll horizontal e criaria mais um gesto invisível. O que falta é só colocar um ícone discreto de sliders sobre o card ativo (pista visual de que tocar de novo ajusta).
4. **"Aplicar receita em várias fotos" como feature nova → PARCIALMENTE REFUTADO:** a exportação em lote (`runBatchExport`, ZIP) **já existe** em `ExportModal.tsx:612-646`! O que falta não é construí-la do zero, e sim: (a) tirar o risco de estouro de RAM no iPhone (`IOS-15`) e (b) dar um acesso menos escondido no desktop + permitir copiar/colar edição entre fotos no editor (`FT-02`).
5. **"App silencioso demais ao aplicar um look" → CONCORDO, MAS COM CUIDADO:** não resolva isso com toast para cada filme (voltaria ao bug `B17` de 66 toasts) nem com crossfade na foto ao clicar entre filmes (atrapalha comparar cor rápido!). Resolva com feedback tátil no card (`MO-03`), ficha de 1 linha mudando discretamente para o filme selecionado e crossfade na foto **apenas** em saltos grandes (`Explorar`, `Limpar tudo`, nova foto).
6. **"HEIC no iPhone (IOS-08)" → REPRIORIZAR PARA ACIMA DO QUE ESTÁ:** abrir foto do rolo da câmera é o primeiro passo de todo dono de iPhone; vale testar `accept="image/*"` sem `.heic,.heif` logo na primeira bateria em iPhone real junto com `IOS-05/03/01`, em vez de deixar no meio do P2.
7. **"Proposta de `FX-04` na auditoria final"** cita "zoom radial (dentro de `Step-print`)" — correção factual: no código atual, `Zoom Radial` está dentro de **`slit-scan`** (`src/effects/registry.ts:294`), não em `motion-trail`.

---

## 6. O que eu NÃO faria (e por quê)

- **Não instalaria Framer Motion / Motion, Sonner nem Base UI** (mesmo citados nas skills do Emil Kowalski): adicionam dezenas de KB ao bundle e competem com um editor leve offline onde CSS transitions + WAAPI + `<dialog>` nativo resolvem 100% da seção Motion do `DESIGN.md`.
- **Não usaria `filter: blur(2px)` em crossfades nem `backdrop-filter: blur()` em overlays** (sugestão de `improve-animations/AUDIT.md` e `StudioDialog` atual): viola o `DESIGN.md` ("sem glow/blur") e custa caro em memória de GPU no iPhone (`PF-02`/`IOS-10`).
- **Não animaria atalhos de teclado (`1–5`, `Ctrl+Z`) nem o arrasto da régua sobre a foto:** ações de altíssima frequência e manipulação direta precisam de latência 0 ms.
- **Não colocaria mola com bounce > 2% nem "celebrações"/confetes no export:** o tom do OpenPics (`PRODUCT.md`) é ferramenta profissional calma de laboratório, não app gamificado.
- **Não cortaria os 27 efeitos digitais disruptivos** (mesmo que uma visão purista de "app de filme" sugerisse enxugar): a mistura controlada de filme analógico com VHS, Risograph, Pixel Sort, Fluted Glass e máscaras é justamente o que dá identidade própria ao OpenPics frente ao VSCO.
- **Não voltaria a colocar foto de exemplo carregada automaticamente no boot:** o estado vazio real está certo (evita parecer demonstração falsa e economiza memória no iPhone); no máximo, melhorar o texto/visual da tela vazia.
- **Não adicionaria seletor de tema claro ou retorno de cores de acento personalizáveis:** o fundo escuro neutro + âmbar fixo é essencial para julgar cor de fotografia.
- **Não implementaria ainda `FX-30` (vídeo/GIF animado), `FX-16` (Planeta pequeno) ou `FX-22` (Droste):** desviam foco dos fundamentos (iPhone estável, filtros calibrados, HSL/Curvas/EXIF) e trazem peso extra de manutenção e shaders no WebKit.

---

## 7. Proposta de nova ordem para o backlog (`docs/STATUS.md`)

*(Apenas proposta — `docs/STATUS.md` não foi editado.)*

### P0 / Bloqueadores imediatos (antes de qualquer polimento ou feature nova)
1. **`IOS-05` + `IOS-14`** — Diagnóstico de queda no iOS + proteção contra crash-loop ao restaurar sessão do IndexedDB.
2. **`IOS-03` + `IOS-13`** — Limitar fonte de export a ≤ 16 MP e reduzir `tileCap` para `1536 px` no iOS (corta ~160 MB de pico VRAM).
3. **`IOS-01`** — Decodificar prévia direto em 1600 px (`createImageBitmap(blob, { resizeWidth })`) sem explodir 48 MP na RAM.
4. **`IOS-02` + `PF-03` + `IOS-15`** — Miniaturas sob demanda (só as ~12 visíveis primeiro, em resolução 2× nítida) e liberar o contexto WebGL das miniaturas antes do export + limitar `cpuDims` no iOS.
5. **`IOS-06` + `A11Y-09`** — `touch-action: manipulation`, `user-select: none` em botões, `:hover` só em `(hover: hover) and (pointer: fine)`, `interactive-widget=resizes-content`, alvos ≥ 44 px.
6. **`IOS-08` + `IOS-07`** — Testar `accept="image/*"` para HEIC no iPhone real + checagem de iOS ≥ 16.4 + bateria em **celular real** (iOS Safari e Android Chrome).
7. **`UX-10` + `UX-11` + `UX-12` + `DS-11`** — Correções rápidas de bugs reais: abrir sub-controles de máscara automaticamente no celular, montar `ToastHost` na tela vazia mobile, travar `AppMenu` sem foto e corrigir `~-0.0 MB` no `ExportModal`.

### P1 / Qualidade central do produto (filtros, fluidez e consistência visual)
8. **`FL-01` + `FL-02` + `FL-05`** — Corrigir os 3 defeitos visíveis de shader/filtro: halation por pico de canal/vermelho (parar de manchar aerofólio e ignorar lanterna), eliminar banding de `hueLuma` no `Acros +R`/`Rollei IR`, corrigir `Aerochrome` e `ccdBloom` do `Digicam CCD`.
9. **`FL-03` + `FL-04` + `FL-06` + `FL-08`** — Curva tonal própria por filme (proteger céu e pele), grão orgânico por filme (ISO 50 vs 3200) com opção "Só a cor", abrir `Looks` com os **12 filmes essenciais**, ficha de 1 linha (`era` + `description`), nomes pt-BR limpos e mover `Split-Tone` de `digicam`.
10. **`PF-01` + `MO-11` + `ARC-04`** — Régua sem re-render da árvore (DOM por `ref` em sub-pixel + rAF) e `beginGesture()/endGesture()` na store — **antes das animações!**
11. **`UX-13` + `UX-15` + `UX-16` + `UX-17`** — Comparar na barra mobile (no lugar de Limpar tudo), `Textura` sem pular para sub-menu em valor 0, atalho `+ Camada` + filtro de categorias em `Efeitos`, e guia da máscara só quando editando máscara (mostrando lado ativo).
12. **`SC-09/SC-10` + `DS-12` + `DS-13` + `DS-14` + `UX-18` + `UX-19`** — Refazer `ExportModal` e `PresetModal` com primitivos de `src/ui/`, corrigir contraste de `MenuGroup` no `StudioDialog`, remover os 9 `backdrop-blur` (`PF-02`/`IOS-10`) e `will-change` fixo (`PF-05`), corrigir truncamentos de `72 px`, miniaturas de LUT/receitas, `ANTES/DEPOIS` e Desfazer ao apagar receita.

### P2 / Acabamento, ferramentas pro e mistura criativa
13. **`MO-01` → `MO-02/03/04/12` → `MO-05/06/07/08/09/10`** — Tokens de motion, press/seleção, toast e bottom sheet arrastável (com fallback Safari 16.4), feedback sutil de troca de look, tirar `animate-pulse`, respeitar `prefers-reduced-motion` completo (`A11Y-10`).
14. **`FT-02` + `FT-03` + `FT-04` + `FT-05` + `FT-06`** — Copiar/colar edição, preservar EXIF (sem GPS por padrão), conta-gotas de balanço de branco, HSL 8 faixas e curva de tons.
15. **`FX-01/02/03/04/05` + `FX-10/11/12/13/23`** — Explorar com mistura inteligente (filme + efeito com máscara, sem sortear CPU pesado), "Sortear de novo" por efeito, receitas híbridas com máscara, extrair Solarização / Zoom Radial / Duotone e novos efeitos (Mapa de gradiente, Cor seletiva, JPEG destruído, Vazamento de luz, Poeira/riscos).
16. **`UX-14` (B15) + `B10/PF-04`** — Corte vendo o entorno com passo `0,1°` e zoom nítido em resolução nativa.
17. **`ARC-07` + `IOS-12` + `FL-09`** — Testes automatizados (Playwright WebKit + regressão colorimétrica de filtros), depois `ARC-01/03/05/06` e `IOS-09/11`.

### P3 / Diferenciais futuros e limpeza
18. **`FT-12` + `FT-13`** — Versões A/B da edição e dupla exposição (2ª foto em camada); bordas 35 mm / Polaroid na exportação.
19. **Limpeza (`P3` atual)** — Remover código morto (`atmosphere.ts`, `SAMPLES`, `saveSessionSample`, `.kino-pill`, `activeFilmFamily` não usado na store), trocar `window.confirm` de apagar LUT por `StudioDialog` e `A11Y-04/08`.

---

## 8. Limites desta verificação

- **Sem hardware físico nesta sessão:** não foram testados iPhone real (WebKit/Jetsam/share sheet/HEIC da galeria/instalação PWA/Dynamic Island) nem Android Chrome real (`navigator.vibrate`, `interactive-widget`, sticky hover).
- **Webview em 375×812:** no ambiente de navegador usado para os testes ao vivo, `setViewportSize(375, 812)` aplicou largura mínima de layout de `518,4 px`, enquanto `320×568` e `1280×800` renderizaram nas dimensões exatas. As checagens de largura estreita (overflow da barra, 5 segmentos, LUT longa, ações de corte) foram verificadas na condição mais severa (`320×568`), que cobre 375 px com folga.
- **Colorimetria dos 68 filmes:** o `CineStill 800T` foi validado diretamente no WebGL2 do navegador ao vivo e comparado com o modelo exato de `preprocessAndFilm.ts` + `postprocess.ts` (paridade visual confirmada, incluindo a mancha laranja no aerofólio e a ausência de halation na lanterna); a medição dos 68 filmes sobre as duas fotos rodou sobre esse mesmo modelo matemático em memória.
- **Não testado ao vivo:** QR Code escaneado entre dois aparelhos, importação de `.cube` de 65³ grande, exportação em lote ZIP com 20+ fotos grandes e comportamento offline de service worker após deploy real.
