import { useEffect, useState } from 'react';
import {
  DEFAULT_PRIORITY_FILTERS,
  DEFAULT_USER_CATEGORIES,
  type PriorityFilter,
  type PriorityTask,
  type TagColorKey,
  type TaskLabel,
  type UserCategory,
} from '../lib/priority';
import type { AppSettings, ThemePreference } from '../components/SettingsDialog';
import type { GoogleAccountConnection } from '../lib/googleCalendar';
import type { OpenFinanceConnection } from '../lib/pluggy';

export interface QuickNote {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
}

const TASKS_STORAGE_KEY = 'calc-prioridade-tasks-v1';
const FILTERS_STORAGE_KEY = 'calc-prioridade-filters-v1';
const LABELS_STORAGE_KEY = 'calc-prioridade-labels-v1';
const CATEGORIES_STORAGE_KEY = 'impluvium-categories-v1';
const NOTES_STORAGE_KEY = 'hub-quick-notes-v1';
const SETTINGS_STORAGE_KEY = 'calc-prioridade-settings-v1';
const GOOGLE_ACCOUNTS_STORAGE_KEY = 'impluvium-google-accounts-v1';
const THEME_STORAGE_KEY = 'calc-prioridade-color-scheme';

const DEFAULT_SETTINGS: AppSettings = {
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
  pluggyClientId: '',
  pluggyClientSecret: '',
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

  const [categories, setCategories] = useState<UserCategory[]>(() =>
    loadJson<UserCategory[]>(CATEGORIES_STORAGE_KEY, DEFAULT_USER_CATEGORIES)
  );

  const [notes, setNotes] = useState<QuickNote[]>(() =>
    loadJson<QuickNote[]>(NOTES_STORAGE_KEY, [
      {
        id: 'welcome-note',
        title: 'Rascunho do dia',
        body: 'Use este espaço estilo Notion para anotar observações de OCRs, IDs de chamados ou pautas de RDM.',
        updatedAt: new Date().toISOString(),
      },
    ])
  );

  const envClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = loadJson<Partial<AppSettings>>(SETTINGS_STORAGE_KEY, {});
    return {
      ...DEFAULT_SETTINGS,
      googleClientId: envClientId || saved.googleClientId || '',
    };
  });

  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccountConnection[]>(() =>
    loadJson<GoogleAccountConnection[]>(GOOGLE_ACCOUNTS_STORAGE_KEY, [])
  );

  const [openFinanceConnections, setOpenFinanceConnections] = useState<
    OpenFinanceConnection[]
  >([]);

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
      localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
    } catch {
      // Ignore quota errors
    }
  }, [categories]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // Ignore quota errors
    }
  }, [notes]);

  useEffect(() => {
    try {
      // Never persist user API secrets (Pluggy) in localStorage;
      // they live only in Supabase (RLS per user) and in memory while logged in.
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ googleClientId: settings.googleClientId })
      );
    } catch {
      // Ignore quota errors
    }
  }, [settings.googleClientId]);

  useEffect(() => {
    try {
      // Never persist ephemeral Google OAuth access or refresh tokens in localStorage
      const sanitized = googleAccounts.map((acc) => ({
        ...acc,
        accessToken: '',
        expiresAt: 0,
        refreshToken: undefined,
      }));
      localStorage.setItem(GOOGLE_ACCOUNTS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore quota errors
    }
  }, [googleAccounts]);

  useEffect(() => {
    const applyTheme = () => {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const resolved: 'light' | 'dark' =
        theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
      const isDark = resolved === 'dark';
      const root = document.documentElement;
      root.classList.toggle('dark', isDark);
      root.classList.toggle('light', !isDark);
      root.setAttribute('data-theme', resolved);
      root.style.colorScheme = resolved;

      const metaScheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
      if (metaScheme) {
        metaScheme.content = resolved;
      }
      const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.content = isDark ? '#171411' : '#e4ad1c';
      }
    };

    applyTheme();
    try {
      if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage restrictions
    }

    if (theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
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
    categories,
    setCategories,
    notes,
    setNotes,
    settings,
    setSettings,
    googleAccounts,
    setGoogleAccounts,
    openFinanceConnections,
    setOpenFinanceConnections,
    theme,
    setTheme,
    ensureLabelsExist,
  };
}
