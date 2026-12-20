---
name: checkpoint
description: Executa uma etapa de trabalho do Impluvium do início ao fim, com disciplina (contexto, auditoria, plano, implementação, limpeza, autorrevisão, verificação e atualização do redesign-plan).
---

# /checkpoint
Executa uma etapa de trabalho do Impluvium do início ao fim, com disciplina. O pedido da etapa vem na mensagem que chamou este workflow.

1. Contexto. Leia docs/redesign-plan.md (e docs/design-rules.md se existir). Releia o pedido da etapa e liste em 3-5 linhas o escopo e o que está FORA do escopo.
2. Auditoria (sem editar). Leia os arquivos envolvidos, faça grep dos usos, consulte a documentação local das bibliotecas. Registre o que descobriu que muda o plano (bugs, dados que não existem, conflitos). Se algo contradisser o pedido, aponte antes de implementar.
3. Plano curto. Liste os passos (máx. 8), os riscos e como cada um será verificado. Em tarefas com migração de dados ou remoção, inclua o backup e o caminho de volta. Siga em frente sem esperar aprovação, a menos que haja decisão irreversível ou bloqueio.
4. Implementação em passos pequenos. Ao fim de cada passo relevante rode `npm run build` e `npm test`. Se falhar, corrija a causa raiz antes de continuar.
5. Limpeza com prova. Remova apenas o que tiver zero usos confirmados por grep (CSS órfão, arquivos, dependências) e liste o que saiu.
6. Autorrevisão. Releia o diff: tipos, bordas (vazio/offline/erro), acessibilidade, tema claro e escuro, mobile e desktop, regressões. Confira as regras de design e de dados do GEMINI.md do projeto.
7. Verificação final. Rode `npm run build` e `npm test` e aguarde terminarem. Registre números reais.
8. Atualize docs/redesign-plan.md: o que foi feito, decisões, desvios, pendências e checklist de teste manual para o usuário.
9. Relatório no formato curto da regra global (feito / decisões / verificação / riscos e o que testar na mão) e PARE. Não inicie a próxima etapa.
