import { ArrowRight } from 'lucide-react';
import type { NavSection, UserSettings } from '../shared/types';

interface PlannedSectionViewProps {
  section: Extract<NavSection, 'tasks' | 'automations' | 'files'>;
  settings: UserSettings;
  onStartPrompt: (prompt: string) => void;
}

const SECTION_META: Record<
  Extract<NavSection, 'tasks' | 'automations' | 'files'>,
  {
    title: string;
    phase: string;
    summary: string;
    capabilities: string[];
    guardrail: string;
    assistantPrompt: string;
    assistantCta: string;
  }
> = {
  tasks: {
    title: 'Tasks',
    phase: 'Planned — Phase 2 (The JARVIS Brain)',
    summary:
      'Multi-step autonomous task planning, persistent state transitions (Draft, Planned, Waiting for Approval, Running, Paused, Completed), and verification checkpoints.',
    capabilities: [
      'Break complex user goals into inspectable step-by-step plans',
      'Require explicit user approval before consequential actions',
      'Persist task progress across restarts with pause, resume, and cancel controls',
      'Record execution logs and verify outputs before marking tasks complete',
    ],
    guardrail:
      'Task execution is not simulated in Phase 1. You can plan projects and workflows directly with the Assistant today.',
    assistantPrompt:
      'Help me break down a project into structured tasks, dependencies, and verification steps.',
    assistantCta: 'Plan a project in Assistant',
  },
  automations: {
    title: 'Automations',
    phase: 'Planned — Phase 10 (Durable Background Workflows)',
    summary:
      'Scheduled routines, event-triggered workflows, and morning/evening briefings powered by durable background job storage.',
    capabilities: [
      'Create daily briefings, weekly summaries, and recurring checks',
      'Trigger workflows from connected email, calendar, or document events',
      'Inspect, pause, edit, or delete automations in a visual workflow editor',
      'Deliver configurable, non-intrusive notifications',
    ],
    guardrail:
      'Background schedulers are deferred until durable cloud/desktop execution queues are implemented in Phase 10.',
    assistantPrompt:
      'Help me design a repeatable daily or weekly workflow that I will later automate with JARVIS.',
    assistantCta: 'Design a workflow in Assistant',
  },
  files: {
    title: 'Files and Library',
    phase: 'Planned — Phase 3 & Phase 8 (Local Agent & Document Library)',
    summary:
      'Searchable document library, file extraction, report generation (DOCX, PDF, XLSX, Markdown), and authorized local Windows folder organization.',
    capabilities: [
      'Read, summarize, and compare PDFs, documents, and spreadsheets',
      'Generate verified reports, spreadsheets, and structured assets',
      'Operate on local Windows folders strictly through the paired Desktop Agent allowlist',
      'Connect Google Drive content via least-privilege OAuth',
    ],
    guardrail:
      'The web preview cannot access your local Windows filesystem. Local file operations begin with the Phase 3 Windows Desktop Agent.',
    assistantPrompt:
      'Help me design a clean folder organization system or outline a document I want to write.',
    assistantCta: 'Outline a document in Assistant',
  },
};

export function PlannedSectionView({
  section,
  settings,
  onStartPrompt,
}: PlannedSectionViewProps) {
  const meta = SECTION_META[section];
  const compact = settings.density === 'compact';

  return (
    <div className="flex-1 overflow-y-auto">
      <div className={`max-w-3xl mx-auto px-6 ${compact ? 'py-6 space-y-6' : 'py-10 space-y-8'}`}>
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {meta.phase}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {meta.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {meta.summary}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Planned Capabilities
          </h2>
          <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            {meta.capabilities.map((cap) => (
              <li key={cap} className="flex items-start gap-2.5">
                <span
                  className="mt-2 w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--accent-color)' }}
                  aria-hidden="true"
                />
                <span>{cap}</span>
              </li>
            ))}
          </ul>

          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              {meta.guardrail}
            </p>
            <button
              type="button"
              onClick={() => onStartPrompt(meta.assistantPrompt)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-opacity cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              <span>{meta.assistantCta}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
