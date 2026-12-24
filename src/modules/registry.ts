import {
  Calendar,
  Compass,
  Heart,
  Home,
  Landmark,
  ListChecks,
  Mail,
  Orbit,
  Target,
  Timer,
  type LucideIcon,
} from 'lucide-react';

export type ModuleId =
  | 'hub'
  | 'priority'
  | 'calendar'
  | 'mail'
  | 'finance'
  | 'focus'
  | 'notes'
  | 'clock'
  | 'mood'
  | 'cycles'
  | 'projects';

export type ModuleGroup = 'hoje' | 'produtividade' | 'comunicacao' | 'vida';

export const MODULE_GROUP_LABELS: Record<ModuleGroup, string> = {
  hoje: 'Hoje',
  produtividade: 'Produtividade',
  comunicacao: 'Comunicação',
  vida: 'Vida',
};

export const MODULE_GROUP_ORDER: ModuleGroup[] = [
  'hoje',
  'produtividade',
  'comunicacao',
  'vida',
];

export interface HubModuleMeta {
  id: ModuleId;
  name: string;
  shortLabel?: string;
  tagline: string;
  badge?: string;
  group: ModuleGroup;
  icon: LucideIcon;
}

export const HUB_MODULES: HubModuleMeta[] = [
  {
    id: 'hub',
    name: 'Início',
    shortLabel: 'Início',
    tagline: 'Visão geral do workspace, atalhos e resumo ao vivo.',
    group: 'hoje',
    icon: Home,
  },
  {
    id: 'priority',
    name: 'Ratio',
    tagline: 'Prioridade 1–10, categorias, filtros, etiquetas e espelho no calendário RA - Ratio.',
    group: 'produtividade',
    icon: ListChecks,
  },
  {
    id: 'calendar',
    name: 'Calendário',
    tagline: 'Múltiplas contas Google, eventos (CRUD) e tarefas agendadas no estilo Notion Calendar.',
    group: 'produtividade',
    icon: Calendar,
  },
  {
    id: 'focus',
    name: 'Cronos',
    shortLabel: 'Cronos',
    tagline: 'Cronômetro vinculado a tarefas e eventos, relatórios, alarmes e relógio mundial.',
    group: 'produtividade',
    icon: Timer,
  },
  {
    id: 'notes',
    name: 'Gravitus',
    shortLabel: 'Gravitus',
    tagline: 'Seu conhecimento em órbita',
    group: 'produtividade',
    icon: Orbit,
  },
  {
    id: 'projects',
    name: 'Projetos & Metas',
    shortLabel: 'Projetos',
    tagline: 'Iniciativas, metas por ciclo, departamentos (siglas Ratio) e progresso automático.',
    group: 'produtividade',
    icon: Target,
  },
  {
    id: 'mail',
    name: 'E-mail',
    tagline: 'Caixas de entrada separadas por conta Google com interface limpa estilo Skiff Mail.',
    group: 'comunicacao',
    icon: Mail,
  },
  {
    id: 'finance',
    name: 'Finanças',
    tagline: 'Open Finance (Meu Pluggy): saldo em conta, extrato e faturas do cartão.',
    group: 'vida',
    icon: Landmark,
  },
  {
    id: 'mood',
    name: 'Humor',
    tagline: 'Roda das Emoções, clima, hábitos, Google Drive e relatório semanal em PDF.',
    group: 'vida',
    icon: Heart,
  },
  {
    id: 'cycles',
    name: 'Anos e Ciclos',
    shortLabel: 'Ciclos',
    tagline: 'Planejamento sazonal (22/12 a 21/12), ciclos solares e semana de retrospectiva em Markdown.',
    group: 'vida',
    icon: Compass,
  },
];
