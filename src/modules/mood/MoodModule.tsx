import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Download,
  Droplets,
  ExternalLink,
  FileText,
  FolderOpen,
  Heart,
  Loader2,
  Mail,
  MapPin,
  Moon,
  Pill,
  Plus,
  RefreshCw,
  Send,
  Sun,
  Thermometer,
  Trash2,
  TrendingUp,
  Users,
  Utensils,
  Wind,
} from 'lucide-react';
import {
  fetchAccountContacts,
  type GoogleContactSuggestion,
} from '../../lib/googleCalendar';
import { EmotionWheel } from '../../components/EmotionWheel';
import {
  buildMoodReportPdfBytes,
  buildWeeklyReportBaseName,
  DIET_PRESETS,
  EMOTION_WHEEL,
  fetchLocalAutoWeather,
  fetchMoodEntriesFromGoogleDrive,
  loadMoodEntries,
  loadMoodReportConfig,
  MEAL_TYPE_OPTIONS,
  MEDICATION_OPTIONS,
  saveMoodEntries,
  saveMoodReportConfig,
  sendMoodReportEmailWithPdf,
  syncMoodEntryToGoogleDriveDoc,
  USER_WEATHER_OPTIONS,
  type AutoWeatherSnapshot,
  type MealType,
  type MedicationStatus,
  type MoodEntry,
  type MoodReportConfig,
  type UserWeatherKey,
} from '../../lib/moodData';

export interface MoodGoogleAccount {
  id: string;
  email: string;
  name?: string;
  accessToken: string;
}

interface MoodModuleProps {
  googleAccounts: MoodGoogleAccount[];
  getFreshAccountToken: (accountId: string) => Promise<string>;
  showToast: (text: string, isError?: boolean) => void;
}

type MoodSubTab = 'register' | 'history' | 'report';

const WEEKDAY_LABELS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

function getLocalYmd(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function renderWeatherIcon(key: UserWeatherKey, size = 18) {
  switch (key) {
    case 'sunny':
      return <Sun size={size} />;
    case 'partly_cloudy':
      return <CloudSun size={size} />;
    case 'cloudy':
      return <Cloud size={size} />;
    case 'rainy':
      return <CloudRain size={size} />;
    case 'stormy':
      return <CloudLightning size={size} />;
    case 'cold_windy':
      return <Wind size={size} />;
    case 'muggy':
      return <Thermometer size={size} />;
  }
}

function getBaseEmotionTheme(baseLabel: string): { color: string; tint: string } {
  const found = EMOTION_WHEEL.find(
    (item) => item.label.toLowerCase() === baseLabel.trim().toLowerCase()
  );
  return {
    color: found?.color || '#299875',
    tint: found?.ring3Color || '#e8f5ef',
  };
}

export function MoodModule({
  googleAccounts,
  getFreshAccountToken,
  showToast,
}: MoodModuleProps) {
  const [subTab, setSubTab] = useState<MoodSubTab>('register');
  const [entries, setEntries] = useState<MoodEntry[]>(() => loadMoodEntries());
  const [reportConfig, setReportConfig] = useState<MoodReportConfig>(() =>
    loadMoodReportConfig()
  );

  // Form states
  const [baseEmotion, setBaseEmotion] = useState<string>('');
  const [secondaryEmotion, setSecondaryEmotion] = useState<string | undefined>(undefined);
  const [tertiaryEmotion, setTertiaryEmotion] = useState<string | undefined>(undefined);
  const [autoWeather, setAutoWeather] = useState<AutoWeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [userWeather, setUserWeather] = useState<UserWeatherKey | undefined>('sunny');
  const [description, setDescription] = useState('');
  const [waterMl, setWaterMl] = useState<number>(() => {
    const initialEntries = loadMoodEntries();
    const todayYmd = getLocalYmd();
    const latestToday = initialEntries.find(
      (e) => getLocalYmd(new Date(e.createdAt)) === todayYmd
    );
    return latestToday ? latestToday.waterMl : 0;
  });
  const [medicationStatus, setMedicationStatus] = useState<MedicationStatus>('on_time');
  const [sleepHours, setSleepHours] = useState<number>(7.5);
  const [napHours, setNapHours] = useState<number>(0);
  const [mealType, setMealType] = useState<MealType | null>(null);
  const [dietPattern, setDietPattern] = useState<string>(DIET_PRESETS[0]);
  const [isSaving, setIsSaving] = useState(false);
  const [syncingEntryId, setSyncingEntryId] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [isPullingDrive, setIsPullingDrive] = useState(false);

  const todaySleepEntry = useMemo(() => {
    const todayYmd = getLocalYmd();
    return entries.find(
      (e) => getLocalYmd(new Date(e.createdAt)) === todayYmd && (e.sleepHours || 0) > 0
    );
  }, [entries]);
  const hasSleepToday = Boolean(todaySleepEntry);

  // Report & Email states
  const [emailInput, setEmailInput] = useState('');
  const [isSendingReport, setIsSendingReport] = useState(false);
  const [peopleContacts, setPeopleContacts] = useState<GoogleContactSuggestion[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [emailDropdownOpen, setEmailDropdownOpen] = useState(false);

  // Ensure reportConfig has a valid accountId when accounts exist
  useEffect(() => {
    if (googleAccounts.length > 0) {
      const exists = googleAccounts.some((acc) => acc.id === reportConfig.accountId);
      if (!exists) {
        const next = { ...reportConfig, accountId: googleAccounts[0].id };
        setReportConfig(next);
        saveMoodReportConfig(next);
      }
    }
  }, [googleAccounts, reportConfig]);

  const handleFetchWeather = useCallback(async (silent = false) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const snap = await fetchLocalAutoWeather();
      setAutoWeather(snap);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível obter o clima local.';
      setWeatherError(msg);
      if (!silent) {
        showToast(msg, true);
      }
    } finally {
      setWeatherLoading(false);
    }
  }, [showToast]);

  // Fetch local weather automatically on mount (silent if permission not granted yet)
  useEffect(() => {
    void handleFetchWeather(true);
  }, [handleFetchWeather]);

  const updateReportConfig = useCallback(
    (updater: (prev: MoodReportConfig) => MoodReportConfig) => {
      setReportConfig((prev) => {
        const next = updater(prev);
        saveMoodReportConfig(next);
        return next;
      });
    },
    []
  );

  const handlePullFromDrive = useCallback(
    async (silent = false) => {
      const targetAccountId = reportConfig.accountId || googleAccounts[0]?.id;
      if (!targetAccountId) {
        if (!silent) showToast('Conecte uma conta Google para buscar do Drive.', true);
        return;
      }

      setIsPullingDrive(true);
      try {
        const token = await getFreshAccountToken(targetAccountId);
        const { entries: driveEntries, folderId, latestDocId } =
          await fetchMoodEntriesFromGoogleDrive(token, reportConfig);

        if (folderId || latestDocId) {
          updateReportConfig((prev) => ({
            ...prev,
            accountId: targetAccountId,
            ...(folderId ? { driveFolderId: folderId } : {}),
            ...(latestDocId ? { driveDocId: latestDocId } : {}),
          }));
        }

        if (driveEntries.length > 0) {
          setEntries((prev) => {
            const byId = new Map<string, MoodEntry>();
            const seenSignature = new Set<string>();
            const sig = (e: MoodEntry) =>
              `${e.createdAt.slice(0, 16)}|${e.baseEmotion.toLowerCase()}`;

            // Keep local entries first, marking driveDocId if matched from Drive
            for (const item of prev) {
              byId.set(item.id, item);
              seenSignature.add(sig(item));
            }
            for (const dItem of driveEntries) {
              const existing = byId.get(dItem.id);
              if (existing) {
                if (!existing.driveDocId && dItem.driveDocId) {
                  byId.set(dItem.id, { ...existing, driveDocId: dItem.driveDocId });
                }
              } else if (!seenSignature.has(sig(dItem))) {
                byId.set(dItem.id, dItem);
                seenSignature.add(sig(dItem));
              }
            }

            const merged = Array.from(byId.values()).sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
            saveMoodEntries(merged);
            return merged;
          });
        }

        if (!silent) {
          showToast(
            driveEntries.length > 0
              ? `${driveEntries.length} registro(s) carregado(s) do Google Drive!`
              : 'Nenhum registro encontrado na pasta do Google Drive.'
          );
        }
      } catch (err) {
        if (!silent) {
          const msg =
            err instanceof Error ? err.message : 'Erro ao puxar histórico do Google Drive.';
          showToast(msg, true);
        }
      } finally {
        setIsPullingDrive(false);
      }
    },
    [
      getFreshAccountToken,
      googleAccounts,
      reportConfig,
      showToast,
      updateReportConfig,
    ]
  );

  // Auto-pull history from Google Drive when entering Mood module with connected account
  useEffect(() => {
    if (googleAccounts.length > 0) {
      void handlePullFromDrive(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleAccounts.length]);

  const loadPeopleContacts = useCallback(async () => {
    const targetAccountId = reportConfig.accountId || googleAccounts[0]?.id;
    const targetAcc = googleAccounts.find((a) => a.id === targetAccountId);
    if (!targetAccountId || !targetAcc) {
      setPeopleContacts([]);
      return;
    }
    setContactsLoading(true);
    try {
      const token = await getFreshAccountToken(targetAccountId);
      const list = await fetchAccountContacts(token, targetAcc.email);
      setPeopleContacts(list);
    } catch {
      // Ignore if contacts scope isn't authorized yet
    } finally {
      setContactsLoading(false);
    }
  }, [getFreshAccountToken, googleAccounts, reportConfig.accountId]);

  useEffect(() => {
    if (subTab === 'report' && googleAccounts.length > 0) {
      void loadPeopleContacts();
    }
  }, [googleAccounts.length, loadPeopleContacts, subTab]);

  const filteredPeopleSuggestions = useMemo(() => {
    const q = emailInput.trim().toLowerCase();
    const existing = new Set(reportConfig.emails.map((e) => e.toLowerCase()));
    return peopleContacts
      .filter((c) => {
        if (existing.has(c.email.toLowerCase())) return false;
        if (!q) return true;
        return (
          c.email.toLowerCase().includes(q) ||
          (c.name ? c.name.toLowerCase().includes(q) : false)
        );
      })
      .slice(0, 8);
  }, [emailInput, peopleContacts, reportConfig.emails]);

  const historyStats = useMemo(() => {
    const total = entries.length;
    const sleepEntries = entries.filter((e) => (e.sleepHours || 0) > 0);
    const avgSleep =
      sleepEntries.length > 0
        ? (sleepEntries.reduce((s, e) => s + (e.sleepHours || 0), 0) / sleepEntries.length)
            .toFixed(1)
            .replace('.', ',')
        : '0,0';
    const avgWater =
      total > 0 ? Math.round(entries.reduce((s, e) => s + (e.waterMl || 0), 0) / total) : 0;
    const onTimeCount = entries.filter((e) => e.medicationStatus === 'on_time').length;
    const scheduledMedTotal = entries.filter((e) => e.medicationStatus !== 'none_scheduled').length;
    const medPct = scheduledMedTotal > 0 ? Math.round((onTimeCount / scheduledMedTotal) * 100) : 100;
    const medSub =
      scheduledMedTotal > 0 ? `${onTimeCount}/${scheduledMedTotal} no horário` : 'Sem horários';
    return { total, avgSleep, avgWater, medPct, medSub };
  }, [entries]);

  const periodEntries = useMemo(() => {
    const days = Math.max(1, reportConfig.periodDays || 7);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return entries.filter((item) => new Date(item.createdAt).getTime() >= cutoff);
  }, [entries, reportConfig.periodDays]);

  const periodLabel = useMemo(() => {
    const days = Math.max(1, reportConfig.periodDays || 7);
    const end = new Date();
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    return `${start.toLocaleDateString('pt-BR')} a ${end.toLocaleDateString('pt-BR')} (${days} dias)`;
  }, [reportConfig.periodDays]);

  const handleSendEmailReport = useCallback(
    async (isAuto = false) => {
      const targetAccountId = reportConfig.accountId || googleAccounts[0]?.id;
      if (!targetAccountId) {
        if (!isAuto) showToast('Conecte uma conta Google para enviar o relatório.', true);
        return;
      }
      if (reportConfig.emails.length === 0) {
        if (!isAuto) showToast('Adicione ao menos um e-mail destinatário.', true);
        return;
      }

      setIsSendingReport(true);
      try {
        const token = await getFreshAccountToken(targetAccountId);
        const pdfBytes = buildMoodReportPdfBytes(periodEntries, periodLabel);
        const todayYmd = getLocalYmd();
        const fileName = `${buildWeeklyReportBaseName(new Date(), reportConfig.periodDays)}.pdf`;
        await sendMoodReportEmailWithPdf({
          accessToken: token,
          toEmails: reportConfig.emails,
          subject: `Relatório de Humor — ${periodLabel}`,
          bodyText:
            `Olá,\n\nSegue em anexo o relatório em PDF do Diário de Humor referente ao período de ${periodLabel}.\n` +
            `Total de registros no período: ${periodEntries.length}.\n\n` +
            `Enviado automaticamente pelo Impluvium.`,
          pdfBytes,
          fileName,
        });

        updateReportConfig((prev) => ({ ...prev, lastSentDateYmd: todayYmd }));
        showToast(
          isAuto
            ? `Relatório semanal enviado automaticamente para ${reportConfig.emails.length} destinatário(s).`
            : 'Relatório PDF enviado por e-mail com sucesso!'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha ao enviar relatório.';
        if (!isAuto) showToast(msg, true);
      } finally {
        setIsSendingReport(false);
      }
    },
    [
      getFreshAccountToken,
      googleAccounts,
      periodEntries,
      periodLabel,
      reportConfig.accountId,
      reportConfig.emails,
      showToast,
      updateReportConfig,
    ]
  );

  // Automatic weekday PDF forwarding check
  useEffect(() => {
    if (!reportConfig.autoSendEnabled) return;
    if (reportConfig.emails.length === 0) return;
    if (googleAccounts.length === 0) return;

    const now = new Date();
    const todayYmd = getLocalYmd(now);
    if (now.getDay() !== reportConfig.weekday) return;
    if (reportConfig.lastSentDateYmd === todayYmd) return;

    void handleSendEmailReport(true);
  }, [
    googleAccounts.length,
    handleSendEmailReport,
    reportConfig.autoSendEnabled,
    reportConfig.emails.length,
    reportConfig.lastSentDateYmd,
    reportConfig.weekday,
  ]);

  const handleSaveEntry = async () => {
    if (!baseEmotion) {
      showToast('Selecione ao menos o humor base na Roda das Emoções.', true);
      return;
    }
    if (!mealType) {
      showToast('Selecione a refeição (Café da manhã, Almoço, Lanches ou Jantar).', true);
      return;
    }

    setIsSaving(true);
    try {
      const newEntry: MoodEntry = {
        id: `mood-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        baseEmotion,
        secondaryEmotion,
        tertiaryEmotion,
        autoWeather,
        userWeather,
        description: description.trim() || undefined,
        waterMl: Math.max(0, Number(waterMl) || 0),
        medicationStatus,
        sleepHours: hasSleepToday ? 0 : Math.max(0, Math.min(24, Number(sleepHours) || 0)),
        ...(hasSleepToday
          ? { napHours: Math.max(0, Math.min(24, Number(napHours) || 0)) }
          : {}),
        mealType,
        dietPattern,
      };

      let driveSynced = false;
      const targetAccountId = reportConfig.accountId || googleAccounts[0]?.id;
      if (targetAccountId) {
        try {
          const token = await getFreshAccountToken(targetAccountId);
          const { folderId, docId } = await syncMoodEntryToGoogleDriveDoc(
            token,
            newEntry,
            reportConfig
          );
          newEntry.driveDocId = docId;
          driveSynced = true;
          updateReportConfig((prev) => ({
            ...prev,
            accountId: targetAccountId,
            driveFolderId: folderId,
            driveDocId: docId,
          }));
        } catch (driveErr) {
          const msg =
            driveErr instanceof Error
              ? driveErr.message
              : 'Erro ao sincronizar com Google Drive';
          showToast(`Salvo localmente. Drive: ${msg}`, true);
        }
      }

      const nextEntries = [newEntry, ...entries];
      setEntries(nextEntries);
      saveMoodEntries(nextEntries);

      setBaseEmotion('');
      setSecondaryEmotion(undefined);
      setTertiaryEmotion(undefined);
      setDescription('');
      setNapHours(0);
      setMealType(null);
      setWaterMl(newEntry.waterMl);
      if (driveSynced) {
        showToast('Registro de humor salvo e sincronizado no Google Drive!');
      } else if (!targetAccountId) {
        showToast('Registro de humor salvo localmente!');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEntry = (id: string) => {
    const next = entries.filter((e) => e.id !== id);
    setEntries(next);
    saveMoodEntries(next);
    showToast('Registro removido do histórico local.');
  };

  const pendingDriveEntries = useMemo(
    () => entries.filter((e) => !e.driveDocId),
    [entries]
  );

  const handleForceSyncEntry = async (entry: MoodEntry) => {
    const targetAccountId = reportConfig.accountId || googleAccounts[0]?.id;
    if (!targetAccountId) {
      showToast('Conecte uma conta Google para sincronizar com o Drive.', true);
      return;
    }
    setSyncingEntryId(entry.id);
    try {
      const token = await getFreshAccountToken(targetAccountId);
      const { folderId, docId } = await syncMoodEntryToGoogleDriveDoc(
        token,
        entry,
        reportConfig
      );
      const nextEntries = entries.map((item) =>
        item.id === entry.id ? { ...item, driveDocId: docId } : item
      );
      setEntries(nextEntries);
      saveMoodEntries(nextEntries);
      updateReportConfig((prev) => ({
        ...prev,
        accountId: targetAccountId,
        driveFolderId: folderId,
        driveDocId: docId,
      }));
      showToast('Registro sincronizado com o Google Drive!');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao sincronizar com o Google Drive.';
      showToast(msg, true);
    } finally {
      setSyncingEntryId(null);
    }
  };

  const handleForceSyncAllPending = async () => {
    const targetAccountId = reportConfig.accountId || googleAccounts[0]?.id;
    if (!targetAccountId) {
      showToast('Conecte uma conta Google para sincronizar com o Drive.', true);
      return;
    }
    if (pendingDriveEntries.length === 0) return;

    setIsSyncingAll(true);
    try {
      const token = await getFreshAccountToken(targetAccountId);
      let currentConfig = reportConfig;
      let syncedCount = 0;
      const syncedMap = new Map<string, string>();

      // Sync oldest pending entries first to preserve chronological order in the Doc
      const ordered = [...pendingDriveEntries].reverse();
      for (const item of ordered) {
        const { folderId, docId } = await syncMoodEntryToGoogleDriveDoc(
          token,
          item,
          currentConfig
        );
        syncedMap.set(item.id, docId);
        currentConfig = {
          ...currentConfig,
          accountId: targetAccountId,
          driveFolderId: folderId,
          driveDocId: docId,
        };
        syncedCount += 1;
      }

      const nextEntries = entries.map((item) => {
        const docId = syncedMap.get(item.id);
        return docId ? { ...item, driveDocId: docId } : item;
      });
      setEntries(nextEntries);
      saveMoodEntries(nextEntries);
      updateReportConfig(() => currentConfig);
      showToast(`${syncedCount} registro(s) sincronizado(s) com o Google Drive!`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao sincronizar pendentes com o Drive.';
      showToast(msg, true);
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleDownloadPdf = () => {
    const pdfBytes = buildMoodReportPdfBytes(periodEntries, periodLabel);
    const copy = new Uint8Array(pdfBytes.byteLength);
    copy.set(pdfBytes);
    const blob = new Blob([copy.buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${buildWeeklyReportBaseName(new Date(), reportConfig.periodDays)}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('PDF gerado e baixado!');
  };

  const handleAddEmail = (emailToAdd?: string) => {
    const clean = (emailToAdd ?? emailInput).trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      showToast('Informe um e-mail válido.', true);
      return;
    }
    if (reportConfig.emails.includes(clean)) {
      setEmailInput('');
      setEmailDropdownOpen(false);
      return;
    }
    updateReportConfig((prev) => ({ ...prev, emails: [...prev.emails, clean] }));
    setEmailInput('');
    setEmailDropdownOpen(false);
  };

  return (
    <section className="mood-shell" aria-label="Módulo de Humor">
      <header className="mood-header">
        <div className="mood-header-title">
          <div className="mood-header-icon">
            <Heart size={20} />
          </div>
          <div>
            <h2>Diário de Humor</h2>
            <p>Roda das Emoções, hábitos diários, Google Drive e relatório semanal</p>
          </div>
        </div>

        <div className="mood-subtabs" role="tablist" aria-label="Seções do módulo de humor">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'register'}
            className={`mood-subtab-btn ${subTab === 'register' ? 'is-active' : ''}`}
            onClick={() => setSubTab('register')}
          >
            Novo Registro
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'history'}
            className={`mood-subtab-btn ${subTab === 'history' ? 'is-active' : ''}`}
            onClick={() => setSubTab('history')}
          >
            Histórico ({entries.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'report'}
            className={`mood-subtab-btn ${subTab === 'report' ? 'is-active' : ''}`}
            onClick={() => setSubTab('report')}
          >
            Relatório &amp; Drive
          </button>
        </div>
      </header>

      {subTab === 'register' && (
        <div className="mood-register-grid">
          {/* Left: Emotion Wheel + Description */}
          <div className="mood-card mood-wheel-card">
            <div className="mood-card-head">
              <h3>Roda das Emoções</h3>
              <span>Base obrigatório • 2º e 3º elos opcionais</span>
            </div>

            <EmotionWheel
              baseEmotion={baseEmotion}
              secondaryEmotion={secondaryEmotion}
              tertiaryEmotion={tertiaryEmotion}
              onChange={(next) => {
                setBaseEmotion(next.baseEmotion);
                setSecondaryEmotion(next.secondaryEmotion);
                setTertiaryEmotion(next.tertiaryEmotion);
              }}
            />

            <div className="mood-field-block">
              <label htmlFor="mood-description" className="mood-field-label">
                Descrição / Observações (opcional)
              </label>
              <textarea
                id="mood-description"
                className="mood-textarea"
                rows={3}
                placeholder="Como foi seu dia, gatilhos, pensamentos ou contexto importante..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          {/* Right: Weather + Habits + Save */}
          <div className="mood-side-column">
            {/* Weather Card */}
            <div className="mood-card">
              <div className="mood-card-head">
                <h3>Clima</h3>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm mood-refresh-btn"
                  onClick={() => void handleFetchWeather(false)}
                  disabled={weatherLoading}
                >
                  {weatherLoading ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  <span>Atualizar local</span>
                </button>
              </div>

              <div className="mood-auto-weather">
                <MapPin size={16} />
                {autoWeather ? (
                  <div className="mood-auto-weather-info">
                    <strong>
                      {autoWeather.temperatureC}°C • {autoWeather.conditionLabel}
                    </strong>
                    <span>
                      {autoWeather.city || 'Localização atual'} (automático)
                    </span>
                  </div>
                ) : (
                  <span className="mood-auto-weather-empty">
                    {weatherLoading
                      ? 'Obtendo clima pela sua localização...'
                      : weatherError || 'Clique em "Atualizar local" para buscar o clima.'}
                  </span>
                )}
              </div>

              <div className="mood-field-block">
                <span className="mood-field-label">Como está o clima na sua visão?</span>
                <div className="mood-weather-grid">
                  {USER_WEATHER_OPTIONS.map((opt) => {
                    const active = userWeather === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`mood-weather-chip ${active ? 'is-active' : ''}`}
                        onClick={() => setUserWeather(opt.key)}
                      >
                        {renderWeatherIcon(opt.key, 16)}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Habits & Health Card */}
            <div className="mood-card">
              <div className="mood-card-head">
                <h3>Hábitos &amp; Saúde</h3>
              </div>

              <div className="mood-habits-grid">
                {/* Water */}
                <div className="mood-habit-item">
                  <label htmlFor="mood-water" className="mood-field-label">
                    <Droplets size={15} /> Água ingerida (ml)
                  </label>
                  <div className="mood-water-row">
                    <input
                      id="mood-water"
                      type="number"
                      min={0}
                      step={50}
                      className="mood-input"
                      value={waterMl}
                      onChange={(e) => setWaterMl(Math.max(0, Number(e.target.value)))}
                    />
                    <button
                      type="button"
                      className="mood-mini-pill"
                      onClick={() => setWaterMl((v) => v + 250)}
                    >
                      +250ml
                    </button>
                    <button
                      type="button"
                      className="mood-mini-pill"
                      onClick={() => setWaterMl((v) => v + 500)}
                    >
                      +500ml
                    </button>
                  </div>
                </div>

                {/* Sleep or Nap (if sleep already logged today) */}
                {hasSleepToday ? (
                  <div className="mood-habit-item">
                    <label htmlFor="mood-nap" className="mood-field-label">
                      <Moon size={15} /> Soneca (h)
                    </label>
                    <input
                      id="mood-nap"
                      type="number"
                      min={0}
                      max={24}
                      step={0.5}
                      className="mood-input"
                      value={napHours}
                      onChange={(e) =>
                        setNapHours(Math.max(0, Math.min(24, Number(e.target.value))))
                      }
                    />
                  </div>
                ) : (
                  <div className="mood-habit-item">
                    <label htmlFor="mood-sleep" className="mood-field-label">
                      <Moon size={15} /> Horas de sono
                    </label>
                    <input
                      id="mood-sleep"
                      type="number"
                      min={0}
                      max={24}
                      step={0.5}
                      className="mood-input"
                      value={sleepHours}
                      onChange={(e) =>
                        setSleepHours(Math.max(0, Math.min(24, Number(e.target.value))))
                      }
                    />
                  </div>
                )}
              </div>

              {/* Medication */}
              <div className="mood-field-block">
                <span className="mood-field-label">
                  <Pill size={15} /> Status de medicação
                </span>
                <div className="mood-segmented-4">
                  {MEDICATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`mood-seg-btn ${medicationStatus === opt.key ? 'is-active' : ''}`}
                      onClick={() => setMedicationStatus(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Diet: Step 1 Meal Type -> Step 2 Pattern */}
              <div className="mood-field-block">
                <span className="mood-field-label">
                  <Utensils size={15} /> Alimentação — 1º selecione a refeição
                </span>
                <div className="mood-diet-grid">
                  {MEAL_TYPE_OPTIONS.map((meal) => (
                    <button
                      key={meal}
                      type="button"
                      className={`mood-diet-chip ${mealType === meal ? 'is-active' : ''}`}
                      onClick={() => setMealType(meal)}
                    >
                      {meal}
                    </button>
                  ))}
                </div>

                {mealType ? (
                  <div className="mood-diet-step2">
                    <span className="mood-field-sublabel">
                      2º Tipo de alimentação ({mealType}):
                    </span>
                    <div className="mood-diet-grid">
                      {DIET_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`mood-diet-chip ${dietPattern === preset ? 'is-active' : ''}`}
                          onClick={() => setDietPattern(preset)}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="mood-muted-note">
                    Selecione uma refeição acima para escolher o tipo de alimentação.
                  </p>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary mood-save-btn"
                onClick={() => void handleSaveEntry()}
                disabled={isSaving}
              >
                {isSaving ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
                <span>
                  {isSaving
                    ? 'Salvando e sincronizando...'
                    : googleAccounts.length > 0
                      ? 'Salvar e enviar ao Google Drive'
                      : 'Salvar registro'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="mood-history-shell">
          {/* Resumo do período */}
          {entries.length > 0 && (
            <section className="mood-history-section">
              <div className="mood-section-heading">
                <h3>Resumo geral</h3>
                <span>Indicadores consolidados dos registros</span>
              </div>
              <div className="mood-kpi-grid">
                <article
                  className="mood-kpi-card"
                  style={{ '--kpi-accent': '#d5a91f', '--kpi-tint': '#fbf5df' } as React.CSSProperties}
                >
                  <div className="mood-kpi-top">
                    <span>Registros</span>
                    <span className="mood-kpi-icon" aria-hidden="true">
                      <FileText size={15} />
                    </span>
                  </div>
                  <div className="mood-kpi-value">{historyStats.total}</div>
                  <div className="mood-kpi-note">no histórico</div>
                </article>

                <article
                  className="mood-kpi-card"
                  style={{ '--kpi-accent': '#7250a1', '--kpi-tint': '#f0ebf7' } as React.CSSProperties}
                >
                  <div className="mood-kpi-top">
                    <span>Sono médio</span>
                    <span className="mood-kpi-icon" aria-hidden="true">
                      <Moon size={15} />
                    </span>
                  </div>
                  <div className="mood-kpi-value">{historyStats.avgSleep} h</div>
                  <div className="mood-kpi-note">por registro com sono</div>
                </article>

                <article
                  className="mood-kpi-card"
                  style={{ '--kpi-accent': '#278fc4', '--kpi-tint': '#e9f4fa' } as React.CSSProperties}
                >
                  <div className="mood-kpi-top">
                    <span>Água média</span>
                    <span className="mood-kpi-icon" aria-hidden="true">
                      <Droplets size={15} />
                    </span>
                  </div>
                  <div className="mood-kpi-value">{historyStats.avgWater} ml</div>
                  <div className="mood-kpi-note">por registro</div>
                </article>

                <article
                  className="mood-kpi-card"
                  style={{ '--kpi-accent': '#299875', '--kpi-tint': '#e8f5ef' } as React.CSSProperties}
                >
                  <div className="mood-kpi-top">
                    <span>Medicação</span>
                    <span className="mood-kpi-icon" aria-hidden="true">
                      <Pill size={15} />
                    </span>
                  </div>
                  <div className="mood-kpi-value">{historyStats.medPct}%</div>
                  <div className="mood-kpi-note">{historyStats.medSub}</div>
                </article>
              </div>
            </section>
          )}

          {/* Registros diários */}
          <section className="mood-history-section">
            <div className="mood-section-heading">
              <div>
                <h3>Registros diários</h3>
                <span>
                  {entries.length} {entries.length === 1 ? 'registro encontrado' : 'registros encontrados'}
                  {pendingDriveEntries.length > 0
                    ? ` • ${pendingDriveEntries.length} pendente(s) no Drive`
                    : ''}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {googleAccounts.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handlePullFromDrive(false)}
                    disabled={isPullingDrive}
                    title="Buscar registros salvos na pasta do Google Drive"
                  >
                    {isPullingDrive ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                    <span>{isPullingDrive ? 'Puxando...' : 'Puxar do Drive'}</span>
                  </button>
                )}
                {pendingDriveEntries.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm mood-sync-btn"
                    onClick={() => void handleForceSyncAllPending()}
                    disabled={isSyncingAll || googleAccounts.length === 0}
                  >
                    {isSyncingAll ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                    <span>Forçar sincronização ({pendingDriveEntries.length})</span>
                  </button>
                )}
              </div>
            </div>

            {entries.length === 0 ? (
              <div className="mood-card mood-empty-state">
                <Heart size={28} />
                <p>Nenhum registro de humor ainda. Preencha a aba &quot;Novo Registro&quot;.</p>
              </div>
            ) : (
              <div className="mood-timeline">
                {entries.map((entry) => {
                  const medLabel =
                    MEDICATION_OPTIONS.find((m) => m.key === entry.medicationStatus)?.label ??
                    entry.medicationStatus;
                  const weatherLabel =
                    USER_WEATHER_OPTIONS.find((w) => w.key === entry.userWeather)?.label ??
                    'Não informado';
                  const theme = getBaseEmotionTheme(entry.baseEmotion);
                  const emotionTrail = [
                    entry.baseEmotion,
                    entry.secondaryEmotion,
                    entry.tertiaryEmotion,
                  ]
                    .filter(Boolean)
                    .join(' › ');
                  const dtObj = new Date(entry.createdAt);
                  const datePart = dtObj.toLocaleDateString('pt-BR');
                  const timePart = dtObj.toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  const medColor =
                    entry.medicationStatus === 'on_time'
                      ? '#299875'
                      : entry.medicationStatus === 'late'
                        ? '#c98922'
                        : entry.medicationStatus === 'none_scheduled'
                          ? '#9299a5'
                          : '#dc2626';
                  const medTint =
                    entry.medicationStatus === 'on_time'
                      ? '#e8f5ef'
                      : entry.medicationStatus === 'late'
                        ? '#fbf2e3'
                        : '#f1f3f6';

                  const sleepLabel =
                    typeof entry.napHours === 'number' && entry.sleepHours === 0
                      ? 'Soneca'
                      : 'Sono';
                  const sleepValue =
                    typeof entry.napHours === 'number' && entry.sleepHours === 0
                      ? `${entry.napHours}h`
                      : typeof entry.napHours === 'number' && entry.napHours > 0
                        ? `${entry.sleepHours}h (+${entry.napHours}h soneca)`
                        : `${entry.sleepHours}h`;

                  return (
                    <article
                      key={entry.id}
                      className="mood-entry-card"
                      style={
                        {
                          '--mood-color': theme.color,
                          '--mood-tint': theme.tint,
                        } as React.CSSProperties
                      }
                    >
                      <div className="mood-entry-main">
                        <div className="mood-entry-heading">
                          <div className="mood-entry-title-wrap">
                            <span className="mood-emotion-dot" aria-hidden="true" />
                            <h4 className="mood-entry-name">{emotionTrail}</h4>
                            <span className="mood-entry-tag">{entry.baseEmotion}</span>
                          </div>
                          <div className="mood-history-actions">
                            <span className="mood-history-date">
                              {datePart} · {timePart}
                            </span>
                            {!entry.driveDocId && (
                              <button
                                type="button"
                                className="btn btn-sm mood-sync-btn"
                                onClick={() => void handleForceSyncEntry(entry)}
                                disabled={
                                  syncingEntryId === entry.id ||
                                  isSyncingAll ||
                                  googleAccounts.length === 0
                                }
                                title="Forçar sincronização com o Google Drive"
                              >
                                {syncingEntryId === entry.id ? (
                                  <Loader2 size={13} className="spin" />
                                ) : (
                                  <RefreshCw size={13} />
                                )}
                                <span>Sincronizar Drive</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm mood-delete-btn"
                              onClick={() => handleDeleteEntry(entry.id)}
                              title="Remover registro"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div className="mood-entry-divider" />
                        <div className="mood-details-label">Hábitos e saúde</div>

                        <div className="mood-habit-grid">
                          <div className="mood-habit-cell">
                            <span
                              className="mood-habit-icon"
                              style={{ '--habit-color': '#278fc4', '--habit-tint': '#e9f4fa' } as React.CSSProperties}
                              aria-hidden="true"
                            >
                              <Droplets size={15} />
                            </span>
                            <div className="mood-habit-copy">
                              <span className="mood-habit-label">Água</span>
                              <span className="mood-habit-value">{entry.waterMl} ml</span>
                            </div>
                          </div>

                          <div className="mood-habit-cell">
                            <span
                              className="mood-habit-icon"
                              style={{ '--habit-color': '#7250a1', '--habit-tint': '#f0ebf7' } as React.CSSProperties}
                              aria-hidden="true"
                            >
                              <Moon size={15} />
                            </span>
                            <div className="mood-habit-copy">
                              <span className="mood-habit-label">{sleepLabel}</span>
                              <span className="mood-habit-value">{sleepValue}</span>
                            </div>
                          </div>

                          <div className="mood-habit-cell">
                            <span
                              className="mood-habit-icon"
                              style={{ '--habit-color': medColor, '--habit-tint': medTint } as React.CSSProperties}
                              aria-hidden="true"
                            >
                              <Pill size={15} />
                            </span>
                            <div className="mood-habit-copy">
                              <span className="mood-habit-label">Medicação</span>
                              <span className="mood-habit-value">{medLabel}</span>
                            </div>
                          </div>

                          <div className="mood-habit-cell">
                            <span
                              className="mood-habit-icon"
                              style={{ '--habit-color': '#299875', '--habit-tint': '#e8f5ef' } as React.CSSProperties}
                              aria-hidden="true"
                            >
                              <Utensils size={15} />
                            </span>
                            <div className="mood-habit-copy">
                              <span className="mood-habit-label">Alimentação</span>
                              <span className="mood-habit-value">
                                {entry.mealType
                                  ? `${entry.mealType}: ${entry.dietPattern}`
                                  : entry.dietPattern}
                              </span>
                            </div>
                          </div>
                        </div>

                        {entry.description && (
                          <div className="mood-entry-notes">
                            <span className="mood-details-label">Observações</span>
                            <p className="mood-history-desc">{entry.description}</p>
                          </div>
                        )}

                        <div className="mood-entry-footer">
                          <span className="mood-entry-footer-item">
                            <Sun size={13} />
                            <strong>
                              {entry.autoWeather
                                ? `${entry.autoWeather.temperatureC}°C · ${entry.autoWeather.conditionLabel}${entry.autoWeather.city ? ` · ${entry.autoWeather.city}` : ''}`
                                : 'Clima local não capturado'}
                            </strong>
                          </span>
                          <span className="mood-entry-footer-item">
                            Percepção: <strong>{weatherLabel}</strong>
                          </span>
                          {entry.driveDocId && (
                            <span className="mood-drive-badge">Drive ✓</span>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Leitura do período */}
          {entries.length > 0 && (
            <section className="mood-history-section">
              <div className="mood-section-heading">
                <h3>Leitura do período</h3>
                <span>Contexto para acompanhar os dados</span>
              </div>
              <div className="mood-insight-card">
                <div className="mood-insight-icon" aria-hidden="true">
                  <TrendingUp size={17} />
                </div>
                <div>
                  <strong>
                    {entries.length < 5
                      ? 'Mais registros ajudam a identificar padrões'
                      : 'Bom ritmo de acompanhamento'}
                  </strong>
                  <p>
                    {entries.length < 5
                      ? 'Este histórico ainda contém poucos registros para estabelecer tendências confiáveis. Continue registrando humor, sono, hidratação e rotina.'
                      : `Você já possui ${entries.length} registros salvos. Observe como sono, hidratação e medicação se relacionam com suas emoções ao longo dos dias.`}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {subTab === 'report' && (
        <div className="mood-report-grid">
          <div className="mood-card">
            <div className="mood-card-head">
              <h3>
                <FolderOpen size={17} /> Pasta &amp; Documento no Google Drive
              </h3>
            </div>

            <div className="mood-field-block">
              <label htmlFor="mood-google-account" className="mood-field-label">
                Conta Google para Drive e Envio de E-mail
              </label>
              {googleAccounts.length === 0 ? (
                <p className="mood-muted-note">
                  Nenhuma conta Google conectada no módulo Calendário/Configurações. Conecte uma
                  conta para salvar na pasta <strong>Impluvium - Diário de Humor</strong> e enviar
                  e-mails.
                </p>
              ) : (
                <select
                  id="mood-google-account"
                  className="mood-input"
                  value={reportConfig.accountId}
                  onChange={(e) =>
                    updateReportConfig((prev) => ({ ...prev, accountId: e.target.value }))
                  }
                >
                  {googleAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name ? `${acc.name} (${acc.email})` : acc.email}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {reportConfig.driveDocId && (
              <a
                href={`https://docs.google.com/document/d/${reportConfig.driveDocId}/edit`}
                target="_blank"
                rel="noreferrer"
                className="mood-drive-link"
              >
                <FileText size={16} />
                <span>Abrir documento no Google Docs</span>
                <ExternalLink size={14} />
              </a>
            )}
          </div>

          <div className="mood-card">
            <div className="mood-card-head">
              <h3>
                <CalendarClock size={17} /> Encaminhamento Automático de PDF
              </h3>
            </div>

            <div className="mood-habits-grid">
              <div className="mood-habit-item">
                <label htmlFor="mood-weekday" className="mood-field-label">
                  Dia da semana do envio
                </label>
                <select
                  id="mood-weekday"
                  className="mood-input"
                  value={reportConfig.weekday}
                  onChange={(e) =>
                    updateReportConfig((prev) => ({
                      ...prev,
                      weekday: Number(e.target.value),
                    }))
                  }
                >
                  {WEEKDAY_LABELS.map((label, idx) => (
                    <option key={label} value={idx}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mood-habit-item">
                <label htmlFor="mood-period-days" className="mood-field-label">
                  Intervalo do relatório (dias)
                </label>
                <input
                  id="mood-period-days"
                  type="number"
                  min={1}
                  max={90}
                  className="mood-input"
                  value={reportConfig.periodDays}
                  onChange={(e) =>
                    updateReportConfig((prev) => ({
                      ...prev,
                      periodDays: Math.max(1, Math.min(90, Number(e.target.value) || 7)),
                    }))
                  }
                />
              </div>
            </div>

            <label className="mood-toggle-row">
              <input
                type="checkbox"
                checked={reportConfig.autoSendEnabled}
                onChange={(e) =>
                  updateReportConfig((prev) => ({
                    ...prev,
                    autoSendEnabled: e.target.checked,
                  }))
                }
              />
              <span>
                Enviar PDF automaticamente toda{' '}
                <strong>{WEEKDAY_LABELS[reportConfig.weekday]}</strong> (ao abrir o app no dia)
              </span>
            </label>

            <div className="mood-field-block">
              <div className="mood-email-label-row">
                <label htmlFor="mood-email-input" className="mood-field-label">
                  <Mail size={15} /> Lista de e-mails destinatários
                </label>
                {googleAccounts.length > 0 && (
                  <span className="mood-people-status">
                    <Users size={13} />
                    {contactsLoading
                      ? 'Buscando Google People...'
                      : `${peopleContacts.length} contato(s) do Google People`}
                  </span>
                )}
              </div>
              <div className="mood-email-autocomplete">
                <div className="mood-email-add-row">
                  <input
                    id="mood-email-input"
                    type="email"
                    className="mood-input"
                    placeholder="Buscar no Google People ou digitar e-mail..."
                    value={emailInput}
                    onFocus={() => setEmailDropdownOpen(true)}
                    onBlur={() => {
                      window.setTimeout(() => setEmailDropdownOpen(false), 150);
                    }}
                    onChange={(e) => {
                      setEmailInput(e.target.value);
                      setEmailDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddEmail();
                      }
                    }}
                  />
                  <button type="button" className="btn mood-email-add-btn" onClick={() => handleAddEmail()}>
                    <Plus size={15} />
                    <span>Adicionar</span>
                  </button>
                </div>

                {emailDropdownOpen && filteredPeopleSuggestions.length > 0 && (
                  <div className="mood-people-dropdown" role="listbox" aria-label="Sugestões do Google People">
                    {filteredPeopleSuggestions.map((contact) => {
                      const initial = (contact.name || contact.email).charAt(0).toUpperCase();
                      return (
                        <button
                          key={contact.email}
                          type="button"
                          className="mood-people-option"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleAddEmail(contact.email);
                          }}
                        >
                          <span className="mood-people-avatar">{initial}</span>
                          <span className="mood-people-meta">
                            <strong>{contact.name || contact.email}</strong>
                            {contact.name && <small>{contact.email}</small>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {reportConfig.emails.length > 0 && (
                <div className="mood-email-chips">
                  {reportConfig.emails.map((email) => (
                    <span key={email} className="mood-email-chip">
                      {email}
                      <button
                        type="button"
                        onClick={() =>
                          updateReportConfig((prev) => ({
                            ...prev,
                            emails: prev.emails.filter((item) => item !== email),
                          }))
                        }
                        aria-label={`Remover ${email}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mood-report-summary">
              <span>Período atual: {periodLabel}</span>
              <span>Registros incluídos: {periodEntries.length}</span>
              {reportConfig.lastSentDateYmd && (
                <span>Último envio: {reportConfig.lastSentDateYmd}</span>
              )}
            </div>

            <div className="mood-report-actions">
              <button type="button" className="btn" onClick={handleDownloadPdf}>
                <Download size={16} />
                <span>Baixar PDF</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSendEmailReport(false)}
                disabled={isSendingReport || googleAccounts.length === 0}
              >
                {isSendingReport ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <Send size={16} />
                )}
                <span>Enviar PDF por E-mail</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
