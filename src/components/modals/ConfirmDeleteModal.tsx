import React from 'react';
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

const DEFAULT_DELETE_COPY = {
  title: 'Delete this item?',
  message: 'This action cannot be undone.',
  confirmText: 'Delete',
  cancelText: 'Cancel',
};

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  isOpen,
  options,
  onClose,
}) => {
  const title = options?.title || DEFAULT_DELETE_COPY.title;
  const message = options?.message || DEFAULT_DELETE_COPY.message;
  const confirmText = options?.confirmText || DEFAULT_DELETE_COPY.confirmText;
  const cancelText = options?.cancelText || DEFAULT_DELETE_COPY.cancelText;

  const handleConfirm = async () => {
    if (!options) return;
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
      {isOpen && options && (
        <GlassSheet
          onClose={handleCancel}
          zIndexClass="z-[250]"
          maxWidthClass="max-w-sm"
          className="px-5 pt-2 sm:p-6 gap-4"
        >
            {/* Top icon and close button */}
            <div className="flex items-start justify-between">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center border"
                style={{
                  backgroundColor: 'rgba(244, 63, 94, 0.14)',
                  borderColor: 'rgba(244, 63, 94, 0.28)',
                  color: '#fb7185',
                }}
              >
                <Trash2 className="w-4 h-4 stroke-[2.2]" />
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

            <div>
              <h3 className="font-display text-lg font-bold tracking-tight text-white">
                {title}
              </h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed font-body">
                {message}
              </p>
            </div>

            <div className="flex items-center gap-2.5 pt-1 pb-4 sm:pb-0">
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
