import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RotateCcw, X } from 'lucide-react';
import { undoToastStore, useUndoToast } from '../../utils/undoStore';
import { feedback } from '../../utils/feedback';
import { SPRING_PILL } from '../../utils/motion';

export const UndoToastBanner: React.FC = () => {
  const toast = useUndoToast();

  return (
    <div
      className="fixed bottom-[calc(80px+var(--sab))] sm:bottom-6 left-0 right-0 z-[45] px-4 pointer-events-none flex justify-center select-none"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={SPRING_PILL}
            className="pointer-events-auto max-w-sm w-auto min-w-[240px] rounded-full pl-4 pr-2 py-2 flex items-center justify-between gap-3 border shadow-[0_14px_34px_-8px_rgba(0,0,0,0.65)] backdrop-blur-xl"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-card) 94%, black 6%)',
              borderColor: 'var(--border-card, rgba(255, 255, 255, 0.16))',
              color: 'var(--text-primary)',
            }}
          >
            <span
              className="text-xs font-medium truncate max-w-[195px] sm:max-w-[240px]"
              style={{ color: 'var(--text-primary)' }}
            >
              {toast.message}
            </span>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  feedback.playClick();
                  await undoToastStore.triggerUndo(toast.id);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold glassy-pressable cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
              >
                <RotateCcw className="w-3 h-3 stroke-[2.5]" />
                <span>{toast.actionLabel || 'Undo'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  feedback.playClick();
                  undoToastStore.dismiss(toast.id);
                }}
                className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
                aria-label="Dismiss notification"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
