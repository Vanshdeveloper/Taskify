import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  CheckSquare,
  Repeat,
  PieChart,
  NotebookPen,
  Plus,
  Search,
  Timer,
  Wallet,
  Sparkles,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppNavigation } from '../../context/AppContext';
import type { ActiveTab } from '../../types';
import { feedback } from '../../utils/feedback';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';
import { GlassSurface, detectGlassyHardwareTier } from '../glassyui/GlassSurface';

export const MobileTabBar: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    setIsQuickCaptureOpen,
    openTaskModal,
    openHabitModal,
    openFinanceModal,
    openPomodoro,
    openSearchModal,
    closeStreaks,
  } = useAppNavigation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const pillRef = useRef<HTMLDivElement>(null);
  const isPerformanceTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);
  const menuTransition = SIGNATURE_TRANSITIONS.micro;

  // Slide dock pill instantaneously during swipe settle with ZERO React re-render overhead
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onDockSlide = (evt: Event) => {
      const idx = (evt as CustomEvent<{ index: number }>).detail?.index;
      if (typeof idx === 'number' && pillRef.current) {
        pillRef.current.style.transform = `translate3d(${Math.max(0, idx) * 100}%, 0, 0)`;
        pillRef.current.style.opacity = idx >= 0 ? '1' : '0';
      }
    };
    window.addEventListener('taskify:dock-slide', onDockSlide);
    return () => window.removeEventListener('taskify:dock-slide', onDockSlide);
  }, []);

  const tabs: { id: ActiveTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'today', label: 'Home', icon: Home },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'habits', label: 'Habits', icon: Repeat },
    { id: 'finance', label: 'Finance', icon: PieChart },
    { id: 'scratchpad', label: 'Notes', icon: NotebookPen },
  ];
  const activeTabIndex = tabs.findIndex((t) => t.id === activeTab);

  const menuActions = useMemo(
    () => [
      {
        id: 'task',
        label: 'New Task',
        icon: CheckSquare,
        onSelect: () => openTaskModal(),
      },
      {
        id: 'habit',
        label: 'New Habit',
        icon: Repeat,
        onSelect: () => openHabitModal(),
      },
      {
        id: 'finance',
        label: 'Log Expense',
        icon: Wallet,
        onSelect: () => openFinanceModal(),
      },
      {
        id: 'timer',
        label: 'Focus Timer',
        icon: Timer,
        onSelect: () => openPomodoro(),
      },
      {
        id: 'search',
        label: 'Search',
        icon: Search,
        onSelect: () => openSearchModal(),
      },
      {
        id: 'quick',
        label: 'Quick Capture',
        icon: Sparkles,
        onSelect: () => setIsQuickCaptureOpen(true),
      },
    ],
    [openTaskModal, openHabitModal, openFinanceModal, openPomodoro, openSearchModal, setIsQuickCaptureOpen]
  );

  // Dismiss menu on Escape
  useEffect(() => {
    if (!isMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMenuOpen]);

  const handleTabClick = (tabId: ActiveTab) => {
    feedback.playClick();
    setIsMenuOpen(false);
    closeStreaks();
    // Synchronous update so the origin-aware pill and tab track respond on frame 0
    setActiveTab(tabId);
  };

  const handleFabClick = () => {
    feedback.playClick();
    setIsMenuOpen((prev) => !prev);
  };

  const handleMenuAction = (action: () => void) => {
    feedback.playClick();
    setIsMenuOpen(false);
    action();
  };

  return (
    <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 px-3.5 pb-[calc(10px+var(--sab))] pt-4 pointer-events-none select-none">
      {/* Lightweight compositor-only scrim while Origin-Aware Menu is open (zero blur readback) */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.overlay}
            onClick={() => setIsMenuOpen(false)}
            className="fixed inset-0 bg-black/45 pointer-events-auto z-0"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Soft Scroll-Edge Optical Fade Mask above Floating Dock */}
      <div
        className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/75 to-transparent pointer-events-none"
        aria-hidden="true"
      />
      <div className="relative z-10 max-w-md mx-auto flex items-center justify-center gap-2.5 pointer-events-auto">
        {/* Main Floating Navigation Capsule (iPhone GlassyUI Dock) */}
        <GlassSurface
          variant="dock"
          strength="prominent"
          className="flex-1 p-1 flex items-center justify-between relative"
          style={{
            borderColor: 'rgba(255, 255, 255, 0.16)',
          }}
        >
          <nav className="relative w-full grid grid-cols-5 items-center" aria-label="Primary navigation">
            {/* Persistent GPU-composited origin-aware sliding pill (zero layoutId reflow on low-end phones) */}
            <div
              ref={pillRef}
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1/5 pointer-events-none"
              style={{
                transform: `translate3d(${Math.max(0, activeTabIndex) * 100}%, 0, 0)`,
                opacity: activeTabIndex >= 0 ? 1 : 0,
                transition: 'transform 320ms cubic-bezier(0.32, 0.72, 0, 1), opacity 180ms ease-out',
                willChange: 'transform',
              }}
            >
              <div
                className="w-full h-full rounded-full"
                style={{
                  background: isPerformanceTier
                    ? 'rgba(255, 255, 255, 0.14)'
                    : 'linear-gradient(135deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0.06) 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.22)',
                  boxShadow: isPerformanceTier
                    ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.24)'
                    : 'inset 0 1px 0 0 rgba(255, 255, 255, 0.34), 0 4px 12px rgba(0, 0, 0, 0.3)',
                }}
              />
            </div>

            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabClick(tab.id)}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`relative z-10 flex flex-col items-center justify-center h-[46px] px-1 rounded-full glassy-pressable min-w-0 cursor-pointer touch-manipulation ${
                    isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className="flex items-center justify-center"
                    style={{
                      transform: isActive ? 'translate3d(0, -1px, 0) scale(1.06)' : 'translate3d(0, 0, 0) scale(1)',
                      transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  >
                    <Icon className="w-[17px] h-[17px] stroke-[2]" />
                  </span>
                  <span className="text-[10px] mt-0.5 font-semibold tracking-tight leading-none truncate max-w-full">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </GlassSurface>

        {/* Detached Circular (+) Add Trigger with Origin-Aware Menu */}
        <div className="relative shrink-0">
          <AnimatePresence>
            {isMenuOpen && (
              <motion.div
                role="menu"
                aria-label="Quick actions"
                initial={{ opacity: 0, scale: 0.9, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: 6 }}
                transition={menuTransition}
                style={{
                  transformOrigin: 'bottom right',
                  contain: 'layout paint style',
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'rgba(255, 255, 255, 0.16)',
                  boxShadow: isPerformanceTier
                    ? '0 8px 20px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
                    : '0 20px 50px -12px rgba(0, 0, 0, 0.82), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
                }}
                className="absolute right-0 bottom-[calc(100%+12px)] w-52 rounded-[22px] border p-1.5 z-20"
              >
                {menuActions.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuAction(item.onSelect)}
                      className="w-full px-3 py-2.5 rounded-2xl flex items-center gap-3 text-left text-[13px] font-medium text-zinc-100 hover:bg-white/10 active:scale-[0.98] transition-transform cursor-pointer touch-manipulation"
                    >
                      <span
                        className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--accent-primary) 16%, transparent)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        <Icon className="w-3.5 h-3.5 stroke-[2.2]" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={handleFabClick}
            onPointerDown={(e) => e.stopPropagation()}
            aria-expanded={isMenuOpen}
            aria-haspopup="menu"
            className="w-[54px] h-[54px] rounded-full flex items-center justify-center glassy-pressable cursor-pointer touch-manipulation border glass-expo"
            style={{
              borderColor: 'rgba(255, 255, 255, 0.2)',
            }}
            aria-label={isMenuOpen ? 'Close quick menu' : 'Open quick menu'}
          >
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center shadow-inner"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <motion.span
                animate={{ rotate: isMenuOpen ? 45 : 0 }}
                transition={menuTransition}
                className="flex items-center justify-center"
              >
                <Plus
                  className="w-4 h-4 stroke-[2.75]"
                  style={{ color: 'var(--accent-foreground, #ffffff)' }}
                />
              </motion.span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
