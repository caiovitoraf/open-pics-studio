---
name: proxima-tarefa
description: Pega o próximo item do backlog do OpenPics em docs/STATUS.md, planeja, implementa seguindo AGENTS.md e as regras, verifica e atualiza o status. Use quando pedirem para "continuar", "seguir o plano" ou "próximo item".
---

# Continuar o plano

1. Leia `docs/STATUS.md`. Escolha o primeiro item **pendente** de maior prioridade (P1 antes de P2), a não ser que o dono tenha pedido outro.
2. Leia o item correspondente em `docs/AUDITORIA-OPENPICS-2026-11-29.md` (os IDs batem: B*, UX-*, DS-*, CMP-*, SC-*, A11Y-*, PF-*, ARC-*, MO-*) e os arquivos citados. A auditoria cita linhas de arquivos antigos (`MobileGridDeck`, `ControlPanel`, `EffectDock` já não existem): use o mapa do `AGENTS.md` para achar o código atual.
3. Escreva um plano curto (o que muda, quais arquivos, como verificar) e mostre ao dono antes de mudanças grandes (mais de ~3 arquivos ou mudança de comportamento visível).
4. Implemente em passos pequenos, seguindo as regras de `.agents/rules/`.
5. Rode a skill `verificar`.
6. Em `docs/STATUS.md`, mova o item para "Feito" com uma linha do que mudou, e faça commit `tipo(escopo): resumo` mencionando o ID.
