export type TaskCategory =
  | 'incidente_solicitacao'
  | 'tarefa_dev'
  | 'ocr'
  | 'apex'
  | 'rdm_fixo';

export type InpSubtype = 'solicitacao' | 'incidente';

export type SizeBucket = 'rapida' | 'media' | 'grande';

export type TagColorKey =
  | 'red'
  | 'orange'
  | 'amber'
  | 'green'
  | 'teal'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'gray';

export const TAG_COLORS: Record<TagColorKey, { label: string; dot: string }> = {
  red: { label: 'Vermelho', dot: '#dc4c3e' },
  orange: { label: 'Laranja', dot: '#eb8909' },
  amber: { label: 'Âmbar', dot: '#d97706' },
  green: { label: 'Verde', dot: '#299438' },
  teal: { label: 'Turquesa', dot: '#148f8b' },
  blue: { label: 'Azul', dot: '#246fe0' },
  purple: { label: 'Roxo', dot: '#884dff' },
  pink: { label: 'Rosa', dot: '#e05194' },
  gray: { label: 'Neutro', dot: '#787774' },
};

export interface TaskLabel {
  id: string;
  name: string;
  color: TagColorKey;
}

export interface PriorityFilter {
  id: string;
  name: string;
  color: TagColorKey;
  scores: number[]; // Subset of [1..10], empty if only fixed or all
  includeFixed: boolean;
  categories: TaskCategory[]; // Empty = all categories
  labelNames: string[]; // Empty = any labels
  isPreset?: boolean;
}

export const DEFAULT_PRIORITY_FILTERS: PriorityFilter[] = [
  {
    id: 'preset-critical',
    name: 'Prioridade Crítica (P9–P10)',
    color: 'red',
    scores: [10, 9],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
  {
    id: 'preset-high',
    name: 'Prioridade Alta (P7–P8)',
    color: 'orange',
    scores: [8, 7],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
  {
    id: 'preset-medium',
    name: 'Prioridade Média T1 (P4–P6)',
    color: 'blue',
    scores: [6, 5, 4],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
  {
    id: 'preset-t2',
    name: 'Trabalho 2 — APEX (P1–P3)',
    color: 'gray',
    scores: [3, 2, 1],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
  {
    id: 'preset-fixed',
    name: 'Horário Fixo (RDM / Reunião)',
    color: 'purple',
    scores: [],
    includeFixed: true,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
];

export interface CategoryMeta {
  id: TaskCategory;
  label: string;
  shortLabel: string;
  workgroup: 'Trabalho 1' | 'Trabalho 2' | 'Horário Fixo';
  baseScore: number | null;
  description: string;
}

export const CATEGORY_META: Record<TaskCategory, CategoryMeta> = {
  incidente_solicitacao: {
    id: 'incidente_solicitacao',
    label: 'Incidente / Solicitação',
    shortLabel: 'INP / Incidente',
    workgroup: 'Trabalho 1',
    baseScore: 9,
    description: 'Atendimentos e solicitações urgentes (INP). Base 9.',
  },
  tarefa_dev: {
    id: 'tarefa_dev',
    label: 'Tarefa / Desenvolvimento',
    shortLabel: 'Tarefa / Dev',
    workgroup: 'Trabalho 1',
    baseScore: 7,
    description: 'Desenvolvimento e tarefas padrão do Trabalho 1. Base 7.',
  },
  ocr: {
    id: 'ocr',
    label: 'OCR',
    shortLabel: 'OCR',
    workgroup: 'Trabalho 1',
    baseScore: 5,
    description: 'Demandas OCR do Trabalho 1 (abaixo de Dev, acima do APEX). Base 5.',
  },
  apex: {
    id: 'apex',
    label: 'Oracle APEX (Páginas/Apps)',
    shortLabel: 'Oracle APEX',
    workgroup: 'Trabalho 2',
    baseScore: 2,
    description: 'Demandas do Trabalho 2. Escala de 1 a 3. Base 2.',
  },
  rdm_fixo: {
    id: 'rdm_fixo',
    label: 'RDM / Reunião (Horário Fixo)',
    shortLabel: 'RDM / Fixo',
    workgroup: 'Horário Fixo',
    baseScore: null,
    description: 'Fora da escala 1–10 por possuir horário fixo na agenda.',
  },
};

export interface ParsedCodeResult {
  code: string | null;
  detectedCategory: TaskCategory | null;
  detectedInpSubtype: InpSubtype | null;
  extractedLabels: string[];
  cleanTitle: string;
}

/**
 * Extracts standard ticket codes (OCR012, INP23, RDM34), Todoist-style @labels,
 * and infers category.
 */
export function parseTaskInput(rawInput: string): ParsedCodeResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      code: null,
      detectedCategory: null,
      detectedInpSubtype: null,
      extractedLabels: [],
      cleanTitle: '',
    };
  }

  // Extract inline @labels (whitespace or start-of-string before @, so emails stay intact)
  const extractedLabels: string[] = [];
  const seen = new Set<string>();
  const cleanTitle = trimmed
    .replace(/(^|\s)@([A-Za-zÀ-ÿ0-9_-]+)/g, (_full, lead: string, tag: string) => {
      const normalized = tag.trim();
      const key = normalized.toLowerCase();
      if (normalized && !seen.has(key)) {
        seen.add(key);
        extractedLabels.push(normalized);
      }
      return lead ? ' ' : '';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();

  const textForCode = cleanTitle || trimmed;
  const codeMatch = textForCode.match(/\b(OCR|INP|RDM)\s*[-_#]?\s*(\d+)\b/i);
  if (codeMatch) {
    const prefix = codeMatch[1].toUpperCase();
    const digits = codeMatch[2];
    const normalizedCode = `${prefix}${digits}`;

    let detectedCategory: TaskCategory = 'tarefa_dev';
    let detectedInpSubtype: InpSubtype | null = null;

    if (prefix === 'OCR') {
      detectedCategory = 'ocr';
    } else if (prefix === 'INP') {
      detectedCategory = 'incidente_solicitacao';
      if (/incidente/i.test(textForCode)) {
        detectedInpSubtype = 'incidente';
      } else if (/solicita[cç][aã]o/i.test(textForCode)) {
        detectedInpSubtype = 'solicitacao';
      }
    } else if (prefix === 'RDM') {
      detectedCategory = 'rdm_fixo';
    }

    return {
      code: normalizedCode,
      detectedCategory,
      detectedInpSubtype,
      extractedLabels,
      cleanTitle: textForCode,
    };
  }

  if (/\bapex\b|\boracle\s+apex\b/i.test(textForCode)) {
    return {
      code: null,
      detectedCategory: 'apex',
      detectedInpSubtype: null,
      extractedLabels,
      cleanTitle: textForCode,
    };
  }

  if (/\breuni[aã]o\b|\bdaily\b|\bmeeting\b/i.test(textForCode)) {
    return {
      code: null,
      detectedCategory: 'rdm_fixo',
      detectedInpSubtype: null,
      extractedLabels,
      cleanTitle: textForCode,
    };
  }

  return {
    code: null,
    detectedCategory: null,
    detectedInpSubtype: null,
    extractedLabels,
    cleanTitle: textForCode,
  };
}

export interface PriorityResult {
  score: number | null; // 1..10, or null for fixed-time (RDM/Reunião)
  base: number | null;
  sizeAdjustment: -1 | 0 | 1;
  sizeBucket: SizeBucket;
  sizeLabel: string;
  tierLabel: string;
  todoistPriority: 1 | 2 | 3 | 4; // Todoist API: 4 = p1 (urgent), 1 = p4 (normal)
}

export function getSizeAdjustment(taskCount: number): {
  adjustment: -1 | 0 | 1;
  bucket: SizeBucket;
  label: string;
} {
  const safeCount = Math.max(1, Math.round(taskCount));
  if (safeCount <= 2) {
    return { adjustment: 1, bucket: 'rapida', label: 'Rápida (<= 2)' };
  }
  if (safeCount <= 5) {
    return { adjustment: 0, bucket: 'media', label: 'Média (3 a 5)' };
  }
  return { adjustment: -1, bucket: 'grande', label: 'Grande (>= 6)' };
}

/**
 * Computes exact priority on the 1..10 integer scale:
 * Prioridade = min(10, max(1, Base + AjusteTamanho))
 */
export function calculatePriority(
  category: TaskCategory,
  taskCount: number
): PriorityResult {
  const meta = CATEGORY_META[category];
  const { adjustment, bucket, label } = getSizeAdjustment(taskCount);

  if (meta.baseScore === null) {
    return {
      score: null,
      base: null,
      sizeAdjustment: adjustment,
      sizeBucket: bucket,
      sizeLabel: label,
      tierLabel: 'Horário Fixo',
      todoistPriority: 3,
    };
  }

  const raw = meta.baseScore + adjustment;
  const score = Math.min(10, Math.max(1, raw));

  let tierLabel = 'Trabalho 2';
  let todoistPriority: 1 | 2 | 3 | 4 = 1;

  if (score >= 9) {
    tierLabel = 'Crítica';
    todoistPriority = 4; // Todoist p1
  } else if (score >= 7) {
    tierLabel = 'Alta';
    todoistPriority = 3; // Todoist p2
  } else if (score >= 4) {
    tierLabel = 'Média (T1)';
    todoistPriority = 2; // Todoist p3
  } else {
    tierLabel = 'Trabalho 2';
    todoistPriority = 1; // Todoist p4
  }

  return {
    score,
    base: meta.baseScore,
    sizeAdjustment: adjustment,
    sizeBucket: bucket,
    sizeLabel: label,
    tierLabel,
    todoistPriority,
  };
}

export interface PriorityTask {
  id: string;
  title: string;
  code: string | null;
  category: TaskCategory;
  inpSubtype?: InpSubtype | null;
  taskCount: number;
  labels: string[];
  completed: boolean;
  createdAt: string;
  completedAt?: string;
  scheduledAt?: string;
  durationMinutes?: number;
  todoistId?: string;
  todoistProjectId?: string;
  googleEventId?: string;
  notes?: string;
}

export function matchesPriorityFilter(
  task: PriorityTask,
  filter: PriorityFilter
): boolean {
  const calc = calculatePriority(task.category, task.taskCount);

  const hasScoreRule = filter.scores.length > 0 || filter.includeFixed;
  if (hasScoreRule) {
    if (calc.score === null) {
      if (!filter.includeFixed) return false;
    } else if (!filter.scores.includes(calc.score)) {
      return false;
    }
  }

  if (filter.categories.length > 0 && !filter.categories.includes(task.category)) {
    return false;
  }

  if (filter.labelNames.length > 0) {
    const taskLabelsLower = new Set((task.labels || []).map((l) => l.toLowerCase()));
    const hasAny = filter.labelNames.some((req) => taskLabelsLower.has(req.toLowerCase()));
    if (!hasAny) return false;
  }

  return true;
}

/**
 * Sorts active tasks first (fixed-time tasks pinned cleanly or sorted by score desc),
 * then completed tasks at the bottom.
 */
export function sortTasksByPriority(tasks: PriorityTask[]): PriorityTask[] {
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }

    const pa = calculatePriority(a.category, a.taskCount).score;
    const pb = calculatePriority(b.category, b.taskCount).score;

    if (pa === null && pb === null) {
      if (a.scheduledAt && b.scheduledAt) {
        return a.scheduledAt.localeCompare(b.scheduledAt);
      }
      if (a.scheduledAt) return -1;
      if (b.scheduledAt) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    }
    if (pa === null) return -1;
    if (pb === null) return 1;

    if (pb !== pa) {
      return pb - pa;
    }

    if (a.taskCount !== b.taskCount) {
      return a.taskCount - b.taskCount;
    }
    return a.createdAt.localeCompare(b.createdAt);
  });
}
