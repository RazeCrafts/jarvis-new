import {
  CheckSquare,
  FolderOpen,
  Home,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Settings,
  Workflow,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { AvatarStyleId, NavSection } from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';

interface NavItem {
  id: NavSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
  planned?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'assistant', label: 'Assistant', icon: MessageSquare },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'automations', label: 'Automations', icon: Workflow, planned: true },
  { id: 'connections', label: 'Connections', icon: Plug },
  { id: 'files', label: 'Files and Library', icon: FolderOpen, planned: true },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onNewConversation: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  assistantName: string;
  avatarStyle: AvatarStyleId;
  activeTaskBadgeCount?: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  onNewConversation,
  collapsed,
  onToggleCollapse,
  assistantName,
  avatarStyle,
  activeTaskBadgeCount = 0,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const content = (
    <div className="flex flex-col h-full bg-white dark:bg-[#11141B] border-r border-slate-200 dark:border-white/[0.08] select-none">
      {/* Brand Row */}
      <div
        className={`flex items-center ${
          collapsed ? 'justify-center px-3' : 'justify-between px-4'
        } h-16 border-b border-slate-200/80 dark:border-white/[0.06] shrink-0`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectSection('home');
            onCloseMobile();
          }}
          className="flex items-center gap-3 min-w-0 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 rounded-lg"
          title={assistantName}
        >
          <AssistantAvatar styleId={avatarStyle} name={assistantName} size="sm" />
          {!collapsed && (
            <span className="font-display font-semibold text-base tracking-tight text-slate-900 dark:text-white truncate">
              {assistantName}
            </span>
          )}
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Action */}
      <div className={`px-3 pt-4 pb-2 ${collapsed ? 'flex justify-center' : ''}`}>
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            onCloseMobile();
          }}
          className={`flex items-center justify-center gap-2 rounded-lg font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            collapsed ? 'w-10 h-10 p-0' : 'w-full px-3.5 py-2.5'
          }`}
          style={{
            backgroundColor: 'var(--accent-color)',
            color: 'var(--accent-fg)',
          }}
          title="New conversation"
        >
          <Plus className="w-4 h-4 shrink-0" />
          {!collapsed && <span>New conversation</span>}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              title={item.label}
              className={`w-full flex items-center ${
                collapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
              } rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/60 dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className="shrink-0"
                  style={active ? { color: 'var(--accent-color)' } : undefined}
                >
                  <Icon className="w-4 h-4" />
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && item.planned && (
                <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">
                  Planned
                </span>
              )}
              {!collapsed && item.id === 'tasks' && activeTaskBadgeCount > 0 && (
                <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  {activeTaskBadgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Expand Toggle when Collapsed */}
      {collapsed && (
        <div className="p-3 border-t border-slate-200/80 dark:border-white/[0.06] hidden lg:flex justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-150 ${
          collapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[264px] max-w-[85vw] h-full z-10">{content}</aside>
        </div>
      )}
    </>
  );
}
