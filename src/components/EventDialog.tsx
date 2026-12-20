import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Copy, ExternalLink, MapPin, Trash2, UserPlus, Video, X } from 'lucide-react';
import {
  Alert,
  Button,
  Chip,
  Input,
  Label,
  Switch,
  TextArea,
  TextField,
} from '@heroui/react';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
import { ConfirmDialog } from './dialogs/ConfirmDialog';
import { FormSection } from './dialogs/FormSection';
import { FieldRow } from './dialogs/FieldRow';
import {
  fetchAccountContacts,
  getValidGoogleAccessToken,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
  type GoogleContactSuggestion,
} from '../lib/googleCalendar';
import { sortCalendarsAlphabetically } from '../lib/calendarBlocking';

interface EventDialogProps {
  open: boolean;
  accounts: GoogleAccountConnection[];
  editingEvent: GoogleCalendarEventItem | null;
  initialDateTimeLocal?: string; // YYYY-MM-DDTHH:mm
  onClose: () => void;
  onSaveEvent: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent: (event: GoogleCalendarEventItem) => Promise<void>;
}

function toLocalInput(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

interface LocationSuggestion {
  id: string;
  label: string;
  secondary?: string;
  fullText?: string;
}

function extractTypedStreetNumber(query: string): {
  streetQuery: string;
  typedNumber: string | null;
} {
  // Match a trailing or comma-separated street number, e.g. "Av Paulista, 1000" or "Rua X 123A"
  const match = query.match(/^(.*?)[,\s]+(\d{1,5}[a-zA-Z]?)\s*$/);
  if (!match) return { streetQuery: query, typedNumber: null };
  const streetPart = match[1].trim();
  // Ensure the street part actually has letters (so pure CEP/numbers aren't stripped)
  if (!/[a-zA-ZÀ-ÿ]{2,}/.test(streetPart)) {
    return { streetQuery: query, typedNumber: null };
  }
  return { streetQuery: streetPart, typedNumber: match[2].trim() };
}

async function fetchLocationSuggestions(
  query: string,
  signal: AbortSignal
): Promise<LocationSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const { streetQuery, typedNumber } = extractTypedStreetNumber(q);

  const mapsKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();
  if (mapsKey) {
    try {
      const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsKey,
        },
        body: JSON.stringify({
          input: q,
          languageCode: 'pt-BR',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          suggestions?: Array<{
            placePrediction?: {
              placeId?: string;
              text?: { text?: string };
              structuredFormat?: {
                mainText?: { text?: string };
                secondaryText?: { text?: string };
              };
            };
          }>;
        };
        const items = (data.suggestions ?? [])
          .map((s) => s.placePrediction)
          .filter((p): p is NonNullable<typeof p> => Boolean(p?.text?.text))
          .map((p, idx) => {
            const rawMain = p.structuredFormat?.mainText?.text || p.text!.text!;
            const rawSecondary = p.structuredFormat?.secondaryText?.text;
            let full = p.text!.text!;
            let label = rawMain;
            if (typedNumber && !new RegExp(`\\b${typedNumber}\\b`, 'i').test(full)) {
              label = `${rawMain}, ${typedNumber}`;
              full = rawSecondary ? `${label} - ${rawSecondary}` : label;
            }
            return {
              id: p.placeId || `gmaps-${idx}`,
              label,
              secondary: rawSecondary,
              fullText: full,
            };
          });
        if (items.length > 0) return items;
      }
    } catch {
      if (signal.aborted) return [];
    }
  }

  // Fallback autocomplete (OpenStreetMap Nominatim) when VITE_GOOGLE_MAPS_API_KEY is not set
  const queryNominatim = async (searchStr: string) => {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(searchStr)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    return (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      address?: {
        road?: string;
        pedestrian?: string;
        house_number?: string;
        suburb?: string;
        neighbourhood?: string;
        city?: string;
        town?: string;
        municipality?: string;
        state?: string;
      };
    }>;
  };

  try {
    let data = await queryNominatim(q);
    if (data.length === 0 && typedNumber && streetQuery !== q) {
      data = await queryNominatim(streetQuery);
    }
    return data.map((item) => {
      const addr = item.address;
      const road = addr?.road || addr?.pedestrian;
      const num = addr?.house_number || typedNumber;
      const parts = item.display_name.split(',').map((s) => s.trim());

      let label = road
        ? num
          ? `${road}, ${num}`
          : road
        : parts.slice(0, 2).join(', ');

      if (!road && typedNumber && !new RegExp(`\\b${typedNumber}\\b`, 'i').test(label)) {
        label = `${parts[0] || label}, ${typedNumber}`;
      }

      const city = addr?.city || addr?.town || addr?.municipality;
      const suburb = addr?.suburb || addr?.neighbourhood;
      const secondaryParts = [suburb, city, addr?.state].filter(Boolean);
      const secondary =
        secondaryParts.length > 0
          ? secondaryParts.join(', ')
          : parts.slice(2, 5).join(', ');

      return {
        id: `osm-${item.place_id}`,
        label,
        secondary,
        fullText: secondary ? `${label} - ${secondary}` : label,
      };
    });
  } catch {
    return [];
  }
}

export function EventDialog({
  open,
  accounts,
  editingEvent,
  initialDateTimeLocal,
  onClose,
  onSaveEvent,
  onDeleteEvent,
}: EventDialogProps) {
  const accountsWithWritable = useMemo(() => {
    return accounts
      .map((acc) => ({
        accountId: acc.id,
        accountEmail: acc.email,
        accountName: acc.name,
        calendars: sortCalendarsAlphabetically(acc.calendars).filter(
          (cal) => cal.accessRole === 'owner' || cal.accessRole === 'writer' || cal.primary
        ),
      }))
      .filter((a) => a.calendars.length > 0);
  }, [accounts]);

  const [summary, setSummary] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [selectedCalendarId, setSelectedCalendarId] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [location, setLocation] = useState('');
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSuggestion[]>([]);
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false);
  const [addGoogleMeet, setAddGoogleMeet] = useState(false);
  const [generatedMeetLink, setGeneratedMeetLink] = useState<string | null>(null);
  const [createdDoneWithMeet, setCreatedDoneWithMeet] = useState(false);
  const [copiedMeet, setCopiedMeet] = useState(false);
  const [attendeeEmails, setAttendeeEmails] = useState<string[]>([]);
  const [attendeeInput, setAttendeeInput] = useState('');
  const [accountContacts, setAccountContacts] = useState<GoogleContactSuggestion[]>([]);
  const [showAttendeeSuggestions, setShowAttendeeSuggestions] = useState(false);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const calendarsForSelectedAccount = useMemo(() => {
    return (
      accountsWithWritable.find((a) => a.accountId === selectedAccountId)?.calendars ?? []
    );
  }, [accountsWithWritable, selectedAccountId]);

  // Modal lifecycle managed by ResponsiveModal

  useEffect(() => {
    if (!open) return;
    setConfirmingDelete(false);
    setLocationSuggestions([]);
    setShowLocationSuggestions(false);
    setCreatedDoneWithMeet(false);
    setCopiedMeet(false);

    if (editingEvent) {
      setSummary(editingEvent.summary || '');
      setSelectedAccountId(editingEvent.accountId);
      setSelectedCalendarId(editingEvent.calendarId);
      const isAllDay = Boolean(editingEvent.start.date && !editingEvent.start.dateTime);
      setAllDay(isAllDay);
      if (isAllDay) {
        setStartLocal(editingEvent.start.date || '');
        // Google all-day end date is exclusive
        const endDate = editingEvent.end.date ? new Date(`${editingEvent.end.date}T00:00:00`) : new Date();
        endDate.setDate(endDate.getDate() - 1);
        setEndLocal(endDate.toISOString().slice(0, 10));
      } else {
        const s = editingEvent.start.dateTime ? new Date(editingEvent.start.dateTime) : new Date();
        const e = editingEvent.end.dateTime
          ? new Date(editingEvent.end.dateTime)
          : new Date(s.getTime() + 60 * 60_000);
        setStartLocal(toLocalInput(s));
        setEndLocal(toLocalInput(e));
      }
      setLocation(editingEvent.location || '');
      setAddGoogleMeet(Boolean(editingEvent.hangoutLink));
      setGeneratedMeetLink(editingEvent.hangoutLink || null);
      setAttendeeEmails((editingEvent.attendees ?? []).map((a) => a.email).filter(Boolean));
      setAttendeeInput('');
      setDescription(editingEvent.description || '');
    } else {
      setSummary('');
      const firstAcc = accountsWithWritable[0];
      setSelectedAccountId(firstAcc?.accountId || '');
      setSelectedCalendarId(firstAcc?.calendars[0]?.id || '');
      setAllDay(false);
      const start = initialDateTimeLocal ? new Date(initialDateTimeLocal) : new Date();
      if (!initialDateTimeLocal) {
        start.setMinutes(0, 0, 0);
        start.setHours(start.getHours() + 1);
      }
      const end = new Date(start.getTime() + 60 * 60_000);
      setStartLocal(toLocalInput(start));
      setEndLocal(toLocalInput(end));
      setLocation('');
      setAddGoogleMeet(false);
      setGeneratedMeetLink(null);
      setAttendeeEmails([]);
      setAttendeeInput('');
      setDescription('');
    }
  }, [open, editingEvent, initialDateTimeLocal, accountsWithWritable]);

  // Debounced Google Maps / Places autocomplete for Location field
  useEffect(() => {
    if (!open || !showLocationSuggestions || location.trim().length < 3) {
      setLocationSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchLocationSuggestions(location, ctrl.signal).then((items) => {
        if (!ctrl.signal.aborted) {
          setLocationSuggestions(items);
        }
      });
    }, 280);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, location, showLocationSuggestions]);

  // Fetch contacts related to the selected Google account
  useEffect(() => {
    if (!open || !selectedAccountId) {
      setAccountContacts([]);
      return;
    }
    const acc = accounts.find((a) => a.id === selectedAccountId);
    if (!acc) {
      setAccountContacts([]);
      return;
    }
    let cancelled = false;
    void getValidGoogleAccessToken(acc)
      .then((token) => fetchAccountContacts(token, acc.email))
      .then((items) => {
        if (!cancelled) setAccountContacts(items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, selectedAccountId, accounts]);

  const filteredContactSuggestions = useMemo(() => {
    const selectedSet = new Set(attendeeEmails.map((e) => e.toLowerCase()));
    const q = attendeeInput.trim().toLowerCase();
    return accountContacts
      .filter((c) => !selectedSet.has(c.email.toLowerCase()))
      .filter((c) => {
        if (!q) return true;
        return (
          c.email.toLowerCase().includes(q) ||
          (c.name || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [accountContacts, attendeeEmails, attendeeInput]);

  const handleAccountChange = (nextAccountId: string) => {
    setSelectedAccountId(nextAccountId);
    const acc = accountsWithWritable.find((a) => a.accountId === nextAccountId);
    const primaryCal = acc?.calendars.find((c) => c.primary) ?? acc?.calendars[0];
    setSelectedCalendarId(primaryCal?.id || '');
  };

  const handleToggleAllDay = (next: boolean) => {
    setAllDay(next);
    if (next) {
      setStartLocal((prev) => prev.slice(0, 10));
      setEndLocal((prev) => prev.slice(0, 10));
    } else {
      setStartLocal((prev) => (prev.length === 10 ? `${prev}T09:00` : prev));
      setEndLocal((prev) => (prev.length === 10 ? `${prev}T10:00` : prev));
    }
  };

  const handleStartLocalChange = (nextStart: string) => {
    if (!nextStart) {
      setStartLocal(nextStart);
      return;
    }
    if (allDay) {
      const prevStartMs = new Date(`${startLocal.slice(0, 10)}T00:00:00`).getTime();
      const prevEndMs = new Date(`${(endLocal || startLocal).slice(0, 10)}T00:00:00`).getTime();
      const nextStartMs = new Date(`${nextStart.slice(0, 10)}T00:00:00`).getTime();
      const diffMs = prevEndMs - prevStartMs;
      setStartLocal(nextStart);
      if (Number.isFinite(diffMs) && diffMs >= 0 && Number.isFinite(nextStartMs)) {
        const nextEnd = new Date(nextStartMs + diffMs);
        setEndLocal(nextEnd.toISOString().slice(0, 10));
      }
      return;
    }

    const prevStartMs = new Date(startLocal).getTime();
    const prevEndMs = new Date(endLocal).getTime();
    const nextStartMs = new Date(nextStart).getTime();
    const durMs = prevEndMs - prevStartMs;
    setStartLocal(nextStart);
    if (Number.isFinite(durMs) && durMs > 0 && Number.isFinite(nextStartMs)) {
      setEndLocal(toLocalInput(new Date(nextStartMs + durMs)));
    }
  };

  const parseValidEmails = (raw: string): string[] =>
    raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));

  const handleAddAttendee = () => {
    const incoming = parseValidEmails(attendeeInput);
    if (incoming.length === 0) return;
    setAttendeeEmails((prev) => {
      const existing = new Set(prev.map((e) => e.toLowerCase()));
      const next = [...prev];
      for (const email of incoming) {
        if (!existing.has(email)) {
          existing.add(email);
          next.push(email);
        }
      }
      return next;
    });
    setAttendeeInput('');
  };

  const handleRemoveAttendee = (emailToRemove: string) => {
    setAttendeeEmails((prev) => prev.filter((e) => e !== emailToRemove));
  };

  const handleCopyMeetLink = (url: string) => {
    void navigator.clipboard.writeText(url);
    setCopiedMeet(true);
    window.setTimeout(() => setCopiedMeet(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || !selectedAccountId || !selectedCalendarId) return;

    const pendingEmails = parseValidEmails(attendeeInput);
    const mergedAttendees = Array.from(
      new Set([...attendeeEmails.map((em) => em.toLowerCase()), ...pendingEmails])
    );

    setSubmitting(true);
    try {
      const result = await onSaveEvent({
        accountId: selectedAccountId,
        calendarId: selectedCalendarId,
        eventId: editingEvent?.id,
        payload: {
          summary: summary.trim(),
          description: description.trim() || undefined,
          location: location.trim() || undefined,
          attendeeEmails: mergedAttendees.length > 0 ? mergedAttendees : undefined,
          addGoogleMeet: addGoogleMeet && !editingEvent?.hangoutLink ? true : undefined,
          allDay,
          startLocal,
          endLocal: endLocal || startLocal,
        },
      });
      const meetUrl = result && 'hangoutLink' in result ? result.hangoutLink : undefined;
      if (!editingEvent && meetUrl) {
        setGeneratedMeetLink(meetUrl);
        setCreatedDoneWithMeet(true);
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingEvent) return;
    setSubmitting(true);
    try {
      await onDeleteEvent(editingEvent);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <ResponsiveModal
        isOpen={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        title={editingEvent ? 'Editar Evento' : 'Novo Evento no Google Calendar'}
        size="lg"
        footer={
          createdDoneWithMeet && generatedMeetLink ? (
            <div className="flex w-full justify-end">
              <Button variant="primary" onPress={onClose} className="rounded-xl font-semibold">
                Concluir
              </Button>
            </div>
          ) : accountsWithWritable.length > 0 ? (
            <div className="flex w-full items-center justify-between gap-2">
              <div>
                {editingEvent && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    isDisabled={submitting}
                    onPress={() => setConfirmingDelete(true)}
                    className="gap-1.5 rounded-xl text-danger hover:bg-danger/10"
                  >
                    <Trash2 size={14} />
                    <span>Excluir</span>
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onPress={onClose}
                  className="rounded-xl"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  form="event-dialog-form"
                  variant="primary"
                  isPending={submitting}
                  isDisabled={submitting}
                  className="rounded-xl font-semibold"
                >
                  {submitting
                    ? 'Salvando…'
                    : editingEvent
                      ? 'Salvar alterações'
                      : 'Criar evento'}
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {createdDoneWithMeet && generatedMeetLink ? (
          <div className="space-y-4">
            <Alert status="success" className="rounded-lg">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Reunião do Google Meet gerada!</Alert.Title>
                <Alert.Description>
                  Código da reunião: <strong>{generatedMeetLink.split('/').pop()}</strong>
                </Alert.Description>
              </Alert.Content>
            </Alert>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-secondary p-3">
              <code className="truncate text-xs font-mono text-foreground">
                {generatedMeetLink}
              </code>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onPress={() => handleCopyMeetLink(generatedMeetLink)}
                  className="gap-1.5 rounded-xl"
                >
                  {copiedMeet ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedMeet ? 'Copiado' : 'Copiar'}</span>
                </Button>
                <a
                  href={generatedMeetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-foreground"
                >
                  <ExternalLink size={13} />
                  <span>Abrir</span>
                </a>
              </div>
            </div>
          </div>
        ) : accountsWithWritable.length === 0 ? (
          <p className="text-sm text-muted">
            Conecte pelo menos uma conta Google na barra lateral do Calendário para criar ou editar eventos.
          </p>
        ) : (
          <form id="event-dialog-form" onSubmit={handleSubmit} className="space-y-5">
            <TextField isRequired value={summary} onChange={setSummary}>
              <Label htmlFor="event-summary">Título do evento</Label>
              <Input
                id="event-summary"
                autoFocus
                placeholder="Ex: Daily, Alinhamento, Revisão RDM…"
                className="w-full text-base font-medium"
              />
            </TextField>

            <FieldRow cols={2}>
              <div className="space-y-1">
                <label htmlFor="event-account-select" className="text-xs font-medium text-muted">
                  Conta Google
                </label>
                <select
                  id="event-account-select"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground disabled:opacity-60"
                  value={selectedAccountId}
                  onChange={(e) => handleAccountChange(e.target.value)}
                  disabled={Boolean(editingEvent)}
                >
                  {accountsWithWritable.map((acc) => (
                    <option key={acc.accountId} value={acc.accountId}>
                      {acc.accountEmail}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="event-calendar-target" className="text-xs font-medium text-muted">
                  Calendário
                </label>
                <select
                  id="event-calendar-target"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground disabled:opacity-60"
                  value={selectedCalendarId}
                  onChange={(e) => setSelectedCalendarId(e.target.value)}
                  disabled={Boolean(editingEvent)}
                >
                  {calendarsForSelectedAccount.map((cal) => (
                    <option key={cal.id} value={cal.id}>
                      {cal.summary}
                    </option>
                  ))}
                </select>
              </div>
            </FieldRow>

            <FormSection title="Quando">
              <div className="rounded-xl bg-surface-secondary p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
                    <Clock size={14} /> Horário
                  </span>
                  <Switch isSelected={allDay} onChange={handleToggleAllDay}>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                    <Switch.Content>
                      <Label className="text-xs">Dia inteiro</Label>
                    </Switch.Content>
                  </Switch>
                </div>

                <FieldRow cols={2}>
                  <div className="space-y-1">
                    <label htmlFor="event-start" className="text-xs font-medium text-muted">
                      Início
                    </label>
                    <input
                      id="event-start"
                      type={allDay ? 'date' : 'datetime-local'}
                      className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground"
                      value={startLocal}
                      onChange={(e) => handleStartLocalChange(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="event-end" className="text-xs font-medium text-muted">
                      Fim
                    </label>
                    <input
                      id="event-end"
                      type={allDay ? 'date' : 'datetime-local'}
                      className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground"
                      value={endLocal}
                      onChange={(e) => setEndLocal(e.target.value)}
                      required
                    />
                  </div>
                </FieldRow>
              </div>
            </FormSection>

            <FormSection title="Onde e Videoconferência">
              <div className="relative space-y-1">
                <label htmlFor="event-location" className="inline-flex items-center gap-1 text-xs font-medium text-muted">
                  <MapPin size={13} /> Localização (opcional)
                </label>
                <Input
                  id="event-location"
                  type="text"
                  placeholder="Buscar endereço ou local…"
                  autoComplete="off"
                  value={location}
                  onFocus={() => setShowLocationSuggestions(true)}
                  onBlur={() => {
                    window.setTimeout(() => setShowLocationSuggestions(false), 180);
                  }}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    setShowLocationSuggestions(true);
                  }}
                  className="w-full"
                />
                {showLocationSuggestions && locationSuggestions.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Sugestões de endereço"
                    className="absolute inset-x-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-xl bg-overlay p-1.5 shadow-lg"
                  >
                    {locationSuggestions.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          className="flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-surface-secondary"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            const full =
                              s.fullText || (s.secondary ? `${s.label}, ${s.secondary}` : s.label);
                            setLocation(full);
                            setLocationSuggestions([]);
                            setShowLocationSuggestions(false);
                          }}
                        >
                          <MapPin size={14} className="mt-0.5 shrink-0 text-accent" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{s.label}</p>
                            {s.secondary && (
                              <p className="truncate text-xs text-muted">{s.secondary}</p>
                            )}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <Switch
                  isSelected={addGoogleMeet}
                  isDisabled={Boolean(editingEvent?.hangoutLink)}
                  onChange={setAddGoogleMeet}
                >
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                  <Switch.Content>
                    <Label className="inline-flex items-center gap-1.5 text-sm">
                      <Video size={15} className="text-success" />
                      <span>
                        {editingEvent?.hangoutLink
                          ? 'Videoconferência do Google Meet vinculada'
                          : 'Adicionar videoconferência do Google Meet'}
                      </span>
                    </Label>
                  </Switch.Content>
                </Switch>

                {generatedMeetLink && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-secondary p-2.5">
                    <code className="truncate text-xs font-mono text-foreground">
                      {generatedMeetLink}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onPress={() => handleCopyMeetLink(generatedMeetLink)}
                      className="gap-1 rounded-xl"
                    >
                      {copiedMeet ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedMeet ? 'Copiado' : 'Copiar'}</span>
                    </Button>
                  </div>
                )}

                {addGoogleMeet && !generatedMeetLink && (
                  <p className="text-xs text-muted">
                    O link e código do Google Meet serão gerados e exibidos logo após criar o evento.
                  </p>
                )}
              </div>
            </FormSection>

            <FormSection title="Participantes e Descrição">
              <div className="relative space-y-2">
                <label htmlFor="event-attendees" className="inline-flex items-center gap-1 text-xs font-medium text-muted">
                  <UserPlus size={13} /> Convidados (opcional)
                </label>
                <div className="flex gap-2">
                  <Input
                    id="event-attendees"
                    type="text"
                    autoComplete="off"
                    placeholder="Buscar contato ou digitar e-mail…"
                    value={attendeeInput}
                    onFocus={() => setShowAttendeeSuggestions(true)}
                    onBlur={() => {
                      window.setTimeout(() => setShowAttendeeSuggestions(false), 180);
                    }}
                    onChange={(e) => {
                      setAttendeeInput(e.target.value);
                      setShowAttendeeSuggestions(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddAttendee();
                      }
                    }}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onPress={handleAddAttendee}
                    isDisabled={!attendeeInput.trim()}
                    className="rounded-xl"
                  >
                    Adicionar
                  </Button>
                </div>

                {showAttendeeSuggestions && filteredContactSuggestions.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Sugestões de contatos"
                    className="absolute inset-x-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-xl bg-overlay p-1.5 shadow-lg"
                  >
                    {filteredContactSuggestions.map((contact) => (
                      <li key={contact.email}>
                        <button
                          type="button"
                          className="flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-surface-secondary"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setAttendeeEmails((prev) =>
                              prev.some((em) => em.toLowerCase() === contact.email.toLowerCase())
                                ? prev
                                : [...prev, contact.email]
                            );
                            setAttendeeInput('');
                          }}
                        >
                          <UserPlus size={14} className="mt-0.5 shrink-0 text-accent" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {contact.name || contact.email}
                            </p>
                            {contact.name && (
                              <p className="truncate text-xs text-muted">{contact.email}</p>
                            )}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {attendeeEmails.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {attendeeEmails.map((email) => (
                      <Chip key={email} size="sm" variant="soft" className="gap-1 bg-surface-tertiary text-foreground">
                        <span>{email}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttendee(email)}
                          aria-label={`Remover ${email}`}
                          className="ml-0.5 rounded-full hover:text-danger"
                        >
                          <X size={12} />
                        </button>
                      </Chip>
                    ))}
                  </div>
                )}
              </div>

              <TextField value={description} onChange={setDescription}>
                <Label htmlFor="event-desc">Descrição (opcional)</Label>
                <TextArea
                  id="event-desc"
                  rows={3}
                  placeholder="Pauta, links ou observações…"
                  className="w-full"
                />
              </TextField>
            </FormSection>
          </form>
        )}
      </ResponsiveModal>

      <ConfirmDialog
        isOpen={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title="Excluir evento?"
        message="Esta ação removerá o evento do Google Calendar e não pode ser desfeita."
        confirmLabel="Excluir evento"
        variant="danger"
        isPending={submitting}
        onConfirm={handleDelete}
      />
    </>
  );
}
