import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCalendarStore,
  dateKey,
  deleteEventOccurrence,
  deleteEventSeries,
  expandCalendar,
  exportCalendarIcs,
  exportTaskIcs,
  importIcs,
  normaliseCalendarStore,
  normaliseTaskStore,
  saveEventOccurrence,
  type CalendarEvent,
  type CalendarStore,
  type Task,
} from '../src/lib/office-planning.ts';

function weeklyStore(): { store: CalendarStore; event: CalendarEvent } {
  const event: CalendarEvent = {
    id: 'weekly-standup',
    calendarId: 'calendar-personal',
    title: 'Weekly standup',
    description: 'Team sync',
    location: 'Room 1',
    start: '2026-01-05T09:00',
    end: '2026-01-05T09:30',
    allDay: false,
    recurrence: { freq: 'weekly', interval: 1, weekdays: [0], count: 3 },
  };
  return { event, store: { ...createCalendarStore(), events: [event] } };
}

test('weekly Monday recurrence expands to the requested count', () => {
  const { store } = weeklyStore();
  const occurrences = expandCalendar(store, new Date(2026, 0, 1), new Date(2026, 1, 1));
  assert.deepEqual(
    occurrences.map((item) => item.start.slice(0, 10)),
    ['2026-01-05', '2026-01-12', '2026-01-19'],
  );
});

test('editing only the second occurrence leaves the first and third unchanged', () => {
  const { store } = weeklyStore();
  const edited = saveEventOccurrence(store, 'weekly-standup::2026-01-12T09:00', { title: 'Changed standup' });
  const occurrences = expandCalendar(edited, new Date(2026, 0, 1), new Date(2026, 1, 1));
  assert.equal(occurrences.length, 3);
  assert.deepEqual(
    occurrences.map((item) => item.event.title),
    ['Weekly standup', 'Changed standup', 'Weekly standup'],
  );
  assert.equal(edited.events.filter((event) => event.id === 'weekly-standup').length, 1);
});

test('deleting one occurrence and then the rest of a series behaves as expected', () => {
  let { store } = weeklyStore();
  const afterSingle = deleteEventOccurrence(store, 'weekly-standup::2026-01-12T09:00');
  let occurrences = expandCalendar(afterSingle, new Date(2026, 0, 1), new Date(2026, 1, 1));
  assert.deepEqual(occurrences.map((item) => item.start.slice(0, 10)), ['2026-01-05', '2026-01-19']);

  store = deleteEventSeries(afterSingle, 'weekly-standup');
  occurrences = expandCalendar(store, new Date(2026, 0, 1), new Date(2026, 1, 1));
  assert.equal(occurrences.length, 0);
  assert.equal(store.events.length, 0);
});

test('all-day events use inclusive date keys and remain visible on their day', () => {
  const start = '2026-02-10';
  const event: CalendarEvent = {
    id: 'offsite',
    calendarId: 'calendar-personal',
    title: 'Offsite',
    description: '',
    location: '',
    start,
    end: '2026-02-11',
    allDay: true,
  };
  const store: CalendarStore = { ...createCalendarStore(), events: [event] };
  const occurrences = expandCalendar(store, new Date(2026, 1, 10), new Date(2026, 1, 11));
  assert.equal(occurrences.length, 1);
  assert.equal(occurrences[0].start, dateKey(new Date(2026, 1, 10)));
  assert.equal(occurrences[0].allDay, true);
});

test('calendar iCalendar export and import retain recurrence and exclusions', () => {
  let { store } = weeklyStore();
  store = deleteEventOccurrence(store, 'weekly-standup::2026-01-12T09:00');
  const ics = exportCalendarIcs(store);
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3/);
  assert.match(ics, /EXDATE:20260112T090000/);

  const imported = importIcs(ics.replace(/BEGIN:VTODO[\s\S]*?END:VTODO/g, ''));
  assert.equal(imported.events.length, 1);
  assert.equal(imported.events[0].title, 'Weekly standup');
  assert.equal(imported.events[0].recurrence?.freq, 'weekly');
  assert.deepEqual(imported.events[0].exdates, ['2026-01-12T09:00']);
});

test('calendar iCalendar retains a single edited occurrence as a RECURRENCE-ID override', () => {
  const { store } = weeklyStore();
  const edited = saveEventOccurrence(store, 'weekly-standup::2026-01-12T09:00', { title: 'Changed standup' });
  const ics = exportCalendarIcs(edited);
  assert.match(ics, /RECURRENCE-ID:20260112T090000/);
  assert.match(ics, /SUMMARY:Changed standup/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.equal((ics.match(/UID:weekly-standup@hi\.local/g) || []).length, 2);

  const imported = importIcs(ics);
  assert.equal(imported.events.length, 2);
  assert.deepEqual(
    expandCalendar({ ...createCalendarStore(), events: imported.events }, new Date(2026, 0, 1), new Date(2026, 1, 1))
      .map((item) => item.event.title),
    ['Weekly standup', 'Changed standup', 'Weekly standup'],
  );

  const roundTrip = exportCalendarIcs({ ...createCalendarStore(), events: imported.events });
  assert.match(roundTrip, /UID:weekly-standup@hi\.local/);
  assert.doesNotMatch(roundTrip, /UID:event-weekly-standup/);
});

test('task iCalendar export emits VTODO priority, status, tags and due date', () => {
  const tasks: Task[] = [
    {
      id: 'task-1',
      title: 'Draft release note',
      due: '2026-03-02',
      priority: 'high',
      status: 'in-progress',
      description: 'Summarize the breaking changes',
      subtasks: [],
      assignee: 'Local User',
      tags: ['release', 'docs'],
    },
  ];
  const ics = exportTaskIcs(tasks);
  assert.match(ics, /BEGIN:VTODO/);
  assert.match(ics, /PRIORITY:1/);
  assert.match(ics, /STATUS:IN-PROCESS/);
  assert.match(ics, /CATEGORIES:release,docs/);
  assert.match(ics, /DUE;VALUE=DATE:20260302/);

  const imported = importIcs(ics);
  assert.equal(imported.tasks.length, 1);
  assert.equal(imported.tasks[0].title, 'Draft release note');
  assert.equal(imported.tasks[0].priority, 'high');
  assert.equal(imported.tasks[0].status, 'in-progress');
});

test('normalisers reject malformed persisted calendar and task data', () => {
  const calendar = normaliseCalendarStore({
    calendars: [{ name: 42, color: 'red', visible: true }],
    events: [{ title: { bad: true }, start: 7, end: null }],
  });
  assert.equal(calendar.calendars.length, 1);
  assert.equal(calendar.calendars[0].name, 'Calendar');
  assert.equal(calendar.calendars[0].color, '#c47a3c');
  assert.equal(calendar.events[0].title, 'Untitled event');
  assert.equal(calendar.events[0].start, '');

  const tasks = normaliseTaskStore({
    tasks: [{ title: { bad: true }, priority: 'urgent', status: 'unknown', tags: [1, 'ok'] }],
  });
  assert.equal(tasks.tasks[0].title, 'Untitled task');
  assert.equal(tasks.tasks[0].priority, 'medium');
  assert.equal(tasks.tasks[0].status, 'todo');
  assert.deepEqual(tasks.tasks[0].tags, ['ok']);
});
