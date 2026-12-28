import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import type { FileEntry } from '../lib/types';
import {
  createTaskStore,
  dateKey,
  exportTaskIcs,
  importIcs,
  nextId,
  normaliseTaskStore,
  parseLocalDateTime,
  type RecurrenceRule,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type TaskStore,
} from '../lib/office-planning';

type Repeat = 'none' | RecurrenceRule['freq'];
const STATUSES: TaskStatus[] = ['todo', 'in-progress', 'done'];
const STATUS_LABELS: Record<TaskStatus, string> = { todo: 'To do', 'in-progress': 'In progress', done: 'Done' };
const PRIORITY_LABELS: Record<TaskPriority, string> = { high: 'High', medium: 'Medium', low: 'Low' };
const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Props {
  workspace: string;
  files: FileEntry[];
  path: string | null;
  onPick: (path: string) => void;
}

interface SubtaskDraft {
  id: string;
  title: string;
  done: boolean;
}

interface TaskForm {
  title: string;
  due: string;
  priority: TaskPriority;
  status: TaskStatus;
  description: string;
  assignee: string;
  tags: string;
  subtasks: SubtaskDraft[];
  repeat: Repeat;
  interval: string;
  weekdays: number[];
  count: string;
  until: string;
}

function uniqueName(files: FileEntry[], base: string, ext: string): string {
  const names = new Set(files.map((file) => file.path));
  if (!names.has(`${base}.${ext}`)) return `${base}.${ext}`;
  for (let i = 2; i < 1000; i += 1) {
    if (!names.has(`${base}-${i}.${ext}`)) return `${base}-${i}.${ext}`;
  }
  return `${base}-${Date.now()}.${ext}`;
}

function emptyForm(): TaskForm {
  return {
    title: '',
    due: '',
    priority: 'medium',
    status: 'todo',
    description: '',
    assignee: '',
    tags: '',
    subtasks: [],
    repeat: 'none',
    interval: '1',
    weekdays: [0],
    count: '',
    until: '',
  };
}

function dueLabel(due: string): string {
  const date = parseLocalDateTime(due);
  if (!date) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function TaskPanel({ workspace, files, path, onPick }: Props) {
  const { refreshWorkspaceFiles, notify } = useApp();
  const [store, setStore] = useState<TaskStore>(() => createTaskStore());
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState<'list' | 'board'>('list');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [sort, setSort] = useState<'due' | 'priority' | 'title'>('due');
  const [form, setForm] = useState<TaskForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const taskFiles = useMemo(
    () => files.filter((file) => !file.isDir && file.path.endsWith('.hitasks')),
    [files],
  );

  useEffect(() => {
    if (!path && taskFiles.length > 0) onPick(taskFiles[0].path);
  }, [path, taskFiles, onPick]);

  useEffect(() => {
    let cancelled = false;
    if (!path) return;
    workspaceStore
      .readText(workspace, path)
      .then((text) => {
        if (cancelled) return;
        setStore(normaliseTaskStore(JSON.parse(text)));
        setDirty(false);
      })
      .catch((error) => {
        if (!cancelled) notify('error', 'Could not open tasks', String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [path, workspace, notify]);

  const makeFile = async (initial: TaskStore): Promise<string> => {
    const name = uniqueName(files, 'Tasks', 'hitasks');
    await workspaceStore.writeText(workspace, name, JSON.stringify(initial, null, 2), false);
    await refreshWorkspaceFiles(workspace);
    onPick(name);
    return name;
  };

  const createTaskFile = async () => {
    try {
      const initial = createTaskStore();
      await makeFile(initial);
      setStore(initial);
      setDirty(false);
      notify('success', 'Task list created', 'Tasks.hitasks');
    } catch (error) {
      notify('error', 'Could not create task list', String(error));
    }
  };

  const commit = (next: TaskStore) => {
    setStore(next);
    setDirty(true);
  };

  const save = async (candidate: TaskStore = store) => {
    try {
      let target = path;
      if (!target) target = await makeFile(candidate);
      await workspaceStore.writeText(workspace, target, JSON.stringify(candidate, null, 2), true);
      await refreshWorkspaceFiles(workspace);
      setStore(candidate);
      if (target !== path) onPick(target);
      setDirty(false);
      notify('success', 'Tasks saved', target);
    } catch (error) {
      notify('error', 'Could not save tasks', String(error));
    }
  };

  const openNew = () => {
    setEditingId(null);
    setForm(emptyForm());
  };

  const openEdit = (task: Task) => {
    setEditingId(task.id);
    setForm({
      title: task.title,
      due: task.due,
      priority: task.priority,
      status: task.status,
      description: task.description,
      assignee: task.assignee,
      tags: task.tags.join(', '),
      subtasks: task.subtasks.map((child) => ({ ...child })),
      repeat: task.recurrence?.freq || 'none',
      interval: String(task.recurrence?.interval || 1),
      weekdays: task.recurrence?.weekdays?.length ? task.recurrence.weekdays : [0],
      count: task.recurrence?.count ? String(task.recurrence.count) : '',
      until: task.recurrence?.until || '',
    });
  };

  const saveForm = () => {
    if (!form) return;
    if (!form.title.trim()) {
      notify('error', 'Task needs a title');
      return;
    }
    const rule: RecurrenceRule | undefined = form.repeat === 'none'
      ? undefined
      : {
          freq: form.repeat,
          interval: Math.max(1, Number(form.interval) || 1),
          weekdays: form.repeat === 'weekly' && form.weekdays.length ? form.weekdays : undefined,
          count: form.count ? Math.max(1, Number(form.count) || 1) : undefined,
          until: form.until || undefined,
        };
    const task: Task = {
      id: editingId || nextId('task'),
      title: form.title.trim(),
      due: form.due,
      priority: form.priority,
      status: form.status,
      description: form.description,
      assignee: form.assignee,
      tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      subtasks: form.subtasks.filter((child) => child.title.trim()),
      recurrence: rule,
    };
    commit({
      ...store,
      tasks: editingId ? store.tasks.map((item) => (item.id === editingId ? task : item)) : [...store.tasks, task],
    });
    setForm(null);
    setEditingId(null);
  };

  const removeTask = () => {
    if (!editingId) return;
    commit({ ...store, tasks: store.tasks.filter((task) => task.id !== editingId) });
    setForm(null);
    setEditingId(null);
  };

  const setTaskStatus = (id: string, status: TaskStatus) => {
    commit({ ...store, tasks: store.tasks.map((task) => (task.id === id ? { ...task, status } : task)) });
  };

  const toggleTask = (task: Task) => setTaskStatus(task.id, task.status === 'done' ? 'todo' : 'done');

  const readIcsFile = async (file: File) => {
    try {
      const parsed = importIcs(await file.text());
      const next: TaskStore = { ...store, tasks: [...store.tasks, ...parsed.tasks] };
      commit(next);
      await save(next);
      notify('success', 'iCalendar imported', `${parsed.tasks.length} task(s)`);
    } catch (error) {
      notify('error', 'Could not import iCalendar', String(error));
    }
  };

  const exportIcs = async () => {
    try {
      const name = `${(path || 'Tasks').replace(/\.hitasks$/i, '')}.ics`;
      await workspaceStore.writeText(workspace, name, exportTaskIcs(store.tasks), true);
      await refreshWorkspaceFiles(workspace);
      notify('success', 'iCalendar exported', name);
    } catch (error) {
      notify('error', 'Could not export iCalendar', String(error));
    }
  };

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return store.tasks
      .filter((task) => statusFilter === 'all' || task.status === statusFilter)
      .filter((task) => priorityFilter === 'all' || task.priority === priorityFilter)
      .filter((task) => !needle || task.title.toLowerCase().includes(needle) || task.tags.some((tag) => tag.toLowerCase().includes(needle)))
      .sort((left, right) => {
        if (sort === 'priority') return PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority];
        if (sort === 'title') return left.title.localeCompare(right.title);
        const leftDue = parseLocalDateTime(left.due)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const rightDue = parseLocalDateTime(right.due)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return leftDue - rightDue;
      });
  }, [store.tasks, query, statusFilter, priorityFilter, sort]);

  return (
    <div className="task-panel">
      <div className="editor-toolbar">
        <div className="doc-title">
          <Icon name="check" size={15} />
          <strong>{path || 'Tasks'}</strong>
          {dirty && <span className="dirty-dot" title="Unsaved changes" />}
        </div>
        <div className="toolbar-group">
          {taskFiles.length > 0 && (
            <select className="select small" value={path || ''} onChange={(event) => onPick(event.target.value)} aria-label="Task file">
              {taskFiles.map((file) => <option key={file.path} value={file.path}>{file.path}</option>)}
            </select>
          )}
          <button className="btn ghost small" onClick={createTaskFile}><Icon name="plus" size={12} /> New</button>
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
          <Icon name="check" size={34} />
          <h3>A task list of your own</h3>
          <p>Create a local task list to plan work, break it into subtasks, and export it as iCalendar.</p>
          <button className="btn primary" onClick={createTaskFile}><Icon name="plus" size={14} /> Create task list</button>
        </div>
      ) : (
        <>
          <div className="task-controls">
            <div className="segmented">
              <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>List</button>
              <button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}>Board</button>
            </div>
            <input className="task-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks or tags" />
            <select className="select small" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | TaskStatus)}>
              <option value="all">All statuses</option>
              {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
            </select>
            <select className="select small" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as 'all' | TaskPriority)}>
              <option value="all">All priorities</option>
              {(['high', 'medium', 'low'] as const).map((priority) => <option key={priority} value={priority}>{PRIORITY_LABELS[priority]}</option>)}
            </select>
            <select className="select small" value={sort} onChange={(event) => setSort(event.target.value as 'due' | 'priority' | 'title')}>
              <option value="due">Sort by due</option>
              <option value="priority">Sort by priority</option>
              <option value="title">Sort by title</option>
            </select>
            <span className="planning-spacer" />
            <button className="btn primary small" onClick={openNew}><Icon name="plus" size={13} /> New task</button>
          </div>

          {view === 'list' && (
            <div className="task-list">
              {visible.length === 0 && <div className="planning-empty compact"><p>No tasks match these filters.</p></div>}
              {visible.map((task) => (
                <div className={`task-row ${task.status === 'done' ? 'done' : ''}`} key={task.id}>
                  <input
                    type="checkbox"
                    checked={task.status === 'done'}
                    onChange={() => toggleTask(task)}
                    aria-label={`Mark ${task.title} ${task.status === 'done' ? 'not done' : 'done'}`}
                  />
                  <button className="task-row-main" onClick={() => openEdit(task)}>
                    <strong>{task.title}</strong>
                    <span className="task-row-meta">
                      {task.due && <span>Due {dueLabel(task.due)}</span>}
                      {task.assignee && <span>{task.assignee}</span>}
                      {task.subtasks.length > 0 && <span>{task.subtasks.filter((child) => child.done).length}/{task.subtasks.length} subtasks</span>}
                      {task.recurrence && <span>Repeats {task.recurrence.freq}</span>}
                      {task.tags.map((tag) => <span className="tag-pill" key={tag}>{tag}</span>)}
                    </span>
                  </button>
                  <span className={`priority-pill ${task.priority}`}>{PRIORITY_LABELS[task.priority]}</span>
                  <span className={`status-pill ${task.status}`}>{STATUS_LABELS[task.status]}</span>
                </div>
              ))}
            </div>
          )}

          {view === 'board' && (
            <div className="task-board">
              {STATUSES.map((status) => (
                <div
                  className="task-column"
                  key={status}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const id = event.dataTransfer.getData('text/task-id');
                    if (id) setTaskStatus(id, status);
                  }}
                >
                  <div className="task-column-head">
                    <strong>{STATUS_LABELS[status]}</strong>
                    <span>{visible.filter((task) => task.status === status).length}</span>
                  </div>
                  <div className="task-column-body">
                    {visible.filter((task) => task.status === status).map((task) => (
                      <button
                        className="task-card"
                        key={task.id}
                        draggable
                        onDragStart={(event) => event.dataTransfer.setData('text/task-id', task.id)}
                        onClick={() => openEdit(task)}
                      >
                        <strong>{task.title}</strong>
                        {task.description && <small>{task.description}</small>}
                        <span className="task-card-meta">
                          {task.due && <span>Due {dueLabel(task.due)}</span>}
                          <span className={`priority-pill ${task.priority}`}>{PRIORITY_LABELS[task.priority]}</span>
                        </span>
                      </button>
                    ))}
                    {visible.filter((task) => task.status === status).length === 0 && <div className="task-column-empty">Drop tasks here</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {form && (
        <div className="planning-modal-backdrop" role="dialog" aria-modal="true" aria-label={editingId ? 'Edit task' : 'New task'}>
          <div className="planning-modal task-modal">
            <div className="planning-modal-head">
              <h3>{editingId ? 'Edit task' : 'New task'}</h3>
              <button className="btn ghost small" aria-label="Close" onClick={() => { setForm(null); setEditingId(null); }}><Icon name="close" size={14} /></button>
            </div>
            <div className="planning-form">
              <label className="planning-field wide">
                <span>Title</span>
                <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="What needs doing?" autoFocus />
              </label>
              <label className="planning-field">
                <span>Status</span>
                <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as TaskStatus })}>
                  {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
                </select>
              </label>
              <label className="planning-field">
                <span>Priority</span>
                <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as TaskPriority })}>
                  {(['high', 'medium', 'low'] as const).map((priority) => <option key={priority} value={priority}>{PRIORITY_LABELS[priority]}</option>)}
                </select>
              </label>
              <label className="planning-field">
                <span>Due</span>
                <input type="datetime-local" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} />
              </label>
              <label className="planning-field">
                <span>Assignee</span>
                <input value={form.assignee} onChange={(event) => setForm({ ...form, assignee: event.target.value })} placeholder="Local owner" />
              </label>
              <label className="planning-field wide">
                <span>Tags</span>
                <input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} placeholder="release, docs, follow-up" />
              </label>
              <label className="planning-field wide">
                <span>Description</span>
                <textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Details and acceptance notes" />
              </label>
              <div className="planning-field wide">
                <span>Subtasks</span>
                <div className="task-subtasks">
                  {form.subtasks.map((child) => (
                    <div className="task-subtask" key={child.id}>
                      <input
                        type="checkbox"
                        checked={child.done}
                        onChange={(event) => setForm({
                          ...form,
                          subtasks: form.subtasks.map((item) => (item.id === child.id ? { ...item, done: event.target.checked } : item)),
                        })}
                      />
                      <input
                        value={child.title}
                        onChange={(event) => setForm({
                          ...form,
                          subtasks: form.subtasks.map((item) => (item.id === child.id ? { ...item, title: event.target.value } : item)),
                        })}
                      />
                      <button className="btn ghost small" aria-label="Remove subtask" onClick={() => setForm({ ...form, subtasks: form.subtasks.filter((item) => item.id !== child.id) })}>
                        <Icon name="close" size={12} />
                      </button>
                    </div>
                  ))}
                  <button className="btn ghost small" onClick={() => setForm({ ...form, subtasks: [...form.subtasks, { id: nextId('subtask'), title: '', done: false }] })}>
                    <Icon name="plus" size={12} /> Add subtask
                  </button>
                </div>
              </div>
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
                      <span>{form.repeat}(s)</span>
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
                </>
              )}
            </div>
            <div className="planning-modal-actions">
              {editingId && <button className="btn ghost danger" onClick={removeTask}><Icon name="trash" size={13} /> Delete</button>}
              <span className="planning-spacer" />
              <button className="btn ghost" onClick={() => { setForm(null); setEditingId(null); }}>Cancel</button>
              <button className="btn primary" onClick={saveForm}><Icon name="check" size={13} /> Save task</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
