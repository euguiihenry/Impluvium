import type {
  CalendarEventPayload,
  GoogleAccountConnection,
  GoogleCalendarEventItem,
} from '../../lib/googleCalendar';
import type { DisplayCalendarEvent } from '../../lib/calendarBlocking';

export type CalendarViewMode = 'week' | 'day' | 'month';

export interface CalendarModuleProps {
  accounts: GoogleAccountConnection[];
  hasGoogleClientId: boolean;
  onConnectAccount: (loginHint?: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => void;
  onToggleCalendarVisibility: (accountId: string, calendarId: string) => void;
  onCreateOrUpdateEvent: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    sourceAccountId?: string;
    sourceCalendarId?: string;
    targetEventIdForRecurrence?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent: (event: GoogleCalendarEventItem) => Promise<void>;
  onOpenSettings: () => void;
  onRefreshAccounts?: () => void;
  focusEventRequest?: { event: DisplayCalendarEvent; nonce: number } | null;
  getEventAlarmOffset?: (eventId: string) => number | null;
  onChangeEventAlarm?: (event: DisplayCalendarEvent, offsetMinutes: number | null) => void;
  prefs?: { viewMode?: CalendarViewMode; panelOpen?: boolean };
  onPrefsChange?: (next: { viewMode: CalendarViewMode; panelOpen: boolean }) => void;
}

export interface DragInteraction {
  mode: 'move' | 'resize';
  event: DisplayCalendarEvent;
  originClientX: number;
  originClientY: number;
  grabOffsetMinutes: number;
  origStartMinutes: number;
  origDurationMinutes: number;
  currentDayIndex: number;
  currentStartMinutes: number;
  currentDurationMinutes: number;
  hasMoved: boolean;
}

export interface QuickAddDraft {
  date: Date;
  startMinutes: number;
  endMinutes: number;
  isAllDay?: boolean;
  anchorRect: { top: number; left: number; width: number; height: number };
}
