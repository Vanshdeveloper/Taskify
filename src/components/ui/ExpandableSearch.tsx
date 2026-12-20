import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, CheckSquare, Repeat, PieChart, ArrowUpRight } from 'lucide-react';
import { useAppData, useAppNavigation, useAppSettings } from '../../context/AppContext';
import { feedback } from '../../utils/feedback';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';
import { GlassButton } from '../glassyui/GlassButton';
import { detectGlassyHardwareTier } from '../glassyui/GlassSurface';

interface ExpandableSearchProps {
  /** Opens full Universal Search modal (e.g. Cmd+K or "More results") */
  onOpenFullSearch?: () => void;
  placeholder?: string;
  /** Accessible label for the collapsed trigger button */
  triggerLabel?: string;
}

interface QuickResult {
  id: string;
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  badge: string;
  onSelect: () => void;
}

/**
 * Low-end-safe Expandable Search Field:
 * - Animates strictly GPU-composited `transform` (scaleX / scale / translate) & `opacity`.
 * - Zero `width`/`height` layout reflows and zero animated blur readbacks.
 * - Solid crisp surface on performance-tier hardware so expansion stays silky even on budget phones.
 */
export const ExpandableSearch: React.FC<ExpandableSearchProps> = ({
  onOpenFullSearch,
  placeholder = 'Search tasks, habits, finance...',
  triggerLabel = 'Universal Search',
}) => {
  const { tasks, habits, transactions } = useAppData();
  const { setActiveTab } = useAppNavigation();
  const { settings } = useAppSettings();

  const [isExpanded, setIsExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isPerformanceTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);

  const expandTransition = useMemo(
    () =>
      isPerformanceTier
        ? { type: 'tween' as const, duration: 0.19, ease: [0.22, 1, 0.36, 1] as const }
        : { type: 'tween' as const, duration: 0.24, ease: [0.16, 1, 0.3, 1] as const },
    [isPerformanceTier]
  );

  const collapse = useCallback(() => {
    inputRef.current?.blur();
    setIsExpanded(false);
    setQuery('');
    setActiveIndex(0);
  }, []);

  const expand = useCallback(() => {
    feedback.playClick();
    setIsExpanded(true);
  }, []);

  // Focus input right after the GPU expansion starts so keyboard slides up smoothly without stutter
  useEffect(() => {
    if (!isExpanded) return;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [isExpanded]);

  // Close cleanly on outside pointerdown or Escape
  useEffect(() => {
    if (!isExpanded) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        collapse();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        collapse();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isExpanded, collapse]);

  const results = useMemo<QuickResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const out: QuickResult[] = [];
    for (let i = 0; i < tasks.length && out.length < 3; i++) {
      const t = tasks[i];
      if (t.title.toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q)) {
        out.push({
          id: `t-${t.id}`,
          title: t.title,
          subtitle: `${t.category} · ${t.dueDate}`,
          icon: CheckSquare,
          badge: t.status === 'completed' ? 'Done' : 'Task',
          onSelect: () => {
            setActiveTab('tasks');
            collapse();
          },
        });
      }
    }
    for (let i = 0; i < habits.length && out.length < 5; i++) {
      const h = habits[i];
      if (h.name.toLowerCase().includes(q) || (h.category || '').toLowerCase().includes(q)) {
        out.push({
          id: `h-${h.id}`,
          title: h.name,
          subtitle: `${h.category} · ${h.targetCount} ${h.unit}`,
          icon: Repeat,
          badge: 'Habit',
          onSelect: () => {
            setActiveTab('habits');
            collapse();
          },
        });
      }
    }
    for (let i = 0; i < transactions.length && out.length < 6; i++) {
      const tx = transactions[i];
      if (
        (tx.description || '').toLowerCase().includes(q) ||
        (tx.category || '').toLowerCase().includes(q)
      ) {
        out.push({
          id: `tx-${tx.id}`,
          title: tx.description || tx.category,
          subtitle: `${settings.currency}${tx.amount} · ${tx.date}`,
          icon: PieChart,
          badge: tx.type === 'income' ? 'Income' : 'Spend',
          onSelect: () => {
            setActiveTab('finance');
            collapse();
          },
        });
      }
    }
    return out;
  }, [query, tasks, habits, transactions, settings.currency, setActiveTab, collapse]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[activeIndex]) {
        feedback.playClick();
        results[activeIndex].onSelect();
      } else if (onOpenFullSearch) {
        collapse();
        onOpenFullSearch();
      }
    }
  };

  return (
    <div ref={containerRef} className="relative z-40 flex items-center justify-end">
      {/* Collapsed circular trigger button (always preserves header layout slot, zero reflow) */}
      <GlassButton
        size="icon"
        variant="standard"
        onClick={expand}
        title="Universal Search & Command (Cmd+K)"
        aria-label={triggerLabel}
        aria-expanded={isExpanded}
        className={`transition-opacity duration-150 ${isExpanded ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
      >
        <Search className="w-3.5 h-3.5" />
      </GlassButton>

      {/* GPU-composited expanding search capsule anchored to trigger button's right edge */}
      <AnimatePresence>
        {isExpanded && (
          <div className="absolute right-0 top-1/2 -translate-y-1/2 w-[min(calc(100vw-2.5rem),22rem)] sm:w-80">
            {/* Expanding pill background layer — pure scaleX + opacity from right center */}
            <motion.div
              initial={{ opacity: 0, scaleX: 0.16 }}
              animate={{ opacity: 1, scaleX: 1 }}
              exit={{ opacity: 0, scaleX: 0.16 }}
              transition={expandTransition}
              style={{
                transformOrigin: 'right center',
                backgroundColor: 'var(--bg-card)',
                borderColor: 'rgba(255, 255, 255, 0.18)',
                boxShadow: '0 12px 32px -10px rgba(0, 0, 0, 0.65)',
              }}
              className="absolute inset-0 rounded-full border pointer-events-none"
              aria-hidden="true"
            />

            {/* Content layer fades independently so text & icons never distort during scaleX */}
            <motion.div
              initial={{ opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 6 }}
              transition={{
                type: 'tween',
                duration: 0.16,
                delay: 0.04,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="relative z-10 h-10 flex items-center gap-2 pl-3.5 pr-1.5"
            >
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder={placeholder}
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-medium text-white placeholder-zinc-500 outline-none"
                aria-label="Search Taskify"
              />
              {query && onOpenFullSearch && (
                <button
                  type="button"
                  onClick={() => {
                    collapse();
                    onOpenFullSearch();
                  }}
                  title="Open full search (Cmd+K)"
                  aria-label="Open full search"
                  className="w-6 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 active:scale-95 transition-transform shrink-0 cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={collapse}
                aria-label="Close search"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 active:scale-90 transition-transform shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>

            {/* Origin-aware quick results card (blooms downward from top-right corner) */}
            <AnimatePresence>
              {query.trim().length > 0 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -4 }}
                  transition={SIGNATURE_TRANSITIONS.micro}
                  style={{
                    transformOrigin: 'top right',
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'rgba(255, 255, 255, 0.14)',
                    boxShadow: '0 20px 48px -12px rgba(0, 0, 0, 0.78)',
                  }}
                  className="absolute right-0 top-[calc(100%+8px)] w-full rounded-2xl border overflow-hidden p-1.5"
                >
                  {results.length === 0 ? (
                    <div className="px-3 py-4 text-center space-y-1.5">
                      <p className="text-xs font-medium text-zinc-400">
                        No quick matches for &ldquo;{query.trim()}&rdquo;
                      </p>
                      {onOpenFullSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            collapse();
                            onOpenFullSearch();
                          }}
                          className="text-[11px] font-semibold text-[var(--accent-primary)] hover:opacity-80 cursor-pointer"
                        >
                          Open full search
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      {results.map((item, idx) => {
                        const Icon = item.icon;
                        const isSelected = idx === activeIndex;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={() => {
                              feedback.playClick();
                              item.onSelect();
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                              isSelected ? 'bg-white/10 text-white' : 'text-zinc-300 hover:bg-white/[0.06]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium truncate">{item.title}</p>
                              <p className="text-[10px] text-zinc-500 truncate">{item.subtitle}</p>
                            </div>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-white/[0.06] text-zinc-400 shrink-0">
                              {item.badge}
                            </span>
                          </button>
                        );
                      })}
                      {onOpenFullSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            collapse();
                            onOpenFullSearch();
                          }}
                          className="mt-0.5 w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] border-t border-white/[0.06] pt-2 cursor-pointer"
                        >
                          <span>Full search &amp; quick actions</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
