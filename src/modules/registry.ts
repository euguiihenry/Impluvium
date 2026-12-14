export type ModuleId = 'hub' | 'priority' | 'calendar' | 'finance' | 'focus' | 'notes' | 'clock' | 'mood';

export interface HubModuleMeta {
  id: ModuleId;
  name: string;
  tagline: string;
  badge?: string;
}

export const HUB_MODULES: HubModuleMeta[] = [
  {
    id: 'hub',
    name: 'Impluvium',
    tagline: 'Visão geral do workspace, atalhos e resumo ao vivo.',
  },
  {
    id: 'priority',
    name: 'Ratio',
    tagline: 'Cálculo 1–10, OCR/INP/RDM, filtros, labels, Todoist e Google Calendar.',
    badge: 'Principal',
  },
  {
    id: 'calendar',
    name: 'Calendário',
    tagline: 'Múltiplas contas Google, eventos (CRUD) e tarefas agendadas no estilo Notion Calendar.',
  },
  {
    id: 'finance',
    name: 'Finanças',
    tagline: 'Open Finance (Meu Pluggy): saldo em conta, extrato e faturas do cartão.',
  },
  {
    id: 'focus',
    name: 'Modo Foco',
    tagline: 'Timer Pomodoro conectado às tarefas prioritárias da sua fila.',
  },
  {
    id: 'notes',
    name: 'Notas Rápidas',
    tagline: 'Bloco de notas estilo Notion para rascunhos e checklists do dia.',
  },
  {
    id: 'clock',
    name: 'Relógio',
    tagline: 'Alarmes estilo Apple Clock vinculados às tarefas do Ratio e eventos.',
  },
  {
    id: 'mood',
    name: 'Humor',
    tagline: 'Roda das Emoções, clima, hábitos, Google Drive e relatório semanal em PDF.',
  },
];
