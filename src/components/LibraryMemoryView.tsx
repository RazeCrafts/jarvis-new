import { useEffect, useState } from 'react';
import {
  Brain,
  Cloud,
  Download,
  FileText,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { jarvisApi, type SemanticMatchResult } from '../client/api';
import { fileToBase64Payload } from '../client/audio';
import { useFirebase } from '../lib/firebase';
import type {
  CustomSkill,
  MemoryCategory,
  MemoryItem,
  PermissionLevel,
  TaskArtifact,
  TaskSummary,
} from '../shared/types';

interface LibraryMemoryViewProps {
  memories: MemoryItem[];
  skills: CustomSkill[];
  tasks: TaskSummary[];
  onCreateMemory: (payload: {
    category: MemoryCategory;
    title: string;
    content: string;
  }) => Promise<unknown>;
  onUpdateMemory: (
    id: string,
    patch: Partial<Pick<MemoryItem, 'category' | 'title' | 'content' | 'enabled'>>,
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onCreateSkill: (payload: {
    label: string;
    description: string;
    instructionTemplate: string;
    permissionLevel?: PermissionLevel;
  }) => Promise<void>;
  onToggleSkill: (id: string, enabled: boolean) => Promise<void>;
  onDeleteSkill: (id: string) => Promise<void>;
  onOpenTask: (id: string) => void;
}

interface DeliverableRow {
  taskId: string;
  taskTitle: string;
  artifact: TaskArtifact;
}

const MEMORY_CATEGORIES: { id: MemoryCategory; label: string }[] = [
  { id: 'preference', label: 'Preference' },
  { id: 'project', label: 'Project' },
  { id: 'fact', label: 'Fact' },
  { id: 'task_summary', label: 'Task Summary' },
];

export function LibraryMemoryView({
  memories,
  skills,
  tasks,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onCreateSkill,
  onToggleSkill,
  onDeleteSkill,
  onOpenTask,
}: LibraryMemoryViewProps) {
  const { user, cloudCreations, signInWithGoogle } = useFirebase();
  const [tab, setTab] = useState<'memory' | 'search' | 'skills' | 'deliverables' | 'cloud'>(
    'memory',
  );
  const [categoryFilter, setCategoryFilter] = useState<MemoryCategory | 'all'>('all');

  // Smart Search (gemini-embedding-2)
  const [searchText, setSearchText] = useState('');
  const [searchMedia, setSearchMedia] = useState<{
    data: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [extraNote, setExtraNote] = useState('');
  const [searchResults, setSearchResults] = useState<SemanticMatchResult[]>([]);
  const [searchModel, setSearchModel] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Memory form
  const [memOpen, setMemOpen] = useState(false);
  const [memCategory, setMemCategory] = useState<MemoryCategory>('preference');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [memBusy, setMemBusy] = useState(false);

  // Skill form
  const [skillOpen, setSkillOpen] = useState(false);
  const [skillLabel, setSkillLabel] = useState('');
  const [skillDescription, setSkillDescription] = useState('');
  const [skillInstructions, setSkillInstructions] = useState('');
  const [skillPermission, setSkillPermission] =
    useState<PermissionLevel>('approved_execution');
  const [skillBusy, setSkillBusy] = useState(false);

  // Deliverables
  const [deliverables, setDeliverables] = useState<DeliverableRow[]>([]);
  const [loadingDeliverables, setLoadingDeliverables] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const tasksWithArtifacts = tasks.filter((t) => t.artifactCount > 0);
    if (tasksWithArtifacts.length === 0) {
      setDeliverables([]);
      return;
    }
    let cancelled = false;
    setLoadingDeliverables(true);
    Promise.all(
      tasksWithArtifacts.slice(0, 20).map((t) => jarvisApi.getTask(t.id).catch(() => null)),
    )
      .then((records) => {
        if (cancelled) return;
        const rows: DeliverableRow[] = [];
        for (const rec of records) {
          if (!rec) continue;
          for (const art of rec.artifacts) {
            rows.push({ taskId: rec.id, taskTitle: rec.title, artifact: art });
          }
        }
        rows.sort(
          (a, b) =>
            new Date(b.artifact.createdAt).getTime() -
            new Date(a.artifact.createdAt).getTime(),
        );
        setDeliverables(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingDeliverables(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tasks]);

  const handleSaveMemory = async () => {
    setFormError(null);
    if (!memTitle.trim() || !memContent.trim()) {
      setFormError('Title and memory content are required.');
      return;
    }
    setMemBusy(true);
    try {
      if (editingMemId) {
        await onUpdateMemory(editingMemId, {
          category: memCategory,
          title: memTitle.trim(),
          content: memContent.trim(),
        });
      } else {
        await onCreateMemory({
          category: memCategory,
          title: memTitle.trim(),
          content: memContent.trim(),
        });
      }
      setMemTitle('');
      setMemContent('');
      setEditingMemId(null);
      setMemOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save memory.');
    } finally {
      setMemBusy(false);
    }
  };

  const handleSaveSkill = async () => {
    setFormError(null);
    if (!skillLabel.trim() || !skillDescription.trim() || !skillInstructions.trim()) {
      setFormError('Skill name, description, and instruction template are required.');
      return;
    }
    setSkillBusy(true);
    try {
      await onCreateSkill({
        label: skillLabel.trim(),
        description: skillDescription.trim(),
        instructionTemplate: skillInstructions.trim(),
        permissionLevel: skillPermission,
      });
      setSkillLabel('');
      setSkillDescription('');
      setSkillInstructions('');
      setSkillOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create skill.');
    } finally {
      setSkillBusy(false);
    }
  };

  const filteredMemories =
    categoryFilter === 'all'
      ? memories
      : memories.filter((m) => m.category === categoryFilter);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Library, Memory & Custom Skills
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Inspect what {`JARVIS`} remembers, manage reusable custom tools, and download task
              deliverables.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] self-start">
            <button
              type="button"
              onClick={() => {
                setTab('memory');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'memory'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              <span>Memory ({memories.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('search');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'search'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Smart Search</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('skills');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'skills'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Skills ({skills.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('deliverables');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'deliverables'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Deliverables ({deliverables.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('cloud');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === 'cloud'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Cloud ({cloudCreations.length})</span>
            </button>
          </div>
        </div>

        {formError && (
          <div className="px-4 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
            {formError}
          </div>
        )}

        {/* MEMORY TAB */}
        {tab === 'memory' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                    categoryFilter === 'all'
                      ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  All
                </button>
                {MEMORY_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategoryFilter(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                      categoryFilter === c.id
                        ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingMemId(null);
                  setMemTitle('');
                  setMemContent('');
                  setMemOpen((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Memory</span>
              </button>
            </div>

            {memOpen && (
              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={memCategory}
                    onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                    className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    {MEMORY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={memTitle}
                    onChange={(e) => setMemTitle(e.target.value)}
                    placeholder="Short memory title..."
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                  />
                </div>
                <textarea
                  rows={3}
                  value={memContent}
                  onChange={(e) => setMemContent(e.target.value)}
                  placeholder="Fact, preference, or ongoing project detail for JARVIS to recall..."
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMemOpen(false);
                      setEditingMemId(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={memBusy}
                    onClick={() => void handleSaveMemory()}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    {memBusy ? 'Saving...' : editingMemId ? 'Update Memory' : 'Save Memory'}
                  </button>
                </div>
              </div>
            )}

            {filteredMemories.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-8 text-center text-xs text-[var(--text-muted)]">
                No memory entries stored yet. Add preferences or project notes here, or click
                &ldquo;Remember&rdquo; on any Assistant reply.
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                {filteredMemories.map((item) => (
                  <div key={item.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                        <span className="capitalize font-medium text-[var(--text-secondary)]">
                          {item.category.replace('_', ' ')}
                        </span>
                        <span>·</span>
                        <span>{item.enabled ? 'Injected in context' : 'Paused'}</span>
                      </div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                        {item.content}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(e) =>
                          void onUpdateMemory(item.id, { enabled: e.target.checked })
                        }
                        title="Enable or pause memory"
                        className="h-4 w-4 accent-[var(--accent-color)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMemId(item.id);
                          setMemCategory(item.category);
                          setMemTitle(item.title);
                          setMemContent(item.content);
                          setMemOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        title="Edit memory"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteMemory(item.id)}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                        title="Delete memory"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SKILLS TAB */}
        {tab === 'skills' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Enabled custom skills register directly into the Task Planner as{' '}
                <span className="font-mono">skill_*</span> tools.
              </p>
              <button
                type="button"
                onClick={() => setSkillOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Skill</span>
              </button>
            </div>

            {skillOpen && (
              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={skillLabel}
                    onChange={(e) => setSkillLabel(e.target.value)}
                    placeholder="Skill name (e.g. Executive Brief Writer)"
                    className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                  />
                  <select
                    value={skillPermission}
                    onChange={(e) =>
                      setSkillPermission(e.target.value as PermissionLevel)
                    }
                    className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="read_only">Permission: Read-only</option>
                    <option value="approved_execution">
                      Permission: Approved execution
                    </option>
                    <option value="explicit_confirmation">
                      Permission: Explicit confirmation
                    </option>
                  </select>
                </div>
                <input
                  type="text"
                  value={skillDescription}
                  onChange={(e) => setSkillDescription(e.target.value)}
                  placeholder="When should the Task Planner choose this skill?"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                />
                <textarea
                  rows={3}
                  value={skillInstructions}
                  onChange={(e) => setSkillInstructions(e.target.value)}
                  placeholder="Step-by-step instructions or formatting template for this skill..."
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSkillOpen(false)}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={skillBusy}
                    onClick={() => void handleSaveSkill()}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    {skillBusy ? 'Registering...' : 'Register Skill'}
                  </button>
                </div>
              </div>
            )}

            {skills.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-8 text-center text-xs text-[var(--text-muted)]">
                No custom skills created yet. Create repeatable analysis or formatting skills
                to expand what the Task Planner can delegate.
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                {skills.map((skill) => (
                  <div key={skill.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                        <span className="font-mono text-[var(--text-secondary)]">
                          {skill.name}
                        </span>
                        <span>·</span>
                        <span>{skill.permissionLevel.replace(/_/g, ' ')}</span>
                        <span>·</span>
                        <span className="tabular-nums">{skill.runCount} runs</span>
                      </div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {skill.label}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {skill.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="checkbox"
                        checked={skill.enabled}
                        onChange={(e) => void onToggleSkill(skill.id, e.target.checked)}
                        title="Enable or disable skill"
                        className="h-4 w-4 accent-[var(--accent-color)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => void onDeleteSkill(skill.id)}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                        title="Delete skill"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* DELIVERABLES TAB */}
        {tab === 'deliverables' && (
          <div className="space-y-4">
            {loadingDeliverables ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-8 text-center text-xs text-[var(--text-muted)]">
                Loading task deliverables...
              </div>
            ) : deliverables.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-8 text-center text-xs text-[var(--text-muted)]">
                No generated deliverables yet. Ask JARVIS to create a report, checklist, CSV, or
                JSON output in Plan Task mode.
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                {deliverables.map((row) => (
                  <div
                    key={row.artifact.id}
                    className="p-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {row.artifact.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums truncate">
                        <span className="font-mono">{row.artifact.filename}</span> · From{' '}
                        <button
                          type="button"
                          onClick={() => onOpenTask(row.taskId)}
                          className="underline hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {row.taskTitle}
                        </button>{' '}
                        · {new Date(row.artifact.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <a
                      href={`/api/tasks/${encodeURIComponent(row.taskId)}/artifacts/${encodeURIComponent(row.artifact.id)}`}
                      download={row.artifact.filename}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SMART SEARCH TAB (gemini-embedding-2) */}
        {tab === 'search' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Multimodal Smart Search & Match (gemini-embedding-2)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Search across saved Memories, Task Plans, and Conversation Threads using text, an
                  image, or an audio clip via dense cosine similarity.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (searchText.trim() || searchMedia)) {
                      e.preventDefault();
                      setSearchBusy(true);
                      setSearchError(null);
                      void jarvisApi
                        .semanticSearch({
                          queryText: searchText.trim() || undefined,
                          queryMedia: searchMedia
                            ? { data: searchMedia.data, mimeType: searchMedia.mimeType }
                            : undefined,
                          extraCandidates: extraNote.trim()
                            ? [
                                {
                                  id: 'custom_snippet',
                                  kind: 'upload',
                                  title: 'Pinned Comparison Note',
                                  text: extraNote.trim(),
                                },
                              ]
                            : undefined,
                        })
                        .then((res) => {
                          setSearchResults(res.matches);
                          setSearchModel(res.model);
                        })
                        .catch((err) => {
                          setSearchError(
                            err instanceof Error ? err.message : 'Semantic search failed.',
                          );
                        })
                        .finally(() => setSearchBusy(false));
                    }
                  }}
                  placeholder="Describe a concept, topic, visual scene, or goal to match..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                />

                <label className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-secondary)] cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{searchMedia ? searchMedia.name : 'Image / Audio Query'}</span>
                  <input
                    type="file"
                    accept="image/*,audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      void fileToBase64Payload(f).then((p) =>
                        setSearchMedia({
                          data: p.base64,
                          mimeType: p.mimeType,
                          name: p.name,
                        }),
                      );
                    }}
                  />
                </label>

                {searchMedia && (
                  <button
                    type="button"
                    onClick={() => setSearchMedia(null)}
                    className="p-2.5 rounded-xl border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    aria-label="Clear query media"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={searchBusy || (!searchText.trim() && !searchMedia)}
                  onClick={() => {
                    setSearchBusy(true);
                    setSearchError(null);
                    void jarvisApi
                      .semanticSearch({
                        queryText: searchText.trim() || undefined,
                        queryMedia: searchMedia
                          ? { data: searchMedia.data, mimeType: searchMedia.mimeType }
                          : undefined,
                        extraCandidates: extraNote.trim()
                          ? [
                              {
                                id: 'custom_snippet',
                                kind: 'upload',
                                title: 'Pinned Comparison Note',
                                text: extraNote.trim(),
                              },
                            ]
                          : undefined,
                      })
                      .then((res) => {
                        setSearchResults(res.matches);
                        setSearchModel(res.model);
                      })
                      .catch((err) => {
                        setSearchError(
                          err instanceof Error ? err.message : 'Semantic search failed.',
                        );
                      })
                      .finally(() => setSearchBusy(false));
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{searchBusy ? 'Embedding...' : 'Match'}</span>
                </button>
              </div>

              <textarea
                rows={2}
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                placeholder="Optional custom note/passage to include and score against your query..."
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-none"
              />

              {searchError && (
                <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                  {searchError}
                </div>
              )}
            </div>

            {searchResults.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>Top semantic matches</span>
                  {searchModel && <span className="font-mono">{searchModel}</span>}
                </div>
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                  {searchResults.map((match) => (
                    <div
                      key={`${match.kind}-${match.id}`}
                      className="p-4 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                          <span className="uppercase font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                            {match.kind}
                          </span>
                          {match.subtitle && <span>{match.subtitle}</span>}
                        </div>
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {match.title}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                          {match.excerpt}
                        </p>
                      </div>
                      <div className="text-right shrink-0 space-y-1.5">
                        <span
                          className="block font-mono text-xs font-semibold tabular-nums"
                          style={{ color: 'var(--accent-color)' }}
                        >
                          {(match.score * 100).toFixed(1)}%
                        </span>
                        {match.kind === 'task' && (
                          <button
                            type="button"
                            onClick={() => onOpenTask(match.id)}
                            className="text-[11px] underline text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            Open task
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* CLOUD SYNC TAB (Firestore) */}
        {tab === 'cloud' && (
          <div className="space-y-4">
            {!user ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-8 text-center space-y-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Sign in with Google to view Cloud Synced Studio Creations
                </p>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                  Generated images, Deep Research reports, Decision evaluations, and music tracks
                  can be synced across sessions to your private Firestore workspace.
                </p>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Sign in with Google</span>
                </button>
              </div>
            ) : cloudCreations.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-8 text-center text-xs text-[var(--text-muted)]">
                No cloud creations saved yet. Generate media, run Deep Research, or evaluate a
                Decision and click &ldquo;Save to Cloud&rdquo;.
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                {cloudCreations.map((c) => (
                  <div key={c.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <span className="uppercase font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--surface-elevated)] text-[var(--text-primary)]">
                        {c.kind}
                      </span>
                      <span className="font-mono">{c.model}</span>
                    </div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">{c.title}</p>
                    {c.summary && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-3 whitespace-pre-wrap">
                        {c.summary}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
