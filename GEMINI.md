# Impluvium: contexto do projeto

App React 19 + Vite + TypeScript (PWA), em pt-BR. Comandos: `npm run build` e `npm test` (ambos devem passar sem falhas).
No início de cada tarefa leia docs/redesign-plan.md e, se existir, docs/design-rules.md.

## UI
- HeroUI v3 (Tailwind v4 + React Aria): sem Provider, componentes compostos (Card.Header, Modal.Dialog...), onPress em vez de onClick. Consulte node_modules/@heroui/react/docs antes de usar um componente. Não use APIs do v2.
- Estilo só com classes Tailwind no JSX; tokens em src/styles/index.css. Proibido CSS novo e style={{}} estático (exceção: variáveis CSS para cores dinâmicas vindas de dados e valores calculados em runtime).
- Design: raios (controles 8px, cards 12px, modal/drawer 16px, rounded-full só em avatar/pill pequeno/switch; nunca rounded-3xl); separar regiões por tom de superfície, não por borda; nunca borda dentro de borda; listas com divisores; layout fluido até 1680px; um elemento preenchido com accent por tela. Marca: #e4ad1c (claro) e #f2c44d (escuro), texto sobre a marca #1a1506.
- Textos em pt-BR, datas legíveis (nunca ISO na tela), nada de markdown cru em previews. Mobile-first, alvos de toque >= 44px, foco visível, contraste AA nos dois temas.

## Dados
- Conteúdo do usuário vive no Google Drive appDataFolder dele, via motor src/lib/cloud (useDriveDomain, useCloudStatus, getDataAccount). localStorage é só cache offline. O Supabase serve apenas para login, controle de beta e tokens do Google.
- Tarefas do Ratio ficam no Drive e são espelhadas no calendário "RA - Ratio" do Google Calendar. Todoist e Google Tasks foram aposentados. Eventos do RA - Ratio são ignorados dentro do app (para não duplicar tarefas e alarmes).
- Não salvar no Drive: saldos e transações bancárias, conteúdo de e-mail, eventos do Calendar.
- Toda gravação remota passa pelo motor (pull inicial antes de push, merge por updatedAt com tombstones). Exports mascaram credenciais por padrão.

## Proibido alterar (a menos que a tarefa autorize explicitamente)
api/*, supabase/schema.sql, .env, public/sw.js, dist/.

## Preservar sempre
Sincronização, alarmes e seu disparo global, atalhos Q e Ctrl/Cmd+K, persistência do módulo ativo (impluvium-active-module-v1), PWA e banners de sessão Google/sync.

## Gravitus (módulo de notas, id 'notes', rótulo "Gravitus")
Conceito: notas Markdown + YAML + [[links]] em sistemas solares concêntricos regidos por gravidade e Pareto 80/20. Cada sistema tem um Sol, órbitas 0-3 e decaimento por desuso. Sistemas se influenciam: no núcleo (órbitas 0-1) formam binários que se aproximam; nas bordas (órbitas 2-3) formam zonas de sobreposição onde as notas ficam no lado voltado ao vizinho.
PRINCÍPIO INEGOCIÁVEL: tudo que é calculado é AUTOMÁTICO. O usuário nunca edita YAML, fixa órbita, declara pontes, elege Sol nem cria sistema à mão para o sistema funcionar. Único gesto manual permitido: "corrigir classificação" (move a nota e a trava), nunca obrigatório.
Derivados, recalculados (não são fonte da verdade): orbit, weight, Sol, bridges, afinidade, binários, zonas de sobreposição. Persistidos: título, corpo, tags, system (atribuição atual), travas, timestamps, accessScore, registro de reorganizações.
Mudanças estruturais automáticas (mover nota de sistema, eleger novo Sol, criar sistema) só alteram metadados, nunca o conteúdo; nunca apagam notas; têm limiares, persistência no tempo (histerese) e limite de taxa; ficam no Registro de reorganizações com Desfazer; podem ser configuradas como Automática (padrão) | Só avisar | Desligada.
Parâmetros padrão (um único objeto configurável, em src/lib/gravitus/params):
- Gravidade G = backlinks x3 + frequência de acesso x2 + recência x1, cada componente normalizado (0-1) por sistema antes dos pesos; meia-vida da recência 30 dias; backlink vindo de OUTRO sistema x1,5.
- Órbitas por percentil dentro do sistema: órbita 1 = top 10%, órbita 2 = 10-30%, órbita 3 = resto. Histerese: margem de 3 pontos percentuais ou 7 dias. Órbita 3 sem uso por mais de 180 dias = tipo archive (derivado).
- Sol: nota de maior gravidade do sistema; só troca se o candidato superar o atual em >= 20% por >= 7 dias.
- Binário: afinidade de núcleo >= 3 e relativa >= 0,15. Zona de sobreposição: >= 3 notas de borda conectadas entre dois sistemas.
- Reclassificação automática de nota: >= 60% dos links resolvidos (mínimo 2) apontam para outro sistema, confirmado em 2 avaliações com >= 24h de intervalo.
- Supernova: órbita 1 com mais de max(12, 15% das notas) por >= 7 dias, ou sistema com > 150 notas; vira novo sistema a subcomunidade com >= 5 notas e coesão >= 0,6.
- Fusão de fronteira: >= 5 notas de borda, >= 8 links cruzados, por >= 14 dias, gera sistema novo na fronteira.
- Limites: 1 mudança estrutural por sistema por semana; nenhuma nos primeiros 14 dias do cofre nem com < 30 notas; notas travadas nunca se movem.
YAML de exportação: id, title, type, system, role, orbit, weight, bridges (retrato calculado na hora), last_used, tags. Na importação aceitar last_reviewed e IGNORAR orbit/weight/bridges do arquivo (recalcular).
Código: lógica pura e testada em src/lib/gravitus/ (relógio injetável nos testes); interface em src/modules/notes/. Seguir docs/design-rules.md.
