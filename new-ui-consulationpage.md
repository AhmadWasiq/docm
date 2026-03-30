Below are 6 TypeScript React components for the Consultations page. They follow the medical-green design system, Tailwind-only styling, mobile-first responsiveness, accessibility, and consistent container/header/content patterns.

Notes
- Import icons from lucide-react.
- All components export their prop interfaces.
- Color tokens assume a Tailwind theme key medicalGreen as specified.

1) ConsultationStatsCard.tsx
```tsx
import { FC } from 'react';
import { CalendarDays, Stethoscope, Users, TrendingUp } from 'lucide-react';

export interface ConsultationStatsProps {
  todayCount: number;
  weekCount: number;
  monthCount: number;
  activeCount: number;
  completedToday: number;
}

const Stat: FC<{
  label: string;
  value: number;
  icon: React.ElementType;
  onClick?: () => void;
  ariaLabel?: string;
}> = ({ label, value, icon: Icon, onClick, ariaLabel }) => (
  <button
    type="button"
    aria-label={ariaLabel ?? label}
    onClick={onClick}
    className="flex items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white px-4 py-3 hover:shadow-md transition-shadow duration-200 focus:outline-none focus:ring-2 focus:ring-medicalGreen-primary/40"
  >
    <div className="flex items-center gap-3">
      <div className="h-10 w-10 rounded-xl bg-medicalGreen-accent grid place-items-center">
        <Icon className="text-medicalGreen-primary" size={20} aria-hidden />
      </div>
      <div className="text-left">
        <p className="text-sm text-medicalGreen-textSecondary">{label}</p>
        <p className="text-xl font-semibold text-medicalGreen-textPrimary">{value}</p>
      </div>
    </div>
    <TrendingUp className="text-medicalGreen-primary/70" size={18} aria-hidden />
  </button>
);

export const ConsultationStatsCard: FC<ConsultationStatsProps> = ({
  todayCount,
  weekCount,
  monthCount,
  activeCount,
  completedToday,
}) => {
  const completionRate = todayCount ? Math.min(100, Math.round((completedToday / todayCount) * 100)) : 0;

  return (
    <section className="rounded-2xl bg-white shadow-sm border border-gray-200 hover:shadow-md transition-shadow duration-200">
      <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-medicalGreen-textPrimary">Consultations – Aperçu</h3>
        <span className="text-sm text-medicalGreen-textSecondary">Taux du jour: {completionRate}%</span>
      </div>

      <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Stat label="Aujourd'hui" value={todayCount} icon={Stethoscope} />
        <Stat label="Semaine" value={weekCount} icon={CalendarDays} />
        <Stat label="Mois" value={monthCount} icon={Users} />
      </div>

      <div className="px-6 pb-6">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm text-medicalGreen-textSecondary">
            {completedToday} terminée(s) sur {todayCount} aujourd'hui
          </p>
          <p className="text-sm text-medicalGreen-textPrimary font-medium">{completionRate}%</p>
        </div>
        <div className="h-3 w-full rounded-full bg-gray-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-medicalGreen-primary to-medicalGreen-secondary transition-all duration-300"
            style={{ width: `${completionRate}%` }}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={completionRate}
            role="progressbar"
          />
        </div>
        <div className="mt-3 text-sm text-medicalGreen-textSecondary">
          Actives: <span className="font-medium text-medicalGreen-textPrimary">{activeCount}</span>
        </div>
      </div>
    </section>
  );
};
```

2) ConsultationRecordingCard.tsx
```tsx
import { FC, useMemo } from 'react';
import { Mic, MicOff, Pause, Play, Loader2 } from 'lucide-react';

export interface RecordingCardProps {
  isRecording: boolean;
  isPaused: boolean;
  isProcessing: boolean;
  recordingDuration: string;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  audioLevel?: number; // 0-100
}

export const ConsultationRecordingCard: FC<RecordingCardProps> = ({
  isRecording,
  isPaused,
  isProcessing,
  recordingDuration,
  onStartRecording,
  onStopRecording,
  onPauseRecording,
  onResumeRecording,
  audioLevel = 0,
}) => {
  const status = useMemo(() => {
    if (isProcessing) return { label: 'Traitement…', color: 'text-medicalGreen-primary' };
    if (isRecording && isPaused) return { label: 'En pause', color: 'text-amber-600' };
    if (isRecording) return { label: 'Enregistrement', color: 'text-red-600' };
    return { label: 'Inactif', color: 'text-medicalGreen-textSecondary' };
  }, [isRecording, isPaused, isProcessing]);

  return (
    <section className="rounded-2xl bg-white shadow-sm border border-gray-200 hover:shadow-md transition-shadow duration-200">
      <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-medicalGreen-textPrimary">Enregistrement vocal</h3>
        <span className={`text-sm ${status.color}`}>{status.label}</span>
      </div>

      <div className="p-6">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative">
            <button
              type="button"
              aria-label={isRecording ? 'Arrêter' : 'Démarrer'}
              onClick={isRecording ? onStopRecording : onStartRecording}
              disabled={isProcessing}
              className="relative h-28 w-28 rounded-full grid place-items-center bg-gradient-to-br from-medicalGreen-primary to-medicalGreen-secondary text-white shadow-md hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-medicalGreen-primary/40 transition-all duration-200"
            >
              {isProcessing ? (
                <Loader2 className="animate-spin" size={28} />
              ) : isRecording ? (
                <MicOff size={28} />
              ) : (
                <Mic size={28} />
              )}
              {isRecording && !isPaused && (
                <span className="absolute -right-2 -top-2 h-4 w-4 rounded-full bg-red-500 animate-ping" aria-hidden />
              )}
            </button>
            <div className="mt-2 text-center text-sm text-medicalGreen-textSecondary">
              Durée: <span className="font-medium text-medicalGreen-textPrimary">{recordingDuration}</span>
            </div>
          </div>

          {/* Audio visualizer */}
          <div className="flex-1 w-full">
            <div className="h-24 rounded-xl border border-gray-200 bg-gray-50 p-3 flex items-end gap-1 overflow-hidden relative">
              <div className="absolute inset-0 bg-gradient-to-t from-medicalGreen-accent/30 to-transparent pointer-events-none" />
              {Array.from({ length: 40 }).map((_, i) => {
                const h = Math.max(8, Math.min(96, Math.round(((audioLevel / 100) * 80) + (Math.random() * 20))));
                const anim = isRecording && !isPaused ? 'animate-[pulse_1.2s_ease-in-out_infinite]' : '';
                return (
                  <div
                    key={i}
                    className={`w-1 rounded bg-medicalGreen-primary/70 ${anim}`}
                    style={{ height: `${h}%` }}
                    aria-hidden
                  />
                );
              })}
            </div>

            {/* Controls */}
            <div className="mt-4 flex flex-wrap gap-2">
              {!isRecording ? (
                <button
                  onClick={onStartRecording}
                  className="bg-gradient-to-r from-medicalGreen-primary to-medicalGreen-secondary text-white px-4 py-2 rounded-xl hover:shadow-lg transition-all duration-200"
                >
                  Démarrer
                </button>
              ) : (
                <>
                  {!isPaused ? (
                    <button
                      onClick={onPauseRecording}
                      className="bg-white border border-gray-300 text-medicalGreen-textPrimary px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-2"
                    >
                      <Pause size={16} /> Pause
                    </button>
                  ) : (
                    <button
                      onClick={onResumeRecording}
                      className="bg-white border border-gray-300 text-medicalGreen-textPrimary px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-2"
                    >
                      <Play size={16} /> Reprendre
                    </button>
                  )}
                  <button
                    onClick={onStopRecording}
                    className="bg-gradient-to-r from-medicalGreen-primary to-medicalGreen-secondary text-white px-4 py-2 rounded-xl hover:shadow-lg transition-all duration-200"
                  >
                    Arrêter et traiter
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
```

3) TranscriptionDisplayCard.tsx
```tsx
import { FC, useEffect, useMemo, useRef, useState } from 'react';
import { Save, Pencil, Loader2, Sparkles } from 'lucide-react';

export interface TranscriptionProps {
  transcription: string;
  isStreaming: boolean;
  isEditable: boolean;
  onTranscriptionChange: (text: string) => void;
  onSave: () => void;
  isLoading: boolean;
}

export const TranscriptionDisplayCard: FC<TranscriptionProps> = ({
  transcription,
  isStreaming,
  isEditable,
  onTranscriptionChange,
  onSave,
  isLoading,
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const [editing, setEditing] = useState<boolean>(isEditable);
  const [draft, setDraft] = useState<string>(transcription);
  const [autoSaved, setAutoSaved] = useState<boolean>(false);

  useEffect(() => setDraft(transcription), [transcription]);

  // Auto-scroll to bottom on streaming
  useEffect(() => {
    if (isStreaming && ref.current) {
      ref.current.scrollTop = ref.current.scrollHeight;
    }
  }, [isStreaming, draft]);

  // Auto-save mock
  useEffect(() => {
    if (!editing) return;
    const id = setTimeout(() => {
      onTranscriptionChange(draft);
      setAutoSaved(true);
      setTimeout(() => setAutoSaved(false), 1200);
    }, 1000);
    return () => clearTimeout(id);
  }, [draft, editing, onTranscriptionChange]);

  const wordCount = useMemo(() => draft.trim() ? draft.trim().split(/\s+/).length : 0, [draft]);

  return (
    <section className="rounded-2xl bg-white shadow-sm border border-gray-200 hover:shadow-md transition-shadow duration-200">
      <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-medicalGreen-textPrimary">Transcription</h3>
        <div className="flex items-center gap-2">
          {autoSaved && <span className="text-xs text-medicalGreen-primary flex items-center gap-1"><Sparkles size={14}/> Sauvegarde auto</span>}
          <span className="text-xs text-medicalGreen-textSecondary">Mots: {wordCount}</span>
        </div>
      </div>

      <div className="p-6">
        {isLoading ? (
          <div className="space-y-3">
            <div className="animate-pulse bg-gray-200 rounded h-4 w-5/6"></div>
            <div className="animate-pulse bg-gray-200 rounded h-4 w-4/6"></div>
            <div className="animate-pulse bg-gray-200 rounded h-4 w-3/6"></div>
          </div>
        ) : (
          <>
            <div className="relative">
              <textarea
                ref={ref}
                value={draft}
                readOnly={!editing}
                onChange={(e) => setDraft(e.target.value)}
                className="h-64 w-full rounded-xl border border-gray-200 bg-white p-4 text-sm text-medicalGreen-textPrimary leading-6 focus:outline-none focus:ring-2 focus:ring-medicalGreen-primary/40"
                aria-label="Zone de transcription"
                placeholder="La transcription apparaîtra ici…"
              />
              {isStreaming && (
                <span className="pointer-events-none absolute right-4 bottom-4 text-medicalGreen-primary text-sm">
                  <span className="animate-pulse">●</span> En direct
                </span>
              )}
            </div>

            {/* Actions */}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => setEditing((v) => !v)}
                className="bg-white border border-gray-300 text-medicalGreen-textPrimary px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-2"
              >
                <Pencil size={16} /> {editing ? 'Terminer l’édition' : 'Éditer'}
              </button>
              <button
                onClick={() => {
                  onTranscriptionChange(draft);
                  onSave();
                }}
                disabled={isLoading}
                className="bg-gradient-to-r from-medicalGreen-primary to-medicalGreen-secondary text-white px-4 py-2 rounded-xl hover:shadow-lg transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer
              </button>
            </div>

            {/* Simple term highlighting hint */}
            <p className="mt-3 text-xs text-medicalGreen-textSecondary">
              Astuce: mettez en évidence des termes médicaux clés avec des balises comme [diabète], [hypertension] pour un post-traitement.
            </p>
          </>
        )}
      </div>
    </section>
  );
};
```

4) PatientSelectorCard.tsx
```tsx
import { FC, useMemo, useState } from 'react';
import { UserRound, ChevronDown, Search, X, History } from 'lucide-react';

export interface PatientSelectorProps {
  selectedPatient?: {
    id: string;
    name: string;
    age?: number;
    lastVisit?: string;
  };
  onPatientSelect: (patientId: string) => void;
  onShowPatientDialog: () => void;
  onClearSelection: () => void;
}

export const PatientSelectorCard: FC<PatientSelectorProps> = ({
  selectedPatient,
  onPatientSelect,
  onShowPatientDialog,
  onClearSelection,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Example local recent list; in real app pass via props
  const recent = useMemo(
    () => [
      { id: 'p1', name: 'Jean Dupont', lastVisit: '2024-06-10' },
      { id: 'p2', name: 'Amina Rahmani', lastVisit: '2024-06-09' },
      { id: 'p3', name: 'Lucas Martin', lastVisit: '2024-06-04' },
    ],
    []
  );

  const filtered = query
    ? recent.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
    : recent;

  const initials = (name?: string) =>
    name ? name.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase() : 'PT';

  return (
    <section className="rounded-2xl bg-white shadow-sm border border-gray-200 hover:shadow-md transition-shadow duration-200">
      <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-medicalGreen-textPrimary">Patient</h3>
        <button
          onClick={() => setOpen((v) => !v)}
          className="bg-white border border-gray-300 text-medicalGreen-textPrimary px-3 py-1.5 rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-1"
          aria-expanded={open}
        >
          <ChevronDown size={16} /> Sélectionner
        </button>
      </div>

      <div className="p-6 space-y-4">
        {selectedPatient ? (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-medicalGreen-accent grid place-items-center text-medicalGreen-primary font-semibold">
                {initials(selectedPatient.name)}
              </div>
              <div>
                <p className="font-medium text-medicalGreen-textPrimary">{selectedPatient.name}</p>
                <p className="text-sm text-medicalGreen-textSecondary">
                  {selectedPatient.age ? `${selectedPatient.age} ans • ` : ''} Dernière visite: {selectedPatient.lastVisit ?? '—'}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={onShowPatientDialog}
                className="bg-gradient-to-r from-medicalGreen-primary to-medicalGreen-secondary text-white px-4 py-2 rounded-xl hover:shadow-lg transition-all duration-200"
              >
                Changer
              </button>
              <button
                onClick={onClearSelection}
                className="bg-white border border-gray-300 text-medicalGreen-textPrimary px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-2"
              >
                <X size={16} /> Effacer
              </button>
            </div>
          </div>
        ) : (
          <div className="text-sm text-medicalGreen-textSecondary">Aucun patient sélectionné.</div>
        )}

        {/* Inline dropdown */}
        {open && (
          <div className="rounded-xl border border-gray-200">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-100">
              <Search size={16} className="text-gray-500" />
              <input
                placeholder="Rechercher un patient…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-transparent outline-none text-sm text-medicalGreen-textPrimary placeholder:text-gray-400"
              />
            </div>
            <ul className="max-h-56 overflow-auto">
              {filtered.length === 0 ? (
                <li className="px-3 py-3 text-sm text-gray-500">Aucun résultat</li>
              ) : (
                filtered.map((p) => (
                  <li key={p.id}>
                    <button
                      onClick={() => {
                        onPatientSelect(p.id);
                        setOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-3 hover:bg-gray-50 text-left"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-medicalGreen-accent grid place-items-center text-medicalGreen-primary text-xs font-semibold">
                          {initials(p.name)}
                        </div>
                        <span className="text-sm text-medicalGreen-textPrimary">{p.name}</span>
                      </div>
                      <span className="text-xs text-medicalGreen-textSecondary flex items-center gap-1">
                        <History size={14} /> {p.lastVisit}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};
```

5) ConsultationHistoryCard.tsx
```tsx
import { FC } from 'react';
import { Clock, Loader2, Search } from 'lucide-react';

export interface HistoryCardProps {
  consultations: {
    id: string;
    patientName: string;
    date: string; // ISO
    status: 'completed' | 'draft' | 'in-progress';
    duration?: string;
    summary?: string;
  }[];
  searchTerm: string;
  onSearchChange: (term: string) => void;
  onConsultationClick: (id: string) => void;
  isLoading: boolean;
}

const statusColors: Record<'completed' | 'draft' | 'in-progress', string> = {
  completed: 'bg-medicalGreen-success/10 text-medicalGreen-success',
  draft: 'bg-medicalGreen-warning/10 text-medicalGreen-warning',
  'in-progress': 'bg-medicalGreen-primary/10 text-medicalGreen-primary',
};

const relativeDate = (iso: string) => {
  const d = new Date(iso).getTime();
  const diff = Date.now() - d;
  const m = Math.floor(diff / (1000 * 60));
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const days = Math.floor(h / 24);
  return `il y a ${days} j`;
};

export const ConsultationHistoryCard: FC<HistoryCardProps> = ({
  consultations,
  searchTerm,
  onSearchChange,
  onConsultationClick,
  isLoading,
}) => {
  return (
    <section className="rounded-2xl bg-white shadow-sm border border-gray-200 hover:shadow-md transition-shadow duration-200">
      <div className="px-6 py-4 border-b border-gray-100">
        <h3 className="text-lg font-semibold text-medicalGreen-textPrimary">Historique des consultations</h3>
      </div>

      <div className="p-6">
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2">
          <Search size={18} className="text-gray-500" />
          <input
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Rechercher par patient, état, résumé…"
            className="w-full bg-transparent outline-none text-sm text-medicalGreen-textPrimary placeholder:text-gray-400"
            aria-label="Rechercher dans l’historique"
          />
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="animate-pulse bg-gray-200 rounded h-14 w-full" />
            ))}
          </div>
        ) : consultations.length === 0 ? (
          <div className="text-sm text-gray-500">Aucune consultation trouvée.</div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {consultations.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => onConsultationClick(c.id)}
                  className="w-full text-left px-2 py-3 hover:bg-gray-50 rounded-lg transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span className={`px-2 py-1 text-xs rounded ${statusColors[c.status]}`}>{c.status}</span>
                      <p className="font-medium text-medicalGreen-textPrimary">{c.patientName}</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-medicalGreen-textSecondary">
                      <Clock size={14} /> {relativeDate(c.date)}
                      {c.duration && <span>• {c.duration}</span>}
                    </div>
                  </div>
                  {c.summary && (
                    <p className="mt-1 line-clamp-2 text-sm text-medicalGreen-textSecondary">{c.summary}</p>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* Simple pagination placeholder */}
        <div className="mt-4 flex items-center justify-end gap-2">
          <button className="bg-white border border-gray-300 text-medicalGreen-textPrimary px-3 py-1.5 rounded-xl hover:bg-gray-50 transition-colors">
            Précédent
          </button>
          <button className="bg-gradient-to-r from-medicalGreen-primary to-medicalGreen-secondary text-white px-3 py-1.5 rounded-xl hover:shadow-lg transition-all duration-200">
            Suivant
          </button>
        </div>
      </div>
    </section>
  );
};
```

6) QuickActionsCard.tsx
```tsx
import { FC } from 'react';
import { Plus, FileText, FolderOpen, LayoutTemplate, HelpCircle } from 'lucide-react';

export interface QuickActionsProps {
  selectedPatientId?: string;
  onStartNewConsultation: () => void;
  onGenerateDocuments: () => void;
  onViewPatientFolder: () => void;
  onOpenTemplates: () => void;
  hasActiveConsultation: boolean;
  canGenerateDocuments: boolean;
}

const ActionBtn: FC<{
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  title?: string;
}> = ({ icon: Icon, label, onClick, disabled, primary, title }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={[
      'flex flex-col items-center justify-center gap-2 rounded-xl p-4 text-sm w-full h-28',
      'border transition-all duration-200',
      disabled
        ? 'bg-gray-50 border-gray-200 text-gray-400 cursor-not-allowed'
        : primary
        ? 'bg-gradient-to-br from-medicalGreen-primary to-medicalGreen-secondary text-white border-transparent hover:shadow-lg'
        : 'bg-white border-gray-200 text-medicalGreen-textPrimary hover:bg-gray-50',
    ].join(' ')}
  >
    <Icon size={22} />
    <span className="font-medium">{label}</span>
  </button>
);

export const QuickActionsCard: FC<QuickActionsProps> = ({
  selectedPatientId,
  onStartNewConsultation,
  onGenerateDocuments,
  onViewPatientFolder,
  onOpenTemplates,
  hasActiveConsultation,
  canGenerateDocuments,
}) => {
  const disabledDocs = !canGenerateDocuments || !selectedPatientId;
  const disabledFolder = !selectedPatientId;

  return (
    <section className="rounded-2xl bg-white shadow-sm border border-gray-200 hover:shadow-md transition-shadow duration-200">
      <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-medicalGreen-textPrimary">Actions rapides</h3>
        {!selectedPatientId && (
          <div className="flex items-center gap-1 text-xs text-medicalGreen-textSecondary">
            <HelpCircle size={14} /> Sélectionnez un patient pour plus d’actions
          </div>
        )}
      </div>

      <div className="p-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <ActionBtn
          icon={Plus}
          label={hasActiveConsultation ? 'Poursuivre' : 'Nouvelle'}
          onClick={onStartNewConsultation}
          primary
        />
        <ActionBtn
          icon={FileText}
          label="Documents"
          onClick={onGenerateDocuments}
          disabled={disabledDocs}
          title={disabledDocs ? 'Sélectionnez un patient et une consultation active' : 'Générer des documents'}
        />
        <ActionBtn
          icon={FolderOpen}
          label="Dossier"
          onClick={onViewPatientFolder}
          disabled={disabledFolder}
          title={disabledFolder ? 'Sélectionnez un patient' : 'Ouvrir le dossier patient'}
        />
        <ActionBtn
          icon={LayoutTemplate}
          label="Modèles"
          onClick={onOpenTemplates}
        />
      </div>
    </section>
  );
};
```

Usage tips
- Import and place these components on your Consultations page grid.
- Ensure your Tailwind theme has the medicalGreen palette. Example in tailwind.config.ts:
```ts
theme: {
  extend: {
    colors: {
      medicalGreen: {
        primary: '#54B88B',
        secondary: '#A3D9B1',
        accent: '#CDE6D0',
        background: '#F7FDFC',
        textPrimary: '#222222',
        textSecondary: '#666666',
        success: '#198754',
        warning: '#FFC107',
        danger: '#DC3545',
      },
    },
  },
}
```
- All buttons and containers follow the specified styles and interaction patterns.