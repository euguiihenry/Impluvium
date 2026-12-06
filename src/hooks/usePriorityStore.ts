import { useEffect, useState } from 'react';
import {
  DEFAULT_PRIORITY_FILTERS,
  type PriorityFilter,
  type PriorityTask,
  type TagColorKey,
  type TaskLabel,
} from '../lib/priority';
import type { AppSettings, ThemePreference } from '../components/SettingsDialog';
import type { GoogleAccountConnection } from '../lib/googleCalendar';

const TASKS_STORAGE_KEY = 'calc-prioridade-tasks-v1';
const FILTERS_STORAGE_KEY = 'calc-prioridade-filters-v1';
const LABELS_STORAGE_KEY = 'calc-prioridade-labels-v1';
const SETTINGS_STORAGE_KEY = 'calc-prioridade-settings-v1';
const GOOGLE_ACCOUNTS_STORAGE_KEY = 'impluvium-google-accounts-v1';
const THEME_STORAGE_KEY = 'calc-prioridade-color-scheme';

const DEFAULT_SETTINGS: AppSettings = {
  todoistToken: '',
  todoistProjectId: '',
  todoistAutoPush: false,
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
  googleCalendarName: 'Ratio — Tarefas',
  googleCalendarId: '',
};

const LABEL_COLOR_CYCLE: TagColorKey[] = [
  'blue',
  'orange',
  'green',
  'purple',
  'teal',
  'red',
  'pink',
  'amber',
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function usePriorityStore() {
  const [tasks, setTasks] = useState<PriorityTask[]>(() => {
    const raw = loadJson<PriorityTask[]>(TASKS_STORAGE_KEY, []);
    return raw.map((t) => ({ ...t, labels: Array.isArray(t.labels) ? t.labels : [] }));
  });

  const [filters, setFilters] = useState<PriorityFilter[]>(() =>
    loadJson<PriorityFilter[]>(FILTERS_STORAGE_KEY, DEFAULT_PRIORITY_FILTERS)
  );

  const [labels, setLabels] = useState<TaskLabel[]>(() =>
    loadJson<TaskLabel[]>(LABELS_STORAGE_KEY, [
      { id: 'lbl-urgente', name: 'urgente', color: 'red' },
      { id: 'lbl-cliente', name: 'cliente', color: 'blue' },
      { id: 'lbl-lote', name: 'lote', color: 'teal' },
    ])
  );

  const envClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = loadJson<Partial<AppSettings>>(SETTINGS_STORAGE_KEY, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      googleClientId: envClientId || saved.googleClientId || '',
    };
  });

  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccountConnection[]>(() =>
    loadJson<GoogleAccountConnection[]>(GOOGLE_ACCOUNTS_STORAGE_KEY, [])
  );

  const [theme, setTheme] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch {
      return 'system';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // Ignore quota errors
    }
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
    } catch {
      // Ignore quota errors
    }
  }, [filters]);

  useEffect(() => {
    try {
      localStorage.setItem(LABELS_STORAGE_KEY, JSON.stringify(labels));
    } catch {
      // Ignore quota errors
    }
  }, [labels]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(GOOGLE_ACCOUNTS_STORAGE_KEY, JSON.stringify(googleAccounts));
    } catch {
      // Ignore quota errors
    }
  }, [googleAccounts]);

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) {
      meta.content = theme === 'system' ? 'light dark' : theme;
    }
    try {
      if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

  const ensureLabelsExist = (names: string[]) => {
    if (names.length === 0) return;
    setLabels((prev) => {
      const existingLower = new Set(prev.map((l) => l.name.toLowerCase()));
      const additions: TaskLabel[] = [];
      for (const n of names) {
        const clean = n.trim();
        if (!clean || existingLower.has(clean.toLowerCase())) continue;
        existingLower.add(clean.toLowerCase());
        const nextColor =
          LABEL_COLOR_CYCLE[(prev.length + additions.length) % LABEL_COLOR_CYCLE.length];
        additions.push({ id: crypto.randomUUID(), name: clean, color: nextColor });
      }
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  };

  return {
    tasks,
    setTasks,
    filters,
    setFilters,
    labels,
    setLabels,
    settings,
    setSettings,
    googleAccounts,
    setGoogleAccounts,
    theme,
    setTheme,
    ensureLabelsExist,
  };
}
