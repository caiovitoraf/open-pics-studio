# Prompt — auditoria de evolução do OpenPics

Cole o bloco abaixo no Antigravity (ou diga: "siga `docs/prompts/auditoria-evolucao.md`").

---

Quero uma **auditoria de evolução** do OpenPics Studio. É **só leitura**: não altere código, não faça commit. O único arquivo que você cria é o relatório.

## 1. Contexto: o que já foi feito

Leia `AGENTS.md`, `PRODUCT.md`, `DESIGN.md`, `docs/STATUS.md`, `docs/AUDITORIA-OPENPICS-2026-11-29.md` e `docs/AUDITORIA-FINAL-2026-11-30.md` (iPhone e efeitos — itens `IOS-*` e `FX-*`, já no backlog). Resumo do caminho até aqui (branch `fase-0-bugs`, commits locais):

- **Fase 0 — bugs críticos:** régua 1:1 com o dedo; o que aparece na tela é o que é exportado; overlay da máscara e prévia da moldura; sessão salva no IndexedDB (sobrevive a recarregar); export não cancela com toque fora; "Tentar novamente" recria o motor WebGL.
- **Fase 1 — visual neutro:** saiu o "Camaleão" (cor da interface mudando com o look), halos e auras; tokens neutros `--surface-*`/`--ink-*`; um acento âmbar fixo `#f2b53a`; foto sem cantos arredondados.
- **Fase 2 — editor novo no celular:** abas Looks · Ajustar · Textura · Cortar · Camadas; painel fixo de 184 px (a foto nunca muda de tamanho); uma faixa de ferramentas por painel; fim dos modos "1×/Pilha" e da prévia pendente — tocar num look substitui o look da camada, "Adicionar camada" empilha; schema único de ferramentas em `src/tools/tools.ts`.
- **Fase 3:** menu ⋯, textos de exportação simples, "Salvar na galeria", toasts com "Desfazer" em toda ação destrutiva.
- **Fase 4:** desktop com lateral de 340–360 px usando os mesmos painéis; atalhos 1–5.
- **Fase 5:** logo novo de cor fixa e ícones do PWA; textos em pt-BR simples; mínimo de 12 px; `tablist` acessível; dica de primeiro uso; `DESIGN.md`/`PRODUCT.md`.
- **Ajustes depois disso:** slider do desktop com captura de ponteiro; catálogo de filmes **dentro do painel** (nunca por cima da foto); Explorar (aleatório) e Limpar tudo na barra de cima; o app começa **vazio**, sem foto de exemplo; faixa de proporções do Cortar corrigida; Exportar vira ícone abaixo de 360 px.
- **Setup de agentes:** `AGENTS.md`, regras em `.agents/rules/`, skills do projeto (`verificar`, `nova-ferramenta`, `proxima-tarefa`) e as skills de design/animação (Impeccable e Emil Kowalski) em `.agents/skills/`. A seção Motion do `DESIGN.md` já define tokens e vocabulário de animação; os itens `MO-01…08` do backlog ainda **não** foram feitos.

Não repita o que já está no backlog do `docs/STATUS.md`, a não ser que discorde da prioridade — nesse caso diga por quê.

## 2. Fotos de teste

As duas ficam em `test-photos/` (fora do git; o retrato é pessoal — **não** o copie para outro lugar, não o versione e não o inclua no relatório; descreva o resultado em texto). Abra pelo botão "Abrir foto" ou arrastando o arquivo. Teste cada filme nas duas.

**`test-photos/carro-deserto.jpg`** (paisagem, 2000×1333):

- carroceria cinza neutra e metal escovado → revela dominantes de cor indesejadas nos filmes;
- céu em degradê suave → revela banding e cortes nas altas luzes;
- lanterna vermelha saturada e fina → testa halation, estouro de vermelho e o efeito Pro-Mist/brilho;
- areia quente e montanhas em contraluz → tons quentes, sombras e textura para o grão.

**`test-photos/retrato.jpg`** (retrato vertical, luz suave de janela):

- pele em close → o teste principal de Portra, Pro 400H, Gold, Ektar e dos instantâneos: a pele fica natural, laranja, rosada ou cinza?
- parede verde-acinzentada desfocada → como cada filme desloca os verdes (Fuji puxa para ciano, Kodak para amarelo) e se o degradê do fundo cria faixas;
- roupa preta e cabelo escuro → detalhe nas sombras, fade e cor das sombras;
- canto azul no topo → saturação de azul;
- olhos e barba → nitidez, grão e o "CCD sharpness" das digicams.

Diga no relatório o que ainda ficou sem testar com essas duas (ex.: folhagem viva, cena noturna com luz de tungstênio para o 800T/500T) e sugira fotos complementares.

## 3. Como fazer

1. Rode o app (`npm run dev`) e use o editor de verdade em **375×812** e em **1280×800**: aplicar look, trocar de aba, mexer na régua, cortar, criar camada com máscara, desfazer/refazer, Explorar, Limpar tudo, exportar.
2. Use as skills de `.agents/skills`:
   - `/impeccable critique` e `/impeccable audit` — hierarquia, clareza, uso com uma mão, consistência com o `DESIGN.md`.
   - `/find-animation-opportunities` e `/improve-animations` — onde animação ajuda a entender o que mudou e onde atrapalharia. Respeite a seção Motion do `DESIGN.md`.
   - `/break-ui` — nomes de LUT enormes, fotos muito grandes ou panorâmicas, 0 e 10 camadas, tela de 320 px.
   - `mobile-native` — o que ainda parece "site" e não app instalado (PWA, toque, safe areas, teclado, vibração).
3. **Filtros (prioridade alta nesta auditoria).** Leia `src/effects/filmStocks.ts`, `src/effects/registry.ts`, `src/effects/presets.ts` e `src/engine/shaders/preprocessAndFilm.ts`. Aplique nas duas fotos de teste pelo menos: Gold 200, Portra 400, Ektar 100, CineStill 800T, Vision3 500T, Velvia 50, Kodachrome 64, Tri-X 400, Delta 3200, Polaroid 600, Instax, Aerochrome, Digicam CCD. Avalie:
   - Os filmes se distinguem de verdade ou parecem variações do mesmo filtro? Hoje todos usam o mesmo modelo (matriz de cor, gama por canal, tom em sombras/meios/luzes, fade, uma curva S comum; só ~25 têm ajuste por faixa de cor). Falta curva de tons própria por filme? Falta grão próprio por filme (ISO 50 vs 3200)? O halation sugerido (`halationHint`) é usado?
   - O catálogo de 68 é demais para escolher com uma mão? Aponte quase duplicatas (ex.: CineStill 50D × Vision3 50D, Portra 160/400/800, Acros × Acros + filtro vermelho, Polaroid 600 × vencida) e proponha um conjunto de ~12 essenciais para abrir a aba.
   - Os 28 efeitos digitais: **o dono gosta de misturar filme com efeitos digitais disruptivos** — não proponha cortar os glitches. Avalie como organizar o catálogo (Filme × Digital), como tornar a mistura fácil (camadas, modos de mistura e máscaras radial/linear/por luz já existem) e revise as propostas `FX-*` da auditoria final: concorde, discorde, acrescente. Inclua os analógicos que faltam (vazamento de luz, poeira e riscos, difusão tipo Pro-Mist, aberração cromática sutil, bordas de negativo/Polaroid, dupla exposição).
   - Receitas: faz sentido cada filme essencial vir com uma receita completa (cor + grão + vinheta + halation) e a opção "só a cor"?
   - Textos dos nomes ("Original (Sem Filme)", "Bleach Bypass (ENR)", "Toy Cam / Holga Lo-Fi") seguem a regra de pt-BR simples? As `description`/`era` de cada filme já existem no código — vale mostrar uma "ficha do filme" de uma linha?
   - Nomes de marca (Kodak, Fujifilm, Polaroid…) num produto público: só aponte o risco, sem parecer jurídico.
   - Como validar looks daqui em diante (foto de referência com cartela de cor, testes de snapshot do shader).
4. **Produto:** o que falta para alguém trocar o editor que usa hoje (VSCO, Lightroom Mobile, Darkroom) pelo OpenPics? Pontos que eu já suspeito — confirme, refute ou repriorize:
   - Régua deve ficar fluida antes das animações (PF-01).
   - Comparar no celular: o botão some abaixo de 640 px; falta "segurar na foto para ver o original" com dica.
   - Faltam curva de tons, HSL por cor, balanço de branco com conta-gotas, endireitar com régua fina e grade.
   - Copiar/colar edição entre fotos; aplicar receita em várias fotos.
   - Abrir HEIC (padrão do iPhone).
   - Export com escolha de metadados (manter data/câmera, remover localização por padrão — combina com "a foto não sai do aparelho").
   - Receitas como produto (salvar com nome e miniatura, compartilhar por link/QR — o codec já existe), versões A/B da edição, intensidade do look com gesto rápido. (Máscaras radial, linear e por luz com alça no palco já existem — avalie só se são fáceis de achar e usar.)
   - iPhone: os riscos `IOS-*` da auditoria final estão na ordem certa? Falta algum? (No iPhone todo navegador é WebKit; o app tem travado lá.)
   - Estado vazio mais convidativo; Exportar e Receitas ainda no visual antigo (SC-09/SC-10); app silencioso demais ao aplicar um look.

## 4. Entrega

Um arquivo **`docs/AUDITORIA-EVOLUCAO-2026-11-30.md`** com:

- **Resumo em 5 linhas:** o que está bom e os 3 maiores problemas.
- **Achados com ID** (`UX-`, `MO-`, `DS-`, `PF-`, `A11Y-`, `FL-` para filtros, `FT-` para features), cada um com: o que vi (arquivo:linha ou passo para reproduzir), por que importa, proposta concreta e esforço (P/M/G). Para filtros, descreva o antes/depois nas fotos de teste (capturas só do carro).
- **Features novas** ordenadas por valor ÷ esforço, separando "básico que falta" de "diferencial".
- **Onde você discorda** das suspeitas da seção 3 e 4, com o motivo.
- **O que você NÃO faria** e por quê (inclusive sugestões das skills que contrariam o `DESIGN.md`).
- **Proposta de ordem** para o backlog do `docs/STATUS.md`, sem editar o arquivo.

**Regras:** `DESIGN.md` e `PRODUCT.md` vencem os padrões das skills. Nada de glow, blur ou gradiente; nenhuma biblioteca nova sem justificar; a foto é a única coisa colorida. Não mexa em shaders. pt-BR simples. Se não conseguir verificar algo (ex.: compartilhamento só em celular real), diga explicitamente.
