import { useEffect, useRef, useState } from 'react';
import { Calendar as CalendarIcon, Clock, Maximize2, X } from 'lucide-react';
import type { GoogleAccountConnection } from '../../lib/googleCalendar';
import { formatMinutesHm, toYmd } from './calendarDateUtils';
import type { QuickAddDraft } from './calendarTypes';

interface QuickEventPopoverProps {
  draft: QuickAddDraft;
  accounts: GoogleAccountConnection[];
  defaultAccountId: string;
  defaultCalendarId: string;
  onClose: () => void;
  onSaveQuick: (params: {
    title: string;
    accountId: string;
    calendarId: string;
    date: Date;
    startMinutes: number;
    endMinutes: number;
    isAllDay: boolean;
  }) => Promise<void>;
  onExpandToInspector: (params: {
    title: string;
    date: Date;
    startMinutes: number;
    endMinutes: number;
  }) => void;
}

export function QuickEventPopover({
  draft,
  accounts,
  defaultAccountId,
  defaultCalendarId,
  onClose,
  onSaveQuick,
  onExpandToInspector,
}: QuickEventPopoverProps) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectedCalKey, setSelectedCalKey] = useState(
    `${defaultAccountId}::${defaultCalendarId}`,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [draft]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [onClose]);

  const calendarOptions = accounts.flatMap((acc) =>
    acc.calendars
      .filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer')
      .map((cal) => ({
        key: `${acc.id}::${cal.id}`,
        accountId: acc.id,
        calendarId: cal.id,
        label: cal.summary,
        color: cal.backgroundColor || '#4f8ef7',
      })),
  );

  // Position popover cleanly within viewport
  const popWidth = 310;
  const popHeight = 200;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let left = draft.anchorRect.left + draft.anchorRect.width + 8;
  if (left + popWidth > vw - 16) {
    left = Math.max(16, draft.anchorRect.left - popWidth - 8);
  }
  const top = Math.max(16, Math.min(vh - popHeight - 16, draft.anchorRect.top));

  const dateLabel = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(draft.date);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const finalTitle = title.trim() || '(Sem título)';
    const [accId, calId] = selectedCalKey.split('::');
    setSaving(true);
    try {
      await onSaveQuick({
        title: finalTitle,
        accountId: accId || defaultAccountId,
        calendarId: calId || defaultCalendarId,
        date: draft.date,
        startMinutes: draft.startMinutes,
        endMinutes: draft.endMinutes,
        isAllDay: Boolean(draft.isAllDay),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={popoverRef}
      className="cal-quick-popover"
      style={{ top: `${top}px`, left: `${left}px` }}
      role="dialog"
      aria-label="Criar evento rápido"
    >
      <form onSubmit={handleSubmit}>
        <div className="cal-quick-head">
          <span className="cal-quick-badge">Novo evento</span>
          <div className="cal-quick-head-actions">
            <button
              type="button"
              className="icon-btn"
              title="Abrir painel completo"
              aria-label="Abrir painel completo"
              onClick={() =>
                onExpandToInspector({
                  title: title.trim(),
                  date: draft.date,
                  startMinutes: draft.startMinutes,
                  endMinutes: draft.endMinutes,
                })
              }
            >
              <Maximize2 size={13} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Fechar (Esc)"
              aria-label="Fechar"
              onClick={onClose}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <input
          ref={inputRef}
          type="text"
          className="cal-quick-title-input"
          placeholder="Adicionar título..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <div className="cal-quick-meta">
          <div className="cal-quick-meta-row">
            <Clock size={13} />
            <span>
              {dateLabel} ·{' '}
              {draft.isAllDay
                ? 'Dia todo'
                : `${formatMinutesHm(draft.startMinutes)} – ${formatMinutesHm(draft.endMinutes)}`}
            </span>
          </div>

          {calendarOptions.length > 0 && (
            <div className="cal-quick-meta-row">
              <CalendarIcon size={13} />
              <select
                className="cal-quick-cal-select"
                value={selectedCalKey}
                onChange={(e) => setSelectedCalKey(e.target.value)}
                aria-label={`Calendário para ${toYmd(draft.date)}`}
              >
                {calendarOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="cal-quick-footer">
          <button
            type="button"
            className="btn-ghost cal-quick-more-btn"
            onClick={() =>
              onExpandToInspector({
                title: title.trim(),
                date: draft.date,
                startMinutes: draft.startMinutes,
                endMinutes: draft.endMinutes,
              })
            }
          >
            Mais opções
          </button>
          <button type="submit" className="btn-primary cal-quick-save-btn" disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
  );
}
