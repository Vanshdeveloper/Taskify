import React, { useMemo } from 'react';
import { Home, CheckSquare, Repeat, PieChart, NotebookPen, Plus } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAppNavigation } from '../../context/AppContext';
import type { ActiveTab } from '../../types';
import { feedback } from '../../utils/feedback';
import { SIGNATURE_TRANSITIONS, SPRING_DOCK_LIQUID } from '../../utils/motion';
import { GlassSurface, detectGlassyHardwareTier } from '../glassyui/GlassSurface';

export const MobileTabBar: React.FC = () => {
  const { activeTab, setActiveTab, setIsQuickCaptureOpen, closeStreaks } = useAppNavigation();
  const isPerformanceTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);
  const pillTransition = isPerformanceTier ? SIGNATURE_TRANSITIONS.micro : SPRING_DOCK_LIQUID;

  const tabs: { id: ActiveTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'today', label: 'Home', icon: Home },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'habits', label: 'Habits', icon: Repeat },
    { id: 'finance', label: 'Finance', icon: PieChart },
    { id: 'scratchpad', label: 'Notes', icon: NotebookPen },
  ];

  const handleTabClick = (tabId: ActiveTab) => {
    feedback.playClick();
    closeStreaks();
    React.startTransition(() => {
      setActiveTab(tabId);
    });
  };

  const handleFabClick = () => {
    feedback.playClick();
    setIsQuickCaptureOpen(true);
  };

  return (
    <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 px-3.5 pb-[calc(10px+var(--sab))] pt-4 pointer-events-none select-none">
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
          className="flex-1 p-1 flex items-center justify-between shadow-2xl relative"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--dock-bg) 84%, transparent)',
            borderColor: 'rgba(255, 255, 255, 0.16)',
            boxShadow: 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.22), 0 18px 42px -10px rgba(0, 0, 0, 0.85)',
          }}
        >
          <nav className="w-full flex items-center justify-between gap-0.5" aria-label="Primary navigation">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabClick(tab.id)}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`relative flex flex-col items-center justify-center h-[46px] px-1.5 rounded-full glassy-pressable flex-1 min-w-0 cursor-pointer touch-manipulation ${
                    isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId={isPerformanceTier ? undefined : 'mobileTabIndicator'}
                      initial={isPerformanceTier ? { opacity: 0.7, scale: 0.94 } : false}
                      animate={isPerformanceTier ? { opacity: 1, scale: 1 } : undefined}
                      transition={pillTransition}
                      className="absolute inset-0 rounded-full"
                      style={{
                        background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0.06) 100%)',
                        border: '1px solid rgba(255, 255, 255, 0.22)',
                        boxShadow: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.34), 0 4px 12px rgba(0, 0, 0, 0.3)',
                      }}
                    />
                  )}
                  <Icon className="w-[17px] h-[17px] stroke-[2] relative z-10" />
                  <span className="text-[10px] mt-0.5 font-semibold tracking-tight relative z-10 leading-none truncate max-w-full">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </GlassSurface>

        {/* Detached Circular (+) Add Trigger */}
        <button
          type="button"
          onClick={handleFabClick}
          onPointerDown={(e) => e.stopPropagation()}
          className="w-[54px] h-[54px] rounded-full flex items-center justify-center shadow-2xl glassy-pressable shrink-0 cursor-pointer touch-manipulation border glass-expo"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--dock-bg) 84%, transparent)',
            borderColor: 'rgba(255, 255, 255, 0.2)',
            boxShadow: 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.28), 0 16px 36px -8px rgba(0, 0, 0, 0.85)',
          }}
          aria-label="Quick capture"
        >
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center shadow-inner"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <Plus
              className="w-4 h-4 stroke-[2.75]"
              style={{ color: 'var(--accent-foreground, #ffffff)' }}
            />
          </div>
        </button>
      </div>
    </div>
  );
};
