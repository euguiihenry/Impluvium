export type TaskCategory =
  | 'incidente_solicitacao'
  | 'tarefa_dev'
  | 'ocr'
  | 'apex'
  | 'pessoal'
  | 'agendado';

/** Maps legacy category IDs persisted in older Drive files to current ones. */
export function normalizeTaskCategory(category: string | undefined | null): TaskCategory {
  if (category === 'rdm_fixo' || category === 'agendado') return 'agendado';
  if (
    category === 'incidente_solicitacao' ||
    category === 'tarefa_dev' ||
    category === 'ocr' ||
    category === 'apex' ||
    category === 'pessoal'
  ) {
    return category;
  }
  return 'pessoal';
}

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
  updatedAt?: string | number;
}

export interface PriorityFilter {
  id: string;
  name: string;
  color: TagColorKey;
  scores: number[]; // Subset of [1..10], empty if only fixed or all
  includeFixed: boolean;
  categories: string[]; // Empty = all categories / scales (bases)
  labelNames: string[]; // Empty = any labels
  isPreset?: boolean;
  updatedAt?: string | number;
}

export const DEFAULT_PRIORITY_FILTERS: PriorityFilter[] = [
  {
    id: 'preset-critical',
    name: 'Crítica',
    color: 'red',
    scores: [10, 9],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
  {
    id: 'preset-high',
    name: 'Alta',
    color: 'orange',
    scores: [8, 7],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
  {
    id: 'preset-medium',
    name: 'Média',
    color: 'blue',
    scores: [6, 5, 4],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
  {
    id: 'preset-t2',
    name: 'Baixa',
    color: 'gray',
    scores: [3, 2, 1],
    includeFixed: false,
    categories: [],
    labelNames: [],
    isPreset: true,
  },
];

export interface CategoryMeta {
  id: TaskCategory;
  label: string;
  shortLabel: string;
  workgroup: 'Trabalho 1' | 'Trabalho 2' | 'Pessoal' | 'Agendadas';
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
  pessoal: {
    id: 'pessoal',
    label: 'Pessoal (Vida / Outros Departamentos)',
    shortLabel: 'Pessoal',
    workgroup: 'Pessoal',
    baseScore: 5,
    description: 'Tarefas da vida pessoal e demais departamentos (exceto WO - Work). Base 5.',
  },
  agendado: {
    id: 'agendado',
    label: 'Agendadas',
    shortLabel: 'Agendado',
    workgroup: 'Agendadas',
    baseScore: null,
    description: 'Tarefas com horário definido na agenda.',
  },
};

export interface CategoryScale {
  id: string;
  name: string;
  baseScore: number | null; // 1..10 or null for Horário Fixo
  legacyCategory?: TaskCategory;
}

export interface UserCategory {
  id: string;
  name: string;
  codes: string[]; // Keywords/prefixes like ["WOCTIE", "INP", "OCR"]
  defaultLabel: string; // Default Todoist label name, e.g. "WO - Work" or ""
  isDefaultPersonal?: boolean; // "Pessoal" default category
  scales: CategoryScale[];
  updatedAt?: string | number;
}

export const DEFAULT_USER_CATEGORIES: UserCategory[] = [
  {
    id: 'cat-pessoal',
    name: 'Pessoal',
    codes: [],
    defaultLabel: '',
    isDefaultPersonal: true,
    scales: [
      { id: 'scale-pessoal-padrao', name: 'Pessoal', baseScore: 5, legacyCategory: 'pessoal' },
    ],
  },
  {
    id: 'cat-t1',
    name: 'Trabalho 1',
    codes: ['WOCTIE', 'INP', 'OCR'],
    defaultLabel: 'WO - Work',
    scales: [
      { id: 'scale-t1-inp', name: 'INP / Incidente', baseScore: 9, legacyCategory: 'incidente_solicitacao' },
      { id: 'scale-t1-dev', name: 'Tarefa / Dev', baseScore: 7, legacyCategory: 'tarefa_dev' },
      { id: 'scale-t1-ocr', name: 'OCR', baseScore: 5, legacyCategory: 'ocr' },
    ],
  },
  {
    id: 'cat-t2',
    name: 'Trabalho 2',
    codes: ['WOSGB', 'APEX'],
    defaultLabel: 'WO - Work',
    scales: [
      { id: 'scale-t2-apex', name: 'Oracle APEX', baseScore: 2, legacyCategory: 'apex' },
    ],
  },
];

export function resolveTaskCategoryDisplay(
  task: Pick<PriorityTask, 'category' | 'categoryId' | 'scaleId'>,
  categories?: UserCategory[]
): {
  categoryName: string;
  scaleName: string;
  baseScore: number | null;
  categoryId?: string;
  scaleId?: string;
} {
  if (categories && categories.length > 0) {
    if (task.categoryId) {
      const cat = categories.find((c) => c.id === task.categoryId);
      if (cat) {
        const scale =
          cat.scales.find((s) => s.id === task.scaleId) ?? cat.scales[0];
        if (scale) {
          return {
            categoryName: cat.name,
            scaleName: scale.name,
            baseScore: scale.baseScore,
            categoryId: cat.id,
            scaleId: scale.id,
          };
        }
      }
    }
    for (const cat of categories) {
      const matchedScale = cat.scales.find((s) => s.legacyCategory === task.category);
      if (matchedScale) {
        return {
          categoryName: cat.name,
          scaleName: matchedScale.name,
          baseScore: matchedScale.baseScore,
          categoryId: cat.id,
          scaleId: matchedScale.id,
        };
      }
    }
  }

  const normalizedCat = normalizeTaskCategory(task.category);
  const meta = CATEGORY_META[normalizedCat] ?? CATEGORY_META.pessoal;
  return {
    categoryName: meta.workgroup,
    scaleName: meta.shortLabel,
    baseScore: meta.baseScore,
  };
}

export function matchCategoryByText(
  text: string,
  labels: string[],
  categories: UserCategory[]
): { category: UserCategory; scale: CategoryScale } | null {
  const upperText = text.toUpperCase();
  for (const cat of categories) {
    for (const rawCode of cat.codes) {
      const code = rawCode.trim().toUpperCase();
      if (!code) continue;
      if (upperText.includes(code)) {
        const scale = cat.scales[0];
        if (scale) return { category: cat, scale };
      }
    }
  }
  const lowerLabels = new Set(labels.map((l) => l.trim().toLowerCase()));
  for (const cat of categories) {
    if (cat.defaultLabel && lowerLabels.has(cat.defaultLabel.trim().toLowerCase())) {
      const scale = cat.scales[0];
      if (scale) return { category: cat, scale };
    }
  }
  return null;
}

export interface ParsedCodeResult {
  code: string | null;
  detectedCategory: TaskCategory | null;
  detectedInpSubtype: InpSubtype | null;
  detectedSubtasks: number | null;
  detectedScheduledAt: string | null;
  extractedLabels: string[];
  cleanTitle: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function localDateYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Extracts standard ticket codes (OCR012, INP23, RDM34), Todoist-style @labels,
 * st-N subtask counts, natural dates/times (hoje, today, amanhã, tomorrow, DD/MM, HH:MM),
 * and infers category.
 */
export function parseTaskInput(rawInput: string): ParsedCodeResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      code: null,
      detectedCategory: null,
      detectedInpSubtype: null,
      detectedSubtasks: null,
      detectedScheduledAt: null,
      extractedLabels: [],
      cleanTitle: '',
    };
  }

  // Extract inline @labels (whitespace or start-of-string before @, so emails stay intact)
  const extractedLabels: string[] = [];
  const seen = new Set<string>();
  let working = trimmed.replace(
    /(^|\s)@([A-Za-zÀ-ÿ0-9_-]+)/g,
    (_full, lead: string, tag: string) => {
      const normalized = tag.trim();
      const key = normalized.toLowerCase();
      if (normalized && !seen.has(key)) {
        seen.add(key);
        extractedLabels.push(normalized);
      }
      return lead ? ' ' : '';
    }
  );

  // Extract st-<num> (e.g. st-3, st-0)
  let detectedSubtasks: number | null = null;
  working = working.replace(/(^|\s)st-(\d+)\b/gi, (_full, lead: string, numStr: string) => {
    const parsedNum = Number.parseInt(numStr, 10);
    if (Number.isFinite(parsedNum) && parsedNum >= 0) {
      detectedSubtasks = Math.min(99, parsedNum);
    }
    return lead ? ' ' : '';
  });

  // Extract natural date (hoje, today, amanhã, tomorrow, DD/MM, DD/MM/YYYY)
  let detectedDateYmd: string | null = null;
  const now = new Date();
  working = working.replace(
    /(^|\s)(hoje|today|amanh[aã]|tomorrow)\b/gi,
    (_full, lead: string, kw: string) => {
      const low = kw.toLowerCase();
      if (low === 'hoje' || low === 'today') {
        detectedDateYmd = localDateYmd(now);
      } else {
        const tmr = new Date(now);
        tmr.setDate(tmr.getDate() + 1);
        detectedDateYmd = localDateYmd(tmr);
      }
      return lead ? ' ' : '';
    }
  );

  if (!detectedDateYmd) {
    working = working.replace(
      /(^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/,
      (full, lead: string, dStr: string, mStr: string, yStr?: string) => {
        const day = Number.parseInt(dStr, 10);
        const month = Number.parseInt(mStr, 10);
        if (day < 1 || day > 31 || month < 1 || month > 12) return full;
        let year = now.getFullYear();
        if (yStr) {
          const parsedY = Number.parseInt(yStr, 10);
          year = yStr.length === 2 ? 2000 + parsedY : parsedY;
        }
        detectedDateYmd = `${year}-${pad2(month)}-${pad2(day)}`;
        return lead ? ' ' : '';
      }
    );
  }

  // Extract time (HH:MM)
  let detectedTimeHm: string | null = null;
  working = working.replace(
    /(^|\s)([01]?\d|2[0-3]):([0-5]\d)\b/,
    (_full, lead: string, hStr: string, minStr: string) => {
      detectedTimeHm = `${pad2(Number.parseInt(hStr, 10))}:${minStr}`;
      return lead ? ' ' : '';
    }
  );

  let detectedScheduledAt: string | null = null;
  if (detectedDateYmd && detectedTimeHm) {
    detectedScheduledAt = `${detectedDateYmd}T${detectedTimeHm}`;
  } else if (detectedDateYmd) {
    detectedScheduledAt = detectedDateYmd;
  } else if (detectedTimeHm) {
    detectedScheduledAt = `${localDateYmd(now)}T${detectedTimeHm}`;
  }

  const cleanTitle = working.replace(/\s{2,}/g, ' ').trim();

  const textForCode = cleanTitle || trimmed;
  const codeMatch = textForCode.match(/\b(OCR|INP|RDM)\s*[-_#]?\s*(\d+)\b/i);
  if (codeMatch) {
    const prefix = codeMatch[1].toUpperCase();
    const digits = codeMatch[2];
    const normalizedCode = `${prefix}${digits}`;

    let detectedCategory: TaskCategory = 'tarefa_dev';
    if (prefix === 'OCR') {
      detectedCategory = 'ocr';
    } else if (prefix === 'INP') {
      detectedCategory = 'incidente_solicitacao';
    } else if (prefix === 'RDM') {
      detectedCategory = 'agendado';
    }

    return {
      code: normalizedCode,
      detectedCategory,
      detectedInpSubtype: null,
      detectedSubtasks,
      detectedScheduledAt,
      extractedLabels,
      cleanTitle: textForCode,
    };
  }

  if (/\bwosgb\b|\bapex\b|\boracle\s+apex\b/i.test(textForCode)) {
    return {
      code: null,
      detectedCategory: 'apex',
      detectedInpSubtype: null,
      detectedSubtasks,
      detectedScheduledAt,
      extractedLabels,
      cleanTitle: textForCode,
    };
  }

  if (/\bwoctie\b/i.test(textForCode)) {
    return {
      code: null,
      detectedCategory: 'tarefa_dev',
      detectedInpSubtype: null,
      detectedSubtasks,
      detectedScheduledAt,
      extractedLabels,
      cleanTitle: textForCode,
    };
  }

  if (/\breuni[aã]o\b|\bdaily\b|\bmeeting\b/i.test(textForCode)) {
    return {
      code: null,
      detectedCategory: 'agendado',
      detectedInpSubtype: null,
      detectedSubtasks,
      detectedScheduledAt,
      extractedLabels,
      cleanTitle: textForCode,
    };
  }

  return {
    code: null,
    detectedCategory: null,
    detectedInpSubtype: null,
    detectedSubtasks,
    detectedScheduledAt,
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
  const safeCount = Math.max(0, Math.round(taskCount));
  if (safeCount <= 2) {
    return { adjustment: 1, bucket: 'rapida', label: 'Rápida (0–2)' };
  }
  if (safeCount <= 5) {
    return { adjustment: 0, bucket: 'media', label: 'Média (3 a 5)' };
  }
  return { adjustment: -1, bucket: 'grande', label: 'Grande (>= 6)' };
}

export function hasCriticalLabel(labels?: string[]): boolean {
  if (!labels || labels.length === 0) return false;
  return labels.some((raw) => {
    const l = raw.trim().toLowerCase();
    return /^fi\s*-\s*finan/i.test(l) || /^sc\s*-\s*schedules?$/i.test(l);
  });
}

/**
 * Computes exact priority on the 1..10 integer scale:
 * Prioridade = min(10, max(1, Base + AjusteTamanho))
 * Tasks with FI - Finances/Finanças or SC - Schedules are always Critical (P9–P10).
 */
export function calculatePriority(
  category: TaskCategory,
  taskCount: number,
  labels?: string[],
  baseScoreOverride?: number | null
): PriorityResult {
  const meta = CATEGORY_META[normalizeTaskCategory(category)];
  const effectiveBase =
    baseScoreOverride !== undefined ? baseScoreOverride : meta.baseScore;
  const { adjustment, bucket, label } = getSizeAdjustment(taskCount);

  if (effectiveBase === null) {
    return {
      score: null,
      base: null,
      sizeAdjustment: adjustment,
      sizeBucket: bucket,
      sizeLabel: label,
      tierLabel: 'Agendado',
      todoistPriority: 3,
    };
  }

  const criticalOverride = hasCriticalLabel(labels);
  const raw = (criticalOverride ? 9 : effectiveBase) + adjustment;
  const score = criticalOverride
    ? Math.min(10, Math.max(9, raw))
    : Math.min(10, Math.max(1, raw));

  let tierLabel = 'Baixa';
  let todoistPriority: 1 | 2 | 3 | 4 = 1;

  if (score >= 9) {
    tierLabel = 'Crítica';
    todoistPriority = 4; // Todoist p1
  } else if (score >= 7) {
    tierLabel = 'Alta';
    todoistPriority = 3; // Todoist p2
  } else if (score >= 4) {
    tierLabel = 'Média';
    todoistPriority = 2; // Todoist p3
  } else {
    tierLabel = 'Baixa';
    todoistPriority = 1; // Todoist p4
  }

  return {
    score,
    base: criticalOverride ? 9 : effectiveBase,
    sizeAdjustment: adjustment,
    sizeBucket: bucket,
    sizeLabel: label,
    tierLabel,
    todoistPriority,
  };
}

export function calculateTaskPriority(
  task: Pick<PriorityTask, 'category' | 'categoryId' | 'scaleId' | 'taskCount' | 'labels'>,
  categories?: UserCategory[]
): PriorityResult {
  const resolved = resolveTaskCategoryDisplay(task, categories);
  return calculatePriority(task.category, task.taskCount, task.labels, resolved.baseScore);
}

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export function buildSubtasksForCount(
  count: number,
  existing: SubtaskItem[] = []
): SubtaskItem[] {
  const safeCount = Math.max(0, Math.round(count));
  if (safeCount === 0) return [];
  const next = existing.slice(0, safeCount);
  while (next.length < safeCount) {
    next.push({
      id: crypto.randomUUID(),
      title: `Subtarefa ${next.length + 1}`,
      completed: false,
    });
  }
  return next;
}

export interface PriorityTask {
  id: string;
  title: string;
  code: string | null;
  category: TaskCategory;
  categoryId?: string;
  scaleId?: string;
  inpSubtype?: InpSubtype | null;
  taskCount: number;
  subtasks?: SubtaskItem[];
  labels: string[];
  completed: boolean;
  createdAt: string;
  completedAt?: string;
  updatedAt?: string | number;
  scheduledAt?: string;
  durationMinutes?: number;
  isRecurring?: boolean;
  dueString?: string;
  /** Optional link to a Goal in Projects & Goals */
  goalId?: string;
  calendarEventId?: string;
  calendarSyncedHash?: string;
  calendarHtmlLink?: string;
  googleEventId?: string;
  notes?: string;
}

export function matchesPriorityFilter(
  task: PriorityTask,
  filter: PriorityFilter,
  categories?: UserCategory[]
): boolean {
  const calc = calculateTaskPriority(task, categories);

  const hasScoreRule = filter.scores.length > 0 || filter.includeFixed;
  if (hasScoreRule) {
    if (calc.score === null) {
      if (!filter.includeFixed) return false;
    } else if (!filter.scores.includes(calc.score)) {
      return false;
    }
  }

  if (filter.categories.length > 0) {
    const resolved = resolveTaskCategoryDisplay(task, categories);
    const matchesLegacy = filter.categories.includes(task.category);
    const matchesScale = Boolean(resolved.scaleId && filter.categories.includes(resolved.scaleId));
    const matchesCat = Boolean(resolved.categoryId && filter.categories.includes(resolved.categoryId));
    if (!matchesLegacy && !matchesScale && !matchesCat) return false;
  }

  if (filter.labelNames.length > 0) {
    const taskLabelsLower = new Set((task.labels || []).map((l) => l.toLowerCase()));
    const hasAny = filter.labelNames.some((req) => taskLabelsLower.has(req.toLowerCase()));
    if (!hasAny) return false;
  }

  return true;
}

export type TaskSortMode =
  | 'priority_desc'
  | 'priority_asc'
  | 'date_asc'
  | 'date_desc'
  | 'alpha_asc'
  | 'created_desc';

export const TASK_SORT_OPTIONS: Array<{ value: TaskSortMode; label: string }> = [
  { value: 'priority_desc', label: 'Prioridade (Maior → Menor)' },
  { value: 'priority_asc', label: 'Prioridade (Menor → Maior)' },
  { value: 'date_asc', label: 'Data / Hora (Mais próxima)' },
  { value: 'date_desc', label: 'Data / Hora (Mais distante)' },
  { value: 'alpha_asc', label: 'Alfabética (A → Z)' },
  { value: 'created_desc', label: 'Mais recentes' },
];

export function sortTasksByMode(
  tasks: PriorityTask[],
  mode: TaskSortMode,
  categories?: UserCategory[]
): PriorityTask[] {
  if (mode === 'priority_desc') {
    return sortTasksByPriority(tasks, categories);
  }
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }

    if (mode === 'priority_asc') {
      const pa = calculateTaskPriority(a, categories).score;
      const pb = calculateTaskPriority(b, categories).score;
      if (pa === null && pb === null) return (a.scheduledAt || '').localeCompare(b.scheduledAt || '');
      if (pa === null) return 1;
      if (pb === null) return -1;
      if (pa !== pb) return pa - pb;
      return a.title.localeCompare(b.title, 'pt-BR');
    }

    if (mode === 'date_asc' || mode === 'date_desc') {
      const da = a.scheduledAt || '';
      const db = b.scheduledAt || '';
      if (!da && !db) {
        return (calculateTaskPriority(b, categories).score ?? 0) - (calculateTaskPriority(a, categories).score ?? 0);
      }
      if (!da) return 1;
      if (!db) return -1;
      return mode === 'date_asc' ? da.localeCompare(db) : db.localeCompare(da);
    }

    if (mode === 'alpha_asc') {
      return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
    }

    // created_desc
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/**
 * Sorts active tasks first (fixed-time tasks pinned cleanly or sorted by score desc),
 * then completed tasks at the bottom.
 */
export function sortTasksByPriority(
  tasks: PriorityTask[],
  categories?: UserCategory[]
): PriorityTask[] {
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }

    const pa = calculateTaskPriority(a, categories).score;
    const pb = calculateTaskPriority(b, categories).score;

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
