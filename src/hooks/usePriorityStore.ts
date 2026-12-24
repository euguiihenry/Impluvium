import { useEffect, useState } from 'react';
import {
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

export function usePriorityStore() {
  // All user data starts empty in RAM and is hydrated exclusively from Google Drive.
  const [tasks, setTasks] = useState<PriorityTask[]>([]);
  const [filters, setFilters] = useState<PriorityFilter[]>([]);
  const [labels, setLabels] = useState<TaskLabel[]>([]);
  const [categories, setCategories] = useState<UserCategory[]>([]);
  const [notes, setNotes] = useState<QuickNote[]>([]);

  const envClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    googleClientId: envClientId || '',
  }));

  // Keep Google account metadata in memory only (hydrated from Supabase/OAuth on login)
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccountConnection[]>([]);

  const [openFinanceConnections, setOpenFinanceConnections] = useState<
    OpenFinanceConnection[]
  >([]);

  const [theme, setTheme] = useState<ThemePreference>('system');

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
