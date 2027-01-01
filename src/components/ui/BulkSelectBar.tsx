import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { FLUID_SPRINGS } from '../../utils/motion';
import { feedback } from '../../utils/feedback';

interface BulkSelectBarProps {
  visible: boolean;
  selectedCount: number;
  totalCount: number;
  onToggleSelectAll: () => void;
  onDeleteSelected: () => void;
}

/**
 * Shared mass-selection action bar matching Notes' multi-select delete pattern:
 * inline card on desktop, fixed bottom sheet portal on mobile.
 */
export const BulkSelectBar: React.FC<BulkSelectBarProps> = ({
  visible,
  selectedCount,
  totalCount,
  onToggleSelectAll,
  onDeleteSelected,
}) => {
  const allSelected = totalCount > 0 && selectedCount >= totalCount;

  const content = (
    <>
      <button
        type="button"
        onClick={() => {
          feedback.playClick();
          onToggleSelectAll();
        }}
        className="text-xs text-zinc-300 hover:text-white font-medium px-2 py-1.5 cursor-pointer"
      >
        {allSelected ? 'Deselect All' : 'Select All'}
      </button>

      <div className="flex items-center gap-3">
        <span className="text-xs text-zinc-400 font-mono tabular-nums">
          {selectedCount} selected
        </span>

        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={onDeleteSelected}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold text-xs hover:bg-rose-500 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed pressable cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete ({selectedCount})</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop / Tablet Inline Bar */}
      <AnimatePresence>
        {visible && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={FLUID_SPRINGS.snappy}
            className="hidden sm:flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border border-white/10 bg-zinc-900/90"
          >
            {content}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Fixed Bottom Portal */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {visible && (
              <motion.div
                initial={{ y: 80, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 80, opacity: 0 }}
                transition={FLUID_SPRINGS.sheet}
                className="flex sm:hidden fixed bottom-0 left-0 right-0 z-[120] px-4 py-3 pb-[max(var(--sab,0px),16px)] bg-zinc-900/98 border-t border-white/12 shadow-[0_-8px_30px_rgba(0,0,0,0.8)] items-center justify-between gap-3 select-none"
              >
                {content}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
