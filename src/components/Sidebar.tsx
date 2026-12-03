import {
  BookOpen,
  CheckSquare,
  Compass,
  Gamepad2,
  Home,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Radio,
  Settings,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useFirebase } from '../lib/firebase';
import type { AvatarStyleId, NavSection } from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';

interface NavItem {
  id: NavSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Studio Home', icon: Home },
  { id: 'assistant', label: 'Assistant', icon: MessageSquare },
  { id: 'live', label: 'Live & Audio', icon: Radio },
  { id: 'studio', label: 'Media & Docs', icon: Sparkles },
  { id: 'research', label: 'Research & Decide', icon: Compass },
  { id: 'maps', label: 'Maps & Places', icon: MapPin },
  { id: 'worlds', label: '3D & Worlds', icon: Gamepad2 },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'automations', label: 'Automations', icon: Workflow },
  { id: 'library', label: 'Library & Memory', icon: BookOpen },
  { id: 'connections', label: 'Connections', icon: Plug },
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
  const { user, signingIn, signInWithGoogle, signOutUser } = useFirebase();

  const content = (
    <div className="flex flex-col h-full bg-[var(--surface-bg)] border-r border-[var(--border-hairline)] select-none">
      {/* Brand Row */}
      <div
        className={`flex items-center ${
          collapsed ? 'justify-center px-2.5' : 'justify-between px-4'
        } h-14 border-b border-[var(--border-hairline)] shrink-0`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectSection('home');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left rounded-lg focus-visible:outline-none"
          title={assistantName}
        >
          <AssistantAvatar styleId={avatarStyle} name={assistantName} size="sm" />
          {!collapsed && (
            <span className="font-display font-semibold text-[15px] tracking-tight text-[var(--text-primary)] truncate">
              {assistantName}
            </span>
          )}
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            title="Collapse rail"
            aria-label="Collapse rail"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Action */}
      <div className={`px-2.5 pt-3.5 pb-2 ${collapsed ? 'flex justify-center' : ''}`}>
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            onCloseMobile();
          }}
          className={`flex items-center justify-center gap-2 rounded-xl font-medium text-sm transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0 ${
            collapsed ? 'w-9 h-9 p-0' : 'w-full px-3 py-2'
          }`}
          style={{
            backgroundColor: 'var(--accent-color)',
            color: 'var(--accent-fg)',
          }}
          title="New conversation"
        >
          <Plus className="w-4 h-4 shrink-0" />
          {!collapsed && <span>New thread</span>}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5" aria-label="Primary">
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
                collapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2'
              } rounded-xl text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]/60'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  className="shrink-0"
                  style={active ? { color: 'var(--accent-color)' } : undefined}
                >
                  <Icon className="w-4 h-4" />
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && item.id === 'tasks' && activeTaskBadgeCount > 0 && (
                <span
                  className="text-[11px] font-mono tabular-nums font-semibold"
                  style={{ color: 'var(--accent-color)' }}
                >
                  {activeTaskBadgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Firebase Cloud Account Footer */}
      <div className="p-2.5 border-t border-[var(--border-hairline)] space-y-2">
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            {user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                title={`Signed in as ${user.displayName || user.email || 'User'} — Sign out`}
              >
                <LogOut className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                title="Sign in with Google for cloud sync"
              >
                <LogIn className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden lg:inline-flex w-9 h-9 rounded-xl items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              title="Expand rail"
              aria-label="Expand rail"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        ) : user ? (
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[var(--canvas-bg)] border border-[var(--border-hairline)]">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                {user.displayName || user.email?.split('@')[0] || 'Cloud Synced'}
              </p>
              <p className="text-[10.5px] text-[var(--text-muted)] truncate">
                {user.emailVerified ? 'Cloud Sync Active' : 'Unverified'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInWithGoogle()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] hover:bg-[var(--surface-elevated)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{signingIn ? 'Signing in...' : 'Google Cloud Sync'}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-150 ${
          collapsed ? 'w-[60px]' : 'w-[224px]'
        }`}
      >
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[248px] max-w-[85vw] h-full z-10">{content}</aside>
        </div>
      )}
    </>
  );
}
