# Auditoria final — iPhone/iOS, efeitos digitais e o que falta

30/11/2026. Leitura de código; **nada foi testado em iPhone real** (não há aparelho nesta sessão). Os IDs `IOS-*` e `FX-*` são novos e estão no backlog do `docs/STATUS.md`.

## Resumo

1. O motor já tem várias proteções para iOS (export em blocos com teto de 16 MP, foto inteira só decodificada na hora de exportar, contexto WebGL perdido tratado, "Salvar agora" quando o iOS bloqueia o compartilhamento, cópia para a área de transferência do jeito que o Safari exige).
2. Os travamentos no iPhone quase certamente são **memória**: o iOS mata a aba sem aviso quando o processo passa do limite (que varia com o aparelho). Há três picos evitáveis: abrir a foto, exportar e ter até três contextos WebGL vivos ao mesmo tempo.
3. **Hoje não dá para saber onde o app caiu.** O primeiro passo é registrar isso (IOS-05) — sem dado, cada correção é chute.
4. Efeitos: o catálogo digital é um ponto forte para quem gosta de misturar. Em vez de cortar glitches (sugestão minha anterior, revista), vale **tornar a mistura o recurso principal** e adicionar efeitos de 1 passe na GPU.

## 1. iPhone / iOS

Lembrete: no iPhone **todo navegador é Safari por dentro** (Chrome, Firefox e Edge usam o WebKit). Um problema "do Chrome no iPhone" é do WebKit.

### O que já está bem

- `ExportPipeline.getSafeCanvasMaxArea()` limita o canvas 2D a 16 MP no iOS; export em blocos; `releaseCanvas` zera largura/altura (contorna o erro "Total canvas memory use exceeds the maximum limit").
- `ImageLoader`: a edição usa uma prévia de 1600 px; a foto inteira só é decodificada de novo no export.
- `WebGLRenderer`: trata `webglcontextlost/restored`; cai para RGBA8 se o RGBA16F falhar.
- `ExportModal`: se o iOS recusar o compartilhamento depois de um export longo (gesto expirado), aparece "Salvar agora".
- `100dvh`, `safe-area-inset-*`, `-webkit-touch-callout: none` no palco, `touch-none` nos controles de arrasto.

### Riscos, do mais provável ao menos

| ID | O que acontece | Onde | Proposta | Esforço |
|---|---|---|---|---|
| **IOS-05** | O iOS mata a aba e recarrega ("Ocorreu um problema repetidamente"); ninguém fica sabendo em que passo foi. | — | Marcar a etapa em andamento (`abrindo`, `exportando`, megapixels, efeito) em `localStorage` e limpar ao terminar / no `pagehide`. Se no próximo boot a marca ainda estiver lá: toast "O app fechou durante a exportação. Tente um tamanho menor." e guardar num log local com "Copiar relatório" no menu ⋯. Dá os dados para os itens abaixo sem precisar de Mac/Web Inspector. | P |
| **IOS-01** | Abrir foto decodifica a **imagem inteira** antes de reduzir: 12 MP ≈ 48 MB, 24 MP (padrão do iPhone 15/16 Pro) ≈ 96 MB, 48 MP ≈ 195 MB de pico. | `ImageLoader.decodeFullBitmapOnly` → `createScaledBitmap` (`src/engine/ImageLoader.ts:94-140`) | Ler só as dimensões (cabeçalho do JPEG/HEIC, ou `img.decode()` + `naturalWidth`) e chamar `createImageBitmap(blob, { resizeWidth, resizeHeight, imageOrientation: 'from-image' })` direto do arquivo para 1600 px. Manter o caminho atual como reserva. | M |
| **IOS-03** | No export, a foto inteira é decodificada e enviada para a GPU no tamanho máximo de textura (no iPhone pode ser 16384 px) — mas a saída é limitada a 16 MP no iOS. Uma foto de 48 MP vira textura de ~195 MB à toa, mais os blocos RGBA16F. | `ExportPipeline.ts:344-364` (só limita por `maxTextureSize`) | No iOS, reduzir a fonte para ≤ 16 MP **antes** de subir para a GPU (mesma conta do `getSafeCanvasMaxArea`). | P |
| **IOS-02** | Até **3 contextos WebGL** vivos: palco, miniaturas (`ThumbnailGenerator`, com `preserveDrawingBuffer`) e export. Cada um tem memória própria. | `StudioEngineController.tsx:82`, `ThumbnailGenerator.ts:112`, `ExportPipeline.ts:572/754` | Liberar o contexto das miniaturas quando terminar de gerá-las e sempre antes de exportar; no iOS, considerar exportar reaproveitando o contexto do palco (pausando a prévia). | M |
| **IOS-04** | Efeitos de CPU (Pixel sort, Floyd-Steinberg, Atkinson) no export leem a imagem inteira da GPU e copiam para o worker. | `ExportPipeline.runCpuInWorker`, `cpuEffects.ts` | Conferir se os buffers são **transferidos** (não copiados); no iOS, limitar a resolução desses efeitos e avisar. | P/M |
| **IOS-06** | Pinça ou toque duplo fora do palco dá **zoom na página inteira** e desmonta o layout (o iOS ignora `user-scalable=no`). | `src/index.css` (`html, body`) | `touch-action: manipulation` em `html, body` (o palco continua `touch-none`). | P |
| **IOS-07** | Sem versão mínima definida. Tailwind v4 exige **Safari 16.4**; WebGL2 e workers de módulo, iOS 15; HEIC em `<img>`, iOS 17. Abaixo de 16.4 a interface pode quebrar sem explicação. | `index.html`, `main.tsx` | Assumir **iOS 16.4+** e mostrar uma tela simples ("Atualize o iOS para usar o OpenPics") quando faltar WebGL2 ou `CSS.supports('color', 'color-mix(in srgb, red, blue)')`. Escrever no `PRODUCT.md`. | P |
| **IOS-08** | `accept="image/*,.heic,.heif"` faz o iOS entregar o **HEIC original**; no iOS 16 ele pode não decodificar. A mensagem de erro diz "abra no Safari" — no iPhone isso não ajuda. | `App.tsx:421`, `ExportModal.tsx:625`, `ImageLoader.ts:113` | Testar no aparelho: sem `.heic,.heif` no `accept`, o seletor de fotos do iOS costuma converter para JPEG sozinho. Trocar a mensagem por algo útil no iPhone. | P |
| **IOS-09** | Safari apaga IndexedDB de sites **não instalados** após ~7 dias sem uso → a sessão salva some. No app instalado, "Baixar" (`<a download>`) pode abrir uma tela sem volta. | `sessionPersistence.ts`, `downloadHelper.ts` | Pedir `navigator.storage.persist()` ao salvar a primeira sessão; no modo instalado do iOS, usar só "Salvar na galeria". | P |
| **IOS-10** | Os 8 `backdrop-blur` restantes custam memória de GPU no iPhone. | `CanvasViewport.tsx` | Já é o **PF-02** — subir para P1. | P |
| **IOS-11** | Shaders são compilados na hora do primeiro uso; o Safari não compila em paralelo. O primeiro toque num efeito pesado pode travar a tela e, em casos extremos, perder o contexto. | `WebGLRenderer.ts` (programas sob demanda) | Medir no aparelho; se travar, pré-compilar os shaders dos looks mais usados em `requestIdleCallback`/`setTimeout` depois de abrir a foto. | M |
| **IOS-12** | Não há teste automatizado em WebKit. | — | Playwright com WebKit roda no Windows: smoke test abrir app → abrir foto → aplicar filme → exportar. Pega erros de JS/CSS do WebKit (não pega limite de memória — esse vem do IOS-05). Junta com o **ARC-07**. | M |

**Ordem sugerida:** IOS-05 → IOS-03 → IOS-01 → IOS-06 → IOS-02 → IOS-07 → IOS-08/09 → resto.

## 2. Efeitos digitais disruptivos

O app já tem 28 efeitos e **camadas com modo de mistura e máscara radial, linear e por luz** — a base para misturar existe. Falta tornar a mistura fácil e ampliar o vocabulário.

### Mistura como recurso principal

- **FX-01 · Explorar com mistura:** além de sortear um look, sortear "filme + 1 efeito digital a 20–40 % com máscara por luz". É o jeito mais rápido de achar combinações que ninguém montaria à mão.
- **FX-02 · Sortear de novo:** botão por efeito que troca só a semente aleatória (glitch, datamosh, pixel sort), mantendo os parâmetros.
- **FX-03 · Receitas híbridas prontas:** ex.: Portra 400 + VHS 25 % nas sombras; Tri-X + Pixel sort nas luzes; Velvia + Mapa de gradiente 30 %.
- **FX-04 · Efeitos escondidos viram efeitos próprios:** solarização (hoje dentro de "Thermal"), zoom radial (dentro de "Step-print"), duotone (dentro de "Halftone").
- **FX-05 · Textos dos efeitos:** nomes em inglês e com barra ("Dithering Studio", "Liquid Chrome / Foil", "Edge Neon (Sobel)") e o campo `badge: 'GPU/CPU'` fogem da regra de pt-BR simples. Ex.: "Pontilhado", "Cromo líquido", "Contorno neon".

### Efeitos novos (1 passe na GPU, salvo indicação)

| ID | Efeito | O que faz | Por que vale |
|---|---|---|---|
| FX-10 | **Mapa de gradiente** | Troca a luz da foto por um degradê de 2–5 cores (usa `PALETTES`). | O efeito "digital" mais usado em pôster e capa de disco; mistura muito bem com filme. |
| FX-11 | **Solarização / Sabattier** | Inverte parte dos tons a partir de um limiar. | Ponte entre laboratório analógico e digital — combina com a identidade do app. |
| FX-12 | **Cor seletiva** | Mantém um tom (ex.: o vermelho da lanterna) e tira a cor do resto. | Simples, popular e forte com P&B. |
| FX-13 | **JPEG destruído** | Quantização em blocos 8×8 com artefatos de compressão exagerados ("deep fried"). | Estética de internet que o Bitcrush não cobre. |
| FX-14 | **Fotocópia** | Toner duro, ruído e rastros de arraste de scanner. | Zine e cartaz punk; mistura bem com Risograph. |
| FX-15 | **Espelho e caleidoscópio** | Simetria em 2, 4 ou N fatias. | Muito impacto com 1 controle. |
| FX-16 | **Planeta pequeno** | Coordenadas polares. | Divertido, compartilhável. |
| FX-17 | **Anaglifo 3D** | Vermelho/ciano usando a luz como profundidade falsa. | Retrô e disruptivo ao mesmo tempo. |
| FX-18 | **Derreter** | Desloca a imagem por ela mesma (luz como mapa). | Glitch orgânico, diferente do Wave warp. |
| FX-19 | **Mosaico de formas** | Pixels em hexágono, triângulo, círculo ou ponto-cruz. | Variação de pixelização com personalidade. |
| FX-20 | **Troca de canais** | Troca/desloca R, G e B e inverte um canal. | Glitch de dados barato e imprevisível. |
| FX-21 | **Miniatura (tilt-shift)** | Faixa nítida + desfoque progressivo (2 passes). | Clássico; a máscara linear já existe. |
| FX-22 | **Zoom infinito (Droste)** | A foto dentro dela mesma, em espiral. | Diferencial visual forte. |
| FX-23 | **Vazamento de luz e difusão** | Manchas de luz quente e brilho suave nas luzes (Pro-Mist). | Analógicos que faltam — fazem ponte com os filmes. |
| FX-30 | **Loop animado** (G) | Exporta 2–3 s em vídeo/GIF variando a semente dos glitches. | Diferencial grande, mas caro: deixar para depois. |

Prioridade sugerida: FX-01, FX-10, FX-11, FX-23, FX-02, FX-12, FX-13, FX-15; o resto depois. Antes de adicionar efeitos, resolver IOS-05/03/01 — cada efeito novo é mais um shader para o iPhone compilar.

## 3. O que faltava no setup (corrigido nesta entrega)

- **Regra de compatibilidade iOS** para os agentes: `.agents/rules/compat-ios.md` (nova).
- **Skill `verificar`**: agora lembra que iPhone = WebKit e pede checagem de memória/teto de 16 MP em mudanças de motor/export.
- **Backlog**: itens `IOS-*` e `FX-*` no `docs/STATUS.md`.
- **Prompt da auditoria de evolução**: aponta para este arquivo; a parte de efeitos passa a considerar que o dono **gosta de misturar** (não cortar glitches). Corrige também uma sugestão minha anterior: máscaras linear e radial **já existem** (com alça no palco).

Ainda em aberto (precisa de você ou de aparelho):

- Teste em iPhone real — com o IOS-05 pronto, qualquer travamento passa a deixar um relatório.
- Decidir a versão mínima do iOS (sugestão: 16.4).
