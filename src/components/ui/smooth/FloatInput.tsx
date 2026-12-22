import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { SIGNATURE_TRANSITIONS } from '../../../utils/motion';

export interface FloatInputProps {
  placeholder?: string;
  onSubmit?: (val: string) => void;
  className?: string;
}

export const FloatInput: React.FC<FloatInputProps> = ({
  placeholder = 'Quick add...',
  onSubmit,
  className = '',
}) => {
  const [focused, setFocused] = useState(false);
  const [val, setVal] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!val.trim()) return;
    onSubmit?.(val.trim());
    setVal('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`flex items-center gap-2 rounded-2xl border transition-colors ${
        focused
          ? 'bg-zinc-900/95 border-white/25 shadow-xl ring-2 ring-white/10'
          : 'bg-zinc-900/60 border-white/10 hover:border-white/18 shadow-md'
      } px-3.5 py-2.5 ${className}`}
    >
      <input
        type="text"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        className="w-full bg-transparent text-sm text-white placeholder-zinc-400 focus:outline-none"
      />
      <AnimatePresence initial={false}>
        {val.trim() && (
          <motion.button
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.85, opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.micro}
            type="submit"
            aria-label="Add task"
            className="w-6 h-6 rounded-lg bg-[var(--accent-primary)] flex items-center justify-center shrink-0 pressable cursor-pointer"
            style={{ color: 'var(--accent-foreground, #ffffff)' }}
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </motion.button>
        )}
      </AnimatePresence>
    </form>
  );
};
