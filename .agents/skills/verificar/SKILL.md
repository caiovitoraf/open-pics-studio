---
name: verificar
description: Checklist para dar uma tarefa do OpenPics como pronta — tipos, testes, build e verificação no navegador em celular (375×812) e desktop (1280×800). Use ao terminar qualquer mudança.
---

# Verificar uma mudança

1. **Tipos:** `npx tsc --noEmit -p .` sem erros.
2. **Testes:** `npm test` — todos passando. Se mudou store, codec ou matemática, há teste novo cobrindo.
3. **Build:** `npm run build` sem erros.
4. **Navegador** (`npm run dev`, abra o endereço local):
   - O app começa vazio. Para testar, abra uma foto qualquer pelo botão "Abrir foto" ou arrastando.
   - **Celular 375×812:** barra de cima cabe inteira (Exportar visível); trocar de aba não muda o tamanho da foto; o painel de 184 px não corta nada (proporções do Cortar, régua, ícones); só uma faixa rolável por painel.
   - **Desktop 1280×800:** lateral à direita com as mesmas abas; teclas 1–5 trocam de aba; Espaço segurado compara.
   - Aplicar look, mexer na régua, desfazer/refazer, exportar (o arquivo bate com a tela).
   - Console sem erros novos (avisos de WebSocket do HMR podem ser ignorados).
5. **Texto e acessibilidade:** pt-BR em caixa normal, nada menor que 12 px, botões de ícone com `aria-label`.
6. **Animação** (se houver): ok com `prefers-reduced-motion: reduce` (some ou vira fade curto).
7. Atualize `docs/STATUS.md` (marque o item como feito) e faça commit pequeno `tipo(escopo): resumo`.

Relate o que foi verificado e o que **não** deu para verificar (ex.: compartilhamento só funciona em celular real).
