import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Check,
  ClipboardList,
  FileText,
  FlaskConical,
  HeartPulse,
  Image as ImageIcon,
  Pill,
  Plus,
  Search,
  Stethoscope,
  UserRound,
  Globe,
  BookOpen,
  X,
  FilePlus2,
  Calculator,
  Sparkles,
  Ruler,
} from 'lucide-react';
import {
  MedicalArchivesPanel,
  INITIAL_ARCHIVE_PLUGINS,
  INITIAL_RESEARCH_NOTES,
  type ArchivePlugin,
  type ResearchNote,
} from './MedicalArchivesPanel';
import { predictClinicalSoapContinuation } from '../../utils/dynamicSketchEngine';
import { WorkspaceGhostBanner } from '../../components/WorkspaceGhostBanner';
import clinicalThoraxXray from '../../assets/images/clinical_thorax_xray_1798576706054.jpg';

type ChartTab = 'summary' | 'notes' | 'orders' | 'labs' | 'imaging' | 'vitals' | 'schedule' | 'evidence' | 'archives';
type NoteTemplate = 'SOAP' | 'H&P' | 'Progress' | 'Discharge';

interface PatientRecord {
  id: string;
  mrn: string;
  name: string;
  dob: string;
  ageSex: string;
  codeStatus: 'FULL CODE' | 'DNR/DNI';
  setting: 'Inpatient' | 'Outpatient' | 'Urgent';
  roomBed: string;
  isolation: string;
  pcp: string;
  allergies: string[];
  chiefComplaint: string;
  problems: { icd10: string; title: string; acuity: 'Active' | 'Chronic' | 'Monitoring' }[];
  meds: { name: string; dose: string; route: string; freq: string; active: boolean }[];
  careTeam: { role: string; name: string }[];
  vitalsHistory: { time: string; hr: number; sys: number; dia: number; spo2: number; temp: number; rr: number }[];
  labs: {
    panel: string;
    name: string;
    value: number;
    unit: string;
    low: number;
    high: number;
    prev: number;
    flag: 'N' | 'H' | 'L';
  }[];
  imaging: { date: string; modality: string; study: string; impression: string; radiologist: string; status: 'Final' | 'Preliminary' }[];
}

interface ClinicalOrder {
  id: string;
  patientId: string;
  category: 'Medication' | 'Lab' | 'Imaging' | 'Nursing';
  order: string;
  priority: 'STAT' | 'Routine';
  orderedBy: string;
  timestamp: string;
  status: 'Active' | 'Discontinued';
}

interface ClinicalNote {
  id: string;
  patientId: string;
  template: NoteTemplate;
  author: string;
  timestamp: string;
  content: string;
  signed: boolean;
}

const PATIENTS: PatientRecord[] = [
  {
    id: 'p1',
    mrn: 'MRN-40819',
    name: 'Morrow, Hannah E.',
    dob: '1964-04-12',
    ageSex: '62F',
    codeStatus: 'FULL CODE',
    setting: 'Inpatient',
    roomBed: '4B-112',
    isolation: 'Standard',
    pcp: 'Dr. H. Sato, MD',
    allergies: ['Penicillin (Rash)', 'Sulfa drugs (Hives)'],
    chiefComplaint: 'Exertional chest tightness & mild dyspnea × 6 hrs',
    problems: [
      { icd10: 'I20.0', title: 'Unstable angina — rule out NSTEMI', acuity: 'Active' },
      { icd10: 'I10', title: 'Essential (primary) hypertension', acuity: 'Chronic' },
      { icd10: 'E11.9', title: 'Type 2 diabetes mellitus without complications', acuity: 'Chronic' },
      { icd10: 'E78.5', title: 'Hyperlipidemia, unspecified', acuity: 'Chronic' },
    ],
    meds: [
      { name: 'Aspirin', dose: '81 mg', route: 'PO', freq: 'Daily', active: true },
      { name: 'Atorvastatin', dose: '80 mg', route: 'PO', freq: 'QHS', active: true },
      { name: 'Metoprolol Succinate', dose: '50 mg', route: 'PO', freq: 'Daily', active: true },
      { name: 'Heparin Infusion', dose: '12 U/kg/hr', route: 'IV', freq: 'Continuous', active: true },
      { name: 'Metformin', dose: '1000 mg', route: 'PO', freq: 'BID (HELD)', active: false },
    ],
    careTeam: [
      { role: 'Attending', name: 'Dr. H. Sato, MD' },
      { role: 'Cardiology Consult', name: 'Dr. A. Mensah, MD' },
      { role: 'Primary RN', name: 'K. Alvarez, BSN' },
      { role: 'Pharmacist', name: 'P. Osei, PharmD' },
    ],
    vitalsHistory: [
      { time: '06:00', hr: 94, sys: 158, dia: 94, spo2: 95, temp: 36.8, rr: 20 },
      { time: '08:00', hr: 88, sys: 146, dia: 88, spo2: 96, temp: 36.7, rr: 18 },
      { time: '10:00', hr: 82, sys: 138, dia: 82, spo2: 97, temp: 36.9, rr: 17 },
      { time: '12:00', hr: 78, sys: 132, dia: 78, spo2: 98, temp: 36.8, rr: 16 },
    ],
    labs: [
      { panel: 'Cardiac', name: 'Troponin I (hs)', value: 48, unit: 'ng/L', low: 0, high: 14, prev: 29, flag: 'H' },
      { panel: 'Cardiac', name: 'BNP', value: 182, unit: 'pg/mL', low: 0, high: 100, prev: 150, flag: 'H' },
      { panel: 'CBC', name: 'WBC', value: 8.4, unit: 'K/µL', low: 4.0, high: 11.0, prev: 8.1, flag: 'N' },
      { panel: 'CBC', name: 'Hemoglobin', value: 12.6, unit: 'g/dL', low: 12.0, high: 16.0, prev: 12.9, flag: 'N' },
      { panel: 'CBC', name: 'Platelets', value: 242, unit: 'K/µL', low: 150, high: 400, prev: 251, flag: 'N' },
      { panel: 'CMP', name: 'Sodium', value: 138, unit: 'mmol/L', low: 136, high: 145, prev: 139, flag: 'N' },
      { panel: 'CMP', name: 'Potassium', value: 3.4, unit: 'mmol/L', low: 3.5, high: 5.1, prev: 3.7, flag: 'L' },
      { panel: 'CMP', name: 'Creatinine', value: 1.04, unit: 'mg/dL', low: 0.6, high: 1.1, prev: 0.98, flag: 'N' },
      { panel: 'CMP', name: 'Glucose', value: 168, unit: 'mg/dL', low: 70, high: 100, prev: 152, flag: 'H' },
    ],
    imaging: [
      {
        date: '2026-12-29 07:15',
        modality: 'ECG',
        study: '12-Lead Electrocardiogram',
        impression: 'Sinus rhythm at 82 bpm. Subtle 0.8 mm horizontal ST depression in V4–V6. No acute ST elevation.',
        radiologist: 'Dr. A. Mensah, MD',
        status: 'Final',
      },
      {
        date: '2026-12-29 08:40',
        modality: 'CXR',
        study: 'Chest PA & Lateral Portable',
        impression: 'Borderline cardiomegaly. No focal consolidation, pneumothorax, or pleural effusion.',
        radiologist: 'Dr. N. Volkov, MD',
        status: 'Final',
      },
    ],
  },
  {
    id: 'p2',
    mrn: 'MRN-41205',
    name: 'Okonkwo, Samuel T.',
    dob: '1978-09-21',
    ageSex: '48M',
    codeStatus: 'FULL CODE',
    setting: 'Urgent',
    roomBed: 'ED-06',
    isolation: 'Droplet',
    pcp: 'Dr. L. Chen, MD',
    allergies: ['NKDA'],
    chiefComplaint: 'Fever 38.9°C, productive cough, rigors × 48 hrs',
    problems: [
      { icd10: 'J18.9', title: 'Community-acquired pneumonia, right lower lobe', acuity: 'Active' },
      { icd10: 'R50.9', title: 'Fever, unspecified', acuity: 'Monitoring' },
    ],
    meds: [
      { name: 'Ceftriaxone', dose: '1 g', route: 'IV', freq: 'Q24H', active: true },
      { name: 'Azithromycin', dose: '500 mg', route: 'IV', freq: 'Daily', active: true },
      { name: 'Acetaminophen', dose: '650 mg', route: 'PO', freq: 'Q6H PRN', active: true },
    ],
    careTeam: [
      { role: 'ED Attending', name: 'Dr. H. Sato, MD' },
      { role: 'Respiratory', name: 'T. Brennan, RRT' },
    ],
    vitalsHistory: [
      { time: '09:00', hr: 112, sys: 114, dia: 72, spo2: 92, temp: 38.9, rr: 24 },
      { time: '11:00', hr: 102, sys: 118, dia: 74, spo2: 94, temp: 38.2, rr: 21 },
    ],
    labs: [
      { panel: 'CBC', name: 'WBC', value: 15.6, unit: 'K/µL', low: 4.0, high: 11.0, prev: 14.8, flag: 'H' },
      { panel: 'CBC', name: 'Lactate', value: 2.3, unit: 'mmol/L', low: 0.5, high: 2.0, prev: 2.5, flag: 'H' },
      { panel: 'CMP', name: 'Procalcitonin', value: 1.8, unit: 'ng/mL', low: 0.0, high: 0.5, prev: 1.2, flag: 'H' },
    ],
    imaging: [
      {
        date: '2026-12-29 09:30',
        modality: 'CXR',
        study: 'Chest Upright PA',
        impression: 'Patchy airspace opacity in right lower lobe consistent with acute lobar pneumonia.',
        radiologist: 'Dr. N. Volkov, MD',
        status: 'Final',
      },
    ],
  },
  {
    id: 'p3',
    mrn: 'MRN-39944',
    name: 'Lindholm, Astrid K.',
    dob: '1989-11-03',
    ageSex: '37F',
    codeStatus: 'FULL CODE',
    setting: 'Outpatient',
    roomBed: 'Clinic 2A',
    isolation: 'Standard',
    pcp: 'Dr. H. Sato, MD',
    allergies: ['Latex (Contact dermatitis)'],
    chiefComplaint: 'Routine postoperative follow-up — ACL reconstruction wk 6',
    problems: [{ icd10: 'Z98.89', title: 'Status post left knee ACL repair', acuity: 'Monitoring' }],
    meds: [{ name: 'Ibuprofen', dose: '400 mg', route: 'PO', freq: 'Q8H PRN', active: true }],
    careTeam: [
      { role: 'Attending', name: 'Dr. H. Sato, MD' },
      { role: 'Physical Therapy', name: 'M. Ferreira, DPT' },
    ],
    vitalsHistory: [{ time: '10:30', hr: 68, sys: 118, dia: 76, spo2: 99, temp: 36.6, rr: 14 }],
    labs: [{ panel: 'CBC', name: 'Hemoglobin', value: 13.8, unit: 'g/dL', low: 12.0, high: 16.0, prev: 13.6, flag: 'N' }],
    imaging: [
      {
        date: '2026-12-18 14:10',
        modality: 'MRI',
        study: 'MRI Left Knee without contrast',
        impression: 'Intact ACL graft fibers with expected early postoperative bone tunnel edema.',
        radiologist: 'Dr. E. Park, MD',
        status: 'Final',
      },
    ],
  },
];

const ORDER_SETS: Record<string, { category: ClinicalOrder['category']; order: string; priority: ClinicalOrder['priority'] }[]> = {
  'Chest Pain Rule-Out': [
    { category: 'Lab', order: 'Serial Troponin I (hs) q3h × 2', priority: 'STAT' },
    { category: 'Imaging', order: '12-Lead ECG repeat with chest pain', priority: 'STAT' },
    { category: 'Medication', order: 'Potassium Chloride 40 mEq PO × 1', priority: 'Routine' },
    { category: 'Nursing', order: 'Continuous telemetry monitoring & strict I/O', priority: 'STAT' },
  ],
  'Sepsis Bundle': [
    { category: 'Lab', order: 'Blood Cultures × 2 sets prior to antibiotics', priority: 'STAT' },
    { category: 'Lab', order: 'Serum Lactate repeat in 2 hrs', priority: 'STAT' },
    { category: 'Medication', order: 'Lactated Ringer’s 30 mL/kg IV bolus', priority: 'STAT' },
  ],
  'DM2 Inpatient Protocol': [
    { category: 'Nursing', order: 'Point-of-care glucose ACHS', priority: 'Routine' },
    { category: 'Medication', order: 'Sliding scale Insulin Lispro per protocol', priority: 'Routine' },
    { category: 'Lab', order: 'Hemoglobin A1c (if not resulted in 90d)', priority: 'Routine' },
  ],
};

const INITIAL_ORDERS: ClinicalOrder[] = [
  { id: 'o1', patientId: 'p1', category: 'Lab', order: 'Serial Troponin I (hs) — 6 hr delta', priority: 'STAT', orderedBy: 'Dr. H. Sato', timestamp: 'Today 11:45', status: 'Active' },
  { id: 'o2', patientId: 'p1', category: 'Imaging', order: 'Transthoracic Echocardiogram (TTE)', priority: 'Routine', orderedBy: 'Dr. A. Mensah', timestamp: 'Today 10:15', status: 'Active' },
  { id: 'o3', patientId: 'p2', category: 'Medication', order: 'Ceftriaxone 1g IV Q24H', priority: 'STAT', orderedBy: 'Dr. H. Sato', timestamp: 'Today 09:20', status: 'Active' },
];

const INITIAL_NOTES: ClinicalNote[] = [
  {
    id: 'n1',
    patientId: 'p1',
    template: 'SOAP',
    author: 'Dr. H. Sato, MD',
    timestamp: 'Today 11:30',
    signed: true,
    content:
      'S: 62F reports chest tightness improving to 1/10 after sublingual nitroglycerin and heparin initiation. No diaphoresis or radiation.\nO: Afebrile, BP 132/78, HR 78, SpO2 98% RA. Regular rate/rhythm, no murmurs. Lungs clear bilaterally.\nA: Unstable angina vs evolving NSTEMI (hs-Troponin trending 29 → 48 ng/L). Mild hypokalemia (K+ 3.4).\nP: Continue IV heparin per ACS protocol, replete K+, repeat troponin q3h, Cardiology cleared for stress/cath evaluation pending echo.',
  },
];

const INITIAL_SCHEDULE = [
  { id: 'sc1', time: '13:00', patient: 'Morrow, Hannah E.', type: 'Cardiology Rounding', room: '4B-112', status: 'In Progress' as const },
  { id: 'sc2', time: '13:45', patient: 'Okonkwo, Samuel T.', type: 'ED Reassessment', room: 'ED-06', status: 'Waiting' as const },
  { id: 'sc3', time: '14:30', patient: 'Lindholm, Astrid K.', type: 'Post-Op Follow-Up', room: 'Clinic 2A', status: 'Confirmed' as const },
  { id: 'sc4', time: '15:15', patient: 'Gomez, Roberto M.', type: 'Annual Physical', room: 'Clinic 2B', status: 'Confirmed' as const },
];

export const HiClinicalWorkspace: React.FC = () => {
  const [selectedId, setSelectedId] = useState('p1');
  const [queueFilter, setQueueFilter] = useState<'All' | 'Inpatient' | 'Outpatient' | 'Urgent'>('All');
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<ChartTab>('summary');
  const [orders, setOrders] = useState<ClinicalOrder[]>(() => {
    try { const raw = localStorage.getItem('hi_clinical_orders'); return raw ? JSON.parse(raw) : INITIAL_ORDERS; } catch { return INITIAL_ORDERS; }
  });
  const [newOrderText, setNewOrderText] = useState('');
  const [newOrderCat, setNewOrderCat] = useState<ClinicalOrder['category']>('Lab');
  const [newOrderPrio, setNewOrderPrio] = useState<ClinicalOrder['priority']>('Routine');
  const [notes, setNotes] = useState<ClinicalNote[]>(() => {
    try { const raw = localStorage.getItem('hi_clinical_notes'); return raw ? JSON.parse(raw) : INITIAL_NOTES; } catch { return INITIAL_NOTES; }
  });
  const [noteTemplate, setNoteTemplate] = useState<NoteTemplate>('SOAP');
  const [noteDraft, setNoteDraft] = useState('S: \nO: \nA: \nP: ');
  const [schedule, setSchedule] = useState(INITIAL_SCHEDULE);
  const [customVitals, setCustomVitals] = useState<Record<string, PatientRecord['vitalsHistory']>>(() => {
    try { const raw = localStorage.getItem('hi_clinical_vitals'); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
  });
  const [vForm, setVForm] = useState({ hr: '76', sys: '128', dia: '78', spo2: '98', temp: '36.8', rr: '16' });
  const [toast, setToast] = useState<string | null>(null);
  const [archivePlugins, setArchivePlugins] = useState<ArchivePlugin[]>(() => {
    try {
      const raw = localStorage.getItem('hi_clinical_plugins_v2');
      if (!raw) return INITIAL_ARCHIVE_PLUGINS;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_ARCHIVE_PLUGINS;
    } catch {
      return INITIAL_ARCHIVE_PLUGINS;
    }
  });
  const [researchNotes, setResearchNotes] = useState<ResearchNote[]>(() => {
    try { const raw = localStorage.getItem('hi_clinical_research'); return raw ? JSON.parse(raw) : INITIAL_RESEARCH_NOTES; } catch { return INITIAL_RESEARCH_NOTES; }
  });
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [xrayBrightness, setXrayBrightness] = useState(102);
  const [xrayContrast, setXrayContrast] = useState(118);
  const [xrayInvert, setXrayInvert] = useState(false);
  const [xrayZoom, setXrayZoom] = useState(100);
  const [xraySeries, setXraySeries] = useState<'PA Erect' | 'Lateral'>('PA Erect');
  const [showCalipers, setShowCalipers] = useState(true);
  const [soapGhostAltIdx, setSoapGhostAltIdx] = useState(0);
  const [soapGhostHidden, setSoapGhostHidden] = useState(false);
  const [heartHistory, setHeartHistory] = useState(2);
  const [heartEcg, setHeartEcg] = useState(1);
  const [heartTrop, setHeartTrop] = useState(2);
  const [egfrCr, setEgfrCr] = useState(1.04);
  const [egfrAge, setEgfrAge] = useState(62);
  const [egfrSex, setEgfrSex] = useState<'F' | 'M'>('F');
  const [meshTerms, setMeshTerms] = useState('"Non-ST Elevated Myocardial Infarction"[MeSH] AND "Troponin I"[MeSH]');

  React.useEffect(() => {
    try {
      localStorage.setItem('hi_clinical_orders', JSON.stringify(orders));
      localStorage.setItem('hi_clinical_notes', JSON.stringify(notes));
      localStorage.setItem('hi_clinical_vitals', JSON.stringify(customVitals));
      localStorage.setItem('hi_clinical_plugins_v2', JSON.stringify(archivePlugins));
      localStorage.setItem('hi_clinical_research', JSON.stringify(researchNotes));
    } catch { /* ignore storage quota */ }
  }, [orders, notes, customVitals, archivePlugins, researchNotes]);

  const patient = PATIENTS.find((p) => p.id === selectedId) ?? PATIENTS[0];
  const vitals = customVitals[patient.id] ?? patient.vitalsHistory;
  const latestVitals = vitals[vitals.length - 1];
  const soapGhost = predictClinicalSoapContinuation(noteDraft, patient.chiefComplaint);
  const activeSoapGhost =
    soapGhostAltIdx === 0
      ? soapGhost.ghostText
      : soapGhost.alternates[(soapGhostAltIdx - 1) % soapGhost.alternates.length];
  const heartScore = heartHistory + heartEcg + 1 + 2 + heartTrop;
  const kFactor = egfrSex === 'F' ? 0.7 : 0.9;
  const alphaFactor = egfrSex === 'F' ? -0.241 : -0.302;
  const ratio = Math.max(0.2, egfrCr / kFactor);
  const egfrVal = Math.round(
    142 * Math.pow(Math.min(ratio, 1), alphaFactor) * Math.pow(Math.max(ratio, 1), -1.2) * Math.pow(0.9938, egfrAge) * (egfrSex === 'F' ? 1.012 : 1),
  );

  const filteredQueue = useMemo(
    () =>
      PATIENTS.filter((p) => {
        if (queueFilter !== 'All' && p.setting !== queueFilter) return false;
        if (search && !`${p.name} ${p.mrn} ${p.chiefComplaint}`.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      }),
    [queueFilter, search]
  );

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  const citeInSoapNote = (citationText: string) => {
    setNoteDraft((prev) => `${prev.trimEnd()}\n\nReference:\n${citationText}`);
    setActiveTab('notes');
    setLookupOpen(false);
    flash('Citation inserted into SOAP note draft');
  };

  const applyTemplate = (tpl: NoteTemplate) => {
    setNoteTemplate(tpl);
    if (tpl === 'SOAP') setNoteDraft('S: \nO: \nA: \nP: ');
    else if (tpl === 'H&P') setNoteDraft('Chief Complaint: \nHPI: \nPast Medical History: \nExam: \nAssessment & Plan: ');
    else if (tpl === 'Progress') setNoteDraft('Overnight Events: \nFocused Exam: \nLabs/Imaging: \nActive Plan: ');
    else setNoteDraft('Discharge Diagnosis: \nHospital Course: \nDischarge Medications: \nFollow-up Instructions: ');
  };

  const saveNote = (signed: boolean) => {
    if (!noteDraft.trim()) return;
    setNotes((prev) => [
      {
        id: `n-${Date.now()}`,
        patientId: patient.id,
        template: noteTemplate,
        author: 'Dr. H. Sato, MD',
        timestamp: 'Just now',
        content: noteDraft,
        signed,
      },
      ...prev,
    ]);
    flash(signed ? 'Note signed & attested' : 'Draft note saved');
  };

  const addOrder = (cat = newOrderCat, text = newOrderText, prio = newOrderPrio) => {
    if (!text.trim()) return;
    setOrders((prev) => [
      {
        id: `o-${Date.now()}-${Math.random()}`,
        patientId: patient.id,
        category: cat,
        order: text.trim(),
        priority: prio,
        orderedBy: 'Dr. H. Sato',
        timestamp: 'Just now',
        status: 'Active',
      },
      ...prev,
    ]);
    setNewOrderText('');
    flash('Order placed');
  };

  const applyOrderSet = (setName: string) => {
    const items = ORDER_SETS[setName] ?? [];
    const created: ClinicalOrder[] = items.map((it, idx) => ({
      id: `os-${Date.now()}-${idx}`,
      patientId: patient.id,
      category: it.category,
      order: it.order,
      priority: it.priority,
      orderedBy: 'Dr. H. Sato',
      timestamp: 'Just now',
      status: 'Active',
    }));
    setOrders((prev) => [...created, ...prev]);
    flash(`Applied ${setName} (${created.length} orders)`);
  };

  const addVitalReading = (e: React.FormEvent) => {
    e.preventDefault();
    const entry = {
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
      hr: Number(vForm.hr) || 75,
      sys: Number(vForm.sys) || 120,
      dia: Number(vForm.dia) || 80,
      spo2: Number(vForm.spo2) || 98,
      temp: Number(vForm.temp) || 36.8,
      rr: Number(vForm.rr) || 16,
    };
    setCustomVitals((prev) => ({ ...prev, [patient.id]: [...(prev[patient.id] ?? patient.vitalsHistory), entry] }));
    flash('Vital signs recorded');
  };

  const patientOrders = orders.filter((o) => o.patientId === patient.id);
  const patientNotes = notes.filter((n) => n.patientId === patient.id);

  return (
    <div className="flex flex-col h-full bg-[#f1f5f9] dark:bg-[#070c16] text-slate-900 dark:text-slate-100 overflow-hidden">
      <div className="h-9 bg-[#0f2c59] text-white flex items-center justify-between px-3 shrink-0 border-b border-[#1d4ed8]/35">
        <div className="flex items-center gap-2.5">
          <Stethoscope className="w-4 h-4 text-[#38bdf8]" />
          <span className="text-[12px] font-semibold tracking-tight">Hi Clinical — Physician Workstation</span>
          {toast && (
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded flex items-center gap-1">
              <Check className="w-3 h-3" /> {toast}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span>Attending: Dr. H. Sato, MD</span>
          <span className="opacity-70">•</span>
          <span>Cardiology / Internal Medicine</span>
        </div>
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside className="w-[260px] bg-white dark:bg-[#1e293b] border-r border-slate-200 dark:border-slate-700 flex flex-col shrink-0">
          <div className="p-2.5 border-b border-slate-200 dark:border-slate-700 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or MRN..."
                className="w-full h-7 pl-8 pr-2 text-[11.5px] rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 outline-none"
              />
            </div>
            <div className="flex items-center gap-1 text-[10.5px]">
              {(['All', 'Inpatient', 'Urgent', 'Outpatient'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setQueueFilter(f)}
                  className={`flex-1 py-1 rounded font-medium transition-colors ${
                    queueFilter === f
                      ? 'bg-[#0f766e] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/70">
            {filteredQueue.map((p) => {
              const active = p.id === selectedId;
              return (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left p-3 transition-colors ${
                    active
                      ? 'bg-teal-50/90 dark:bg-teal-900/25 border-l-2 border-[#0f766e]'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 border-l-2 border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[12px] truncate">{p.name}</span>
                    <span className="text-[10.5px] font-mono text-slate-500 tabular-nums shrink-0">{p.ageSex}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] text-slate-500 mt-0.5 tabular-nums">
                    <span className="font-mono">{p.mrn}</span>
                    <span>{p.roomBed}</span>
                  </div>
                  <div className="text-[10.5px] text-slate-600 dark:text-slate-300 mt-1 line-clamp-1">{p.chiefComplaint}</div>
                </button>
              );
            })}
          </div>
        </aside>

        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className="bg-white dark:bg-[#1e293b] border-b border-slate-200 dark:border-slate-700 px-5 py-3 shrink-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-teal-100 dark:bg-teal-900/50 text-[#0f766e] dark:text-teal-300 flex items-center justify-center shrink-0">
                  <UserRound className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="font-display text-[17px] font-bold tracking-tight">{patient.name}</h1>
                    <span className="font-mono text-[11.5px] text-slate-500 tabular-nums">{patient.ageSex} • DOB {patient.dob}</span>
                    <span className="font-mono text-[11.5px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">{patient.mrn}</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                    <span>Loc: <strong className="text-slate-700 dark:text-slate-200">{patient.roomBed}</strong></span>
                    <span>PCP: {patient.pcp}</span>
                    <span>Isolation: {patient.isolation}</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{patient.codeStatus}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 px-3 py-1.5 rounded">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  <strong>Allergies:</strong> {patient.allergies.join(', ')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-0.5 mt-3 border-t border-slate-100 dark:border-slate-700/80 pt-2 overflow-x-auto">
              {(
                [
                  ['summary', 'Summary', Activity],
                  ['notes', 'Notes', FileText],
                  ['orders', 'Orders', ClipboardList],
                  ['labs', 'Labs', FlaskConical],
                  ['imaging', 'Imaging & ECG', ImageIcon],
                  ['vitals', 'Vitals', HeartPulse],
                  ['schedule', 'Schedule', Calendar],
                  ['evidence', 'Evidence', Calculator],
                  ['archives', 'Archives', Globe],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === id
                      ? 'bg-[#0f766e] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setLookupOpen((v) => !v)}
                className={`ml-auto flex items-center gap-1 px-2.5 py-1.5 rounded text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  lookupOpen
                    ? 'bg-[#0f766e] text-white border-[#0f766e]'
                    : 'bg-teal-50 dark:bg-teal-900/40 text-[#0f766e] dark:text-teal-300 border-teal-200 dark:border-teal-700 hover:bg-teal-100'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" /> Quick Lookup
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="px-3 py-2 border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-[11px] flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span><strong>Simulated UI Preview:</strong> All patient records, laboratory values, imaging studies, and calculators shown here use illustrative mock data and are not validated clinical records or medical decisions.</span>
            </div>
            <WorkspaceGhostBanner />
            {activeTab === 'summary' && (
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="xl:col-span-2 space-y-4">
                  <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-[12.5px] font-semibold">Latest Vital Signs ({latestVitals.time})</h2>
                      <span className="text-[11px] text-slate-500">Chief Complaint: {patient.chiefComplaint}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
                      {[
                        ['HR', `${latestVitals.hr}`, 'bpm', latestVitals.hr > 100],
                        ['BP', `${latestVitals.sys}/${latestVitals.dia}`, 'mmHg', latestVitals.sys >= 140],
                        ['SpO₂', `${latestVitals.spo2}%`, 'RA', latestVitals.spo2 < 94],
                        ['Temp', `${latestVitals.temp.toFixed(1)}`, '°C', latestVitals.temp >= 38],
                        ['Resp', `${latestVitals.rr}`, '/min', latestVitals.rr > 20],
                      ].map(([label, val, unit, abnormal]) => (
                        <div key={String(label)} className="border border-slate-200 dark:border-slate-700 rounded p-2.5 bg-slate-50 dark:bg-slate-900/50">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
                          <div className={`text-[20px] font-bold mt-0.5 ${abnormal ? 'text-rose-600' : ''}`}>
                            {val} <span className="text-[10px] font-normal text-slate-500">{unit}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4">
                    <h2 className="text-[12.5px] font-semibold mb-2.5">Active Problem List (ICD-10)</h2>
                    <table className="w-full text-[11.5px] border-collapse">
                      <thead>
                        <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-700">
                          <th className="py-1.5 pr-3">Code</th>
                          <th className="py-1.5 pr-3">Diagnosis</th>
                          <th className="py-1.5 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                        {patient.problems.map((pr) => (
                          <tr key={pr.icd10}>
                            <td className="py-2 pr-3 font-mono text-[11px] text-[#0f766e] dark:text-teal-400 font-semibold">{pr.icd10}</td>
                            <td className="py-2 pr-3">{pr.title}</td>
                            <td className="py-2 text-right text-[11px] font-medium text-slate-600 dark:text-slate-300">{pr.acuity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4">
                    <h2 className="text-[12.5px] font-semibold mb-2.5">Hemodynamic Trend (HR & Systolic BP)</h2>
                    <svg viewBox="0 0 560 150" className="w-full h-36">
                      {[30, 65, 100, 130].map((y) => (
                        <line key={y} x1="36" y1={y} x2="540" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                      ))}
                      <polyline
                        fill="none"
                        stroke="#0f766e"
                        strokeWidth="2.5"
                        points={vitals
                          .map((v, i) => `${60 + (i / Math.max(1, vitals.length - 1)) * 450},${130 - ((v.sys - 80) / 100) * 100}`)
                          .join(' ')}
                      />
                      <polyline
                        fill="none"
                        stroke="#e11d48"
                        strokeWidth="2"
                        points={vitals
                          .map((v, i) => `${60 + (i / Math.max(1, vitals.length - 1)) * 450},${130 - ((v.hr - 50) / 90) * 100}`)
                          .join(' ')}
                      />
                      {vitals.map((v, i) => {
                        const x = 60 + (i / Math.max(1, vitals.length - 1)) * 450;
                        return (
                          <text key={i} x={x} y="146" textAnchor="middle" fontSize="10" fill="#64748b">
                            {v.time}
                          </text>
                        );
                      })}
                    </svg>
                    <div className="flex items-center gap-5 text-[10.5px] text-slate-500 mt-1">
                      <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#0f766e]" /> Systolic BP (mmHg)</span>
                      <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-rose-600" /> Heart Rate (bpm)</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4">
                    <h2 className="text-[12.5px] font-semibold mb-2.5 flex items-center gap-1.5">
                      <Pill className="w-3.5 h-3.5 text-[#0f766e]" /> Active Medications
                    </h2>
                    <div className="divide-y divide-slate-100 dark:divide-slate-700/60 text-[11.5px]">
                      {patient.meds.map((m) => (
                        <div key={m.name} className={`py-2 flex items-start justify-between gap-2 ${!m.active ? 'opacity-50 line-through' : ''}`}>
                          <div>
                            <div className="font-semibold">{m.name}</div>
                            <div className="text-[10.5px] text-slate-500 tabular-nums">{m.dose} • {m.route} • {m.freq}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4">
                    <h2 className="text-[12.5px] font-semibold mb-2.5">Care Team</h2>
                    <div className="space-y-2 text-[11.5px]">
                      {patient.careTeam.map((ct) => (
                        <div key={ct.role} className="flex items-center justify-between">
                          <span className="text-slate-500">{ct.role}</span>
                          <span className="font-medium">{ct.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'notes' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="text-[13px] font-semibold">New Clinical Note</h2>
                    <div className="flex items-center gap-1">
                      {(['SOAP', 'H&P', 'Progress', 'Discharge'] as NoteTemplate[]).map((tpl) => (
                        <button
                          key={tpl}
                          onClick={() => applyTemplate(tpl)}
                          className={`px-2 py-1 rounded text-[10.5px] font-medium border ${
                            noteTemplate === tpl ? 'bg-[#0f766e] text-white border-[#0f766e]' : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {tpl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={10}
                    value={noteDraft}
                    onChange={(e) => {
                      setNoteDraft(e.target.value);
                      setSoapGhostHidden(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab' && !soapGhostHidden) {
                        e.preventDefault();
                        setNoteDraft((prev) => `${prev.trimEnd()}${activeSoapGhost}`);
                        flash(`Inserted ${soapGhost.label}`);
                      }
                    }}
                    className="w-full p-3 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 font-mono text-[12px] leading-relaxed outline-none resize-y"
                  />
                  {!soapGhostHidden && (
                    <div className="p-2.5 border border-dashed border-[#38bdf8]/70 bg-[#0f2c59]/8 dark:bg-[#0b162c] space-y-1.5 text-[11.5px]">
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#0f2c59] dark:text-[#38bdf8]">
                        <span className="inline-flex items-center gap-1 font-bold uppercase">
                          <Sparkles className="w-3 h-3" /> Inline SOAP Suggestion · {soapGhost.label} ({soapGhost.confidence}%)
                        </span>
                        <span className="opacity-70">Tab to accept</span>
                      </div>
                      <p className="italic text-slate-600 dark:text-[#b9cde8] leading-snug">{activeSoapGhost}</p>
                      <div className="flex gap-1.5 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => {
                            setNoteDraft((prev) => `${prev.trimEnd()}${activeSoapGhost}`);
                            flash(`Accepted ${soapGhost.label}`);
                          }}
                          className="px-2.5 py-1 bg-[#0f2c59] text-white font-bold cursor-pointer"
                        >
                          Accept Suggestion
                        </button>
                        <button
                          type="button"
                          onClick={() => setSoapGhostAltIdx((i) => i + 1)}
                          className="px-2 py-1 border border-slate-300 dark:border-[#1e3256] cursor-pointer"
                        >
                          Next Alt
                        </button>
                        <button
                          type="button"
                          onClick={() => setSoapGhostHidden(true)}
                          className="px-2 py-1 border border-slate-300 dark:border-[#1e3256] opacity-70 cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => saveNote(false)}
                      className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600 text-[11.5px] hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Save Draft
                    </button>
                    <button
                      onClick={() => saveNote(true)}
                      className="px-3 py-1.5 rounded bg-[#0f766e] text-white text-[11.5px] font-medium hover:bg-[#0d655e]"
                    >
                      Sign & Attest Note
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <h2 className="text-[13px] font-semibold">Chart Documentation ({patientNotes.length})</h2>
                  {patientNotes.map((n) => (
                    <div key={n.id} className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 border-b border-slate-100 dark:border-slate-700 pb-2 mb-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">{n.template} Note • {n.author}</span>
                        <span>{n.signed ? 'Signed' : 'Draft'} • {n.timestamp}</span>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-slate-700 dark:text-slate-200">
                        {n.content}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'orders' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="text-[13px] font-semibold">Place New Order (CPOE)</h2>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10.5px] text-slate-500">Quick Order Sets:</span>
                      {Object.keys(ORDER_SETS).map((setName) => (
                        <button
                          key={setName}
                          onClick={() => applyOrderSet(setName)}
                          className="px-2 py-1 rounded border border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-900/30 text-[#0f766e] dark:text-teal-300 text-[10.5px] font-medium hover:bg-teal-100"
                        >
                          + {setName}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={newOrderCat}
                      onChange={(e) => setNewOrderCat(e.target.value as ClinicalOrder['category'])}
                      className="h-8 px-2 text-[11.5px] rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900"
                    >
                      <option>Lab</option>
                      <option>Medication</option>
                      <option>Imaging</option>
                      <option>Nursing</option>
                    </select>
                    <input
                      value={newOrderText}
                      onChange={(e) => setNewOrderText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addOrder();
                      }}
                      placeholder="Enter order details (e.g., Basic Metabolic Panel AM draw)"
                      className="flex-1 min-w-[240px] h-8 px-3 text-[12px] rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 outline-none"
                    />
                    <select
                      value={newOrderPrio}
                      onChange={(e) => setNewOrderPrio(e.target.value as ClinicalOrder['priority'])}
                      className="h-8 px-2 text-[11.5px] rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900"
                    >
                      <option>Routine</option>
                      <option>STAT</option>
                    </select>
                    <button
                      onClick={() => addOrder()}
                      className="h-8 px-4 rounded bg-[#0f766e] text-white text-[11.5px] font-medium flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Sign Order
                    </button>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
                  <table className="w-full text-[11.5px] border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="px-4 py-2">Category</th>
                        <th className="px-4 py-2">Order</th>
                        <th className="px-4 py-2">Priority</th>
                        <th className="px-4 py-2">Ordered By</th>
                        <th className="px-4 py-2">Status</th>
                        <th className="px-4 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                      {patientOrders.map((o) => (
                        <tr key={o.id} className={o.status === 'Discontinued' ? 'opacity-50 line-through' : ''}>
                          <td className="px-4 py-2.5 font-medium">{o.category}</td>
                          <td className="px-4 py-2.5">{o.order}</td>
                          <td className={`px-4 py-2.5 font-semibold ${o.priority === 'STAT' ? 'text-rose-600' : 'text-slate-600'}`}>
                            {o.priority}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">{o.orderedBy} • {o.timestamp}</td>
                          <td className="px-4 py-2.5">{o.status}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              onClick={() =>
                                setOrders((prev) =>
                                  prev.map((it) =>
                                    it.id === o.id
                                      ? { ...it, status: it.status === 'Active' ? 'Discontinued' : 'Active' }
                                      : it
                                  )
                                )
                              }
                              className="text-[11px] font-medium text-[#0f766e] dark:text-teal-400 hover:underline"
                            >
                              {o.status === 'Active' ? 'Discontinue' : 'Restore'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'labs' && (
              <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
                <table className="w-full text-[11.5px] border-collapse tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-4 py-2">Panel</th>
                      <th className="px-4 py-2">Component</th>
                      <th className="px-4 py-2 text-right">Result</th>
                      <th className="px-4 py-2 text-right">Prior</th>
                      <th className="px-4 py-2">Reference Range</th>
                      <th className="px-4 py-2">Distribution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {patient.labs.map((l) => {
                      const pct = Math.max(4, Math.min(96, ((l.value - l.low) / Math.max(0.01, l.high - l.low)) * 60 + 20));
                      return (
                        <tr key={l.name}>
                          <td className="px-4 py-2.5 text-slate-500">{l.panel}</td>
                          <td className="px-4 py-2.5 font-medium">{l.name}</td>
                          <td className={`px-4 py-2.5 text-right font-bold ${l.flag !== 'N' ? 'text-rose-600' : ''}`}>
                            {l.value} {l.unit} {l.flag !== 'N' ? `(${l.flag})` : ''}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-500">{l.prev}</td>
                          <td className="px-4 py-2.5 text-slate-500">
                            {l.low} – {l.high} {l.unit}
                          </td>
                          <td className="px-4 py-2.5 w-44">
                            <div className="relative h-2 bg-slate-200 dark:bg-slate-700 rounded-full">
                              <div className="absolute top-0 bottom-0 left-[20%] right-[20%] bg-emerald-200/70 dark:bg-emerald-900/50 rounded-full" />
                              <div
                                style={{ left: `${pct}%` }}
                                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full ${
                                  l.flag !== 'N' ? 'bg-rose-600' : 'bg-[#0f766e]'
                                }`}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'imaging' && (
              <div className="space-y-4">
                <div className="bg-[#04070d] border border-[#1e3256] overflow-hidden">
                  <div className="px-3 py-2 bg-[#0a1222] border-b border-[#1e3256] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-[#b9cde8]">
                    <div className="flex items-center gap-2">
                      <span className="text-[#38bdf8] font-bold">DICOM PACS</span>
                      <select
                        aria-label="DICOM Series Selector"
                        value={xraySeries}
                        onChange={(e) => setXraySeries(e.target.value as typeof xraySeries)}
                        className="px-1.5 py-0.5 bg-[#05080f] border border-[#2c436f] text-[#edf2fa] text-[10px]"
                      >
                        <option value="PA Erect">Series 1 · PA Erect</option>
                        <option value="Lateral">Series 2 · Lateral</option>
                      </select>
                      <span className="hidden sm:inline">{patient.mrn}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-1.5">
                        <span>W/L</span>
                        <input
                          type="range"
                          min={60}
                          max={150}
                          value={xrayBrightness}
                          onChange={(e) => setXrayBrightness(Number(e.target.value))}
                          className="w-16 accent-[#38bdf8]"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>CTR</span>
                        <input
                          type="range"
                          min={80}
                          max={180}
                          value={xrayContrast}
                          onChange={(e) => setXrayContrast(Number(e.target.value))}
                          className="w-16 accent-[#38bdf8]"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 tabular-nums">
                        <span>Zoom {xrayZoom}%</span>
                        <input
                          type="range"
                          min={100}
                          max={200}
                          step={5}
                          value={xrayZoom}
                          onChange={(e) => setXrayZoom(Number(e.target.value))}
                          className="w-16 accent-[#38bdf8]"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setXrayInvert((v) => !v)}
                        className={`px-2 py-0.5 border text-[10px] uppercase tracking-[0.08em] cursor-pointer ${
                          xrayInvert
                            ? 'bg-[#1d4ed8] border-[#38bdf8] text-white'
                            : 'border-[#2c436f] text-[#b9cde8] hover:text-white'
                        }`}
                      >
                        Invert
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCalipers((v) => !v)}
                        className={`px-2 py-0.5 border text-[10px] uppercase cursor-pointer inline-flex items-center gap-1 ${
                          showCalipers ? 'bg-[#0f2c59] border-[#38bdf8] text-[#38bdf8]' : 'border-[#2c436f] text-[#8ea4c6]'
                        }`}
                      >
                        <Ruler className="w-3 h-3" /> Calipers
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setXrayBrightness(102);
                          setXrayContrast(118);
                          setXrayInvert(false);
                          setXrayZoom(100);
                          setXraySeries('PA Erect');
                        }}
                        className="px-2 py-0.5 border border-[#2c436f] text-[#8ea4c6] hover:text-white text-[10px] uppercase cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <div className="relative bg-[#020408] flex items-center justify-center p-4 min-h-[340px] overflow-hidden">
                    <img
                      src={clinicalThoraxXray}
                      alt={`${xraySeries} chest radiograph diagnostic preview`}
                      className="max-h-[420px] w-auto object-contain select-none transition-all"
                      style={{
                        filter: `brightness(${xrayBrightness}%) contrast(${xrayContrast}%) invert(${xrayInvert ? 1 : 0})`,
                        transform: `scale(${xrayZoom / 100}) ${xraySeries === 'Lateral' ? 'scaleX(-1) rotate(-4deg)' : ''}`,
                      }}
                    />
                    {showCalipers && (
                      <svg viewBox="0 0 400 320" className="pointer-events-none absolute inset-0 w-full h-full max-w-[440px] m-auto">
                        <line x1="90" y1="215" x2="310" y2="215" stroke="#38bdf8" strokeWidth="1.4" strokeDasharray="5 3" />
                        <line x1="145" y1="186" x2="252" y2="186" stroke="#22d3ee" strokeWidth="2" />
                        <rect x="140" y="164" width="116" height="17" rx="2" fill="rgba(2,6,16,0.88)" stroke="#22d3ee" strokeOpacity="0.55" strokeWidth="0.8" />
                        <text x="198" y="176" textAnchor="middle" fill="#22d3ee" fontSize="9.5" fontFamily="JetBrains Mono">CARDIAC = 13.8 cm</text>
                        <rect x="108" y="220" width="180" height="17" rx="2" fill="rgba(2,6,16,0.88)" stroke="#38bdf8" strokeOpacity="0.55" strokeWidth="0.8" />
                        <text x="198" y="232" textAnchor="middle" fill="#38bdf8" fontSize="9.5" fontFamily="JetBrains Mono">THORACIC = 28.8 cm (CTR 0.48)</text>
                      </svg>
                    )}
                    <div className="pointer-events-none absolute top-3 left-3 font-mono text-[10px] text-[#38bdf8]/80 space-y-0.5">
                      <div>{patient.name.toUpperCase()}</div>
                      <div>{patient.ageSex} · DOB {patient.dob}</div>
                      <div>{xraySeries === 'PA Erect' ? 'SERIES 1 · IMG 1/2' : 'SERIES 2 · IMG 2/2'}</div>
                    </div>
                    <div className="pointer-events-none absolute bottom-3 right-3 font-mono text-[10px] text-[#38bdf8]/80 text-right space-y-0.5">
                      <div>kVp: 120 · mAs: 3.2 · {xrayZoom}%</div>
                      <div>W:{xrayBrightness * 14} L:{xrayContrast * 4}</div>
                      <div>CTR ≈ 0.48 (DEMO)</div>
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  {patient.imaging.map((im, i) => (
                    <div key={i} className="bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256] p-4">
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-[11px] font-bold text-[#0f2c59] dark:text-[#38bdf8]">{im.modality}</span>
                          <span className="font-semibold text-[13px]">{im.study}</span>
                        </div>
                        <span className="text-[11px] text-slate-500 tabular-nums">{im.date} • {im.status}</span>
                      </div>
                      <p className="text-[12px] text-slate-700 dark:text-slate-200 leading-relaxed">{im.impression}</p>
                      <div className="text-[11px] text-slate-500 mt-2">Signed by {im.radiologist}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'vitals' && (
              <div className="space-y-4">
                <form
                  onSubmit={addVitalReading}
                  className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4 flex flex-wrap items-end gap-3 text-[11px]"
                >
                  {(
                    [
                      ['hr', 'HR (bpm)'],
                      ['sys', 'Sys BP'],
                      ['dia', 'Dia BP'],
                      ['spo2', 'SpO₂ (%)'],
                      ['temp', 'Temp (°C)'],
                      ['rr', 'RR (/min)'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="flex flex-col gap-1 w-20">
                      <label className="text-slate-500">{label}</label>
                      <input
                        value={vForm[key]}
                        onChange={(e) => setVForm((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="h-8 px-2 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </div>
                  ))}
                  <button type="submit" className="h-8 px-4 rounded bg-[#0f766e] text-white font-medium">
                    Record Vitals
                  </button>
                </form>

                <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
                  <table className="w-full text-[11.5px] border-collapse tabular-nums">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="px-4 py-2">Time</th>
                        <th className="px-4 py-2 text-right">HR</th>
                        <th className="px-4 py-2 text-right">BP</th>
                        <th className="px-4 py-2 text-right">SpO₂</th>
                        <th className="px-4 py-2 text-right">Temp</th>
                        <th className="px-4 py-2 text-right">RR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                      {vitals.map((v, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2 font-mono">{v.time}</td>
                          <td className="px-4 py-2 text-right font-semibold">{v.hr} bpm</td>
                          <td className="px-4 py-2 text-right">{v.sys}/{v.dia} mmHg</td>
                          <td className="px-4 py-2 text-right">{v.spo2}%</td>
                          <td className="px-4 py-2 text-right">{v.temp.toFixed(1)} °C</td>
                          <td className="px-4 py-2 text-right">{v.rr} /min</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'schedule' && (
              <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
                <table className="w-full text-[12px] border-collapse tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-4 py-2">Time</th>
                      <th className="px-4 py-2">Patient</th>
                      <th className="px-4 py-2">Visit Type</th>
                      <th className="px-4 py-2">Location</th>
                      <th className="px-4 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {schedule.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold">{row.time}</td>
                        <td className="px-4 py-2.5 font-medium">{row.patient}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{row.type}</td>
                        <td className="px-4 py-2.5">{row.room}</td>
                        <td className="px-4 py-2.5">
                          <select
                            value={row.status}
                            onChange={(e) =>
                              setSchedule((prev) =>
                                prev.map((it) => (it.id === row.id ? { ...it, status: e.target.value as typeof row.status } : it))
                              )
                            }
                            className="text-[11px] px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900"
                          >
                            <option>Confirmed</option>
                            <option>Waiting</option>
                            <option>In Progress</option>
                            <option>Completed</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {activeTab === 'evidence' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {/* HEART Score Calculator */}
                  <div className="bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256] p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <h2 className="font-semibold text-sm">HEART Score (ACS Risk)</h2>
                      <span className={`font-mono font-bold px-2 py-0.5 ${heartScore >= 7 ? 'bg-rose-100 text-rose-800' : heartScore >= 4 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {heartScore} / 10 ({heartScore >= 7 ? 'HIGH' : heartScore >= 4 ? 'MODERATE' : 'LOW'})
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                      <label className="space-y-1">
                        <span className="opacity-70">History</span>
                        <select value={heartHistory} onChange={(e) => setHeartHistory(Number(e.target.value))} className="w-full p-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#070d19]">
                          <option value={0}>0 · Slightly susp.</option>
                          <option value={1}>1 · Mod. susp.</option>
                          <option value={2}>2 · Highly susp.</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="opacity-70">ECG</span>
                        <select value={heartEcg} onChange={(e) => setHeartEcg(Number(e.target.value))} className="w-full p-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#070d19]">
                          <option value={0}>0 · Normal</option>
                          <option value={1}>1 · Non-spec. repol.</option>
                          <option value={2}>2 · Sig. ST dev.</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="opacity-70">Troponin</span>
                        <select value={heartTrop} onChange={(e) => setHeartTrop(Number(e.target.value))} className="w-full p-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#070d19]">
                          <option value={0}>0 · ≤ normal</option>
                          <option value={1}>1 · 1–3× ULN</option>
                          <option value={2}>2 · &gt;3× ULN</option>
                        </select>
                      </label>
                    </div>
                  </div>

                  {/* CKD-EPI 2021 eGFR Calculator */}
                  <div className="bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256] p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <h2 className="font-semibold text-sm">CKD-EPI 2021 eGFR (Renal Dosing)</h2>
                      <span className="font-mono font-bold text-[#0f2c59] dark:text-[#38bdf8]">{egfrVal} mL/min/1.73m²</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                      <label className="space-y-1">
                        <span className="opacity-70">SCr (mg/dL)</span>
                        <input type="number" step={0.05} min={0.3} max={10} value={egfrCr} onChange={(e) => setEgfrCr(Number(e.target.value))} className="w-full p-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#070d19]" />
                      </label>
                      <label className="space-y-1">
                        <span className="opacity-70">Age</span>
                        <input type="number" min={18} max={100} value={egfrAge} onChange={(e) => setEgfrAge(Number(e.target.value))} className="w-full p-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#070d19]" />
                      </label>
                      <label className="space-y-1">
                        <span className="opacity-70">Sex</span>
                        <select value={egfrSex} onChange={(e) => setEgfrSex(e.target.value as 'F' | 'M')} className="w-full p-1.5 border border-slate-300 dark:border-[#1e3256] bg-white dark:bg-[#070d19]">
                          <option value="F">Female</option>
                          <option value="M">Male</option>
                        </select>
                      </label>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8ea4c6]">
                      Metformin guidance: {egfrVal >= 45 ? 'Safe to resume post-contrast (48h hold).' : egfrVal >= 30 ? 'Max 1000 mg/day; monitor q3mo.' : 'Contraindicated (<30).'}
                    </div>
                  </div>
                </div>

                {/* MeSH Query Builder & Evidence Synthesis RoB Table */}
                <div className="bg-white dark:bg-[#0c1425] border border-slate-200 dark:border-[#1e3256] p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-sm">MeSH Query Builder &amp; Risk-of-Bias Evidence Table</h2>
                    <span className="font-mono text-[10px] text-[#38bdf8]">Cochrane RoB 2 · PubMed Syntax</span>
                  </div>
                  <div className="flex gap-2">
                    <input value={meshTerms} onChange={(e) => setMeshTerms(e.target.value)} aria-label="MeSH query" className="flex-1 p-2 font-mono text-[11px] border border-slate-300 dark:border-[#1e3256] bg-slate-50 dark:bg-[#070d19]" />
                    <button type="button" onClick={() => citeInSoapNote(`MeSH Query: ${meshTerms}`)} className="px-3 py-1 bg-[#0f2c59] text-white font-mono text-[11px] cursor-pointer">Cite in SOAP</button>
                  </div>
                  <table className="w-full text-[11px] font-mono border-collapse">
                    <thead className="bg-slate-100 dark:bg-[#070d19] text-slate-600 dark:text-[#8ea4c6]">
                      <tr>
                        <th className="py-1.5 px-2 text-left">Study / Guideline</th>
                        <th className="py-1.5 px-2 text-left">Design</th>
                        <th className="py-1.5 px-2 text-left">Certainty</th>
                        <th className="py-1.5 px-2 text-right">RoB 2</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1e3256]">
                      <tr><td className="py-1.5 px-2">ESC 2023 ACS 0h/3h Algorithm</td><td className="py-1.5 px-2">Meta-Analysis</td><td className="py-1.5 px-2">High (GRADE A)</td><td className="py-1.5 px-2 text-right text-emerald-500">Low Risk</td></tr>
                      <tr><td className="py-1.5 px-2">HEART Pathway RCT (n=282)</td><td className="py-1.5 px-2">RCT</td><td className="py-1.5 px-2">Moderate</td><td className="py-1.5 px-2 text-right text-amber-500">Some Concerns</td></tr>
                      <tr><td className="py-1.5 px-2">CKD-EPI Race-Free Validation</td><td className="py-1.5 px-2">Cohort</td><td className="py-1.5 px-2">High</td><td className="py-1.5 px-2 text-right text-emerald-500">Low Risk</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'archives' && (
              <MedicalArchivesPanel
                patientId={patient.id}
                patientName={patient.name}
                patientIcdCodes={patient.problems.map((p) => p.icd10)}
                plugins={archivePlugins}
                setPlugins={setArchivePlugins}
                researchNotes={researchNotes}
                setResearchNotes={setResearchNotes}
                onCiteInSoap={citeInSoapNote}
                onNotify={flash}
              />
            )}
          </div>
        </main>

        {lookupOpen && (
          <aside className="w-80 bg-white dark:bg-[#1e293b] border-l border-slate-200 dark:border-slate-700 flex flex-col shrink-0 shadow-xl">
            <div className="h-10 px-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5 text-[#0f766e]" /> Quick Archive Lookup</span>
              <button type="button" onClick={() => setLookupOpen(false)} aria-label="Close quick archive lookup" className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-2.5 border-b border-slate-200 dark:border-slate-700">
              <input
                autoFocus
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Search PubMed, Cochrane, UpToDate..."
                aria-label="Search quick archive lookup"
                className="w-full h-8 px-2.5 text-xs rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 outline-none"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
              {archivePlugins
                .filter((p) => p.enabled && (!lookupQuery.trim() || `${p.name} ${p.publisher ?? ''} ${p.tags.join(' ')} ${p.snapshot}`.toLowerCase().includes(lookupQuery.toLowerCase())))
                .map((pl) => (
                  <div key={pl.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="font-semibold text-[#0f766e] dark:text-teal-300">{pl.name}</div>
                      {pl.publisher && <span className="text-[10px] text-slate-500 truncate">{pl.publisher}</span>}
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">{pl.snapshot}</p>
                    <button type="button" onClick={() => citeInSoapNote(`[Ref: ${pl.name}] ${pl.snapshot}`)} className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#0f766e] dark:text-teal-300 hover:underline">
                      <FilePlus2 className="w-3 h-3" /> Cite in SOAP Note
                    </button>
                  </div>
                ))}
              {researchNotes
                .filter((n) => !lookupQuery.trim() || `${n.title} ${n.icd10} ${n.body}`.toLowerCase().includes(lookupQuery.toLowerCase()))
                .map((n) => (
                  <div key={n.id} className="p-2.5 rounded border border-teal-200 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/30 space-y-1.5">
                    <div className="flex justify-between font-semibold">
                      <span className="truncate">{n.title}</span>
                      <span className="font-mono text-[10px] text-[#0f766e]">{n.icd10}</span>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">{n.body}</p>
                    <button type="button" onClick={() => citeInSoapNote(`[Research Note · ${n.icd10}] ${n.body}`)} className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#0f766e] dark:text-teal-300 hover:underline">
                      <FilePlus2 className="w-3 h-3" /> Cite in SOAP Note
                    </button>
                  </div>
                ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
