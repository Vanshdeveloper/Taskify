import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import { Trash2, X } from 'lucide-react';
import { feedback } from '../../utils/feedback';
import { GlassSheet } from '../glassyui/GlassSheet';
import { GlassButton } from '../glassyui/GlassButton';

export interface DeleteConfirmOptions {
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => Promise<void> | void;
}

interface ConfirmDeleteModalProps {
  isOpen: boolean;
  options: DeleteConfirmOptions | null;
  onClose: () => void;
}

const GENZ_DELETE_PRESETS = [
  {
    title: 'You sure you wanna delete this?',
    message: 'No cap, this will disappear into the void forever fr fr.',
    confirmText: 'Yep, yeet it',
    cancelText: 'Nope, keep it',
  },
  {
    title: 'Whoa bestie, slow down...',
    message: 'This action is giving zero-reversibility. It is gone into the digital abyss.',
    confirmText: 'Yeet to oblivion',
    cancelText: 'Nah my bad',
  },
  {
    title: 'Permanent vibe check 🛑',
    message: 'Deleting this is definitely not demure, not mindful. Are we really doing this?',
    confirmText: 'Delete fr',
    cancelText: 'Wait hold up',
  },
  {
    title: 'Send it to the backrooms?',
    message: 'Once deleted, even Ctrl+Z cannot clutch this up. You 100% positive?',
    confirmText: 'Send it 🚀',
    cancelText: 'Let it cook',
  },
  {
    title: 'It is giving RIP 💀',
    message: 'This entry is about to be cooked. Zero saves, zero respawns.',
    confirmText: 'Cook it',
    cancelText: 'Spare its life',
  },
  {
    title: 'Deleting this is crazy 😭',
    message: 'Ong this data will vanish forever. You are really letting it go?',
    confirmText: 'Straight to trash',
    cancelText: 'Keep it safe',
  },
  {
    title: 'Bro really clicked delete...',
    message: 'No take-backsies! This item is about to log off permanently.',
    confirmText: 'Nuke it',
    cancelText: 'Cancel immediately',
  },
];

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  isOpen,
  options,
  onClose,
}) => {
  // Pick a fresh random Gen-Z text every time the modal is opened
  const randomPreset = useMemo(() => {
    const idx = Math.floor(Math.random() * GENZ_DELETE_PRESETS.length);
    return GENZ_DELETE_PRESETS[idx];
  }, [isOpen, options]);

  if (!options) return null;

  const title = options.title || randomPreset.title;
  const message = options.message || randomPreset.message;
  const confirmText = options.confirmText || randomPreset.confirmText;
  const cancelText = options.cancelText || randomPreset.cancelText;

  const handleConfirm = async () => {
    feedback.playClick();
    await options.onConfirm();
    onClose();
  };

  const handleCancel = () => {
    feedback.playClick();
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <GlassSheet
          onClose={handleCancel}
          zIndexClass="z-[250]"
          maxWidthClass="max-w-sm"
          className="px-5 pb-5 pt-2 sm:p-6 gap-4"
        >
            {/* Top icon and close button */}
            <div className="flex items-start justify-between">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center border shadow-inner"
                style={{
                  backgroundColor: 'rgba(244, 63, 94, 0.15)',
                  borderColor: 'rgba(244, 63, 94, 0.3)',
                  color: '#fb7185',
                }}
              >
                <Trash2 className="w-5 h-5 stroke-[2.2]" />
              </div>

              <GlassButton
                size="icon"
                variant="subtle"
                onClick={handleCancel}
                className="w-8 h-8"
                aria-label="Cancel delete"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>

            {/* Title & Gen-Z Body */}
            <div>
              <h3 className="font-display text-lg font-black tracking-tight text-white">
                {title}
              </h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed font-body">
                {message}
              </p>
            </div>

            {/* Actions: Yep vs Nope */}
            <div className="flex items-center gap-2.5 pt-2">
              <GlassButton
                variant="standard"
                onClick={handleCancel}
                className="flex-1 h-10 rounded-xl text-xs font-semibold"
              >
                {cancelText}
              </GlassButton>

              <GlassButton
                variant="prominent"
                onClick={handleConfirm}
                className="flex-1 h-10 rounded-xl text-xs font-semibold !bg-rose-600 hover:!bg-rose-500 !border-rose-400/40 !text-white"
              >
                {confirmText}
              </GlassButton>
            </div>
        </GlassSheet>
      )}
    </AnimatePresence>,
    document.body
  );
};
