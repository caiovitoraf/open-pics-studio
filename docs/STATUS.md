# Status do redesign — OpenPics

Atualizado em 07/12/2026. Os IDs vêm de `docs/AUDITORIA-OPENPICS-2026-11-29.md`, `docs/AUDITORIA-FINAL-2026-11-30.md` e `docs/AUDITORIA-EVOLUCAO-2026-11-30.md`.

## Feito

| Fase / commit | O que entrou |
|---|---|
| Fase 0 · `74fc9b8` | B1 régua 1:1 · B2 tela = export · B3 overlay da máscara · B4 prévia da moldura · B6 sessão salva (IndexedDB) · B7 export não cancela por toque fora · B18 "Tentar novamente" recria o motor |
| Fase 1 · `d3ac33e` | DS-01 sem Camaleão · DS-02 sem halo/aura · DS-03 tokens neutros · DS-07 raios · foto sem cantos |
| Fase 2 · `2889965` | UX-01 sem modos/prévia pendente · UX-02/03/04 abas + painel fixo + uma faixa · UX-05 ajustes dentro do look · ARC-02 schema único (`src/tools`) · CMP-01/02/04/05/06/07/08 · B5 · B8 · B9 · B11 · B12 · B16 · B17 |
| Fase 3 · `50416ac` | SC-08 menu ⋯ · SC-09 textos e "Salvar na galeria" · B14 catálogo não fecha ao escolher · toasts com Desfazer |
| Fase 4 · `4fdc4ce` | Desktop com lateral e os mesmos painéis · telemetria reduzida · atalhos 1–5 |
| Fase 5 · `03ece9b` | LG novo logo de cor fixa + ícones PWA · CP-01 textos · A11Y-02 mínimo 12 px · A11Y-04 `tablist` · UX-06 dica de primeiro uso · DS-10 `DESIGN.md`/`PRODUCT.md` |
| Ajustes · `038e784` | Slider desktop com captura de ponteiro · catálogo de filmes **dentro do painel** · Explorar e Limpar tudo na barra · app começa **sem foto de exemplo** |
| Ajustes · `e209b3b` | Faixa de proporções do Cortar sem aperto · Exportar vira ícone abaixo de 360 px · setup para agentes (`AGENTS.md`, `.agents/`) |
| Skills · `7d4e99b` | Impeccable (design/UX) e skills de animação do Emil Kowalski em `.agents/skills/` |
| Auditoria final · `bb4b8e1` | `docs/AUDITORIA-FINAL-2026-11-30.md`, regra `compat-ios`, `verificar` com passo de iPhone |
| Auditoria evolução · `d9d63b6` | `docs/AUDITORIA-EVOLUCAO-2026-11-30.md` (relatório UX, iOS, colorimetria nos 68 filmes e features pro) |
| Evolução Fase 1 · `4598507` | **IOS-01/02/03/05/06/07/08/10/13/14/15** · **PF-02/03/05** · **UX-10/11/12/19** · **DS-11/12/14** · **A11Y-09** (decodificação direta em proxy/thumb sem explodir 48 MP na RAM, `tileCap` 1536 px e `cpuDims` 1600 px no iOS, diagnóstico + proteção de crash-loop ao restaurar sessão, miniaturas 168 px sob demanda + `releaseContext()`, sub-controles de máscara abrem no celular, `ToastHost` único na tela vazia mobile, menu `⋯` travado sem foto, zero `backdrop-blur`, `~-0.0 MB` corrigido) |
| Evolução Fase 2 · `cd6cccf` | **FL-01..08** · **FX-01/02/03/04/05/10/11/12/13/23** (halation por pico especular + excesso vermelho sem manchar aerofólio/parede, fim do banding no `Acros +R`/`Rollei IR`, `Aerochrome IR` seletivo para folhagem, `Digicam CCD` sem estouro de céu, curva tonal com `toe`/`shoulder`, grão orgânico 2 oitavas + toggle `"Só a cor"`, 12 filmes essenciais no `Looks`, nomes pt-BR sem `badge`, `split-tone` em `Experimental`, 8 novos shaders GPU em 1 passe, 4 receitas híbridas com máscara, Explorar misturando filme + efeito GPU com máscara) |
| Evolução Fase 3 · `8cb5c71` | **PF-01** · **ARC-04** · **MO-01..07/09..12** · **SC-09/10** · **UX-13/15/16/17/18** · **DS-13** · **A11Y-04/10** · **DT-03** · **FT-01/10/11** (régua `TickDial` sub-pixel por ref + rAF + inércia + `beginGesture`/`endGesture`, `StudioDialog` arrastável com fallback Safari 16.4, `ExportModal` e `PresetModal` refeitos sem `.kino-pill`, `Comparar` na barra mobile, `Textura` sem pular no 1º toque + indicador `›`, `+ Camada` no celular, `EffectsCatalogPanel`, miniaturas reais de LUT/receitas, guia de máscara só durante edição, apagar receita com Desfazer, apagar LUT em `StudioDialog`) |
| Evolução Fase 4 · `4ba543e` | **FT-02/03/04/05/06/07/12** · **UX-14** · **PF-04** (`exifHelper` mantendo EXIF em JPEG com remoção de GPS por padrão, HSL 8 faixas, `CurveEditor` cúbica monótona em GPU LUT 1D, conta-gotas de balanço de branco, corte vendo entorno com scrim 60% e passo `0,1°`, Copiar/Colar edição, versões A/B, re-render nítido em zoom > 1,8×) |
| Correções pós-deploy · 01/12 | Export com teto de memória também no Android e "Baixar foto" como principal lá · prévia da moldura igual ao export + fonte/tamanho da legenda · catálogo de efeitos abre o painel · fila e catálogo com filtro comum e "Ver todos" no início · **base única**: `CatalogPanel` (filmes e efeitos), `ChoiceChips` com cor/contador/tamanho em todo grupo de chips, `FadeThumbImg`, `prefersReducedMotion` (`src/ui/motion.ts`), `createDbOpener` (`src/engine/idb.ts`) |
| Atritos de uso · 01/12 | `PinnedStrip`: Voltar/Ver todos fixos no início das filas · Looks sem linha de título no celular, filtro de efeitos dentro do Ver todos, miniaturas de 80 px, fila com os 68 filmes · menu ⋯ enxuto · botão A/B na barra (`toggleAB`) · Cortar com proporções em pé/deitadas · dica da régua (`hintOnce`) · miniatura no Exportar · camadas: arrastar para reordenar (`reorderLayer`) e renomear (`name`, `renameLayer`) · catálogo cresce ao buscar · molduras Instantânea e Negativo 35 mm (`frameStyle`, `drawFrameBase`) · botões `block` dividem a linha |
| Foco em estilos · 07/12 | Novo rumo: app de estilos (linha do Grainrad), não um Lightroom · abas **Estilos · Acabamento · Cortar · Camadas** (saiu Ajustar) · Acabamento = 4 ajustes rápidos (Brilho, Contraste, Saturação, Temperatura) + grão/halo/bloom/vinheta/aberração/linhas de TV, "Tirar tudo" num passo de desfazer · fila de estilos **Filmes · Efeitos · Prontos · Meus** (salvos + favoritos) · saíram da tela Curva de tons, Cor por faixa, Conta-gotas, Sombras/Altas luzes/Gama/Tom/Vibrância/Matiz/Nitidez/Desfoque/Negativo e **importação de LUT** (o motor ainda lê sessões antigas) · "receita" e "look" viram "estilo" |
| Filmes sem repetidos · 07/12 | Varredura renderizando os 68 filmes e 35 efeitos em retrato, paisagem e carta de cores (ΔE médio entre pares) · 10 filmes quase idênticos marcados `retired` e fora das listas (FP4, Double-X, Acros +R, Rollei IR, Portra 800, Ektar, Reala Ace, UltraMax, V3 50D, Precisa): ficam **58** · Kodachrome 64 entra nos destaques no lugar do Ektar · favoritos de filmes retirados somem · 10 Prontos que eram só um filme saíram (ficam 12) · efeitos sem repetidos · texto da tela inicial conta filmes e efeitos sozinho |
| Efeitos sem repetidos · 07/12 | Varredura dos 35 efeitos (cor + estrutura por bordas, folha lado a lado) · **Mapa de gradiente** vira 4 paletas do **Duotone** (9 no total) e **Grão mineral** sai (repetia a Cianotipia): ficam **33**, os dois `retired` para edições antigas · nomes das paletas do Duotone e do Gradiente corrigidos (não batiam com as cores) · Pontilhado começa com as cores da foto (não fica igual ao LCD) · padrões mais fortes em Pixel sort, Arrasto, Ondas, Vidro e Pintura · links passam a `v: 3`; links `v: 2` usam os padrões antigos (`V2_EFFECT_DEFAULTS`) |
| Foto em pé espremida · 09/12 | `readImageDimensions` deixava um APP1 XMP (Samsung grava depois do EXIF) zerar a orientação: foto em pé lida como 4000×3000 e desenhada espremida no palco e no export · agora só o APP1 EXIF conta e a orientação também é lida como LONG · teste `imageDimensions.test.ts` |
| Entradas de imagem · 09/12 | Bateria com 42 arquivos (8 orientações JPEG ± XMP, big-endian, progressivo, CMYK, PNG/WebP/AVIF/GIF/BMP/SVG, 16 bits, transparência, panorama 12000×300, 63 MP, vazio/truncado/não-imagem) pelos caminhos abrir, export, resolução total e lote · `loadImageFile` confere o formato real com uma miniatura decodificada só pela largura e vira o tamanho ou decodifica inteiro se o cabeçalho errar (pegava PNG com eXIf espremido) · lote (`decodeSourceBitmapForExport` sem tamanho) faz a mesma conferência · transparência vai sobre branco (antes aparecia a cor escondida embaixo, no palco e no export) · EXIF exportado zera orientação gravada como LONG (antes outros apps giravam de novo) · erro de arquivo danificado em pt-BR · WebP com EXIF segue o Chrome (deitado), sem espremer |

## Concluído recentemente no backlog (Evolução Fase 5)

- [x] **IOS-01/02/03/05/06/07/08/10/13/14/15** — Memória iOS blindada e diagnóstico implementados (`ImageLoader`, `ExportPipeline`, `ThumbnailGenerator`, `iosDiagnostics`, `sessionPersistence`). *(Validação final em iPhone real pendente abaixo.)*
- [x] **PF-01..05 & ARC-04** — Régua sub-pixel + rAF, `beginGesture`/`endGesture`, zero `backdrop-blur`, miniaturas sob demanda 168 px, zoom > 1,8× re-renderizado e `will-change` condicional.
- [x] **FL-01..09 & FX-01..05/10/11/12/13/23** — Colorimetria calibrada, 8 novos efeitos GPU e testes automatizados em `filmColorimetry.test.ts`.
- [x] **SC-09/10, MO-01..07/09..12, UX-10..19, DS-11..14, A11Y-04/09/10, DT-03** — UI/UX móvel e desktop unificadas e testadas em Chromium (375×812, 320×568, 1280×800).
- [x] **FT-01..07/10/11/12** — Comparar no celular, Copiar/Colar edição, EXIF sem GPS, conta-gotas WB, HSL 8 faixas, Curva de tons, corte com entorno (`0,1°`), versões A/B.
- [x] **P3 Limpeza e testes** — Removidos `src/effects/atmosphere.ts`, `SAMPLES`/`loadSampleImage`, `saveSessionSample`, `.kino-pill` e `window.confirm` de LUT; manifesto PWA atualizado (`shortcuts` + descrição limpa); suítes `evolution.test.ts`, `filmColorimetry.test.ts` e `auditHardening.test.ts` passando (`36/36`).

## Backlog restante

### Validação em hardware físico (obrigatória antes de release público)

- [ ] **Teste em iPhone real (iOS Safari ≥ 16.4)** — abrir foto de 24 MP e 48 MP da galeria, testar HEIC automático com `accept="image/*"`, testar "Salvar na galeria" via Share Sheet, exportar JPEG com EXIF preservado (sem GPS), instalar como PWA (`standalone`), testar Dynamic Island / home bar, `prefers-reduced-motion` e ausência de hover grudado/zoom ao tocar controles.
- [ ] **Teste em Android Chrome real** — conferir `navigator.vibrate(8)` no detent da régua, teclado virtual (`interactive-widget=resizes-content`) no catálogo e toque repetido.

### P2 / Futuro

- [ ] **IOS-09 / IOS-11 / IOS-12 / ARC-07 E2E** — chamar `navigator.storage.persist()`, medir tempo de compilação dos shaders no primeiro toque em aparelho físico e adicionar smoke test E2E em WebKit (Playwright).
- [ ] **ARC-01 / ARC-03 / ARC-05** — extrair `useImageSource`/`useLutLibrary` de `App.tsx`, separar estado de UI do documento e avaliar layout por CSS puro para preservar estado da sub-ferramenta ao girar o aparelho.
- [ ] **ARC-06 (`screenshots` no manifest)** — adicionar capturas oficiais no `manifest` do PWA e aviso amigável em erro de chunk após atualização.
- [ ] **Pintura gráfica em fotos grandes** — o raio do Kuwahara é em pixels da foto original; numa foto de 12 MP a pincelada some. Escalar o raio pelo tamanho da imagem (mexe no shader e muda edições antigas).
- [ ] **Vídeo, GIF e webcam** — aplicar os estilos em vídeo curto/GIF e na câmera ao vivo, exportando animado (pedido do dono para depois do foco em estilos).
- [ ] **FT-13 · Dupla exposição** — segunda foto como camada com modos de mistura, máscara e alinhamento.
- [x] **Molduras analógicas extras** — negativos 35 mm com perfurações e moldura Polaroid clássica na exportação.
- [ ] **FL-08 · Nomes próprios antes de publicação aberta** — substituir marcas comerciais nos títulos (`Kodak`, `Fujifilm`, `Polaroid`, `CineStill`, etc.) caso o app seja distribuído publicamente em lojas/diretórios.
