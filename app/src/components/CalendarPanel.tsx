import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import type { FileEntry } from '../lib/types';
import {
  CALENDAR_PALETTE,
  createCalendarStore,
  dateKey,
  deleteEventOccurrence,
  deleteEventSeries,
  expandCalendar,
  exportCalendarIcs,
  formatOccurrenceRange,
  importIcs,
  normaliseCalendarStore,
  parseLocalDateTime,
  saveEventOccurrence,
  saveEventSeries,
  type CalendarEvent,
  type CalendarOccurrence,
  type CalendarStore,
  type RecurrenceRule,
} from '../lib/office-planning';

type CalendarView = 'month' | 'week' | 'day' | 'agenda';
type Repeat = 'none' | RecurrenceRule['freq'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Props {
  workspace: string;
  files: FileEntry[];
  path: string | null;
  onPick: (path: string) => void;
}

interface EventForm {
  title: string;
  description: string;
  location: string;
  calendarId: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  repeat: Repeat;
  interval: string;
  weekdays: number[];
  count: string;
  until: string;
}

function localInputKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function startOfWeek(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
}

function uniqueName(files: FileEntry[], base: string, ext: string): string {
  const names = new Set(files.map((file) => file.path));
  if (!names.has(`${base}.${ext}`)) return `${base}.${ext}`;
  for (let i = 2; i < 1000; i += 1) {
    if (!names.has(`${base}-${i}.${ext}`)) return `${base}-${i}.${ext}`;
  }
  return `${base}-${Date.now()}.${ext}`;
}

function timeFrom(value: string): string {
  const date = parseLocalDateTime(value);
  return date ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` : '09:00';
}

function dateFrom(value: string): string {
  const date = parseLocalDateTime(value);
  return date ? dateKey(date) : dateKey(new Date());
}

function occursOnDay(occurrence: CalendarOccurrence, day: Date): boolean {
  const start = parseLocalDateTime(occurrence.start);
  const end = parseLocalDateTime(occurrence.end);
  if (!start) return false;
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const dayEnd = addDays(dayStart, 1);
  if (occurrence.allDay) {
    const endInclusive = end ? new Date(end.getTime() - 1) : start;
    return start < dayEnd && endInclusive >= dayStart;
  }
  return start < dayEnd && (end ? end : start) > dayStart;
}

function defaultForm(date: Date, calendars: CalendarStore['calendars']): EventForm {
  return {
    title: '',
    description: '',
    location: '',
    calendarId: calendars[0]?.id || 'calendar-personal',
    allDay: false,
    startDate: dateKey(date),
    startTime: '09:00',
    endDate: dateKey(date),
    endTime: '10:00',
    repeat: 'none',
    interval: '1',
    weekdays: [(date.getDay() + 6) % 7],
    count: '',
    until: '',
  };
}

export function CalendarPanel({ workspace, files, path, onPick }: Props) {
  const { refreshWorkspaceFiles, notify } = useApp();
  const [store, setStore] = useState<CalendarStore>(() => createCalendarStore());
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState<CalendarView>('month');
  const [anchor, setAnchor] = useState(() => new Date());
  const [form, setForm] = useState<EventForm | null>(null);
  const [editing, setEditing] = useState<{ occurrenceId: string; baseId: string; initialStart: string } | null>(null);
  const [scope, setScope] = useState<'single' | 'series'>('single');
  const [loading, setLoading] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const calendarFiles = useMemo(
    () => files.filter((file) => !file.isDir && file.path.endsWith('.hicalendar')),
    [files],
  );
  const occurrences = useMemo(() => {
    if (view === 'month') {
      const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
      const start = startOfWeek(first);
      return expandCalendar(store, start, addDays(start, 42));
    }
    if (view === 'week') {
      const start = startOfWeek(anchor);
      return expandCalendar(store, start, addDays(start, 7));
    }
    if (view === 'day') {
      const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
      return expandCalendar(store, start, addDays(start, 1));
    }
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
    return expandCalendar(store, start, addDays(start, 30));
  }, [store, anchor, view]);

  useEffect(() => {
    if (!path && calendarFiles.length > 0) onPick(calendarFiles[0].path);
  }, [path, calendarFiles, onPick]);

  useEffect(() => {
    let cancelled = false;
    if (!path) return;
    setLoading(true);
    workspaceStore
      .readText(workspace, path)
      .then((text) => {
        if (cancelled) return;
        setStore(normaliseCalendarStore(JSON.parse(text)));
        setDirty(false);
      })
      .catch((error) => {
        if (!cancelled) notify('error', 'Could not open calendar', String(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, workspace, notify]);

  const makeFile = async (initial: CalendarStore): Promise<string> => {
    const name = uniqueName(files, 'Calendar', 'hicalendar');
    await workspaceStore.writeText(workspace, name, JSON.stringify(initial, null, 2), false);
    await refreshWorkspaceFiles(workspace);
    onPick(name);
    return name;
  };

  const createCalendarFile = async () => {
    try {
      const initial = createCalendarStore();
      await makeFile(initial);
      setStore(initial);
      setDirty(false);
      notify('success', 'Calendar created', 'Calendar.hicalendar');
    } catch (error) {
      notify('error', 'Could not create calendar', String(error));
    }
  };

  const save = async (candidate: CalendarStore = store) => {
    try {
      let target = path;
      if (!target) target = await makeFile(candidate);
      await workspaceStore.writeText(workspace, target, JSON.stringify(candidate, null, 2), true);
      await refreshWorkspaceFiles(workspace);
      setStore(candidate);
      if (target !== path) onPick(target);
      setDirty(false);
      notify('success', 'Calendar saved', target);
    } catch (error) {
      notify('error', 'Could not save calendar', String(error));
    }
  };

  const commit = (next: CalendarStore) => {
    setStore(next);
    setDirty(true);
  };

  const updateCalendar = (id: string, patch: Partial<CalendarStore['calendars'][number]>) => {
    commit({
      ...store,
      calendars: store.calendars.map((calendar) => (calendar.id === id ? { ...calendar, ...patch } : calendar)),
    });
  };

  const addCalendar = () => {
    const id = `calendar-${Date.now().toString(36)}`;
    commit({
      ...store,
      calendars: [
        ...store.calendars,
        { id, name: `Calendar ${store.calendars.length + 1}`, color: CALENDAR_PALETTE[store.calendars.length % CALENDAR_PALETTE.length], visible: true },
      ],
    });
  };

  const openNew = (date = anchor) => {
    setEditing(null);
    setScope('single');
    setForm(defaultForm(date, store.calendars));
  };

  const openEdit = (occurrence: CalendarOccurrence) => {
    const split = occurrence.occurrenceId.indexOf('::');
    const baseId = split >= 0 ? occurrence.occurrenceId.slice(0, split) : occurrence.event.id;
    const master = store.events.find((event) => event.id === baseId) || occurrence.event;
    const rule = master.recurrence;
    const start = parseLocalDateTime(occurrence.start);
    const end = parseLocalDateTime(occurrence.end);
    const baseStart = parseLocalDateTime(master.start);
    setEditing({
      occurrenceId: occurrence.occurrenceId,
      baseId,
      initialStart: occurrence.initialStart,
    });
    setScope(occurrence.occurrenceId.includes('::') ? 'single' : 'series');
    setForm({
      title: occurrence.event.title,
      description: occurrence.event.description,
      location: occurrence.event.location,
      calendarId: occurrence.event.calendarId,
      allDay: occurrence.event.allDay,
      startDate: start ? dateKey(start) : dateFrom(master.start),
      startTime: timeFrom(occurrence.start),
      endDate: end ? dateKey(new Date(end.getTime() - (occurrence.allDay ? 1 : 0))) : dateFrom(master.end),
      endTime: end ? `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}` : '10:00',
      repeat: rule?.freq || 'none',
      interval: String(rule?.interval || 1),
      weekdays: rule?.weekdays?.length ? rule.weekdays : baseStart ? [(baseStart.getDay() + 6) % 7] : [0],
      count: rule?.count ? String(rule.count) : '',
      until: rule?.until ? (rule.until.length > 10 ? rule.until.slice(0, 10) : rule.until) : '',
    });
  };

  const buildRule = (current: EventForm, startDate: string): RecurrenceRule | undefined => {
    if (current.repeat === 'none') return undefined;
    return {
      freq: current.repeat,
      interval: Math.max(1, Number(current.interval) || 1),
      weekdays: current.repeat === 'weekly' ? current.weekdays : undefined,
      count: current.count ? Math.max(1, Number(current.count) || 1) : undefined,
      until: current.until || undefined,
    };
  };

  const formStart = (current: EventForm): { start: string; end: string } => {
    if (current.allDay) {
      return {
        start: current.startDate,
        end: dateKey(addDays(new Date(`${current.endDate}T12:00`), 1)),
      };
    }
    return {
      start: `${current.startDate}T${current.startTime}`,
      end: `${current.endDate}T${current.endTime}`,
    };
  };

  const saveForm = () => {
    if (!form) return;
    if (!form.title.trim()) {
      notify('error', 'Event needs a title');
      return;
    }
    const bounds = formStart(form);
    if (!parseLocalDateTime(bounds.start) || !parseLocalDateTime(bounds.end)) {
      notify('error', 'Enter a valid start and end date');
      return;
    }
    if (parseLocalDateTime(bounds.end)! <= parseLocalDateTime(bounds.start)!) {
      notify('error', 'The event must end after it starts');
      return;
    }
    const startWeekday = (parseLocalDateTime(bounds.start)!.getDay() + 6) % 7;
    const rule = buildRule({ ...form, weekdays: form.weekdays.length ? form.weekdays : [startWeekday] }, bounds.start);
    const patch = {
      title: form.title.trim(),
      description: form.description,
      location: form.location,
      calendarId: form.calendarId,
      allDay: form.allDay,
      start: bounds.start,
      end: bounds.end,
      recurrence: rule,
    };
    if (!editing) {
      const event: CalendarEvent = {
        id: `event-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        ...patch,
      };
      commit({ ...store, events: [...store.events, event] });
    } else if (scope === 'series') {
      commit(saveEventSeries(store, editing.baseId, patch));
    } else {
      commit(saveEventOccurrence(store, editing.occurrenceId, patch));
    }
    setForm(null);
    setEditing(null);
  };

  const removeEvent = () => {
    if (!editing) return;
    const next = scope === 'series'
      ? deleteEventSeries(store, editing.baseId)
      : deleteEventOccurrence(store, editing.occurrenceId);
    commit(next);
    setForm(null);
    setEditing(null);
  };

  const readIcsFile = async (file: File) => {
    try {
      const parsed = importIcs(await file.text());
      const next: CalendarStore = {
        ...store,
        calendars:
          store.calendars.length > 0 ? store.calendars : createCalendarStore().calendars,
        events: [...store.events, ...parsed.events],
      };
      // Imported events always target the personal calendar; make sure it exists.
      if (!next.calendars.some((calendar) => calendar.id === 'calendar-personal')) {
        next.calendars = [{ id: 'calendar-personal', name: 'Personal', color: CALENDAR_PALETTE[0], visible: true }, ...next.calendars];
      }
      commit(next);
      await save(next);
      notify('success', 'iCalendar imported', `${parsed.events.length} event(s)`);
    } catch (error) {
      notify('error', 'Could not import iCalendar', String(error));
    }
  };

  const exportIcs = async () => {
    try {
      const name = `${(path || 'Calendar').replace(/\.hicalendar$/i, '')}.ics`;
      await workspaceStore.writeText(workspace, name, exportCalendarIcs(store), true);
      await refreshWorkspaceFiles(workspace);
      notify('success', 'iCalendar exported', name);
    } catch (error) {
      notify('error', 'Could not export iCalendar', String(error));
    }
  };

  const label = useMemo(() => {
    if (view === 'day') return anchor.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    if (view === 'agenda') return `Next 30 days from ${anchor.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    const month = anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    return view === 'month' ? month : `${startOfWeek(anchor).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${addDays(startOfWeek(anchor), 6).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }, [anchor, view]);

  const colorFor = (id: string) => store.calendars.find((calendar) => calendar.id === id)?.color || CALENDAR_PALETTE[0];
  const move = (direction: number) => {
    if (view === 'month') setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1));
    else if (view === 'week') setAnchor(addDays(anchor, 7 * direction));
    else if (view === 'day') setAnchor(addDays(anchor, direction));
    else setAnchor(addDays(anchor, 30 * direction));
  };

  const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);

  return (
    <div className="calendar-panel">
      <div className="editor-toolbar">
        <div className="doc-title">
          <Icon name="calendar" size={15} />
          <strong>{path || 'Calendar'}</strong>
          {dirty && <span className="dirty-dot" title="Unsaved changes" />}
        </div>
        <div className="toolbar-group">
          {calendarFiles.length > 0 && (
            <select className="select small" value={path || ''} onChange={(event) => onPick(event.target.value)} aria-label="Calendar file">
              {calendarFiles.map((file) => (
                <option key={file.path} value={file.path}>{file.path}</option>
              ))}
            </select>
          )}
          <button className="btn ghost small" onClick={createCalendarFile} title="Create a new HI calendar file"><Icon name="plus" size={12} /> New</button>
          <button className="btn ghost small" onClick={() => void save()} disabled={!path}><Icon name="save" size={12} /> Save</button>
          <button className="btn ghost small" onClick={() => importRef.current?.click()}><Icon name="upload" size={12} /> Import .ics</button>
          <button className="btn ghost small" onClick={() => void exportIcs()}><Icon name="download" size={12} /> Export .ics</button>
          <input
            ref={importRef}
            type="file"
            accept=".ics,text/calendar"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readIcsFile(file);
              event.target.value = '';
            }}
          />
        </div>
      </div>

      {!path ? (
        <div className="planning-empty">
          <Icon name="calendar" size={34} />
          <h3>Your calendar lives in a HI workspace file</h3>
          <p>Create a local calendar to schedule events, or import an existing iCalendar file.</p>
          <button className="btn primary" onClick={createCalendarFile}><Icon name="plus" size={14} /> Create calendar</button>
        </div>
      ) : (
        <div className="calendar-layout">
          <aside className="calendar-side">
            <div className="calendar-month-label">{monthStart.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
            <div className="calendar-side-section">
              <div className="calendar-side-heading">Calendars</div>
              {store.calendars.map((calendar) => (
                <div className="calendar-source" key={calendar.id}>
                  <label title="Show in calendar">
                    <input
                      type="checkbox"
                      checked={calendar.visible}
                      onChange={(event) => updateCalendar(calendar.id, { visible: event.target.checked })}
                    />
                    <span className="calendar-color-dot" style={{ background: calendar.color }} />
                  </label>
                  <input
                    className="calendar-source-name"
                    value={calendar.name}
                    aria-label="Calendar name"
                    onChange={(event) => updateCalendar(calendar.id, { name: event.target.value })}
                  />
                  <input
                    type="color"
                    className="calendar-color-input"
                    value={calendar.color}
                    aria-label={`${calendar.name} color`}
                    onChange={(event) => updateCalendar(calendar.id, { color: event.target.value })}
                  />
                </div>
              ))}
              <button className="btn ghost small calendar-add" onClick={addCalendar}><Icon name="plus" size={12} /> Add calendar</button>
            </div>
            <div className="calendar-side-section">
              <div className="calendar-side-heading">Workspace file</div>
              <div className="calendar-side-note">{path}</div>
              <button className="btn ghost small" onClick={() => openNew(anchor)}><Icon name="plus" size={12} /> New event</button>
            </div>
          </aside>

          <section className="calendar-main">
            <div className="calendar-nav">
              <div className="calendar-nav-buttons">
                <button className="btn ghost small" onClick={() => move(-1)} aria-label="Previous period"><Icon name="chevron-left" size={14} /></button>
                <button className="btn ghost small" onClick={() => setAnchor(new Date())}>Today</button>
                <button className="btn ghost small" onClick={() => move(1)} aria-label="Next period"><Icon name="chevron-right" size={14} /></button>
              </div>
              <strong className="calendar-period-label">{label}</strong>
              <div className="segmented">
                {(['month', 'week', 'day', 'agenda'] as const).map((item) => (
                  <button key={item} className={view === item ? 'active' : ''} onClick={() => setView(item)}>{item}</button>
                ))}
              </div>
            </div>

            {view === 'month' && (
              <div className="calendar-month">
                {WEEKDAYS.map((day) => <div className="calendar-weekday" key={day}>{day}</div>)}
                {Array.from({ length: 42 }, (_, index) => {
                  const day = addDays(startOfWeek(monthStart), index);
                  const dayOccurrences = occurrences.filter((occurrence) => occursOnDay(occurrence, day));
                  const outside = day.getMonth() !== anchor.getMonth();
                  const today = dateKey(day) === dateKey(new Date());
                  return (
                    <div
                      key={dateKey(day)}
                      className={`calendar-day ${outside ? 'outside' : ''} ${today ? 'today' : ''}`}
                      onDoubleClick={() => openNew(day)}
                    >
                      <div className="calendar-day-number">{day.getDate()}</div>
                      <div className="calendar-day-events">
                        {dayOccurrences.slice(0, 4).map((occurrence) => (
                          <button
                            key={occurrence.occurrenceId}
                            className="calendar-event-chip"
                            style={{ borderLeftColor: colorFor(occurrence.event.calendarId) }}
                            title={`${occurrence.event.title} · ${formatOccurrenceRange(occurrence.start, occurrence.end)}`}
                            onClick={() => openEdit(occurrence)}
                          >
                            <span>{occurrence.allDay ? 'All day · ' : formatOccurrenceRange(occurrence.start, occurrence.end).split(' · ')[1] + ' '}</span>
                            {occurrence.event.title}
                          </button>
                        ))}
                        {dayOccurrences.length > 4 && <span className="calendar-more">+{dayOccurrences.length - 4} more</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {view === 'week' && (
              <div className="calendar-week">
                {Array.from({ length: 7 }, (_, index) => {
                  const day = addDays(startOfWeek(anchor), index);
                  const dayOccurrences = occurrences.filter((occurrence) => occursOnDay(occurrence, day));
                  return (
                    <div className="calendar-week-day" key={dateKey(day)}>
                      <div className="calendar-week-day-head">
                        <span>{day.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                        <strong>{day.getDate()}</strong>
                      </div>
                      {dayOccurrences.length === 0 && <div className="calendar-free">Free</div>}
                      {dayOccurrences.map((occurrence) => (
                        <button
                          key={occurrence.occurrenceId}
                          className="calendar-agenda-item"
                          onClick={() => openEdit(occurrence)}
                          style={{ borderLeftColor: colorFor(occurrence.event.calendarId) }}
                        >
                          <strong>{occurrence.event.title}</strong>
                          <span>{occurrence.allDay ? 'All day' : formatOccurrenceRange(occurrence.start, occurrence.end).split(' · ')[1]}</span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}

            {(view === 'day' || view === 'agenda') && (
              <div className="calendar-agenda">
                {occurrences.length === 0 && (
                  <div className="calendar-agenda-empty">
                    <Icon name="calendar" size={28} />
                    <p>{view === 'agenda' ? 'Nothing on the calendar in the next 30 days.' : 'Nothing scheduled for this day.'}</p>
                    <button className="btn" onClick={() => openNew(anchor)}><Icon name="plus" size={13} /> Add event</button>
                  </div>
                )}
                {occurrences.map((occurrence) => (
                  <button
                    key={occurrence.occurrenceId}
                    className="calendar-agenda-row"
                    onClick={() => openEdit(occurrence)}
                    style={{ borderLeftColor: colorFor(occurrence.event.calendarId) }}
                  >
                    <span className="calendar-agenda-date">{dateFrom(occurrence.start)}</span>
                    <span className="calendar-agenda-title">
                      <strong>{occurrence.event.title}</strong>
                      {occurrence.event.location && <small>{occurrence.event.location}</small>}
                    </span>
                    <span className="calendar-agenda-time">{occurrence.allDay ? 'All day' : formatOccurrenceRange(occurrence.start, occurrence.end).split(' · ')[1]}</span>
                  </button>
                ))}
              </div>
            )}
            {view !== 'agenda' && (
              <div className="calendar-hint">Double-click an empty day to add an event.</div>
            )}
          </section>
        </div>
      )}

      {form && (
        <div className="planning-modal-backdrop" role="dialog" aria-modal="true" aria-label={editing ? 'Edit event' : 'New event'}>
          <div className="planning-modal calendar-modal">
            <div className="planning-modal-head">
              <h3>{editing ? 'Edit event' : 'New event'}</h3>
              <button className="btn ghost small" aria-label="Close" onClick={() => { setForm(null); setEditing(null); }}><Icon name="close" size={14} /></button>
            </div>
            <div className="planning-form">
              <label className="planning-field wide">
                <span>Title</span>
                <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Event title" autoFocus />
              </label>
              <label className="planning-field">
                <span>Calendar</span>
                <select value={form.calendarId} onChange={(event) => setForm({ ...form, calendarId: event.target.value })}>
                  {store.calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
                </select>
              </label>
              <label className="planning-field">
                <span>Location</span>
                <input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="Room or meeting link" />
              </label>
              <label className="planning-check">
                <input type="checkbox" checked={form.allDay} onChange={(event) => setForm({ ...form, allDay: event.target.checked })} />
                All-day event
              </label>
              <label className="planning-field">
                <span>Start date</span>
                <input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
              </label>
              {!form.allDay && (
                <label className="planning-field">
                  <span>Start time</span>
                  <input type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} />
                </label>
              )}
              <label className="planning-field">
                <span>{form.allDay ? 'Last day (inclusive)' : 'End date'}</span>
                <input type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} />
              </label>
              {!form.allDay && (
                <label className="planning-field">
                  <span>End time</span>
                  <input type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} />
                </label>
              )}
              <label className="planning-field">
                <span>Repeat</span>
                <select value={form.repeat} onChange={(event) => setForm({ ...form, repeat: event.target.value as Repeat })}>
                  <option value="none">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </label>
              {form.repeat !== 'none' && (
                <>
                  <label className="planning-field">
                    <span>Every</span>
                    <div className="planning-inline">
                      <input type="number" min={1} value={form.interval} onChange={(event) => setForm({ ...form, interval: event.target.value })} />
                      <span>{form.repeat === 'daily' ? 'day(s)' : form.repeat === 'weekly' ? 'week(s)' : form.repeat === 'monthly' ? 'month(s)' : 'year(s)'}</span>
                    </div>
                  </label>
                  <label className="planning-field">
                    <span>Ends after</span>
                    <div className="planning-inline">
                      <input type="number" min={1} placeholder="Never" value={form.count} onChange={(event) => setForm({ ...form, count: event.target.value })} />
                      <span>occurrences</span>
                    </div>
                  </label>
                  <label className="planning-field">
                    <span>or on</span>
                    <input type="date" value={form.until} onChange={(event) => setForm({ ...form, until: event.target.value })} />
                  </label>
                  {form.repeat === 'weekly' && (
                    <div className="planning-field wide">
                      <span>Days</span>
                      <div className="planning-weekdays">
                        {WEEKDAYS.map((day, index) => (
                          <label key={day} className={`planning-weekday ${form.weekdays.includes(index) ? 'active' : ''}`}>
                            <input
                              type="checkbox"
                              checked={form.weekdays.includes(index)}
                              onChange={(event) => setForm({
                                ...form,
                                weekdays: event.target.checked
                                  ? [...new Set([...form.weekdays, index])].sort((a, b) => a - b)
                                  : form.weekdays.filter((item) => item !== index),
                              })}
                            />
                            {day.slice(0, 2)}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  {editing && (
                    <div className="planning-field wide">
                      <span>Apply changes to</span>
                      <div className="segmented">
                        <button className={scope === 'single' ? 'active' : ''} onClick={() => setScope('single')} type="button">This occurrence</button>
                        <button className={scope === 'series' ? 'active' : ''} onClick={() => setScope('series')} type="button">All events</button>
                      </div>
                    </div>
                  )}
                </>
              )}
              <label className="planning-field wide">
                <span>Description</span>
                <textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Agenda, notes, or context" />
              </label>
              {editing && form.repeat === 'none' && (
                <div className="planning-field wide">
                  <span>Apply changes to</span>
                  <div className="segmented">
                    <button className={scope === 'single' ? 'active' : ''} onClick={() => setScope('single')} type="button">This occurrence</button>
                    <button className={scope === 'series' ? 'active' : ''} onClick={() => setScope('series')} type="button">All events</button>
                  </div>
                </div>
              )}
            </div>
            <div className="planning-modal-actions">
              {editing && (
                <button className="btn ghost danger" onClick={removeEvent}><Icon name="trash" size={13} /> Delete</button>
              )}
              <span className="planning-spacer" />
              <button className="btn ghost" onClick={() => { setForm(null); setEditing(null); }}>Cancel</button>
              <button className="btn primary" onClick={saveForm}><Icon name="check" size={13} /> Save event</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
