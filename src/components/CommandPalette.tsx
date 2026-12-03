import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  Compass,
  CornerDownLeft,
  Gamepad2,
  Home,
  MapPin,
  MessageSquare,
  Palette,
  Plug,
  Plus,
  Radio,
  Search,
  Settings,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { THEME_PRESETS } from '../client/theme';
import type { ConversationSummary, NavSection, TaskSummary, ThemeMode } from '../shared/types';

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon:
    | 'home'
    | 'assistant'
    | 'live'
    | 'studio'
    | 'research'
    | 'maps'
    | 'worlds'
    | 'tasks'
    | 'automations'
    | 'library'
    | 'connections'
    | 'settings'
    | 'plus'
    | 'theme';
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onSelectTask: (id: string) => void;
  onSelectTheme: (theme: ThemeMode) => void;
  conversations: ConversationSummary[];
  tasks: TaskSummary[];
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onNewConversation,
  onSelectConversation,
  onSelectTask,
  onSelectTheme,
  conversations,
  tasks,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const base: PaletteAction[] = [
      {
        id: 'act_new_chat',
        group: 'Quick Actions',
        label: 'Start New Assistant Thread',
        hint: 'Assistant',
        icon: 'plus',
        run: () => onNewConversation(),
      },
      {
        id: 'nav_home',
        group: 'Navigate',
        label: 'Go to Studio Home',
        hint: 'Workspace',
        icon: 'home',
        run: () => onNavigate('home'),
      },
      {
        id: 'nav_assistant',
        group: 'Navigate',
        label: 'Go to Assistant',
        hint: 'Search & Maps Grounding, Multi-Model Chat',
        icon: 'assistant',
        run: () => onNavigate('assistant'),
      },
      {
        id: 'nav_live',
        group: 'Navigate',
        label: 'Go to Live Voice, Translate & Audio',
        hint: 'Voice Live, Translation, Transcribe, Neural TTS',
        icon: 'live',
        run: () => onNavigate('live'),
      },
      {
        id: 'nav_studio',
        group: 'Navigate',
        label: 'Go to Creative Media & Docs Studio',
        hint: 'Images, Lyria Music, Video & Document Analysis',
        icon: 'studio',
        run: () => onNavigate('studio'),
      },
      {
        id: 'nav_research',
        group: 'Navigate',
        label: 'Go to Deep Research & Decisions',
        hint: 'Deep Research Agent & Decisions API',
        icon: 'research',
        run: () => onNavigate('research'),
      },
      {
        id: 'nav_maps',
        group: 'Navigate',
        label: 'Go to Maps, Places & Routes',
        hint: 'Google Maps Platform & Place Grounding',
        icon: 'maps',
        run: () => onNavigate('maps'),
      },
      {
        id: 'nav_worlds',
        group: 'Navigate',
        label: 'Go to 3D Game & Genie Worlds',
        hint: 'Orbital Defense 3D, Three.js Craft & Genie 4',
        icon: 'worlds',
        run: () => onNavigate('worlds'),
      },
      {
        id: 'nav_tasks',
        group: 'Navigate',
        label: 'Go to Task Orchestrator',
        hint: 'Plans & Approvals',
        icon: 'tasks',
        run: () => onNavigate('tasks'),
      },
      {
        id: 'nav_automations',
        group: 'Navigate',
        label: 'Go to Automations & Briefings',
        hint: 'Workflows',
        icon: 'automations',
        run: () => onNavigate('automations'),
      },
      {
        id: 'nav_library',
        group: 'Navigate',
        label: 'Go to Library, Memory & Smart Search',
        hint: 'Semantic Embedding Search, Skills & Cloud Sync',
        icon: 'library',
        run: () => onNavigate('library'),
      },
      {
        id: 'nav_connections',
        group: 'Navigate',
        label: 'Go to Connections & Providers',
        hint: 'Models & Pairing',
        icon: 'connections',
        run: () => onNavigate('connections'),
      },
      {
        id: 'nav_settings',
        group: 'Navigate',
        label: 'Go to Theme Studio & Settings',
        hint: 'Appearance, Brain & Cloud Account',
        icon: 'settings',
        run: () => onNavigate('settings'),
      },
      ...THEME_PRESETS.map((t) => ({
        id: `theme_${t.id}`,
        group: 'Switch Theme',
        label: `Theme: ${t.label}`,
        hint: t.description,
        icon: 'theme' as const,
        run: () => onSelectTheme(t.id),
      })),
      ...conversations.slice(0, 6).map((c) => ({
        id: `conv_${c.id}`,
        group: 'Recent Threads',
        label: c.title,
        hint: `${c.messageCount} messages`,
        icon: 'assistant' as const,
        run: () => onSelectConversation(c.id),
      })),
      ...tasks.slice(0, 6).map((t) => ({
        id: `task_${t.id}`,
        group: 'Recent Tasks',
        label: t.title,
        hint: `${t.status.replace(/_/g, ' ')}`,
        icon: 'tasks' as const,
        run: () => onSelectTask(t.id),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return base.slice(0, 14);
    return base
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q) ||
          (item.hint?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 14);
  }, [
    query,
    conversations,
    tasks,
    onNewConversation,
    onNavigate,
    onSelectTheme,
    onSelectConversation,
    onSelectTask,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const renderIcon = (icon: PaletteAction['icon']) => {
    switch (icon) {
      case 'home':
        return <Home className="w-4 h-4" />;
      case 'assistant':
        return <MessageSquare className="w-4 h-4" />;
      case 'live':
        return <Radio className="w-4 h-4" />;
      case 'studio':
        return <Sparkles className="w-4 h-4" />;
      case 'research':
        return <Compass className="w-4 h-4" />;
      case 'maps':
        return <MapPin className="w-4 h-4" />;
      case 'worlds':
        return <Gamepad2 className="w-4 h-4" />;
      case 'tasks':
        return <CheckSquare className="w-4 h-4" />;
      case 'automations':
        return <Workflow className="w-4 h-4" />;
      case 'library':
        return <BookOpen className="w-4 h-4" />;
      case 'connections':
        return <Plug className="w-4 h-4" />;
      case 'settings':
        return <Settings className="w-4 h-4" />;
      case 'plus':
        return <Plus className="w-4 h-4" />;
      case 'theme':
        return <Palette className="w-4 h-4" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 bg-black/55 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex((prev) => (actions.length ? (prev + 1) % actions.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex((prev) =>
              actions.length ? (prev - 1 + actions.length) % actions.length : 0,
            );
          } else if (e.key === 'Enter' && actions[selectedIndex]) {
            e.preventDefault();
            actions[selectedIndex].run();
            onClose();
          }
        }}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to workspace, switch theme, or open a recent thread..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
          />
          <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">ESC</span>
        </div>

        <div className="max-h-[52vh] overflow-y-auto py-2">
          {actions.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
              No matching commands or threads.
            </div>
          ) : (
            actions.map((action, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    action.run();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                    selected ? 'bg-[var(--surface-elevated)]' : 'hover:bg-[var(--surface-elevated)]/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="shrink-0 text-[var(--text-muted)]"
                      style={selected ? { color: 'var(--accent-color)' } : undefined}
                    >
                      {renderIcon(action.icon)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {action.label}
                      </p>
                      {action.hint && (
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {action.group} · {action.hint}
                        </p>
                      )}
                    </div>
                  </div>
                  {selected && (
                    <CornerDownLeft className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
