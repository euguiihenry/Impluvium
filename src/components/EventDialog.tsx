import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, Clock, Copy, ExternalLink, MapPin, Trash2, UserPlus, Video, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  fetchAccountContacts,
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
  const dialogRef = useRef<HTMLDialogElement>(null);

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

  useModalDialog(dialogRef, open, onClose);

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
    if (!acc?.accessToken) {
      setAccountContacts([]);
      return;
    }
    let cancelled = false;
    void fetchAccountContacts(acc.accessToken, acc.email).then((items) => {
      if (!cancelled) setAccountContacts(items);
    });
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
        dialogRef.current?.close();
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
      dialogRef.current?.close();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="event-dialog-title">
      <form className="dialog-inner" onSubmit={handleSubmit}>
        <div className="dialog-header">
          <h1 id="event-dialog-title">
            <Calendar size={17} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.35rem' }} />
            {editingEvent ? 'Editar Evento' : 'Novo Evento no Google Calendar'}
          </h1>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {createdDoneWithMeet && generatedMeetLink ? (
          <div className="event-meet-created-view">
            <div className="event-meet-link-box">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Video size={16} style={{ color: '#00897b', flexShrink: 0 }} />
                <strong>Reunião do Google Meet gerada!</strong>
              </div>
              <div className="event-meet-url-row">
                <code className="event-meet-code">{generatedMeetLink}</code>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleCopyMeetLink(generatedMeetLink)}
                >
                  {copiedMeet ? <Check size={13} /> : <Copy size={13} />}
                  {copiedMeet ? 'Copiado' : 'Copiar'}
                </button>
                <a
                  href={generatedMeetLink}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm btn-primary"
                >
                  <ExternalLink size={13} /> Abrir
                </a>
              </div>
              <span className="hint-text">
                Código da reunião: <strong>{generatedMeetLink.split('/').pop()}</strong>
              </span>
            </div>
            <div className="dialog-footer" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => dialogRef.current?.close()}
              >
                Concluir
              </button>
            </div>
          </div>
        ) : accountsWithWritable.length === 0 ? (
          <p className="hint-text">
            Conecte pelo menos uma conta Google na barra lateral do Calendário para criar ou editar eventos.
          </p>
        ) : (
          <>
            <div className="field">
              <label htmlFor="event-summary">Título do evento</label>
              <input
                id="event-summary"
                type="text"
                className="notion-title-input"
                placeholder="Ex: Daily, Alinhamento, Revisão RDM..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <div className="field">
                <label htmlFor="event-account-select">Conta Google</label>
                <select
                  id="event-account-select"
                  className="text-input"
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

              <div className="field">
                <label htmlFor="event-calendar-target">Calendário</label>
                <select
                  id="event-calendar-target"
                  className="text-input"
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
            </div>

            <div className="dialog-section">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="hint-text" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Clock size={14} /> Horário
                </span>
                <label className="ocr-chip-toggle">
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(e) => handleToggleAllDay(e.target.checked)}
                  />
                  Dia inteiro
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                <div className="field">
                  <label htmlFor="event-start">Início</label>
                  <input
                    id="event-start"
                    type={allDay ? 'date' : 'datetime-local'}
                    className="text-input"
                    value={startLocal}
                    onChange={(e) => handleStartLocalChange(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="event-end">Fim</label>
                  <input
                    id="event-end"
                    type={allDay ? 'date' : 'datetime-local'}
                    className="text-input"
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="field" style={{ position: 'relative' }}>
              <label htmlFor="event-location">
                <MapPin size={13} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.25rem' }} />
                Localização (opcional)
              </label>
              <input
                id="event-location"
                type="text"
                className="text-input"
                placeholder="Buscar endereço ou local..."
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
              />
              {showLocationSuggestions && locationSuggestions.length > 0 && (
                <ul className="location-suggestions-menu" role="listbox" aria-label="Sugestões de endereço">
                  {locationSuggestions.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        className="location-suggestion-item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          const full =
                            s.fullText || (s.secondary ? `${s.label}, ${s.secondary}` : s.label);
                          setLocation(full);
                          setLocationSuggestions([]);
                          setShowLocationSuggestions(false);
                        }}
                      >
                        <MapPin size={13} style={{ flexShrink: 0, color: 'var(--brand)' }} />
                        <div className="location-suggestion-text">
                          <span className="location-suggestion-main">{s.label}</span>
                          {s.secondary && (
                            <span className="location-suggestion-sub">{s.secondary}</span>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="field">
              <label className="event-meet-toggle">
                <input
                  type="checkbox"
                  checked={addGoogleMeet}
                  disabled={Boolean(editingEvent?.hangoutLink)}
                  onChange={(e) => setAddGoogleMeet(e.target.checked)}
                />
                <Video size={15} style={{ color: '#00897b' }} />
                <span>
                  {editingEvent?.hangoutLink
                    ? 'Videoconferência do Google Meet vinculada'
                    : 'Adicionar videoconferência do Google Meet'}
                </span>
              </label>

              {generatedMeetLink && (
                <div className="event-meet-link-box" style={{ marginTop: '0.45rem' }}>
                  <div className="event-meet-url-row">
                    <code className="event-meet-code">{generatedMeetLink}</code>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleCopyMeetLink(generatedMeetLink)}
                    >
                      {copiedMeet ? <Check size={13} /> : <Copy size={13} />}
                      {copiedMeet ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <span className="hint-text">
                    Código: <strong>{generatedMeetLink.split('/').pop()}</strong>
                  </span>
                </div>
              )}

              {addGoogleMeet && !generatedMeetLink && (
                <span className="hint-text" style={{ marginTop: '0.35rem', display: 'block' }}>
                  O link e código do Google Meet serão gerados e exibidos logo após criar o evento.
                </span>
              )}
            </div>

            <div className="field" style={{ position: 'relative' }}>
              <label htmlFor="event-attendees">
                <UserPlus size={13} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.25rem' }} />
                Convidados (opcional)
              </label>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <input
                  id="event-attendees"
                  type="text"
                  className="text-input"
                  autoComplete="off"
                  placeholder="Buscar contato ou digitar e-mail..."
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
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleAddAttendee}
                  disabled={!attendeeInput.trim()}
                >
                  Adicionar
                </button>
              </div>
              {showAttendeeSuggestions && filteredContactSuggestions.length > 0 && (
                <ul className="location-suggestions-menu" role="listbox" aria-label="Sugestões de contatos">
                  {filteredContactSuggestions.map((contact) => (
                    <li key={contact.email}>
                      <button
                        type="button"
                        className="location-suggestion-item"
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
                        <UserPlus size={13} style={{ flexShrink: 0, color: 'var(--brand)' }} />
                        <div className="location-suggestion-text">
                          <span className="location-suggestion-main">
                            {contact.name || contact.email}
                          </span>
                          {contact.name && (
                            <span className="location-suggestion-sub">{contact.email}</span>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {attendeeEmails.length > 0 && (
                <div className="event-attendees-chips">
                  {attendeeEmails.map((email) => (
                    <span key={email} className="event-attendee-chip">
                      <span>{email}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttendee(email)}
                        aria-label={`Remover ${email}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="event-desc">Descrição (opcional)</label>
              <textarea
                id="event-desc"
                className="text-input"
                rows={3}
                style={{ minHeight: '76px', resize: 'vertical' }}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="dialog-footer" style={{ justifyContent: editingEvent ? 'space-between' : 'flex-end' }}>
              {editingEvent && (
                <div>
                  {confirmingDelete ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                      onClick={handleDelete}
                      disabled={submitting}
                    >
                      <Trash2 size={14} /> Confirmar exclusão
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => setConfirmingDelete(true)}
                    >
                      <Trash2 size={14} /> Excluir
                    </button>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => dialogRef.current?.close()}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Salvando...' : editingEvent ? 'Salvar alterações' : 'Criar evento'}
                </button>
              </div>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
