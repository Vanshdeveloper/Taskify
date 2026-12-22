import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, User } from 'lucide-react';
import { APPLE_SPRINGS, SIGNATURE_TRANSITIONS } from '../../utils/motion';
import { feedback } from '../../utils/feedback';
import { isDesktopPointerEnvironment } from '../../utils/platform';

export interface WelcomeNameModalProps {
  isOpen: boolean;
  initialName?: string;
  onSave: (name: string) => void;
  onSkip?: () => void;
}

export const WelcomeNameModal: React.FC<WelcomeNameModalProps> = ({
  isOpen,
  initialName = '',
  onSave,
  onSkip,
}) => {
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) setName(initialName);
  }, [isOpen, initialName]);

  // Auto-focus input on open (desktop only; avoid popping phone keyboard)
  useEffect(() => {
    if (isOpen && isDesktopPointerEnvironment()) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    feedback.playSuccessChime();
    onSave(clean || 'Alex');
  };

  const handleSkip = () => {
    feedback.playClick();
    if (onSkip) {
      onSkip();
    } else {
      onSave('Alex');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[310] flex items-center justify-center p-4 pb-[max(env(safe-area-inset-bottom,0px),1rem)] pt-[max(env(safe-area-inset-top,0px),1rem)] sm:p-6 select-none">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SIGNATURE_TRANSITIONS.overlay}
            onClick={handleSkip}
            className="fixed inset-0 bg-black/80"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={APPLE_SPRINGS.modal}
            className="relative z-10 w-full max-w-sm max-h-[88vh] overflow-y-auto no-scrollbar rounded-3xl p-6 sm:p-7 border border-white/14 shadow-2xl flex flex-col justify-between"
            style={{ backgroundColor: 'var(--bg-card)' }}
          >
            <div
              className="absolute -top-24 -right-24 w-64 h-64 rounded-full pointer-events-none opacity-30"
              style={{
                background: 'radial-gradient(circle, color-mix(in srgb, var(--accent-primary) 32%, transparent) 0%, transparent 70%)',
              }}
            />

            <form onSubmit={handleSubmit} className="relative z-10 flex flex-col gap-5">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                  borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
                  color: 'var(--accent-primary)',
                }}
              >
                <User className="w-5 h-5 stroke-[2.2]" />
              </div>

              <div className="flex flex-col gap-1.5">
                <h3 className="font-display font-black text-2xl text-white tracking-tight">
                  What should we call you?
                </h3>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  Stored locally on this device.
                </p>
              </div>

              <input
                id="user-good-name"
                ref={inputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                maxLength={32}
                className="w-full px-4 py-3 rounded-2xl solid-input text-white font-display text-base placeholder-zinc-400 focus:outline-none"
                autoComplete="name"
              />

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSkip}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white bg-white/6 hover:bg-white/10 pressable transition-colors cursor-pointer"
                >
                  Skip
                </button>

                <button
                  type="submit"
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold pressable transition-colors cursor-pointer font-display"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-foreground, #ffffff)',
                  }}
                >
                  <span>Continue</span>
                  <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
