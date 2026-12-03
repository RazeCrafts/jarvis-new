import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Download,
  Microscope,
  Play,
  Plus,
  Scale,
  Send,
  Trash2,
} from 'lucide-react';
import {
  jarvisApi,
  type DecisionQuestionPayload,
  type DeepResearchSnapshot,
} from '../client/api';
import { useFirebase } from '../lib/firebase';
import { SafeMarkdown } from './SafeMarkdown';

type Tab = 'research' | 'decisions';

const DECISION_PRESETS: {
  id: string;
  label: string;
  inputText: string;
  questions: DecisionQuestionPayload[];
}[] = [
  {
    id: 'vendor',
    label: 'Architecture / Vendor Eval',
    inputText:
      'Proposal: Migrate internal telemetry pipeline to a zero-ops serverless ingestion queue with strict per-tenant isolation, regional replication, and 99.95% SLA. Estimated budget fits within Q3 cap, but requires a 2-week schema freeze.',
    questions: [
      {
        id: 'readiness_check',
        type: 'noul',
        instructions: 'Does this proposal satisfy enterprise isolation and SLA readiness?',
      },
      {
        id: 'decision',
        type: 'choice',
        instructions: 'Recommended action for engineering leadership:',
        criteria: {
          approve: 'Approve migration for Q3 rollout',
          pilot: 'Run a 2-week staging benchmark first',
          defer: 'Defer until after schema freeze window',
        },
      },
      {
        id: 'risk_score',
        type: 'score',
        instructions: 'Rate overall operational safety and ROI balance:',
        criteria: ['High Risk', 'Moderate Risk', 'Solid', 'Strong Value'],
      },
    ],
  },
  {
    id: 'content',
    label: 'Support Escalation Triage',
    inputText:
      'Customer report: Enterprise SSO SAML assertion failed immediately after rotating the IdP certificate. Twenty users are blocked from signing in ahead of an executive review in two hours.',
    questions: [
      {
        id: 'urgent_escalation',
        type: 'noul',
        instructions: 'Should this ticket be paged immediately as an urgent P1 incident?',
      },
      {
        id: 'owner_team',
        type: 'choice',
        instructions: 'Select the best primary resolver queue:',
        criteria: {
          identity_sec: 'Identity & Auth Engineering',
          support_ops: 'Tier-2 Customer Support',
          account_mgr: 'Account Management Only',
        },
      },
    ],
  },
];

function renderConfidenceRows(rawAnswer: unknown) {
  if (!rawAnswer || typeof rawAnswer !== 'object') {
    return <span className="text-xs text-[var(--text-secondary)]">{String(rawAnswer)}</span>;
  }

  const obj = rawAnswer as Record<string, unknown>;
  const candidates: { label: string; prob?: number }[] = [];

  if (typeof obj.answer === 'string' || typeof obj.answer === 'boolean') {
    candidates.push({
      label: String(obj.answer),
      prob: typeof obj.confidence === 'number' ? obj.confidence : undefined,
    });
  }
  if (Array.isArray(obj.scores)) {
    for (const s of obj.scores) {
      if (s && typeof s === 'object') {
        const rec = s as Record<string, unknown>;
        candidates.push({
          label: String(rec.label ?? rec.choice ?? rec.score ?? 'Option'),
          prob:
            typeof rec.probability === 'number'
              ? rec.probability
              : typeof rec.score === 'number'
                ? rec.score
                : undefined,
        });
      }
    }
  }
  if (obj.probabilities && typeof obj.probabilities === 'object') {
    for (const [k, v] of Object.entries(obj.probabilities as Record<string, unknown>)) {
      if (typeof v === 'number') {
        candidates.push({ label: k, prob: v });
      }
    }
  }

  if (candidates.length === 0) {
    return (
      <pre className="text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap">
        {JSON.stringify(rawAnswer, null, 2)}
      </pre>
    );
  }

  return (
    <div className="space-y-2">
      {candidates.map((c, i) => {
        const pct = c.prob !== undefined ? Math.round(Math.min(1, Math.max(0, c.prob)) * 100) : null;
        return (
          <div key={`${c.label}-${i}`} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-primary)]">{c.label}</span>
              {pct !== null && (
                <span className="font-mono tabular-nums text-[var(--text-muted)]">{pct}%</span>
              )}
            </div>
            {pct !== null && (
              <div className="h-1.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: 'var(--accent-color)',
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ResearchDecideView() {
  const { user, saveCreationToCloud } = useFirebase();
  const [tab, setTab] = useState<Tab>('research');

  // --- Deep Research state ---
  const [topic, setTopic] = useState(
    'Compare local-first SQLite sync architectures versus managed cloud document stores for desktop personal AI assistants in 2026.',
  );
  const [collaborativePlanning, setCollaborativePlanning] = useState(false);
  const [visualization, setVisualization] = useState(true);
  const [toolScope, setToolScope] = useState<
    'all' | 'google_search' | 'url_context' | 'code_execution'
  >('all');
  const [researchBusy, setResearchBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<DeepResearchSnapshot | null>(null);
  const [planFeedback, setPlanFeedback] = useState('');
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [researchError, setResearchError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // --- Decisions API state ---
  const [inputText, setInputText] = useState(DECISION_PRESETS[0].inputText);
  const [questions, setQuestions] = useState<DecisionQuestionPayload[]>(
    DECISION_PRESETS[0].questions,
  );
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<{
    model: string;
    answers: Record<string, unknown>;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  const schedulePoll = (interactionId: string, isPlan: boolean) => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
    }
    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const next = await jarvisApi.pollDeepResearch(interactionId, isPlan);
        setSnapshot(next);
        if (next.status === 'completed' || next.status === 'failed' || next.status === 'cancelled') {
          setResearchBusy(false);
          if (next.status === 'completed' && !isPlan && next.reportText && user) {
            void saveCreationToCloud({
              id: `res_${next.interactionId.slice(0, 24)}`,
              kind: 'research',
              title: topic.slice(0, 80),
              prompt: topic,
              model: 'deep-research-preview-04-2026',
              summary: next.reportText.slice(0, 1800),
            }).catch(() => {});
          }
          return;
        }
        schedulePoll(interactionId, isPlan);
      } catch (err) {
        setResearchError(err instanceof Error ? err.message : 'Research polling failed.');
        setResearchBusy(false);
      }
    }, 3500);
  };

  const handleStartResearch = async (
    overrideInput?: string,
    prevId?: string,
    isPlanTurn = collaborativePlanning,
  ) => {
    const promptToSend = (overrideInput ?? topic).trim();
    if (!promptToSend) return;
    setResearchError(null);
    setResearchBusy(true);
    try {
      const initial = await jarvisApi.startDeepResearch({
        input: promptToSend,
        collaborativePlanning: isPlanTurn,
        visualization,
        previousInteractionId: prevId,
        toolScope,
      });
      setSnapshot(initial);
      if (
        initial.status !== 'completed' &&
        initial.status !== 'failed' &&
        initial.status !== 'cancelled'
      ) {
        schedulePoll(initial.interactionId, isPlanTurn);
      } else {
        setResearchBusy(false);
      }
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Failed to start Deep Research.');
      setResearchBusy(false);
    }
  };

  const handleRunDecisions = async () => {
    if (!inputText.trim() || questions.length === 0 || decisionBusy) return;
    setDecisionError(null);
    setDecisionBusy(true);
    try {
      const res = await jarvisApi.evaluateDecision({
        inputText: inputText.trim(),
        questions,
      });
      setDecisionResult(res);
      if (user) {
        void saveCreationToCloud({
          kind: 'decision',
          title: `Decision Eval · ${questions.length} criteria`,
          prompt: inputText.trim().slice(0, 400),
          model: res.model,
          summary: JSON.stringify(res.answers).slice(0, 1200),
        }).catch(() => {});
      }
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setDecisionBusy(false);
    }
  };

  const downloadResearchMarkdown = () => {
    if (!snapshot?.reportText) return;
    const blob = new Blob([snapshot.reportText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jarvis-deep-research-report.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Deep Research & Calibrated Decisions
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Autonomous multi-step web research reports with visual charts, alongside calibrated
              rubric scoring and classification via the Decisions API.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] self-start">
            <button
              type="button"
              onClick={() => setTab('research')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'research'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Microscope className="w-3.5 h-3.5" />
              <span>Deep Research</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('decisions')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'decisions'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Sort, Score & Decide</span>
            </button>
          </div>
        </div>

        {/* DEEP RESEARCH */}
        {tab === 'research' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
              <textarea
                rows={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Enter a comprehensive research topic, market comparison, or technical audit..."
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none resize-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={collaborativePlanning}
                      onChange={(e) => setCollaborativePlanning(e.target.checked)}
                      className="accent-[var(--accent-color)]"
                    />
                    <span>Review plan before researching</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visualization}
                      onChange={(e) => setVisualization(e.target.checked)}
                      className="accent-[var(--accent-color)]"
                    />
                    <span>Auto-generate visual charts</span>
                  </label>

                  <select
                    value={toolScope}
                    onChange={(e) =>
                      setToolScope(
                        e.target.value as
                          | 'all'
                          | 'google_search'
                          | 'url_context'
                          | 'code_execution',
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                  >
                    <option value="all">Tools: Search + URL + Code</option>
                    <option value="google_search">Google Search Only</option>
                    <option value="url_context">URL Context Only</option>
                    <option value="code_execution">Code Execution Only</option>
                  </select>
                </div>

                <button
                  type="button"
                  disabled={researchBusy || !topic.trim()}
                  onClick={() => void handleStartResearch(undefined, undefined, collaborativePlanning)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>
                    {researchBusy
                      ? 'Researching in background...'
                      : collaborativePlanning
                        ? 'Draft Research Plan'
                        : 'Run Deep Research'}
                  </span>
                </button>
              </div>
            </div>

            {researchError && (
              <div className="px-4 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {researchError}
              </div>
            )}

            {snapshot && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[var(--text-muted)]">
                      deep-research-preview-04-2026
                    </span>
                    <span>·</span>
                    <span className="capitalize font-medium text-[var(--text-primary)]">
                      {snapshot.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {snapshot.reportText && !snapshot.isPlan && (
                    <button
                      type="button"
                      onClick={downloadResearchMarkdown}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs text-[var(--text-primary)] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Markdown</span>
                    </button>
                  )}
                </div>

                {snapshot.thoughts.length > 0 && (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-3.5 space-y-1.5">
                    <p className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                      Research Activity Log
                    </p>
                    <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                      {snapshot.thoughts.slice(-6).map((t, i) => (
                        <li key={i}>• {t}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {snapshot.images.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {snapshot.images.map((img, i) => (
                      <img
                        key={i}
                        src={img.dataUrl}
                        alt={`Research visual ${i + 1}`}
                        className="rounded-xl border border-[var(--border-hairline)] bg-white p-1 object-contain"
                      />
                    ))}
                  </div>
                )}

                {snapshot.reportText && (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-4">
                    <SafeMarkdown content={snapshot.reportText} />
                  </div>
                )}

                {snapshot.status === 'completed' && snapshot.isPlan && (
                  <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-4 space-y-3">
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      Review Plan Above — Approve Execution or Adjust Scope
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={planFeedback}
                        onChange={(e) => setPlanFeedback(e.target.value)}
                        placeholder="Optional edits (e.g., focus more on 2026 latency benchmarks)..."
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        disabled={researchBusy}
                        onClick={() =>
                          void handleStartResearch(
                            planFeedback.trim() || 'Looks great, please begin executing this plan.',
                            snapshot.interactionId,
                            false,
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent-color)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Approve & Execute Plan</span>
                      </button>
                    </div>
                  </div>
                )}

                {snapshot.status === 'completed' && !snapshot.isPlan && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={followUpPrompt}
                      onChange={(e) => setFollowUpPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && followUpPrompt.trim()) {
                          const q = followUpPrompt.trim();
                          setFollowUpPrompt('');
                          void handleStartResearch(q, snapshot.interactionId, false);
                        }
                      }}
                      placeholder="Ask a follow-up question chained to this research context..."
                      className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      disabled={researchBusy || !followUpPrompt.trim()}
                      onClick={() => {
                        const q = followUpPrompt.trim();
                        setFollowUpPrompt('');
                        void handleStartResearch(q, snapshot.interactionId, false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Follow up</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* DECISIONS API */}
        {tab === 'decisions' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Load Evaluation Template
                </p>
                <div className="flex flex-wrap gap-2">
                  {DECISION_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setInputText(preset.inputText);
                        setQuestions(preset.questions);
                        setDecisionResult(null);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Input Content to Evaluate
                </label>
                <textarea
                  rows={4}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Paste text, proposal, ticket, or candidate summary to score and classify..."
                  className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none resize-none"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Decision Criteria ({questions.length})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestions((prev) => [
                        ...prev,
                        {
                          id: `criterion_${prev.length + 1}`,
                          type: 'noul',
                          instructions: 'Does this meet our baseline quality bar?',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs cursor-pointer"
                    style={{ color: 'var(--accent-color)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Question</span>
                  </button>
                </div>

                {questions.map((q, idx) => (
                  <div
                    key={`${q.id}-${idx}`}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                  >
                    <input
                      type="text"
                      value={q.id}
                      onChange={(e) => {
                        const next = [...questions];
                        next[idx] = {
                          ...next[idx],
                          id: e.target.value.replace(/[^a-zA-Z0-9_-]/g, '_'),
                        };
                        setQuestions(next);
                      }}
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] font-mono text-xs text-[var(--text-primary)]"
                    />

                    <select
                      value={q.type}
                      onChange={(e) => {
                        const nextType = e.target.value as 'noul' | 'choice' | 'score';
                        const next = [...questions];
                        next[idx] = {
                          id: next[idx].id,
                          type: nextType,
                          instructions: next[idx].instructions,
                          criteria:
                            nextType === 'score'
                              ? ['Poor', 'Fair', 'Good', 'Excellent']
                              : nextType === 'choice'
                                ? {
                                    approve: 'Approve',
                                    review: 'Needs review',
                                    reject: 'Reject',
                                  }
                                : undefined,
                        };
                        setQuestions(next);
                      }}
                      className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)]"
                    >
                      <option value="noul">Yes / No</option>
                      <option value="choice">Choice</option>
                      <option value="score">Score</option>
                    </select>

                    <input
                      type="text"
                      value={q.instructions}
                      onChange={(e) => {
                        const next = [...questions];
                        next[idx] = { ...next[idx], instructions: e.target.value };
                        setQuestions(next);
                      }}
                      className="sm:col-span-6 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)]"
                    />

                    <button
                      type="button"
                      disabled={questions.length <= 1}
                      onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 inline-flex justify-center p-1.5 text-[var(--text-muted)] hover:text-red-400 disabled:opacity-30 cursor-pointer"
                      aria-label="Remove criterion"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {decisionError && (
                <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                  {decisionError}
                </div>
              )}

              <button
                type="button"
                disabled={decisionBusy || !inputText.trim() || questions.length === 0}
                onClick={() => void handleRunDecisions()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {decisionBusy ? 'Scoring...' : 'Evaluate with gemini-decision-1'}
                </span>
              </button>
            </div>

            {decisionResult && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
                <p className="text-xs font-mono text-[var(--text-muted)]">
                  Model: {decisionResult.model}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Object.entries(decisionResult.answers).map(([key, val]) => (
                    <div
                      key={key}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-4 space-y-2.5"
                    >
                      <p className="text-xs font-mono font-semibold text-[var(--text-primary)]">
                        {key}
                      </p>
                      {renderConfidenceRows(val)}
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
