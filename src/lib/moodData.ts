import {
  assertValidDriveId,
  driveQ,
  escapeDriveQueryLiteral,
  sanitizeHeaderValue,
  sanitizeMimeFilename,
  sanitizeRecipientList,
} from './securityHelpers';

export interface EmotionRing2Item {
  id: string;
  label: string;
  ring3: [string, string];
}

export interface EmotionBaseItem {
  id: string;
  label: string;
  color: string;
  ring2Color: string;
  ring3Color: string;
  ring2: EmotionRing2Item[];
}

/**
 * 3-ring Emotion Wheel matching the exact structure of the provided wheel:
 * Ring 1 (6 core emotions) -> Ring 2 (36 secondary) -> Ring 3 (72 tertiary)
 */
export const EMOTION_WHEEL: EmotionBaseItem[] = [
  {
    id: 'bravo',
    label: 'BRAVO',
    color: '#6b274b',
    ring2Color: '#9b6b83',
    ring3Color: '#d3bcc8',
    ring2: [
      { id: 'critico', label: 'Crítico', ring3: ['Cético', 'Desconfiado'] },
      { id: 'odioso', label: 'Odioso', ring3: ['Irritado', 'Ressentido'] },
      { id: 'egoista', label: 'Egoísta', ring3: ['Ciumento', 'Instigado'] },
      { id: 'zangado', label: 'Zangado', ring3: ['Frustrado', 'Prejudicado'] },
      { id: 'hostil', label: 'Hostil', ring3: ['Sarcástico', 'Enfurecido'] },
      { id: 'machucado', label: 'Machucado', ring3: ['Distante', 'Desrespeitado'] },
    ],
  },
  {
    id: 'assustado',
    label: 'ASSUSTADO',
    color: '#6c6f8d',
    ring2Color: '#9ca0b8',
    ring3Color: '#d5d8e6',
    ring2: [
      { id: 'confuso', label: 'Confuso', ring3: ['Desnorteado', 'Crítico'] },
      { id: 'rejeitado', label: 'Rejeitado', ring3: ['Desencorajado', 'Abandonado'] },
      { id: 'desamparado', label: 'Desamparado', ring3: ['Insignificante', 'Detestável'] },
      { id: 'submisso', label: 'Submisso', ring3: ['Inadequado', 'Desapontado'] },
      { id: 'inseguro', label: 'Inseguro', ring3: ['Envergonhado', 'Hesitante'] },
      { id: 'ansioso', label: 'Ansioso', ring3: ['Sobrecarregado', 'Preocupado'] },
    ],
  },
  {
    id: 'alegre',
    label: 'ALEGRE',
    color: '#3f9d7c',
    ring2Color: '#7bc1a8',
    ring3Color: '#c7e6db',
    ring2: [
      { id: 'empolgado', label: 'Empolgado', ring3: ['Ousado', 'Extasiado'] },
      { id: 'sensual', label: 'Sensual', ring3: ['Fascinado', 'Aberto'] },
      { id: 'com-energia', label: 'Com energia', ring3: ['Incentivado', 'Interessado'] },
      { id: 'animado', label: 'Animado', ring3: ['Divertido', 'Inspirado'] },
      { id: 'criativo', label: 'Criativo', ring3: ['Brincalhão', 'Curioso'] },
      { id: 'esperancoso-alegre', label: 'Esperançoso', ring3: ['Otimista', 'Contente'] },
    ],
  },
  {
    id: 'poderoso',
    label: 'PODEROSO',
    color: '#5a3a8b',
    ring2Color: '#8d75b3',
    ring3Color: '#cfc4e0',
    ring2: [
      { id: 'consciente', label: 'Consciente', ring3: ['Surpreso', 'Corajoso'] },
      { id: 'orgulhoso', label: 'Orgulhoso', ring3: ['Bem-sucedido', 'Disposto'] },
      { id: 'respeitado', label: 'Respeitado', ring3: ['Precioso', 'Útil'] },
      { id: 'valorizado', label: 'Valorizado', ring3: ['Livre', 'Grato'] },
      { id: 'importante', label: 'Importante', ring3: ['Perspicaz', 'Provocativo'] },
      { id: 'esperancoso-poder', label: 'Esperançoso', ring3: ['Confiante', 'Vivaz'] },
    ],
  },
  {
    id: 'tranquilo',
    label: 'TRANQUILO',
    color: '#1b8a85',
    ring2Color: '#62b3af',
    ring3Color: '#bfe0de',
    ring2: [
      { id: 'acolhedor', label: 'Acolhedor', ring3: ['Grato', 'Capaz'] },
      { id: 'confiavel', label: 'Confiável', ring3: ['Seguro', 'Calmo'] },
      { id: 'amoroso', label: 'Amoroso', ring3: ['Sereno', 'Recompensado'] },
      { id: 'profundo', label: 'Profundo', ring3: ['Responsivo', 'Aceito'] },
      { id: 'pensativo', label: 'Pensativo', ring3: ['Reflexivo', 'Sensível'] },
      { id: 'satisfeito', label: 'Satisfeito', ring3: ['Relaxado', 'Preenchido'] },
    ],
  },
  {
    id: 'triste',
    label: 'TRISTE',
    color: '#1f6fb2',
    ring2Color: '#669fd0',
    ring3Color: '#c2daee',
    ring2: [
      { id: 'cansado', label: 'Cansado', ring3: ['Com sono', 'Impotente'] },
      { id: 'entediado', label: 'Entediado', ring3: ['Apático', 'Vazio'] },
      { id: 'solitario', label: 'Solitário', ring3: ['Isolado', 'Alienado'] },
      { id: 'depressivo', label: 'Depressivo', ring3: ['Inferior', 'Devastado'] },
      { id: 'envergonhado', label: 'Envergonhado', ring3: ['Estúpido', 'Ridicularizado'] },
      { id: 'culpado', label: 'Culpado', ring3: ['Com remorso', 'Vulnerável'] },
    ],
  },
];

export type MedicationStatus = 'on_time' | 'late' | 'missed' | 'none_scheduled';
export type MealType = 'Café da manhã' | 'Almoço' | 'Lanches' | 'Jantar';
export type UserWeatherKey =
  | 'sunny'
  | 'partly_cloudy'
  | 'cloudy'
  | 'rainy'
  | 'stormy'
  | 'cold_windy'
  | 'muggy';

export const USER_WEATHER_OPTIONS: Array<{
  key: UserWeatherKey;
  label: string;
}> = [
  { key: 'sunny', label: 'Ensolarado' },
  { key: 'partly_cloudy', label: 'Parcialmente nublado' },
  { key: 'cloudy', label: 'Nublado' },
  { key: 'rainy', label: 'Chuvoso' },
  { key: 'stormy', label: 'Tempestade' },
  { key: 'cold_windy', label: 'Frio / Vento' },
  { key: 'muggy', label: 'Abafado' },
];

export const MEDICATION_OPTIONS: Array<{
  key: MedicationStatus;
  label: string;
}> = [
  { key: 'on_time', label: 'No horário' },
  { key: 'late', label: 'Atrasada' },
  { key: 'missed', label: 'Não tomou' },
  { key: 'none_scheduled', label: 'Não tem no horário' },
];

export const MEAL_TYPE_OPTIONS: MealType[] = [
  'Café da manhã',
  'Almoço',
  'Lanches',
  'Jantar',
];

export const DIET_PRESETS = [
  'Equilibrada / Saudável',
  'Frutas e vegetais',
  'Leve',
  'Irregular / Pouca',
  'Pesada / Exagerada',
  'Jejum / Pulou refeição',
  'Doces / Ultraprocessados',
] as const;

export interface AutoWeatherSnapshot {
  temperatureC: number;
  conditionLabel: string;
  city?: string;
  fetchedAt: string;
}

export interface MoodEntry {
  id: string;
  createdAt: string; // ISO
  baseEmotion: string;
  secondaryEmotion?: string;
  tertiaryEmotion?: string;
  autoWeather?: AutoWeatherSnapshot | null;
  userWeather?: UserWeatherKey;
  description?: string;
  waterMl: number;
  medicationStatus: MedicationStatus;
  sleepHours: number;
  napHours?: number;
  mealType?: MealType;
  dietPattern: string;
  driveDocId?: string;
}

export interface MoodReportConfig {
  accountId: string;
  emails: string[];
  weekday: number; // 0 (Dom) .. 6 (Sáb)
  periodDays: number; // default 7 (ex: quinta a quinta)
  autoSendEnabled: boolean;
  lastSentDateYmd?: string;
  driveFolderId?: string;
  driveDocId?: string;
}

import { memoryStore } from './memoryStore';
const MOOD_ENTRIES_KEY = 'impluvium-mood-entries-v1';
const MOOD_CONFIG_KEY = 'impluvium-mood-report-cfg-v1';

export function loadMoodEntries(): MoodEntry[] {
  try {
    const raw = memoryStore.getItem(MOOD_ENTRIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MoodEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveMoodEntries(entries: MoodEntry[], emitEvent = true): void {
  try {
    memoryStore.setItem(MOOD_ENTRIES_KEY, JSON.stringify(entries));
    if (emitEvent && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('impluvium:local-data-changed', { detail: { domain: 'mood.json' } })
      );
    }
  } catch {
    // ignore
  }
}

export function loadMoodReportConfig(): MoodReportConfig {
  try {
    const raw = memoryStore.getItem(MOOD_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MoodReportConfig>;
      return {
        accountId: parsed.accountId || '',
        emails: Array.isArray(parsed.emails) ? parsed.emails : [],
        weekday: typeof parsed.weekday === 'number' ? parsed.weekday : 4, // Quinta-feira
        periodDays: typeof parsed.periodDays === 'number' ? parsed.periodDays : 7,
        autoSendEnabled: Boolean(parsed.autoSendEnabled),
        lastSentDateYmd: parsed.lastSentDateYmd,
        driveFolderId: parsed.driveFolderId,
        driveDocId: parsed.driveDocId,
      };
    }
  } catch {
    // ignore
  }
  return {
    accountId: '',
    emails: [],
    weekday: 4, // Quinta-feira
    periodDays: 7,
    autoSendEnabled: false,
  };
}

export function saveMoodReportConfig(cfg: MoodReportConfig, emitEvent = true): void {
  try {
    memoryStore.setItem(MOOD_CONFIG_KEY, JSON.stringify(cfg));
    if (emitEvent && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('impluvium:local-data-changed', { detail: { domain: 'mood.json' } })
      );
    }
  } catch {
    // ignore
  }
}

function wmoWeatherCodeToLabel(code: number): string {
  if (code === 0) return 'Céu limpo';
  if (code <= 3) return 'Parcialmente nublado';
  if (code <= 48) return 'Neblina';
  if (code <= 57) return 'Garoa';
  if (code <= 67) return 'Chuva';
  if (code <= 77) return 'Neve / Granizo';
  if (code <= 82) return 'Pancadas de chuva';
  if (code >= 95) return 'Tempestade';
  return 'Nublado';
}

export async function fetchLocalAutoWeather(): Promise<AutoWeatherSnapshot> {
  if (!('geolocation' in navigator)) {
    throw new Error('Geolocalização não suportada neste navegador.');
  }

  const coords = await new Promise<{ lat: number; lon: number }>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(new Error(err.message || 'Permissão de localização negada.')),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 10 * 60_000 }
    );
  });

  const weatherRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,weather_code&timezone=auto`
  );
  if (!weatherRes.ok) {
    throw new Error('Falha ao consultar clima automático.');
  }
  const weatherData = (await weatherRes.json()) as {
    current?: { temperature_2m?: number; weather_code?: number };
  };
  const temp = Math.round(weatherData.current?.temperature_2m ?? 0);
  const code = Number(weatherData.current?.weather_code ?? 0);

  let city: string | undefined;
  try {
    const geoRes = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lon}&zoom=10`
    );
    if (geoRes.ok) {
      const geoData = (await geoRes.json()) as {
        address?: { city?: string; town?: string; municipality?: string; state?: string };
      };
      city =
        geoData.address?.city ||
        geoData.address?.town ||
        geoData.address?.municipality ||
        geoData.address?.state;
    }
  } catch {
    // City name is optional
  }

  return {
    temperatureC: temp,
    conditionLabel: wmoWeatherCodeToLabel(code),
    city,
    fetchedAt: new Date().toISOString(),
  };
}

function getIsoWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function fmtDdMmYyyy(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `${dd}${mm}${yyyy}`;
}

/**
 * Generates standardized weekly report name:
 * relatorioHumor_{ano}_{numSemana}_{mes}_{dataInicio}-{dataFim}
 */
export function buildWeeklyReportBaseName(
  referenceDate: Date = new Date(),
  customPeriodDays?: number
): string {
  const ref = new Date(referenceDate);
  let start: Date;
  let end: Date;

  if (typeof customPeriodDays === 'number' && customPeriodDays > 0) {
    end = new Date(ref);
    start = new Date(ref.getTime() - customPeriodDays * 24 * 60 * 60 * 1000);
  } else {
    const day = ref.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + diffToMonday);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  }

  const year = ref.getFullYear();
  const week = String(getIsoWeekNumber(ref)).padStart(2, '0');
  const month = String(ref.getMonth() + 1).padStart(2, '0');
  return `relatorioHumor_${year}_${week}_${month}_${fmtDdMmYyyy(start)}-${fmtDdMmYyyy(end)}`;
}

/**
 * Saves/appends a MoodEntry into a weekly Google Doc inside "Impluvium - Diário de Humor" on Google Drive.
 */
export async function syncMoodEntryToGoogleDriveDoc(
  accessToken: string,
  entry: MoodEntry,
  config: MoodReportConfig
): Promise<{ folderId: string; docId: string }> {
  let folderId = config.driveFolderId || '';

  if (!folderId) {
    const q = encodeURIComponent(
      "name = 'Impluvium - Diário de Humor' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) {
      throw new Error('Sem permissão no Google Drive. Reconecte a conta Google para autorizar o Drive.');
    }
    const listData = (await listRes.json()) as { files?: Array<{ id: string }> };
    if (listData.files && listData.files.length > 0) {
      folderId = listData.files[0].id;
    } else {
      const createFolderRes = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Impluvium - Diário de Humor',
          mimeType: 'application/vnd.google-apps.folder',
        }),
      });
      if (!createFolderRes.ok) {
        throw new Error('Não foi possível criar pasta no Google Drive.');
      }
      const created = (await createFolderRes.json()) as { id: string };
      folderId = created.id;
    }
  }

  const docTitle = buildWeeklyReportBaseName(new Date(entry.createdAt));
  let docId = '';
  const safeFolderId = assertValidDriveId(folderId);
  const qDoc = driveQ(
    `name = '${escapeDriveQueryLiteral(docTitle)}' and '${safeFolderId}' in parents and mimeType = 'application/vnd.google-apps.document' and trashed = false`
  );
  const listDocRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${qDoc}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (listDocRes.ok) {
    const d = (await listDocRes.json()) as { files?: Array<{ id: string }> };
    if (d.files && d.files.length > 0) {
      docId = d.files[0].id;
    }
  }

  const dateFormatted = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(entry.createdAt));

  const emotions = [entry.baseEmotion, entry.secondaryEmotion, entry.tertiaryEmotion]
    .filter(Boolean)
    .join(' > ');
  const medLabel =
    MEDICATION_OPTIONS.find((m) => m.key === entry.medicationStatus)?.label ||
    entry.medicationStatus;
  const userWeatherLabel =
    USER_WEATHER_OPTIONS.find((w) => w.key === entry.userWeather)?.label || '—';
  const autoW = entry.autoWeather
    ? `${entry.autoWeather.temperatureC}°C (${entry.autoWeather.conditionLabel}${entry.autoWeather.city ? ` - ${entry.autoWeather.city}` : ''})`
    : '—';

  const blockText = [
    `📅 Registro: ${dateFormatted}`,
    '──────────────────────────────────────────────────',
    `🧠 Emoções: ${emotions}`,
    '',
    '💧 Hábitos & Saúde',
    `   • Água: ${entry.waterMl} ml`,
    ...(entry.sleepHours > 0 ? [`   • Sono: ${entry.sleepHours}h`] : []),
    ...(typeof entry.napHours === 'number' ? [`   • Soneca: ${entry.napHours}h`] : []),
    `   • Medicação: ${medLabel}`,
    `   • Alimentação: ${entry.mealType ? `${entry.mealType} — ${entry.dietPattern}` : entry.dietPattern}`,
    '',
    '🌤️ Clima & Ambiente',
    `   • Clima Automático: ${autoW}`,
    `   • Percepção Pessoal: ${userWeatherLabel}`,
    ...(entry.description ? ['', '📝 Observações', `   ${entry.description}`] : []),
    `[id:${entry.id}|ts:${entry.createdAt}]`,
    '══════════════════════════════════════════════════',
    '',
  ].join('\n');

  if (!docId) {
    const headerBanner = [
      '💛 IMPLUVIUM — DIÁRIO DE HUMOR',
      '══════════════════════════════════════════════════',
      '',
    ].join('\n');
    const boundary = `imp_${Date.now()}`;
    const metadata = JSON.stringify({
      name: docTitle,
      mimeType: 'application/vnd.google-apps.document',
      parents: [folderId],
    });
    const multipartBody = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      metadata,
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      '',
      `${headerBanner}${blockText}`,
      `--${boundary}--`,
    ].join('\r\n');

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    if (!uploadRes.ok) {
      throw new Error('Erro ao criar Google Doc no Drive.');
    }
    const createdDoc = (await uploadRes.json()) as { id: string };
    docId = createdDoc.id;
  } else {
    // Export current plain text and update the Google Doc with appended entry
    const exportRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}/export?mimeType=text/plain`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const existingText = exportRes.ok ? await exportRes.text() : '';
    const updatedText = `${existingText.trimEnd()}\n\n${blockText}`;

    const patchRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(docId)}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'text/plain; charset=UTF-8',
        },
        body: updatedText,
      }
    );
    if (!patchRes.ok) {
      throw new Error('Erro ao atualizar Google Doc no Drive.');
    }
  }

  return { folderId, docId };
}

function parseBrDateTimeToIso(dateStr: string): string {
  // Expected: dd/MM/yyyy, HH:mm or dd/MM/yyyy HH:mm
  const m = dateStr.match(/(\d{2})\/(\d{2})\/(\d{4})[,\s]+(\d{2}):(\d{2})/);
  if (!m) return new Date().toISOString();
  const [, dd, mm, yyyy, hh, min] = m;
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), 0, 0);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function parseMoodDocPlainText(rawText: string, docId: string): MoodEntry[] {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const blocks = normalized
    .split(/(?:═{10,}|-{20,})/)
    .map((b) => b.trim())
    .filter((b) => b.includes('Emoções:'));

  const parsed: MoodEntry[] = [];

  blocks.forEach((block, idx) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);

    // Optional metadata tag [id:...|ts:...]
    const metaMatch = block.match(/\[id:([^|\]]+)\|ts:([^\]]+)\]/);
    let createdAt = metaMatch?.[2]?.trim() || '';
    if (!createdAt) {
      const regLine = lines.find((l) => l.includes('Registro:') || /^\[.+\]$/.test(l));
      if (regLine) {
        createdAt = parseBrDateTimeToIso(regLine.replace(/^📅\s*Registro:\s*/i, '').replace(/^\[|\]$/g, ''));
      } else {
        createdAt = new Date().toISOString();
      }
    }

    const id = metaMatch?.[1]?.trim() || `drive-${docId}-${idx}-${createdAt.slice(0, 16)}`;

    // Emotions
    const emLine = lines.find((l) => l.includes('Emoções:')) || '';
    const emRaw = emLine.replace(/^.*Emoções:\s*/i, '').trim();
    const emParts = emRaw.split(/\s*[›>]\s*/).filter(Boolean);
    const baseEmotion = emParts[0] || 'ALEGRE';
    const secondaryEmotion = emParts[1];
    const tertiaryEmotion = emParts[2];

    // Water
    const waterMatch = block.match(/Água:\s*(\d+)\s*ml/i);
    const waterMl = waterMatch ? Number(waterMatch[1]) : 0;

    // Sleep & Nap
    const sleepMatch = block.match(/Sono:\s*([\d.,]+)\s*h/i);
    const napMatch = block.match(/Soneca:\s*([\d.,]+)\s*h/i);
    const sleepHours = sleepMatch ? Number(sleepMatch[1].replace(',', '.')) : 0;
    const napHours = napMatch ? Number(napMatch[1].replace(',', '.')) : undefined;

    // Medication
    const medMatch = block.match(/Medicação:\s*([^\n|]+)/i);
    const medLabel = medMatch ? medMatch[1].trim() : 'No horário';
    const medicationStatus: MedicationStatus =
      MEDICATION_OPTIONS.find(
        (m) => m.label.toLowerCase() === medLabel.toLowerCase()
      )?.key ?? 'on_time';

    // Meal & Diet
    const dietMatch = block.match(/Alimentação:\s*([^\n]+)/i);
    let mealType: MealType | undefined;
    let dietPattern = 'Equilibrada / Saudável';
    if (dietMatch) {
      const rawDiet = dietMatch[1].trim();
      const splitMeal = rawDiet.split(/\s+—\s+/);
      if (splitMeal.length >= 2 && MEAL_TYPE_OPTIONS.includes(splitMeal[0] as MealType)) {
        mealType = splitMeal[0] as MealType;
        dietPattern = splitMeal.slice(1).join(' — ');
      } else {
        dietPattern = rawDiet;
      }
    }

    // Auto weather
    const autoWeatherMatch = block.match(
      /Clima (?:Automático|\(Auto\)):\s*(-?\d+)\s*°?C\s*\(([^)]+)\)/i
    );
    let autoWeather: AutoWeatherSnapshot | null = null;
    if (autoWeatherMatch) {
      const temp = Number(autoWeatherMatch[1]);
      const inside = autoWeatherMatch[2].trim();
      const [cond, city] = inside.split(/\s+-\s+/);
      autoWeather = {
        temperatureC: temp,
        conditionLabel: cond?.trim() || 'Céu limpo',
        city: city?.trim() || undefined,
        fetchedAt: createdAt,
      };
    }

    // User weather
    const userWeatherMatch = block.match(/Percepção(?: Pessoal|\))?:\s*([^\n|]+)/i);
    const uwLabel = userWeatherMatch ? userWeatherMatch[1].trim() : '';
    const userWeather = USER_WEATHER_OPTIONS.find(
      (w) => w.label.toLowerCase() === uwLabel.toLowerCase()
    )?.key;

    // Description
    let description: string | undefined;
    const obsIdx = lines.findIndex((l) => l.includes('Observações') || l.startsWith('Descrição:'));
    if (obsIdx >= 0) {
      const obsLine = lines[obsIdx];
      if (obsLine.startsWith('Descrição:')) {
        description = obsLine.replace(/^Descrição:\s*/i, '').trim() || undefined;
      } else {
        const following = lines
          .slice(obsIdx + 1)
          .filter((l) => !l.startsWith('[id:'))
          .join(' ')
          .trim();
        description = following || undefined;
      }
    }

    parsed.push({
      id,
      createdAt,
      baseEmotion,
      secondaryEmotion,
      tertiaryEmotion,
      autoWeather,
      userWeather,
      description,
      waterMl,
      medicationStatus,
      sleepHours,
      ...(typeof napHours === 'number' ? { napHours } : {}),
      ...(mealType ? { mealType } : {}),
      dietPattern,
      driveDocId: docId,
    });
  });

  return parsed;
}

/**
 * Fetches and parses all saved mood reports from the "Impluvium - Diário de Humor" folder on Google Drive.
 */
export async function fetchMoodEntriesFromGoogleDrive(
  accessToken: string,
  config: MoodReportConfig
): Promise<{ entries: MoodEntry[]; folderId?: string; latestDocId?: string }> {
  let folderId = config.driveFolderId || '';
  if (!folderId) {
    const q = encodeURIComponent(
      "name = 'Impluvium - Diário de Humor' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) {
      throw new Error('Sem permissão para ler a pasta do Google Drive.');
    }
    const listData = (await listRes.json()) as { files?: Array<{ id: string }> };
    if (!listData.files || listData.files.length === 0) {
      return { entries: [] };
    }
    folderId = listData.files[0].id;
  }

  const safeFolderId = assertValidDriveId(folderId);
  const qFiles = driveQ(
    `'${safeFolderId}' in parents and mimeType = 'application/vnd.google-apps.document' and trashed = false`
  );
  const filesRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${qFiles}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name,modifiedTime)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!filesRes.ok) {
    throw new Error('Erro ao listar documentos de humor no Google Drive.');
  }
  const filesData = (await filesRes.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string }>;
  };
  const files = filesData.files || [];
  if (files.length === 0) {
    return { entries: [], folderId };
  }

  const allEntries: MoodEntry[] = [];
  for (const file of files) {
    const exportRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!exportRes.ok) continue;
    const text = await exportRes.text();
    const parsed = parseMoodDocPlainText(text, file.id);
    allEntries.push(...parsed);
  }

  allEntries.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return {
    entries: allEntries,
    folderId,
    latestDocId: files[0]?.id,
  };
}

function encodePdfWinAnsi(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = ch.charCodeAt(0);
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += `\\${ch}`;
    } else if (code >= 0x20 && code <= 0xff) {
      out += ch;
    } else if (ch === '›') {
      out += '\x9b';
    } else if (ch === '→') {
      out += '>';
    } else if (ch === '—') {
      out += '\x97';
    } else if (ch === '–') {
      out += '\x96';
    } else if (ch === '•') {
      out += '\x95';
    } else {
      out += ' ';
    }
  }
  return out;
}

function hexToPdfRgb(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '0.25 0.62 0.49';
  const r = (parseInt(clean.slice(0, 2), 16) / 255).toFixed(3);
  const g = (parseInt(clean.slice(2, 4), 16) / 255).toFixed(3);
  const b = (parseInt(clean.slice(4, 6), 16) / 255).toFixed(3);
  return `${r} ${g} ${b}`;
}

function wrapPdfText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a styled, multi-page vector PDF report matching the Impluvium report design:
 * dark header with yellow accent, 4 KPI cards with tinted icon badges,
 * structured daily timeline cards with 4-column habit grid, and insight card.
 */
export function buildMoodReportPdfBytes(
  entries: MoodEntry[],
  periodLabel: string
): Uint8Array {
  const pages: string[][] = [];
  let cmds: string[] = [];
  let y = 760;

  const pushText = (
    x: number,
    ty: number,
    text: string,
    font: 'F1' | 'F2' = 'F1',
    size = 10,
    rgb = '0.13 0.14 0.19'
  ) => {
    cmds.push(
      `BT /${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(1)} ${ty.toFixed(1)} Tm (${encodePdfWinAnsi(text)}) Tj ET`
    );
  };

  const drawRect = (
    x: number,
    ry: number,
    w: number,
    h: number,
    fillRgb: string,
    strokeRgb?: string,
    dashed = false
  ) => {
    if (strokeRgb) {
      const dashCmd = dashed ? '[3 3] 0 d ' : '';
      cmds.push(
        `q ${fillRgb} rg ${strokeRgb} RG 0.75 w ${dashCmd}${x.toFixed(1)} ${ry.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re B Q`
      );
    } else {
      cmds.push(
        `q ${fillRgb} rg ${x.toFixed(1)} ${ry.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f Q`
      );
    }
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, rgb = '0.91 0.92 0.94', width = 0.7) => {
    cmds.push(
      `q ${rgb} RG ${width} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q`
    );
  };

  const drawCircle = (cx: number, cy: number, r: number, fillRgb: string) => {
    const k = 0.5522847498 * r;
    cmds.push(
      `q ${fillRgb} rg ` +
        `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m ` +
        `${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c ` +
        `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c ` +
        `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c ` +
        `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c f Q`
    );
  };

  const drawHeart = (cx: number, cy: number, rgb: string) => {
    drawCircle(cx - 2.6, cy + 1.5, 2.8, rgb);
    drawCircle(cx + 2.6, cy + 1.5, 2.8, rgb);
    cmds.push(`q ${rgb} rg ${(cx - 5.3).toFixed(1)} ${(cy + 0.5).toFixed(1)} m ${(cx + 5.3).toFixed(1)} ${(cy + 0.5).toFixed(1)} l ${cx.toFixed(1)} ${(cy - 5.2).toFixed(1)} l h f Q`);
  };

  const drawDropIcon = (cx: number, cy: number, rgb = '0.15 0.56 0.77') => {
    cmds.push(
      `q ${rgb} rg ` +
        `${cx.toFixed(1)} ${(cy + 4.2).toFixed(1)} m ` +
        `${(cx + 3.0).toFixed(1)} ${(cy - 0.6).toFixed(1)} l ` +
        `${(cx + 3.0).toFixed(1)} ${(cy - 3.2).toFixed(1)} ${(cx - 3.0).toFixed(1)} ${(cy - 3.2).toFixed(1)} ${(cx - 3.0).toFixed(1)} ${(cy - 0.6).toFixed(1)} c ` +
        `h f Q`
    );
  };

  const drawCrossIcon = (cx: number, cy: number, rgb: string) => {
    drawRect(cx - 1.3, cy - 4, 2.6, 8, rgb);
    drawRect(cx - 4, cy - 1.3, 8, 2.6, rgb);
  };

  const startNewPage = (isFirst: boolean) => {
    if (!isFirst) {
      pages.push(cmds);
      cmds = [];
    }
    if (isFirst) {
      // Dark header banner (#191c27) with yellow stripe (#e4b72f)
      drawRect(34, 702, 544, 60, '0.098 0.110 0.153');
      drawRect(34, 702, 5, 60, '0.894 0.718 0.184');
      drawRect(50, 718, 28, 28, '0.17 0.19 0.25');
      drawHeart(64, 732.5, '0.894 0.718 0.184');

      pushText(88, 737, 'IMPLUVIUM  ·  RELATÓRIO DE HUMOR', 'F2', 13, '1 1 1');
      pushText(88, 720, `Período: ${periodLabel}`, 'F1', 9, '0.73 0.75 0.79');

      const genDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date());
      pushText(478, 737, 'Relatório gerado em', 'F1', 8, '0.76 0.78 0.82');
      pushText(478, 722, genDate, 'F2', 9.5, '1 1 1');
      y = 682;
    } else {
      pushText(34, 762, 'IMPLUVIUM  ·  RELATÓRIO DE HUMOR (CONTINUAÇÃO)', 'F2', 9.5, '0.45 0.48 0.54');
      drawLine(34, 754, 578, 754, '0.90 0.92 0.94', 0.8);
      y = 736;
    }
  };

  startNewPage(true);

  // KPI Summary Section
  const total = entries.length;
  const sleepEntries = entries.filter((e) => (e.sleepHours || 0) > 0);
  const avgSleep =
    sleepEntries.length > 0
      ? (sleepEntries.reduce((s, e) => s + (e.sleepHours || 0), 0) / sleepEntries.length)
          .toFixed(1)
          .replace('.', ',')
      : '0,0';
  const avgWater = total > 0 ? Math.round(entries.reduce((s, e) => s + (e.waterMl || 0), 0) / total) : 0;
  const onTimeCount = entries.filter((e) => e.medicationStatus === 'on_time').length;
  const scheduledMedTotal = entries.filter((e) => e.medicationStatus !== 'none_scheduled').length;
  const medPct = scheduledMedTotal > 0 ? Math.round((onTimeCount / scheduledMedTotal) * 100) : 100;
  const medSubLabel =
    scheduledMedTotal > 0 ? `${onTimeCount}/${scheduledMedTotal} no horário` : 'Sem horários';

  pushText(34, y, 'RESUMO DO PERÍODO', 'F2', 9.5, '0.25 0.29 0.35');
  pushText(440, y, 'Indicadores consolidados', 'F1', 8, '0.45 0.48 0.54');
  y -= 10;

  const kpiW = 129;
  const kpiGap = 9.3;
  const kpiY = y - 62;
  const kpis = [
    {
      label: 'REGISTROS',
      value: String(total),
      sub: 'no período',
      accent: '0.835 0.663 0.122',
      tint: '0.984 0.961 0.875',
      iconType: 'bars' as const,
    },
    {
      label: 'SONO MÉDIO',
      value: `${avgSleep} h`,
      sub: 'por registro com sono',
      accent: '0.447 0.314 0.631',
      tint: '0.941 0.922 0.969',
      iconType: 'moon' as const,
    },
    {
      label: 'ÁGUA MÉDIA',
      value: `${avgWater} ml`,
      sub: 'por registro',
      accent: '0.153 0.561 0.769',
      tint: '0.914 0.957 0.980',
      iconType: 'drop' as const,
    },
    {
      label: 'MEDICAÇÃO',
      value: `${medPct}%`,
      sub: medSubLabel,
      accent: '0.161 0.596 0.459',
      tint: '0.910 0.961 0.937',
      iconType: 'cross' as const,
    },
  ];

  kpis.forEach((k, idx) => {
    const kx = 34 + idx * (kpiW + kpiGap);
    drawRect(kx, kpiY, kpiW, 62, '1 1 1', '0.906 0.918 0.941');
    drawRect(kx, kpiY + 59, kpiW, 3, k.accent);
    pushText(kx + 11, kpiY + 43, k.label, 'F2', 7.5, '0.45 0.48 0.54');

    // Tinted icon badge
    const ix = kx + kpiW - 29;
    const iy = kpiY + 37;
    drawRect(ix, iy, 18, 18, k.tint);
    if (k.iconType === 'bars') {
      drawRect(ix + 4, iy + 5, 2.5, 8, k.accent);
      drawRect(ix + 8, iy + 3, 2.5, 10, k.accent);
      drawRect(ix + 12, iy + 6, 2.5, 7, k.accent);
    } else if (k.iconType === 'moon') {
      drawCircle(ix + 9, iy + 9, 4.2, k.accent);
    } else if (k.iconType === 'drop') {
      drawDropIcon(ix + 9, iy + 9, k.accent);
    } else {
      drawCrossIcon(ix + 9, iy + 9, k.accent);
    }

    pushText(kx + 11, kpiY + 21, k.value, 'F2', 15, '0.125 0.141 0.192');
    pushText(kx + 11, kpiY + 8, k.sub, 'F1', 7.5, '0.45 0.48 0.54');
  });

  y = kpiY - 22;
  pushText(34, y, 'REGISTROS DIÁRIOS', 'F2', 9.5, '0.25 0.29 0.35');
  pushText(
    458,
    y,
    `${total} ${total === 1 ? 'registro encontrado' : 'registros encontrados'}`,
    'F1',
    8,
    '0.45 0.48 0.54'
  );
  y -= 10;

  if (entries.length === 0) {
    drawRect(34, y - 48, 544, 48, '1 1 1', '0.906 0.918 0.941');
    pushText(50, y - 28, 'Nenhum registro de humor encontrado para o período selecionado.', 'F1', 9.5, '0.45 0.48 0.54');
    y -= 60;
  }

  for (const e of entries) {
    const dtObj = new Date(e.createdAt);
    const dtDate = dtObj.toLocaleDateString('pt-BR');
    const dtTime = dtObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const em = [e.baseEmotion, e.secondaryEmotion, e.tertiaryEmotion]
      .filter(Boolean)
      .join(' › ');
    const med =
      MEDICATION_OPTIONS.find((m) => m.key === e.medicationStatus)?.label ||
      e.medicationStatus;
    const uw = USER_WEATHER_OPTIONS.find((w) => w.key === e.userWeather)?.label || 'Não informado';
    const aw = e.autoWeather
      ? `${e.autoWeather.temperatureC}°C · ${e.autoWeather.conditionLabel}${e.autoWeather.city ? ` · ${e.autoWeather.city}` : ''}`
      : 'Clima não capturado';

    const descLines = e.description ? wrapPdfText(e.description, 88).slice(0, 4) : [];
    const cardH = 114 + (descLines.length > 0 ? 16 + descLines.length * 12 : 0);

    if (y - cardH < 58) {
      startNewPage(false);
    }

    const cardBottom = y - cardH;
    const baseObj = EMOTION_WHEEL.find(
      (item) => item.label.toLowerCase() === e.baseEmotion.toLowerCase()
    );
    const emotionRgb = hexToPdfRgb(baseObj?.color || '#299875');
    const emotionTintRgb = hexToPdfRgb(baseObj?.ring3Color || '#e8f5ef');

    // Card surface + left accent bar
    drawRect(34, cardBottom, 544, cardH, '1 1 1', '0.906 0.918 0.941');
    drawRect(34, cardBottom, 4.5, cardH, emotionRgb);

    // Card Header: Mood dot + Mood trail + Base Category Tag + Date/Time
    const headerY = y - 20;
    drawCircle(52, headerY + 3.5, 4, emotionRgb);
    pushText(62, headerY, em, 'F2', 11.5, '0.125 0.141 0.192');

    // Category pill tag next to mood
    const emWidthEst = Math.min(310, em.length * 6.1 + 14);
    const tagX = 62 + emWidthEst;
    const tagW = e.baseEmotion.length * 5.2 + 14;
    if (tagX + tagW < 470) {
      drawRect(tagX, headerY - 2.5, tagW, 13.5, emotionTintRgb);
      pushText(tagX + 7, headerY + 1, e.baseEmotion, 'F2', 7, emotionRgb);
    }
    pushText(492, headerY + 1, `${dtDate} · ${dtTime}`, 'F1', 8.5, '0.45 0.48 0.54');

    drawLine(48, y - 31, 564, y - 31, '0.906 0.918 0.941', 0.65);

    // Section: HÁBITOS E SAÚDE (4-column grid)
    const secLabelY = y - 44;
    pushText(48, secLabelY, 'HÁBITOS E SAÚDE', 'F2', 7.5, '0.45 0.48 0.54');

    const colY = secLabelY - 24;
    const colXs = [48, 174, 300, 434];
    const sleepLabel =
      typeof e.napHours === 'number' && e.sleepHours === 0 ? 'Soneca' : 'Sono';
    const sleepVal =
      typeof e.napHours === 'number' && e.sleepHours === 0
        ? `${e.napHours}h`
        : typeof e.napHours === 'number' && e.napHours > 0
          ? `${e.sleepHours}h (+${e.napHours}h)`
          : `${e.sleepHours}h`;
    const dietVal = e.mealType ? `${e.mealType}: ${e.dietPattern}` : e.dietPattern;
    const medRgb =
      e.medicationStatus === 'on_time'
        ? '0.161 0.596 0.459'
        : e.medicationStatus === 'late'
          ? '0.788 0.537 0.133'
          : e.medicationStatus === 'none_scheduled'
            ? '0.573 0.600 0.647'
            : '0.78 0.22 0.22';
    const medTint =
      e.medicationStatus === 'on_time'
        ? '0.910 0.961 0.937'
        : e.medicationStatus === 'late'
          ? '0.984 0.949 0.890'
          : '0.945 0.953 0.965';

    const habits = [
      { label: 'Água', val: `${e.waterMl} ml`, color: '0.153 0.561 0.769', tint: '0.914 0.957 0.980', icon: 'drop' as const },
      { label: sleepLabel, val: sleepVal, color: '0.447 0.314 0.631', tint: '0.941 0.922 0.969', icon: 'moon' as const },
      { label: 'Medicação', val: med, color: medRgb, tint: medTint, icon: 'cross' as const },
      { label: 'Alimentação', val: dietVal.slice(0, 26), color: '0.161 0.596 0.459', tint: '0.910 0.961 0.937', icon: 'dot' as const },
    ];

    habits.forEach((h, hIdx) => {
      const hx = colXs[hIdx];
      drawRect(hx, colY, 20, 20, h.tint);
      if (h.icon === 'drop') drawDropIcon(hx + 10, colY + 10, h.color);
      else if (h.icon === 'moon') drawCircle(hx + 10, colY + 10, 4, h.color);
      else if (h.icon === 'cross') drawCrossIcon(hx + 10, colY + 10, h.color);
      else drawCircle(hx + 10, colY + 10, 3.5, h.color);

      pushText(hx + 26, colY + 11, h.label, 'F1', 7.5, '0.45 0.48 0.54');
      pushText(hx + 26, colY + 1, h.val, 'F2', 8.5, '0.125 0.141 0.192');
    });

    // Optional Description
    let footerBaseY = colY - 12;
    if (descLines.length > 0) {
      drawLine(48, footerBaseY, 564, footerBaseY, '0.93 0.94 0.95', 0.6);
      pushText(48, footerBaseY - 12, 'OBSERVAÇÕES', 'F2', 7.2, '0.45 0.48 0.54');
      descLines.forEach((line, lIdx) => {
        pushText(48, footerBaseY - 24 - lIdx * 11.5, line, 'F1', 8.5, '0.20 0.22 0.28');
      });
      footerBaseY -= 16 + descLines.length * 12;
    }

    // Entry Footer (Weather + Perception)
    drawLine(48, footerBaseY, 564, footerBaseY, '0.906 0.918 0.941', 0.65);
    const footTextY = footerBaseY - 13;
    drawCircle(52, footTextY + 3, 3, '0.894 0.718 0.184');
    pushText(60, footTextY, aw, 'F2', 8, '0.32 0.35 0.41');
    pushText(360, footTextY, `Percepção: ${uw}`, 'F1', 8, '0.32 0.35 0.41');

    y = cardBottom - 12;
  }

  // Insight Card ("LEITURA DO PERÍODO")
  const insightH = 62;
  if (y - insightH < 58) {
    startNewPage(false);
  }
  y -= 6;
  pushText(34, y, 'LEITURA DO PERÍODO', 'F2', 9.5, '0.25 0.29 0.35');
  pushText(438, y, 'Contexto para acompanhar os dados', 'F1', 8, '0.45 0.48 0.54');
  y -= 10;

  const insightBottom = y - insightH;
  drawRect(34, insightBottom, 544, insightH, '1 1 1', '0.851 0.871 0.906', true);
  drawRect(48, insightBottom + 24, 24, 24, '0.941 0.922 0.969');
  drawCircle(60, insightBottom + 36, 4.2, '0.447 0.314 0.631');

  const insightTitle =
    total < 5
      ? 'Mais registros ajudam a identificar padrões'
      : 'Boa consistência no acompanhamento do período';
  const insightBody =
    total < 5
      ? 'Este período contém poucos registros para estabelecer tendências confiáveis. Continue registrando humor, sono, hidratação e rotina.'
      : `Foram registrados ${total} momentos no período. Compare a variação do humor com horas de sono, hidratação e adesão à medicação.`;
  const insightLines = wrapPdfText(insightBody, 84);

  pushText(82, insightBottom + 40, insightTitle, 'F2', 9.5, '0.125 0.141 0.192');
  insightLines.slice(0, 2).forEach((l, idx) => {
    pushText(82, insightBottom + 26 - idx * 12, l, 'F1', 8.2, '0.45 0.48 0.54');
  });

  pages.push(cmds);

  // Add footers with page numbers
  const totalPages = pages.length;
  const pageStreams = pages.map((pageCmds, idx) => {
    const footer = [
      `q 0.906 0.918 0.941 RG 0.6 w 34 36 m 578 36 l S Q`,
      `BT /F1 8 Tf 0.57 0.60 0.65 rg 1 0 0 1 34 22 Tm (${encodePdfWinAnsi('IMPLUVIUM · Acompanhamento pessoal de humor e bem-estar')}) Tj ET`,
      `BT /F1 8 Tf 0.57 0.60 0.65 rg 1 0 0 1 516 22 Tm (${encodePdfWinAnsi(`Página ${idx + 1} de ${totalPages}`)}) Tj ET`,
    ];
    return [...pageCmds, ...footer].join('\n');
  });

  // Build PDF object table dynamically
  // 1: Catalog, 2: Pages, 3: F1 (Helvetica), 4: F2 (Helvetica-Bold)
  // Then for each page i: pageObjId = 5 + i*2, contentObjId = 6 + i*2
  const objs: string[] = [];
  const pageIds: number[] = [];

  for (let i = 0; i < totalPages; i++) {
    pageIds.push(5 + i * 2);
  }

  objs.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
  objs.push(`2 0 obj << /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >> endobj`);
  objs.push('3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj');
  objs.push('4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> endobj');

  for (let i = 0; i < totalPages; i++) {
    const pId = 5 + i * 2;
    const cId = 6 + i * 2;
    const stream = pageStreams[i];
    objs.push(
      `${pId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${cId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >> endobj`
    );
    objs.push(`${cId} 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function toBase64Url(str: string): string {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function sendMoodReportEmailWithPdf(params: {
  accessToken: string;
  toEmails: string[];
  subject: string;
  bodyText: string;
  pdfBytes: Uint8Array;
  fileName: string;
}): Promise<void> {
  const boundary = `imp_mail_${Date.now()}`;
  const pdfBase64 = uint8ToBase64(params.pdfBytes);
  const safeTo = sanitizeRecipientList(params.toEmails).join(', ');
  const safeSubject = sanitizeHeaderValue(params.subject);
  const safeFile = sanitizeMimeFilename(params.fileName, 'relatorio-humor.pdf');
  const mime = [
    `To: ${safeTo}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(safeSubject)))}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.bodyText,
    '',
    `--${boundary}`,
    `Content-Type: application/pdf; name="${safeFile.ascii}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${safeFile.ascii}"; filename*=UTF-8''${safeFile.encoded}`,
    '',
    pdfBase64,
    `--${boundary}--`,
  ].join('\r\n');

  const raw = toBase64Url(mime);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    throw new Error(
      'Não foi possível enviar o e-mail pelo Gmail. Reconecte a conta Google para autorizar envio de e-mail.'
    );
  }
}
