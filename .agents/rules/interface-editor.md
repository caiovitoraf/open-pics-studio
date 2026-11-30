---
trigger: glob
globs: "src/editor/**, src/ui/**, src/components/**/*.tsx, src/App.tsx, src/index.css"
description: "Regras de interface do editor OpenPics: tokens, primitivos, texto em pt-BR, acessibilidade, layout mobile e animação."
---

# Interface do editor

Antes de mudar qualquer tela, leia `DESIGN.md` (tokens, layout, motion).

## Sempre

- Use os primitivos de `src/ui/primitives.tsx` (`Button`, `IconButton`, `SegmentedControl`, `ChoiceChips`, `ToolButton`) e o `toast` de `src/ui/toast.ts`. Se faltar um componente, crie-o em `src/ui/` e use em todo lugar, em vez de copiar classes.
- Cores e raios só por token (`var(--surface-*)`, `var(--ink-*)`, `var(--accent)`, `var(--radius-*)`). Proibido: cor derivada do look, gradientes/halos/glow no cromo, `backdrop-blur` novo, sombra/arredondamento na foto.
- Celular: o painel tem **altura fixa de 184 px**. Some as alturas do que você colocar dentro e marque os blocos com `shrink-0`; se não couber, reduza conteúdo, não deixe o flexbox espremer (já aconteceu na faixa de proporções do Cortar).
- Uma única faixa horizontal rolável por painel no celular.
- Desktop e celular renderizam os mesmos painéis (`variant: 'mobile' | 'desktop'`); não duplique lógica entre eles.

## Texto

- pt-BR simples, frase em caixa normal, palavras inteiras. Sem CAIXA ALTA, sem tracking largo, sem jargão (GPU, RAW, render) e sem inglês na interface.
- Mensagens de toast: curtas, dizem o que aconteceu; destrutivas oferecem "Desfazer".

## Acessibilidade

- Texto ≥ 12 px (`text-xs`); alvos ≥ 44×44 px em toque; `aria-label` em todo botão de ícone; `aria-pressed`/`aria-checked`/`aria-selected` corretos.
- Diálogos: `StudioDialog` (`<dialog>` nativo). Nada de popover em `div` sem gestão de foco.

## Animação

- Siga a seção **Motion** do `DESIGN.md` (durações, curvas, o que anima e o que não anima).
- Anime só `transform` e `opacity` (nunca `width/height/top/left` em loop). Respeite `prefers-reduced-motion` (há um bloco global em `src/index.css`).
- Nunca anime a foto/canvas ao arrastar a régua: a resposta tem que ser imediata.
