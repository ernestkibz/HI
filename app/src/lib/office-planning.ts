/** HI-owned calendar/task model, recurrence expansion and iCalendar interchange. */

export type TaskStatus = 'todo' | 'in-progress' | 'done';
export type TaskPriority = 'high' | 'medium' | 'low';

export interface CalendarInfo {
  id: string;
  name: string;
  color: string;
  visible: boolean;
}

export interface RecurrenceRule {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  weekdays?: number[];
  count?: number;
  until?: string;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  description: string;
  location: string;
  start: string;
  end: string;
  allDay: boolean;
  recurrence?: RecurrenceRule;
  exdates?: string[];
  seriesId?: string;
  recurrenceId?: string;
}

export interface CalendarStore {
  version: 1;
  calendars: CalendarInfo[];
  events: CalendarEvent[];
}

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  due: string;
  priority: TaskPriority;
  status: TaskStatus;
  description: string;
  subtasks: TaskSubtask[];
  assignee: string;
  tags: string[];
  recurrence?: RecurrenceRule;
  seriesId?: string;
  recurrenceId?: string;
}

export interface TaskStore {
  version: 1;
  tasks: Task[];
}

export interface CalendarOccurrence {
  event: CalendarEvent;
  occurrenceId: string;
  start: string;
  end: string;
  allDay: boolean;
  initialStart: string;
}

const DAY_MS = 86_400_000;
const MAX_OCCURRENCES = 100_000;

export const CALENDAR_PALETTE = ['#c47a3c', '#5b8fb9', '#6b9e78', '#a76a9e', '#c2a83e'];

export function createCalendarStore(): CalendarStore {
  return {
    version: 1,
    calendars: [{ id: 'calendar-personal', name: 'Personal', color: CALENDAR_PALETTE[0], visible: true }],
    events: [],
  };
}

export function createTaskStore(): TaskStore {
  return { version: 1, tasks: [] };
}

export function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseLocalDateTime(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec((value || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] || 0);
  const minute = Number(match[5] || 0);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return null;
  }
  return date;
}

export function localDateTimeKey(date: Date): string {
  return `${dateKey(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function recurrenceUntilDate(rule: RecurrenceRule | undefined): Date | null {
  if (!rule?.until) return null;
  const value = rule.until;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const start = parseLocalDateTime(`${value}T23:59`);
    return start;
  }
  return parseLocalDateTime(value);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function startOfWeek(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), 0, 0);
  const day = copy.getDay();
  copy.setDate(copy.getDate() - ((day + 6) % 7));
  return copy;
}

function makeCandidate(base: Date, year: number, month: number, day: number): Date | null {
  const candidate = new Date(year, month, day, base.getHours(), base.getMinutes(), 0, 0);
  if (candidate.getFullYear() !== year || candidate.getMonth() !== month || candidate.getDate() !== day) return null;
  return candidate;
}

function* recurrenceStarts(event: CalendarEvent, hardEnd: Date): Generator<Date> {
  const base = parseLocalDateTime(event.start);
  if (!base) return;
  const rule = event.recurrence;
  if (!rule) {
    if (base <= hardEnd) yield base;
    return;
  }
  const until = recurrenceUntilDate(rule);
  const interval = Math.max(1, Math.floor(rule.interval || 1));
  const count = rule.count && rule.count > 0 ? Math.floor(rule.count) : Infinity;
  let emitted = 0;
  if (rule.freq === 'daily') {
    for (let step = 0; step < MAX_OCCURRENCES; step += 1) {
      const candidate = addDays(base, step * interval);
      if (until && candidate > until) return;
      if (candidate > hardEnd) return;
      if (emitted >= count) return;
      emitted += 1;
      yield candidate;
    }
    return;
  }

  if (rule.freq === 'weekly') {
    const weekdays = rule.weekdays?.length ? [...new Set(rule.weekdays)].sort((a, b) => a - b) : [(base.getDay() + 6) % 7];
    const weekStart = startOfWeek(base);
    for (let week = 0; week < MAX_OCCURRENCES; week += 1) {
      const dayCursor = addDays(weekStart, week * interval * 7);
      if (dayCursor > hardEnd) return;
      for (const weekday of weekdays) {
        const candidate = addDays(dayCursor, weekday);
        if (candidate < base) continue;
        if (until && candidate > until) return;
        if (candidate > hardEnd) return;
        if (emitted >= count) return;
        emitted += 1;
        yield candidate;
      }
    }
    return;
  }

  if (rule.freq === 'monthly' || rule.freq === 'yearly') {
    const monthStep = rule.freq === 'monthly' ? interval : interval * 12;
    for (let step = 0; step < MAX_OCCURRENCES; step += 1) {
      const totalMonths = base.getMonth() + step * monthStep;
      const year = base.getFullYear() + Math.floor(totalMonths / 12);
      const month = ((totalMonths % 12) + 12) % 12;
      const candidate = makeCandidate(base, year, month, base.getDate());
      if (!candidate) continue;
      if (until && candidate > until) return;
      if (candidate > hardEnd) return;
      if (emitted >= count) return;
      emitted += 1;
      yield candidate;
    }
  }
}

export function eventDurationMs(event: CalendarEvent): number {
  const start = parseLocalDateTime(event.start);
  const end = parseLocalDateTime(event.end);
  if (!start || !end) return 0;
  const duration = Math.max(0, end.getTime() - start.getTime());
  if (event.allDay) return Math.max(DAY_MS, duration);
  return duration;
}

export function expandCalendar(
  store: CalendarStore,
  rangeStart: Date,
  rangeEnd: Date,
  options: { includeHidden?: boolean } = {},
): CalendarOccurrence[] {
  const visibility = new Map(store.calendars.map((calendar) => [calendar.id, calendar.visible]));
  const overrides = store.events.filter((event) => event.seriesId && event.recurrenceId);
  const masters = store.events.filter((event) => !event.seriesId);
  const result: CalendarOccurrence[] = [];
  const seenOccurrenceIds = new Set<string>();

  for (const event of masters) {
    if (!options.includeHidden && visibility.get(event.calendarId) === false) continue;
    const starts = recurrenceStarts(event, rangeEnd);
    for (const occurrenceStart of starts) {
      const startKey = event.allDay ? dateKey(occurrenceStart) : localDateTimeKey(occurrenceStart);
      const occurrenceId = event.recurrence ? `${event.id}::${startKey}` : event.id;
      const override = overrides.find((candidate) => candidate.seriesId === event.id && candidate.recurrenceId === startKey);
      if (!override && event.exdates?.includes(startKey)) continue;
      const actual = override || event;
      const duration = eventDurationMs(event);
      const start = override ? (parseLocalDateTime(override.start) as Date) : occurrenceStart;
      const endKey = override
        ? override.end
        : event.allDay
          ? dateKey(new Date(occurrenceStart.getTime() + Math.max(1, Math.ceil(duration / DAY_MS)) * DAY_MS))
          : localDateTimeKey(new Date(occurrenceStart.getTime() + duration));
      const startKeyOut = override
        ? override.allDay
          ? dateKey(start)
          : localDateTimeKey(start)
        : event.allDay
          ? dateKey(occurrenceStart)
          : localDateTimeKey(occurrenceStart);
      const endDate = parseLocalDateTime(endKey);
      const endForOverlap = endKey && override?.allDay
        ? new Date((parseLocalDateTime(endKey)?.getTime() || start.getTime()) - 1)
        : endDate;
      if (endForOverlap && endForOverlap <= rangeStart) continue;
      if (start >= rangeEnd) continue;
      if (event.allDay && !override) {
        const inclusiveEnd = parseLocalDateTime(endKey);
        if (inclusiveEnd && inclusiveEnd <= rangeStart) continue;
      }
      result.push({
        event: actual,
        occurrenceId,
        initialStart: event.allDay ? dateKey(occurrenceStart) : localDateTimeKey(occurrenceStart),
        start: startKeyOut,
        end: endKey,
        allDay: actual.allDay,
      });
      seenOccurrenceIds.add(occurrenceId);
    }
  }

  for (const override of overrides) {
    if (!options.includeHidden && visibility.get(override.calendarId) === false) continue;
    const occurrenceId = `${override.seriesId}::${override.recurrenceId}`;
    if (seenOccurrenceIds.has(occurrenceId)) continue;
    const start = parseLocalDateTime(override.start);
    const end = parseLocalDateTime(override.end);
    if (!start) continue;
    const endForOverlap = end && end <= rangeStart;
    if (endForOverlap || start >= rangeEnd) continue;
    seenOccurrenceIds.add(occurrenceId);
    result.push({
      event: override,
      occurrenceId,
      initialStart: override.recurrenceId as string,
      start: override.allDay ? dateKey(start) : localDateTimeKey(start),
      end: override.end,
      allDay: override.allDay,
    });
  }

  return result.sort((a, b) => {
    const left = parseLocalDateTime(a.start)?.getTime() || 0;
    const right = parseLocalDateTime(b.start)?.getTime() || 0;
    return left - right;
  });
}

export type CalendarEventPatch = Partial<Omit<CalendarEvent, 'id' | 'seriesId' | 'recurrenceId'>>;

function replaceEvent(store: CalendarStore, event: CalendarEvent): CalendarStore {
  return { ...store, events: store.events.map((item) => (item.id === event.id ? event : item)) };
}

export function saveEventOccurrence(store: CalendarStore, occurrenceId: string, patch: CalendarEventPatch): CalendarStore {
  const split = occurrenceId.indexOf('::');
  const baseId = split >= 0 ? occurrenceId.slice(0, split) : occurrenceId;
  const recurrenceId = split >= 0 ? occurrenceId.slice(split + 2) : null;
  const base = store.events.find((event) => event.id === baseId);
  if (!base) return store;

  if (!recurrenceId) return replaceEvent(store, { ...base, ...patch, id: base.id });

  const existing = store.events.find((event) => event.seriesId === baseId && event.recurrenceId === recurrenceId);
  const override: CalendarEvent = {
    ...(existing || base),
    ...patch,
    id: existing?.id || nextId('event'),
    seriesId: baseId,
    recurrenceId,
    recurrence: undefined,
    exdates: undefined,
  };
  if (existing) return replaceEvent(store, override);
  return { ...store, events: [...store.events, override] };
}

export function saveEventSeries(store: CalendarStore, eventId: string, patch: CalendarEventPatch): CalendarStore {
  const base = store.events.find((event) => event.id === eventId);
  if (!base) return store;
  return replaceEvent(store, { ...base, ...patch, id: base.id });
}

export function deleteEventOccurrence(store: CalendarStore, occurrenceId: string): CalendarStore {
  const split = occurrenceId.indexOf('::');
  const baseId = split >= 0 ? occurrenceId.slice(0, split) : occurrenceId;
  const recurrenceId = split >= 0 ? occurrenceId.slice(split + 2) : null;
  const base = store.events.find((event) => event.id === baseId);
  if (!base) return store;
  if (!recurrenceId) {
    return { ...store, events: store.events.filter((event) => event.id !== baseId && event.seriesId !== baseId) };
  }
  const exdates = base.exdates?.includes(recurrenceId) ? base.exdates : [...(base.exdates || []), recurrenceId];
  return {
    ...store,
    events: store.events
      .filter((event) => !(event.seriesId === baseId && event.recurrenceId === recurrenceId))
      .map((event) => (event.id === baseId ? { ...event, exdates } : event)),
  };
}

export function deleteEventSeries(store: CalendarStore, eventId: string): CalendarStore {
  return { ...store, events: store.events.filter((event) => event.id !== eventId && event.seriesId !== eventId) };
}

export function formatOccurrenceRange(start: string, end: string): string {
  const startDate = parseLocalDateTime(start);
  const endDate = parseLocalDateTime(end);
  if (!startDate) return start;
  const day = startDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  if (!endDate) return day;
  const endTime = endDate.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${startDate.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}–${endTime}`;
}

export function isRecurringMaster(event: CalendarEvent): boolean {
  return Boolean(event.recurrence) && !event.seriesId;
}

function safeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function safeRule(value: unknown): RecurrenceRule | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<RecurrenceRule>;
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(raw.freq || '')) return undefined;
  return {
    freq: raw.freq as RecurrenceRule['freq'],
    interval: Math.max(1, Math.floor(Number(raw.interval) || 1)),
    weekdays: Array.isArray(raw.weekdays)
      ? raw.weekdays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
      : undefined,
    count: raw.count && Number(raw.count) > 0 ? Math.floor(Number(raw.count)) : undefined,
    until: raw.until ? safeString(raw.until) : undefined,
  };
}

export function normaliseCalendarStore(raw: unknown): CalendarStore {
  const value = raw && typeof raw === 'object' ? (raw as Partial<CalendarStore>) : {};
  const calendars = Array.isArray(value.calendars)
    ? value.calendars.slice(0, 50).map((item) => {
        const calendar = item && typeof item === 'object' ? (item as Partial<CalendarInfo>) : {};
        return {
          id: safeString(calendar.id) || nextId('calendar'),
          name: safeString(calendar.name) || 'Calendar',
          color: /^#[0-9a-fA-F]{6}$/.test(safeString(calendar.color)) ? safeString(calendar.color) : CALENDAR_PALETTE[0],
          visible: calendar.visible !== false,
        };
      })
    : [];
  const events = Array.isArray(value.events)
    ? value.events
        .slice(0, 10_000)
        .filter((item) => item && typeof item === 'object')
        .map((item) => {
          const event = item as Partial<CalendarEvent>;
          return {
            id: safeString(event.id) || nextId('event'),
            calendarId: safeString(event.calendarId) || 'calendar-personal',
            title: safeString(event.title) || 'Untitled event',
            description: safeString(event.description),
            location: safeString(event.location),
            start: safeString(event.start),
            end: safeString(event.end),
            allDay: event.allDay === true,
            recurrence: safeRule(event.recurrence),
            exdates: Array.isArray(event.exdates) ? event.exdates.filter((item): item is string => typeof item === 'string') : undefined,
            seriesId: event.seriesId ? safeString(event.seriesId) : undefined,
            recurrenceId: event.recurrenceId ? safeString(event.recurrenceId) : undefined,
          };
        })
    : [];
  return {
    version: 1,
    calendars: calendars.length ? calendars : createCalendarStore().calendars,
    events,
  };
}

export function normaliseTaskStore(raw: unknown): TaskStore {
  const value = raw && typeof raw === 'object' ? (raw as Partial<TaskStore>) : {};
  const statuses: TaskStatus[] = ['todo', 'in-progress', 'done'];
  const priorities: TaskPriority[] = ['high', 'medium', 'low'];
  const tasks = Array.isArray(value.tasks)
    ? value.tasks
        .slice(0, 10_000)
        .filter((item) => item && typeof item === 'object')
        .map((item) => {
          const task = item as Partial<Task>;
          return {
            id: safeString(task.id) || nextId('task'),
            title: safeString(task.title) || 'Untitled task',
            due: safeString(task.due),
            priority: priorities.includes(task.priority as TaskPriority) ? (task.priority as TaskPriority) : 'medium',
            status: statuses.includes(task.status as TaskStatus) ? (task.status as TaskStatus) : 'todo',
            description: safeString(task.description),
            subtasks: Array.isArray(task.subtasks)
              ? task.subtasks.map((child) => ({
                  id: safeString((child as Partial<TaskSubtask>).id) || nextId('subtask'),
                  title: safeString((child as Partial<TaskSubtask>).title),
                  done: Boolean((child as Partial<TaskSubtask>).done),
                }))
              : [],
            assignee: safeString(task.assignee),
            tags: Array.isArray(task.tags) ? task.tags.filter((tag): tag is string => typeof tag === 'string') : [],
            recurrence: safeRule(task.recurrence),
          };
        })
    : [];
  return { version: 1, tasks };
}

function foldLine(line: string): string {
  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > 72) {
    chunks.push(remaining.slice(0, 72));
    remaining = ` ${remaining.slice(72)}`;
  }
  chunks.push(remaining);
  return chunks.join('\r\n');
}

function escapeIcs(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

function unfoldIcs(text: string): string {
  return text.replace(/\r?\n[ \t]/g, '');
}

function icsDate(value: string, allDay: boolean): string {
  const date = parseLocalDateTime(value);
  if (!date) return '';
  if (allDay) return dateKey(date).replace(/-/g, '');
  return `${dateKey(date).replace(/-/g, '')}T${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}00`;
}

function icsRule(rule: RecurrenceRule | undefined): string {
  if (!rule) return '';
  const parts = [`FREQ=${rule.freq.toUpperCase()}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.freq === 'weekly' && rule.weekdays?.length) {
    parts.push(`BYDAY=${rule.weekdays.map((day) => ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'][day]).join(',')}`);
  }
  if (rule.count) parts.push(`COUNT=${rule.count}`);
  if (rule.until) parts.push(`UNTIL=${/^\d{4}-\d{2}-\d{2}$/.test(rule.until) ? rule.until.replace(/-/g, '') : icsDate(rule.until, false)}`);
  return parts.join(';');
}

export function exportCalendarIcs(store: CalendarStore): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HI//Office Calendar//EN', 'CALSCALE:GREGORIAN'];
  const emitEvent = (event: CalendarEvent, uid: string, recurrenceId?: string, masterAllDay?: boolean) => {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}@hi.local`);
    if (recurrenceId) {
      lines.push(`RECURRENCE-ID${masterAllDay ? ';VALUE=DATE' : ''}:${icsDate(recurrenceId, Boolean(masterAllDay))}`);
    }
    lines.push(`SUMMARY:${escapeIcs(event.title)}`);
    lines.push(`DTSTART${event.allDay ? ';VALUE=DATE' : ''}:${icsDate(event.start, event.allDay)}`);
    lines.push(`DTEND${event.allDay ? ';VALUE=DATE' : ''}:${icsDate(event.end, event.allDay)}`);
    if (event.description) lines.push(`DESCRIPTION:${escapeIcs(event.description)}`);
    if (event.location) lines.push(`LOCATION:${escapeIcs(event.location)}`);
    if (event.recurrence) lines.push(`RRULE:${icsRule(event.recurrence)}`);
    for (const exclusion of event.exdates || []) {
      if (parseLocalDateTime(exclusion)) {
        lines.push(`EXDATE${event.allDay ? ';VALUE=DATE' : ''}:${icsDate(exclusion, event.allDay)}`);
      }
    }
    lines.push('END:VEVENT');
  };
  for (const calendar of store.calendars) {
    const calendarEvents = store.events.filter((item) => item.calendarId === calendar.id);
    for (const event of calendarEvents.filter((item) => !item.seriesId)) {
      emitEvent(event, event.id);
      for (const override of calendarEvents.filter((item) => item.seriesId === event.id && item.recurrenceId)) {
        emitEvent(override, event.id, override.recurrenceId, event.allDay);
      }
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function exportTaskIcs(tasks: Task[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HI//Office Tasks//EN', 'CALSCALE:GREGORIAN'];
  for (const task of tasks) {
    lines.push('BEGIN:VTODO');
    lines.push(`UID:${task.id}@hi.local`);
    lines.push(`SUMMARY:${escapeIcs(task.title)}`);
    if (task.due) {
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(task.due);
      lines.push(`DUE${dateOnly ? ';VALUE=DATE' : ''}:${icsDate(task.due, dateOnly)}`);
    }
    if (task.description) lines.push(`DESCRIPTION:${escapeIcs(task.description)}`);
    lines.push(`PRIORITY:${task.priority === 'high' ? 1 : task.priority === 'medium' ? 5 : 9}`);
    lines.push(`STATUS:${task.status === 'done' ? 'COMPLETED' : task.status === 'in-progress' ? 'IN-PROCESS' : 'NEEDS-ACTION'}`);
    if (task.tags.length) lines.push(`CATEGORIES:${task.tags.map(escapeIcs).join(',')}`);
    lines.push('END:VTODO');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

function parseIcsDate(value: string, allDay: boolean): string {
  const clean = value.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
  if (dateOnly) return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(clean);
  if (dateTime) {
    return `${dateTime[1]}-${dateTime[2]}-${dateTime[3]}T${dateTime[4]}:${dateTime[5]}`;
  }
  return allDay ? clean.slice(0, 10) : clean;
}

function parseIcsRule(value: string): RecurrenceRule | undefined {
  const parts = value.split(';').map((part) => part.split('='));
  const map = new Map(parts.map(([key, ...rest]) => [key.toUpperCase(), rest.join('=')]));
  const freq = (map.get('FREQ') || '').toLowerCase();
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) return undefined;
  const dayMap: Record<string, number> = { MO: 0, TU: 1, WE: 2, TH: 3, FR: 4, SA: 5, SU: 6 };
  return {
    freq: freq as RecurrenceRule['freq'],
    interval: Math.max(1, Number(map.get('INTERVAL')) || 1),
    weekdays: map.get('BYDAY')
      ? map.get('BYDAY')!.split(',').map((day) => dayMap[day.slice(-2)]).filter((day) => day !== undefined)
      : undefined,
    count: map.get('COUNT') ? Number(map.get('COUNT')) : undefined,
    until: map.get('UNTIL') ? parseIcsDate(map.get('UNTIL')!, false) : undefined,
  };
}

function propertyMap(block: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of unfoldIcs(block).split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index <= 0) continue;
    const rawKey = line.slice(0, index);
    const key = rawKey.split(';')[0].toUpperCase();
    if (!map.has(key)) map.set(key, line.slice(index + 1));
  }
  return map;
}

function unescapeIcs(value: string): string {
  return value.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
}

function localIdForUid(uid: string, kind: 'event' | 'task'): string {
  if (uid.endsWith('@hi.local')) return uid.slice(0, -'@hi.local'.length);
  return `${kind}-${uid}`;
}

export function importIcs(text: string): { events: CalendarEvent[]; tasks: Task[] } {
  const masterEvents: CalendarEvent[] = [];
  const masterUidById = new Map<string, string>();
  const overrideRecords: { uid: string; recurrenceId: string; event: CalendarEvent }[] = [];
  const tasks: Task[] = [];
  const blocks = unfoldIcs(text).match(/BEGIN:(VEVENT|VTODO)[\s\S]*?END:\1/g) || [];
  for (const block of blocks) {
    const props = propertyMap(block);
    const isTask = block.startsWith('BEGIN:VTODO');
    const uid = props.get('UID') || nextId(isTask ? 'task' : 'event');
    const start = parseIcsDate(props.get('DTSTART') || '', false);
    const end = parseIcsDate(props.get('DTEND') || '', false);
    const rf = props.get('RRULE');
    if (isTask) {
      tasks.push({
        id: localIdForUid(uid, 'task'),
        title: unescapeIcs(props.get('SUMMARY') || 'Untitled task'),
        due: props.get('DUE') ? parseIcsDate(props.get('DUE')!, /^\d{8}$/.test(props.get('DUE')!)) : '',
        priority: props.get('PRIORITY') === '1' ? 'high' : props.get('PRIORITY') === '9' ? 'low' : 'medium',
        status: props.get('STATUS') === 'COMPLETED' ? 'done' : props.get('STATUS') === 'IN-PROCESS' ? 'in-progress' : 'todo',
        description: unescapeIcs(props.get('DESCRIPTION') || ''),
        subtasks: [],
        assignee: '',
        tags: (props.get('CATEGORIES') || '').split(',').filter(Boolean).map(unescapeIcs),
        recurrence: rf ? parseIcsRule(rf) : undefined,
      });
    } else {
      const allDay = /DTSTART;VALUE=DATE/i.test(block);
      const recurrenceId = props.get('RECURRENCE-ID') ? parseIcsDate(props.get('RECURRENCE-ID')!, false) : '';
      const exdates = (unfoldIcs(block).match(/^EXDATE(?:;VALUE=DATE)?:([^\r\n]+)$/gim) || [])
        .flatMap((line) => line.slice(line.indexOf(':') + 1).split(','))
        .map((value) => parseIcsDate(value, allDay))
        .filter(Boolean);
      const event: CalendarEvent = {
        id: recurrenceId ? `${localIdForUid(uid, 'event')}::${recurrenceId}` : localIdForUid(uid, 'event'),
        calendarId: 'calendar-personal',
        title: unescapeIcs(props.get('SUMMARY') || 'Untitled event'),
        description: unescapeIcs(props.get('DESCRIPTION') || ''),
        location: unescapeIcs(props.get('LOCATION') || ''),
        start: start || dateKey(new Date()),
        end: end || start || dateKey(new Date()),
        allDay,
        recurrence: rf ? parseIcsRule(rf) : undefined,
        exdates: exdates.length ? exdates : undefined,
      };
      if (recurrenceId) overrideRecords.push({ uid, recurrenceId, event });
      else {
        masterUidById.set(event.id, uid);
        masterEvents.push(event);
      }
    }
  }
  const byUid = new Map<string, CalendarEvent>();
  for (const event of masterEvents) {
    const uid = masterUidById.get(event.id);
    if (uid && !byUid.has(uid)) byUid.set(uid, event);
  }
  const events = [...masterEvents];
  for (const record of overrideRecords) {
    const master = byUid.get(record.uid);
    if (!master) {
      events.push(record.event);
      continue;
    }
    events.push({
      ...record.event,
      seriesId: master.id,
      recurrenceId: record.recurrenceId,
    });
  }
  return { events, tasks };
}
