import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { feedback } from '../../utils/feedback';

export const ThemeStudio: React.FC = () => {
  const { theme, setTheme, themes } = useTheme();

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [isExpanded, setIsExpanded] = useState(false);

  const filteredThemes = themes.filter((t) => {
    if (activeCategory === 'all') return true;
    return t.category === activeCategory;
  });

  // Initially display 3 themes, reveal the rest via "More Palettes"
  const visibleThemes = isExpanded ? filteredThemes : filteredThemes.slice(0, 3);
  const remainingCount = Math.max(0, filteredThemes.length - 3);

  const categories = [
    { id: 'all', label: 'All' },
    { id: 'soft', label: 'Cozy' },
    { id: 'aesthetic', label: 'Pastel' },
    { id: 'minimalist', label: 'Minimal' },
    { id: 'dark', label: 'OLED' },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Category Filter Tabs */}
      <div
        data-no-swipe="true"
        className="overflow-x-auto no-scrollbar py-1 no-tab-swipe"
        style={{ touchAction: 'pan-x' }}
        onWheel={(e) => {
          if (e.deltaY !== 0) e.currentTarget.scrollLeft += e.deltaY;
        }}
      >
        <div className="flex items-center justify-center gap-2 mx-auto w-fit min-w-min">
        {categories.map((tab) => {
          const isSel = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-no-swipe="true"
              onClick={() => {
                feedback.playClick();
                setActiveCategory(tab.id);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors duration-150 border shrink-0 pressable cursor-pointer ${
                isSel
                  ? 'border-white/20 shadow-sm'
                  : 'text-zinc-400 hover:text-white border-white/8 hover:border-white/15 bg-white/[0.02]'
              }`}
              style={{
                backgroundColor: isSel ? 'var(--accent-primary)' : undefined,
                color: isSel ? 'var(--accent-foreground, #ffffff)' : undefined,
              }}
            >
              {tab.label}
            </button>
          );
        })}
        </div>
      </div>

      {/* 2. Theme Cards Grid (Clean: Name, Swatches, Checkmark — zero marketing prose) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {visibleThemes.map((t) => {
          const isActive = theme === t.id;

          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                feedback.playClick();
                setTheme(t.id);
              }}
              className={`group relative p-3.5 rounded-2xl border transition-colors duration-150 text-left flex flex-col justify-between gap-3 cursor-pointer select-none pressable ${
                isActive
                  ? 'border-white/30 bg-white/[0.07]'
                  : 'border-white/8 hover:border-white/18 bg-white/[0.02]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs sm:text-sm font-bold text-white tracking-tight truncate">
                  {t.name}
                </span>

                {isActive && (
                  <div
                    key={`theme-check-${t.id}`}
                    className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 animate-check-pop"
                    style={{
                      backgroundColor: 'var(--accent-primary)',
                      color: 'var(--accent-foreground, #ffffff)',
                    }}
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </div>
                )}
              </div>

              {/* Swatch Strip */}
              <div className="flex items-center gap-1.5">
                {t.colors.map((c, idx) => (
                  <span
                    key={idx}
                    className="w-5 h-5 rounded-full border border-white/18 shrink-0"
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Show More / Show Less Button */}
      {filteredThemes.length > 3 && (
        <button
          type="button"
          onClick={() => {
            feedback.playClick();
            setIsExpanded((prev) => !prev);
          }}
          className="flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white border border-white/10 hover:border-white/20 bg-white/[0.03] hover:bg-white/[0.06] transition-colors pressable cursor-pointer"
        >
          {isExpanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
              <span>Show Less</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
              <span>More Palettes ({remainingCount})</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
