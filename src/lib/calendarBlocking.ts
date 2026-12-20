import {
  resolveEventColor,
  type GoogleCalendarEventItem,
  type GoogleCalendarItem,
} from './googleCalendar';
import { isRatioMirrorEvent } from './ratioCalendarMirror';

export interface DisplayCalendarEvent extends GoogleCalendarEventItem {
  /** Shadow "Busy" events in other calendars that block this exact slot */
  blockedShadows: GoogleCalendarEventItem[];
}

/**
 * Sorts any array of GoogleCalendarItem alphabetically (pt-BR, case-insensitive).
 */
export function sortCalendarsAlphabetically<T extends Pick<GoogleCalendarItem, 'summary'>>(
  calendars: T[]
): T[] {
  return [...calendars].sort((a, b) =>
    (a.summary || '').localeCompare(b.summary || '', 'pt-BR', { sensitivity: 'base' })
  );
}

export function isBusyBlockSummary(summary?: string): boolean {
  const s = (summary || '').trim();
  if (!s) return false;
  return /^(busy|ocupado|bloqueado|auto-?block)(\b|\s*[-–:(])/i.test(s);
}

function getEventWindowKey(ev: GoogleCalendarEventItem): string | null {
  if (ev.start.dateTime && ev.end.dateTime) {
    // Round to nearest minute so 000ms differences still match
    const sMin = Math.round(new Date(ev.start.dateTime).getTime() / 60_000);
    const eMin = Math.round(new Date(ev.end.dateTime).getTime() / 60_000);
    return `timed:${sMin}:${eMin}`;
  }
  if (ev.start.date) {
    const e = ev.end.date || ev.start.date;
    return `allday:${ev.start.date}:${e}`;
  }
  return null;
}

/**
 * Merges shadow "Busy" / blocked events from other calendars onto their primary source event
 * so duplicate Busy cards don't clutter lists/grids, while preserving them in `blockedShadows`
 * so the card can show Notion Calendar's multi-color stripes and allow editing each block!
 * Standalone Busy events (with no matching primary event visible) remain visible & editable.
 */
export function mergeBlockedEvents(
  rawEvents: GoogleCalendarEventItem[]
): DisplayCalendarEvent[] {
  if (rawEvents.length === 0) return [];

  const byId = new Map<string, DisplayCalendarEvent>();
  const primaryByWindow = new Map<string, DisplayCalendarEvent[]>();
  const busyCandidates: GoogleCalendarEventItem[] = [];
  const standaloneResult: DisplayCalendarEvent[] = [];

  // Pass 1: separate non-busy primary events from busy block candidates
  for (const ev of rawEvents) {
    if (isRatioMirrorEvent(ev)) continue;
    const linkedSourceId = ev.extendedProperties?.private?.impluviumBlockedFromId;
    if (linkedSourceId || isBusyBlockSummary(ev.summary)) {
      busyCandidates.push(ev);
    } else {
      const wrapped: DisplayCalendarEvent = { ...ev, blockedShadows: [] };
      byId.set(ev.id, wrapped);
      standaloneResult.push(wrapped);
      const key = getEventWindowKey(ev);
      if (key) {
        const list = primaryByWindow.get(key) ?? [];
        list.push(wrapped);
        primaryByWindow.set(key, list);
      }
    }
  }

  // Pass 2: attach busy blocks to matching primary event on a different calendar, or keep standalone
  for (const busyEv of busyCandidates) {
    const explicitSourceId = busyEv.extendedProperties?.private?.impluviumBlockedFromId;
    if (explicitSourceId && byId.has(explicitSourceId)) {
      byId.get(explicitSourceId)!.blockedShadows.push(busyEv);
      continue;
    }

    const key = getEventWindowKey(busyEv);
    const matches = key ? primaryByWindow.get(key) : undefined;
    const host = matches?.find((p) => p.calendarId !== busyEv.calendarId);
    if (host) {
      host.blockedShadows.push(busyEv);
    } else {
      standaloneResult.push({ ...busyEv, blockedShadows: [] });
    }
  }

  return standaloneResult;
}

export function getBlockedStripeColors(ev: DisplayCalendarEvent): string[] {
  const seen = new Set<string>();
  const colors: string[] = [];
  for (const shadow of ev.blockedShadows) {
    const c = shadow.calendarColor || resolveEventColor(shadow);
    if (!seen.has(c)) {
      seen.add(c);
      colors.push(c);
    }
  }
  return colors;
}
