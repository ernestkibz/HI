import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { EmptyState } from '../components/Common';
import { PaneResizer, usePersistedSize } from '../components/Workbench';
import { Icon } from '../components/Icon';
import { ModulePlaceholder, WorkspaceModuleBar, resolveModule, useWorkspaceModule } from '../components/WorkspaceFrame';
import { WORKSPACE_MODULES } from '../lib/workspaceModules';
import { useApp } from '../lib/context';
import { parseCSV } from '../lib/csv';
import { workspaceStore } from '../lib/platform';

interface Patient {
  id: string;
  first: string;
  last: string;
  birthdate: string;
  deathdate: string;
  gender: string;
  race: string;
  ethnicity: string;
  marital: string;
  city: string;
  state: string;
}

interface Encounter {
  id: string;
  start: string;
  stop: string;
  className: string;
  description: string;
  reason: string;
}
interface Condition {
  start: string;
  stop: string;
  description: string;
}
interface Medication {
  start: string;
  stop: string;
  description: string;
  reason: string;
}
interface Allergy {
  start: string;
  description: string;
  category: string;
  reaction: string;
  severity: string;
}
interface Observation {
  date: string;
  description: string;
  value: string;
  units: string;
}
interface Procedure {
  start: string;
  description: string;
  reason: string;
}
interface ClinicalNote {
  id: string;
  text: string;
  created: number;
}
interface AuditEntry {
  at: string;
  action: string;
  detail: string;
}

interface Cohort {
  dir: string;
  patients: Patient[];
  encounters: Record<string, Encounter[]>;
  conditions: Record<string, Condition[]>;
  medications: Record<string, Medication[]>;
  allergies: Record<string, Allergy[]>;
  observations: Record<string, Observation[]>;
  procedures: Record<string, Procedure[]>;
}

function parseTable(text: string): Record<string, string>[] {
  const rows = parseCSV(text);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toUpperCase());
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => cell.trim() !== ''))
    .map((row) => {
      const obj: Record<string, string> = {};
      header.forEach((name, index) => {
        obj[name] = row[index] ?? '';
      });
      return obj;
    });
}

const val = (row: Record<string, string>, key: string): string => row[key.toUpperCase()] ?? '';

function groupBy<T>(rows: Record<string, string>[], map: (row: Record<string, string>) => T): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const row of rows) {
    const patient = val(row, 'PATIENT');
    if (!patient) continue;
    (out[patient] ||= []).push(map(row));
  }
  return out;
}

async function loadCohort(workspace: string): Promise<Cohort | null> {
  const files = await workspaceStore.list(workspace);
  const patientFiles = files
    .filter((file) => !file.isDir && /^synthea\/.+\/csv\/patients\.csv$/.test(file.path))
    .sort((a, b) => a.path.localeCompare(b.path));
  if (!patientFiles.length) return null;
  const dir = patientFiles[patientFiles.length - 1].path.replace(/\/patients\.csv$/, '');
  const read = async (name: string) => {
    try {
      return parseTable(await workspaceStore.readText(workspace, `${dir}/${name}`));
    } catch {
      return [];
    }
  };
  const [patientsRaw, encountersRaw, conditionsRaw, medicationsRaw, allergiesRaw, observationsRaw, proceduresRaw] =
    await Promise.all([
      read('patients.csv'),
      read('encounters.csv'),
      read('conditions.csv'),
      read('medications.csv'),
      read('allergies.csv'),
      read('observations.csv'),
      read('procedures.csv'),
    ]);

  const patients: Patient[] = patientsRaw.map((row) => ({
    id: val(row, 'ID'),
    first: val(row, 'FIRST'),
    last: val(row, 'LAST'),
    birthdate: val(row, 'BIRTHDATE'),
    deathdate: val(row, 'DEATHDATE'),
    gender: val(row, 'GENDER'),
    race: val(row, 'RACE'),
    ethnicity: val(row, 'ETHNICITY'),
    marital: val(row, 'MARITAL'),
    city: val(row, 'CITY'),
    state: val(row, 'STATE'),
  }));

  return {
    dir,
    patients,
    encounters: groupBy(encountersRaw, (row) => ({
      id: val(row, 'ID'),
      start: val(row, 'START'),
      stop: val(row, 'STOP'),
      className: val(row, 'ENCOUNTERCLASS'),
      description: val(row, 'DESCRIPTION'),
      reason: val(row, 'REASONDESCRIPTION'),
    })),
    conditions: groupBy(conditionsRaw, (row) => ({
      start: val(row, 'START'),
      stop: val(row, 'STOP'),
      description: val(row, 'DESCRIPTION'),
    })),
    medications: groupBy(medicationsRaw, (row) => ({
      start: val(row, 'START'),
      stop: val(row, 'STOP'),
      description: val(row, 'DESCRIPTION'),
      reason: val(row, 'REASONDESCRIPTION'),
    })),
    allergies: groupBy(allergiesRaw, (row) => ({
      start: val(row, 'START'),
      description: val(row, 'DESCRIPTION'),
      category: val(row, 'CATEGORY'),
      reaction: val(row, 'REACTION1') || val(row, 'DESCRIPTION1'),
      severity: val(row, 'SEVERITY1'),
    })),
    observations: groupBy(observationsRaw, (row) => ({
      date: val(row, 'DATE'),
      description: val(row, 'DESCRIPTION'),
      value: val(row, 'VALUE'),
      units: val(row, 'UNITS'),
    })),
    procedures: groupBy(proceduresRaw, (row) => ({
      start: val(row, 'START'),
      description: val(row, 'DESCRIPTION'),
      reason: val(row, 'REASONDESCRIPTION'),
    })),
  };
}

function fmtDate(value: string): string {
  return value ? value.slice(0, 10) : '—';
}

function ageOf(patient: Patient): string {
  if (!patient.birthdate) return '—';
  const birth = new Date(patient.birthdate);
  const end = patient.deathdate ? new Date(patient.deathdate) : new Date();
  let years = end.getFullYear() - birth.getFullYear();
  const monthDiff = end.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && end.getDate() < birth.getDate())) years -= 1;
  return `${Math.max(0, years)}${patient.deathdate ? ' (deceased)' : ''}`;
}

const NOTICE_KEY = 'trainingNoticeAccepted';
const NOTES_FILE = 'clinical/notes.json';
const AUDIT_FILE = 'clinical/audit.jsonl';

type ChartTab = 'overview' | 'encounters' | 'diagnoses' | 'medications' | 'allergies' | 'observations' | 'procedures' | 'notes';

const CHART_TABS: { id: ChartTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'encounters', label: 'Encounters' },
  { id: 'diagnoses', label: 'Diagnoses' },
  { id: 'medications', label: 'Medications' },
  { id: 'allergies', label: 'Allergies' },
  { id: 'observations', label: 'Observations' },
  { id: 'procedures', label: 'Procedures' },
  { id: 'notes', label: 'Clinical notes' },
];

export default function Clinical() {
  const [sidebarWidth, setSidebarWidth, resetSidebarWidth] = usePersistedSize('clinical.sidebar', 300, 220, 480);
  const { prefs, updatePrefs, notify, refreshWorkspaceFiles } = useApp();
  const [moduleId, setModuleId] = useWorkspaceModule('clinical', 'patients');
  const activeModule = resolveModule('clinical', moduleId);
  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [cohortLoading, setCohortLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chartTab, setChartTab] = useState<ChartTab>('overview');
  const [patientQuery, setPatientQuery] = useState('');
  const [notes, setNotes] = useState<Record<string, ClinicalNote[]>>({});
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [showAudit, setShowAudit] = useState(false);
  const [noteText, setNoteText] = useState('');

  const appendAudit = useCallback(async (action: string, detail: string) => {
    const entry: AuditEntry = { at: new Date().toISOString(), action, detail };
    setAudit((current) => {
      const next = [...current, entry];
      workspaceStore
        .writeText('clinical', AUDIT_FILE, next.map((item) => JSON.stringify(item)).join('\n'), false)
        .catch(() => undefined);
      return next;
    });
  }, []);

  const reload = useCallback(
    async (announce = false) => {
      setCohortLoading(true);
      try {
        const loaded = await loadCohort('clinical');
        setCohort(loaded);
        if (loaded && loaded.patients.length) {
          setSelectedId((current) =>
            current && loaded.patients.some((p) => p.id === current) ? current : loaded.patients[0].id,
          );
        } else {
          setSelectedId(null);
        }
        if (announce) notify('success', 'Cohort loaded', loaded ? `${loaded.patients.length} synthetic patients` : 'No cohort found');
      } catch (err) {
        notify('error', 'Could not load cohort', String(err));
      } finally {
        setCohortLoading(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    reload();
    (async () => {
      try {
        const parsed = JSON.parse(await workspaceStore.readText('clinical', NOTES_FILE));
        if (parsed && typeof parsed === 'object') setNotes(parsed);
      } catch {
        /* no notes yet */
      }
      try {
        const text = await workspaceStore.readText('clinical', AUDIT_FILE);
        const entries = text
          .split(/\r?\n/)
          .filter((line) => line.trim())
          .map((line) => {
            try {
              return JSON.parse(line) as AuditEntry;
            } catch {
              return null;
            }
          })
          .filter(Boolean) as AuditEntry[];
        setAudit(entries);
      } catch {
        /* no audit trail yet */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectPatient = (id: string) => {
    setSelectedId(id);
    setChartTab('overview');
    setNoteText('');
    const patient = cohort?.patients.find((p) => p.id === id);
    if (patient) appendAudit('view_patient', `${patient.first} ${patient.last} (${id})`);
  };

  const persistNotes = async (next: Record<string, ClinicalNote[]>) => {
    setNotes(next);
    try {
      await workspaceStore.writeText('clinical', NOTES_FILE, JSON.stringify(next, null, 2), true);
      await refreshWorkspaceFiles('clinical');
    } catch (err) {
      notify('error', 'Could not save notes', String(err));
    }
  };

  const saveNote = async () => {
    if (!selectedId || !noteText.trim()) return;
    const entry: ClinicalNote = { id: `note-${Date.now()}`, text: noteText.trim(), created: Date.now() };
    const next = { ...notes, [selectedId]: [entry, ...(notes[selectedId] || [])] };
    await persistNotes(next);
    setNoteText('');
    await appendAudit('save_note', `Clinical note saved for synthetic patient ${selectedId}`);
    notify('success', 'Clinical note saved', 'Saved in this training workspace.');
  };

  const filteredPatients = useMemo(() => {
    const list = cohort?.patients || [];
    const q = patientQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      `${p.first} ${p.last} ${p.id} ${p.gender} ${p.city}`.toLowerCase().includes(q),
    );
  }, [cohort, patientQuery]);

  const onPatientListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!filteredPatients.length) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const index = filteredPatients.findIndex((p) => p.id === selectedId);
    let next = index < 0 ? 0 : index;
    if (event.key === 'ArrowDown') next = Math.min(filteredPatients.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, index <= 0 ? 0 : index - 1);
    else if (event.key === 'Home') next = 0;
    else next = filteredPatients.length - 1;
    selectPatient(filteredPatients[next].id);
  };

  const onChartTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const index = CHART_TABS.findIndex((tab) => tab.id === chartTab);
    let next = index < 0 ? 0 : index;
    if (event.key === 'ArrowRight') next = (index + 1) % CHART_TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + CHART_TABS.length) % CHART_TABS.length;
    else if (event.key === 'Home') next = 0;
    else next = CHART_TABS.length - 1;
    const target = CHART_TABS[next];
    if (!target) return;
    setChartTab(target.id);
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons[next]?.focus();
  };

  if (!prefs[NOTICE_KEY]) {
    return (
      <div className="workspace">
        <div className="ws-main">
          <div className="training-gate">
            <div className="gate-card">
              <div className="empty-icon"><Icon name="shield" size={28} /></div>
              <div className="eyebrow">Clinical training workspace</div>
              <h2 className="serif">Synthetic records only</h2>
              <p>
                This workspace is restricted to fictional synthetic patients. Do not enter real patient
                information. All activity in this workspace is recorded in a local audit trail.
              </p>
              <ul className="gate-list">
                <li>Patient records come from synthetic CSV output in the Clinical workspace folder. The HI-owned synthetic generator (CL-1) is planned for Sprint S16.</li>
                <li>Clinical notes and the audit trail stay on this device.</li>
                <li>OpenEMR, OpenMRS, OpenELIS and Orthanc are reference study material; external service connectors arrive in a later increment.</li>
              </ul>
              <button
                className="btn primary"
                onClick={() => {
                  updatePrefs({ [NOTICE_KEY]: true } as never);
                  appendAudit('training_acknowledged', 'Training-only synthetic-data notice accepted.');
                }}
              >
                <Icon name="check" size={15} /> Continue with synthetic records
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const patient = cohort?.patients.find((p) => p.id === selectedId) || null;
  const encounters = patient ? cohort?.encounters[patient.id] || [] : [];
  const conditions = patient ? cohort?.conditions[patient.id] || [] : [];
  const medications = patient ? cohort?.medications[patient.id] || [] : [];
  const allergies = patient ? cohort?.allergies[patient.id] || [] : [];
  const observations = patient ? cohort?.observations[patient.id] || [] : [];
  const procedures = patient ? cohort?.procedures[patient.id] || [] : [];
  const patientNotes = patient ? notes[patient.id] || [] : [];

  return (
    <div className="workspace">
      <div className="ws-sidebar clinical-sidebar" style={{ width: sidebarWidth }}>
        <div className="explorer-head">
          <span className="eyebrow">Synthetic cohort</span>
          <button className="icon-btn" title="Reload cohort from workspace files" onClick={() => reload(true)}>
            <Icon name="refresh" size={15} />
          </button>
        </div>
        <div className="generate-box">
          <div className="eyebrow">Synthetic patient generator</div>
          <p className="muted small-text">
            Not yet available (HI-owned engine CL-1, Sprint S16). Existing synthetic CSV exports in
            this workspace still load into the patient chart.
          </p>
        </div>
        <div className="pane-toolbar">
          <div className="search-field">
            <Icon name="search" size={14} />
            <input value={patientQuery} onChange={(event) => setPatientQuery(event.target.value)} placeholder="Search synthetic patients" />
          </div>
        </div>
        <div
          className="explorer-list"
          role="listbox"
          aria-label="Synthetic patients"
          tabIndex={0}
          onKeyDown={onPatientListKeyDown}
        >
          {cohortLoading && <div className="list-empty">Loading cohort…</div>}
          {!cohortLoading && !cohort && <div className="list-empty">No synthetic patients yet.</div>}
          {!cohortLoading && cohort && filteredPatients.length === 0 && <div className="list-empty">No patients match.</div>}
          {filteredPatients.map((p) => (
            <button
              key={p.id}
              className={`patient-row ${selectedId === p.id ? 'active' : ''}`}
              role="option"
              aria-selected={selectedId === p.id}
              onClick={() => selectPatient(p.id)}
              title={p.id}
            >
              <span className="patient-avatar">{(p.first[0] || '?')}{(p.last[0] || '')}</span>
              <span className="patient-info">
                <span className="patient-name">{p.first} {p.last}</span>
                <span className="patient-meta">{fmtDate(p.birthdate)} · {p.gender === 'M' ? 'Male' : p.gender === 'F' ? 'Female' : p.gender || 'Unknown'}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="list-foot">{cohort ? `${cohort.patients.length} synthetic patients · ${cohort.dir}` : 'Synthetic CSV output'}</div>
      </div>

      <PaneResizer
        label="Resize cohort panel"
        value={sidebarWidth}
        min={220}
        max={480}
        onChange={setSidebarWidth}
        onReset={resetSidebarWidth}
      />
      <div className="ws-main clinical-main">
        <div className="training-banner">
          <Icon name="shield" size={14} />
          <span>Training environment — synthetic patients only. Every action is recorded in the local audit trail.</span>
          <button className="btn ghost small" onClick={() => setShowAudit((value) => !value)}>
            <Icon name="history" size={13} /> {showAudit ? 'Hide audit trail' : `Audit trail (${audit.length})`}
          </button>
        </div>

        <WorkspaceModuleBar
          workspace="clinical"
          modules={WORKSPACE_MODULES.clinical}
          active={moduleId}
          onSelect={(id) => {
            setModuleId(id);
            if (id === 'patients') {
              setChartTab('overview');
              setShowAudit(false);
            } else if (id === 'chart') {
              setShowAudit(false);
            } else if (id === 'notes') {
              setChartTab('notes');
              setShowAudit(false);
            } else if (id === 'audit') {
              setShowAudit(true);
            }
          }}
          meta={
            <span className="tool-tabs-info">
              {cohort ? `${cohort.patients.length} synthetic patients` : 'No cohort loaded'} · {audit.length} audit entries
            </span>
          }
        />

        {!cohort && !cohortLoading && moduleId !== 'audit' && (
          <div className="start-surface">
            <header className="start-head">
              <div>
                <div className="eyebrow">Clinical · Training workspace</div>
                <h2>Synthetic cohort</h2>
                <p className="muted small-text">
                  No synthetic patients are loaded yet. HI does not generate synthetic patients in this build
                  (CL-1 is planned); it reads a CSV export placed in this workspace.
                </p>
              </div>
            </header>
            <div className="start-grid">
              <section className="start-card">
                <div className="eyebrow">Load a cohort</div>
                <ol className="start-steps">
                  <li>Export a Synthea CSV bundle.</li>
                  <li>
                    Place the export under <code>synthea/&lt;name&gt;/csv/</code> in the Clinical workspace folder.
                  </li>
                  <li>Return here and reload the cohort.</li>
                </ol>
                <div className="viewer-empty-formats">
                  <span>patients.csv</span>
                  <span>encounters.csv</span>
                  <span>conditions.csv</span>
                  <span>medications.csv</span>
                  <span>allergies.csv</span>
                  <span>observations.csv</span>
                  <span>procedures.csv</span>
                </div>
                <div className="document-create-actions">
                  <button className="btn primary" onClick={() => void reload(true)}>
                    <Icon name="refresh" size={14} /> Reload cohort
                  </button>
                </div>
              </section>
              <section className="start-card">
                <div className="eyebrow">What loads</div>
                <p className="muted small-text">
                  Patients, encounters, conditions, medications, allergies, observations and procedures from the
                  same CSV folder. Nothing leaves this device.
                </p>
              </section>
            </div>
          </div>
        )}

        {(moduleId === 'orders' || moduleId === 'imaging' || moduleId === 'reports') && (
          <div className="tool-surface">
            <ModulePlaceholder
              workspace="clinical"
              module={activeModule}
              note={
                <p className="muted small-text">
                  Clinical remains synthetic-data-only until the Uganda PHI release gate passes. No imaging,
                  laboratory or report records are created by this build.
                </p>
              }
            />
          </div>
        )}

        {moduleId === 'audit' && (
          <div className="tool-surface">
            <div className="module-note-panel">
              <div className="eyebrow">Local audit trail · {AUDIT_FILE}</div>
              <h3>Recorded activity ({audit.length})</h3>
              <p className="muted small-text">
                Every chart open, note save and training acknowledgement in this workspace is appended here on
                this device.
              </p>
              <div className="audit-list">
                {audit.length === 0 && <div className="muted small-text">No audit entries yet.</div>}
                {[...audit].reverse().slice(0, 80).map((entry, index) => (
                  <div key={`${entry.at}-${index}`} className="audit-row">
                    <span className="muted small-text">{new Date(entry.at).toLocaleString()}</span>
                    <span className="audit-action">{entry.action}</span>
                    <span>{entry.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {(moduleId === 'patients' || moduleId === 'chart' || moduleId === 'notes') && cohort && !patient && (
          <EmptyState icon="clinical" title="Select a synthetic patient" text="Choose a patient from the cohort list." />
        )}

        {(moduleId === 'patients' || moduleId === 'chart' || moduleId === 'notes') && cohort && patient && (
          <div className="chart">
            <div className="chart-head">
              <div className="patient-avatar large">{(patient.first[0] || '?')}{(patient.last[0] || '')}</div>
              <div className="chart-identity">
                <div className="eyebrow">Synthetic patient · {patient.id}</div>
                <h2 className="serif">{patient.first} {patient.last}</h2>
                <div className="chart-facts">
                  <span>Born {fmtDate(patient.birthdate)}</span>
                  <span>Age {ageOf(patient)}</span>
                  <span>{patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : patient.gender || 'Unknown'}</span>
                  {patient.city && <span>{patient.city}, {patient.state}</span>}
                </div>
              </div>
              <div className="chart-counts">
                <span><strong>{encounters.length}</strong> encounters</span>
                <span><strong>{conditions.length}</strong> diagnoses</span>
                <span><strong>{medications.length}</strong> medications</span>
              </div>
            </div>

            <div
              className="tool-tabs chart-tabs"
              role="tablist"
              aria-label="Patient chart sections"
              onKeyDown={onChartTabKeyDown}
            >
              {CHART_TABS.map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  id={`chart-tab-${tab.id}`}
                  aria-selected={chartTab === tab.id}
                  aria-controls="chart-panel"
                  tabIndex={chartTab === tab.id ? 0 : -1}
                  className={`tool-tab ${chartTab === tab.id ? 'active' : ''}`}
                  onClick={() => setChartTab(tab.id)}
                >
                  {tab.label}
                  {tab.id === 'notes' && patientNotes.length > 0 && <span className="count-badge">{patientNotes.length}</span>}
                </button>
              ))}
            </div>

            <div
              className="chart-body"
              id="chart-panel"
              role="tabpanel"
              aria-labelledby={`chart-tab-${chartTab}`}
            >
              {chartTab === 'overview' && (
                <div className="chart-overview">
                  <div className="stat-grid">
                    {[
                      { label: 'Encounters', value: encounters.length },
                      { label: 'Diagnoses', value: conditions.length },
                      { label: 'Medications', value: medications.length },
                      { label: 'Allergies', value: allergies.length },
                      { label: 'Observations', value: observations.length },
                      { label: 'Procedures', value: procedures.length },
                    ].map((item) => (
                      <div className="stat-card" key={item.label}>
                        <span className="stat-value">{item.value}</span>
                        <span className="stat-label">{item.label}</span>
                      </div>
                    ))}
                  </div>
                  <div className="overview-columns">
                    <section className="model-section">
                      <h3>Demographics</h3>
                      <dl className="meta-list inline">
                        <div><dt>Race</dt><dd>{patient.race || '—'}</dd></div>
                        <div><dt>Ethnicity</dt><dd>{patient.ethnicity || '—'}</dd></div>
                        <div><dt>Marital status</dt><dd>{patient.marital || '—'}</dd></div>
                        <div><dt>Location</dt><dd>{[patient.city, patient.state].filter(Boolean).join(', ') || '—'}</dd></div>
                      </dl>
                    </section>
                    <section className="model-section">
                      <h3>Most recent encounter</h3>
                      {encounters[0] ? (
                        <div className="recent-encounter">
                          <strong>{encounters[0].description || 'Encounter'}</strong>
                          <span className="muted">{fmtDate(encounters[0].start)} · {encounters[0].className || 'visit'}</span>
                          {encounters[0].reason && <span className="muted">Reason: {encounters[0].reason}</span>}
                        </div>
                      ) : (
                        <p className="muted">No encounters recorded.</p>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {chartTab === 'encounters' && (
                <DataTable
                  headers={['Date', 'Class', 'Description', 'Reason']}
                  rows={encounters.map((e) => [fmtDate(e.start), e.className, e.description, e.reason || '—'])}
                  empty="No encounters recorded."
                />
              )}
              {chartTab === 'diagnoses' && (
                <DataTable
                  headers={['Start', 'End', 'Description']}
                  rows={conditions.map((c) => [fmtDate(c.start), fmtDate(c.stop), c.description])}
                  empty="No diagnoses recorded."
                />
              )}
              {chartTab === 'medications' && (
                <DataTable
                  headers={['Start', 'End', 'Medication', 'Reason']}
                  rows={medications.map((m) => [fmtDate(m.start), fmtDate(m.stop), m.description, m.reason || '—'])}
                  empty="No medications recorded."
                />
              )}
              {chartTab === 'allergies' && (
                <DataTable
                  headers={['Start', 'Allergy', 'Category', 'Reaction', 'Severity']}
                  rows={allergies.map((a) => [fmtDate(a.start), a.description, a.category || '—', a.reaction || '—', a.severity || '—'])}
                  empty="No allergies recorded."
                />
              )}
              {chartTab === 'observations' && (
                <DataTable
                  headers={['Date', 'Observation', 'Value', 'Units']}
                  rows={observations.slice(0, 150).map((o) => [fmtDate(o.date), o.description, o.value, o.units || '—'])}
                  empty="No observations recorded."
                  note={observations.length > 150 ? `Showing the first 150 of ${observations.length} observations.` : undefined}
                />
              )}
              {chartTab === 'procedures' && (
                <DataTable
                  headers={['Date', 'Procedure', 'Reason']}
                  rows={procedures.map((p) => [fmtDate(p.start), p.description, p.reason || '—'])}
                  empty="No procedures recorded."
                />
              )}
              {chartTab === 'notes' && (
                <div className="notes-layout">
                  <div className="note-composer">
                    <div className="eyebrow">New clinical note</div>
                    <textarea
                      rows={4}
                      value={noteText}
                      onChange={(event) => setNoteText(event.target.value)}
                      placeholder="Write a training note about this synthetic patient…"
                    />
                    <button className="btn primary small" onClick={saveNote} disabled={!noteText.trim()}>
                      <Icon name="save" size={13} /> Save note
                    </button>
                  </div>
                  <div className="note-list">
                    {patientNotes.length === 0 && <div className="list-empty">No clinical notes for this synthetic patient yet.</div>}
                    {patientNotes.map((note) => (
                      <div className="note-card" key={note.id}>
                        <div className="muted small-text">{new Date(note.created).toLocaleString()}</div>
                        <p>{note.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {showAudit && (
              <div className="dock-panel audit-panel">
                <div className="dock-head">
                  <div className="toolbar-group">
                    <Icon name="history" size={14} />
                    <strong>Local audit trail</strong>
                    <span className="muted small-text">{AUDIT_FILE}</span>
                  </div>
                  <button className="btn ghost small" onClick={() => setShowAudit(false)}>Close</button>
                </div>
                <div className="audit-list">
                  {audit.length === 0 && <div className="muted small-text">No audit entries yet.</div>}
                  {[...audit].reverse().slice(0, 60).map((entry, index) => (
                    <div key={`${entry.at}-${index}`} className="audit-row">
                      <span className="muted small-text">{new Date(entry.at).toLocaleString()}</span>
                      <span className="audit-action">{entry.action}</span>
                      <span>{entry.detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DataTable({
  headers,
  rows,
  empty,
  note,
}: {
  headers: string[];
  rows: string[][];
  empty: string;
  note?: string;
}) {
  if (!rows.length) return <div className="list-empty padded">{empty}</div>;
  return (
    <div className="table-scroll">
      {note && <div className="muted small-text table-note">{note}</div>}
      <table className="data-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell || '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
