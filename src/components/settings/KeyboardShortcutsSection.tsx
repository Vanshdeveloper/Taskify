import React from 'react';
import { Keyboard } from 'lucide-react';
import { KEYBOARD_SHORTCUT_GROUPS } from '../../utils/shortcuts';

interface KeyboardShortcutsSectionProps {
  compact?: boolean;
}

export const KeyboardShortcutsSection: React.FC<KeyboardShortcutsSectionProps> = ({
  compact = false,
}) => {
  return (
    <div
      className={
        compact
          ? 'rounded-2xl bg-zinc-900/40 border border-white/6 p-3.5 flex flex-col gap-3'
          : 'solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl shadow-xl flex flex-col gap-4 border'
      }
      style={compact ? undefined : { backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
    >
      <div className="flex items-center gap-3 pb-2.5 border-b border-white/6">
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border shadow-sm"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--accent-primary) 16%, transparent)',
            borderColor: 'color-mix(in srgb, var(--accent-primary) 32%, transparent)',
            color: 'var(--accent-primary)',
          }}
        >
          <Keyboard className="w-4 h-4" />
        </div>
        <div>
          <h2 className="font-display text-sm font-bold text-white tracking-tight">
            Keyboard Shortcuts
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Fast desktop navigation, capture, task control, and focus controls.
          </p>
        </div>
      </div>

      <div className={compact ? 'flex flex-col gap-3' : 'grid grid-cols-1 md:grid-cols-2 gap-3'}>
        {KEYBOARD_SHORTCUT_GROUPS.map((group) => (
          <div
            key={group.id}
            className="flex flex-col gap-2 p-3 rounded-xl bg-black/25 border border-white/5"
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              {group.title}
            </span>
            <div className="flex flex-col gap-1.5">
              {group.items.map((item) => (
                <div
                  key={`${group.id}-${item.description}`}
                  className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/[0.04] last:border-b-0"
                >
                  <span className="text-zinc-300 leading-snug">{item.description}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.keys.map((keyLabel, idx) => (
                      <React.Fragment key={`${keyLabel}-${idx}`}>
                        {keyLabel === '–' ? (
                          <span className="text-[10px] text-zinc-500">–</span>
                        ) : (
                          <kbd
                            className="px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-semibold text-zinc-200 whitespace-nowrap"
                            style={{
                              backgroundColor: 'var(--bg-subtle)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            {keyLabel}
                          </kbd>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
