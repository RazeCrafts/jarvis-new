import type { AvatarStyleId } from '../shared/types';

interface AssistantAvatarProps {
  styleId: AvatarStyleId;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function AssistantAvatar({
  styleId,
  name = 'JARVIS',
  size = 'md',
}: AssistantAvatarProps) {
  const dim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const initial = (name.trim()[0] || 'J').toUpperCase();

  return (
    <div
      className={`${dim} shrink-0 rounded-lg flex items-center justify-center border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.04]`}
      style={{ color: 'var(--accent-color)' }}
      aria-hidden="true"
    >
      {styleId === 'monogram' && (
        <span className="font-display font-bold text-sm tracking-tight">{initial}</span>
      )}
      {styleId === 'compass' && (
        <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="8.5" />
          <polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" fill="currentColor" stroke="none" />
        </svg>
      )}
      {styleId === 'rings' && (
        <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.5" />
        </svg>
      )}
      {styleId === 'hex' && (
        <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <polygon points="12,3 19.8,7.5 19.8,16.5 12,21 4.2,16.5 4.2,7.5" />
          <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
        </svg>
      )}
    </div>
  );
}
