import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useDragControls } from 'framer-motion';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { FLUID_SPRINGS, SIGNATURE_TRANSITIONS } from '../../utils/motion';
import { detectGlassyHardwareTier } from './GlassSurface';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface GlassSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
}

function useIsPhoneViewport(): boolean {
  const [isPhone, setIsPhone] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  useEffect(() => {
    const onResize = () => setIsPhone(window.innerWidth < 640);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return isPhone;
}

/**
 * Responsive iPhone GlassyUI Sheet:
 * - On phones (< 640px): docks cleanly as an iOS bottom sheet with grabber pill & pull-down dismiss.
 * - On tablet/desktop (>= 640px): renders as a centered tactile Glass modal.
 */
export const GlassSheet: React.FC<GlassSheetProps> = ({
  onClose,
  children,
  className,
  maxWidthClass = 'max-w-lg',
  zIndexClass = 'z-50',
}) => {
  const isPhone = useIsPhoneViewport();
  const isPerformanceTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);
  const dragControls = useDragControls();
  const sheetRef = useRef<HTMLDivElement>(null);
  const useLightweightTween = isPerformanceTier || isPhone;

  // Unified Escape key dismissal for every sheet/modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className={cn('fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-6 select-none', zIndexClass)}>
      {/* Lightweight compositor dimming layer (0 blur readbacks during open/close) */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={SIGNATURE_TRANSITIONS.overlay}
        onClick={onClose}
        className="fixed inset-0 bg-black/72"
      />

      <motion.div
        ref={sheetRef}
        initial={isPhone ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 10 }}
        animate={isPhone ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
        exit={isPhone ? { y: '100%' } : { opacity: 0, scale: 0.97, y: 6 }}
        transition={useLightweightTween ? SIGNATURE_TRANSITIONS.sheet : FLUID_SPRINGS.sheet}
        onAnimationStart={() => {
          if (sheetRef.current) sheetRef.current.style.willChange = 'transform';
        }}
        onAnimationComplete={() => {
          if (sheetRef.current) sheetRef.current.style.willChange = 'auto';
        }}
        drag={isPhone ? 'y' : false}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 280 }}
        dragElastic={{ top: 0.04, bottom: 0.35 }}
        onDragEnd={(_, info) => {
          if (isPhone && (info.offset.y > 85 || info.velocity.y > 400)) {
            onClose();
          }
        }}
        className={cn(
          'relative w-full glassy-ios-sheet z-10 flex flex-col border overflow-hidden',
          'rounded-t-[28px] sm:rounded-3xl max-h-[90vh] sm:max-h-[88vh]',
          'pb-[env(safe-area-inset-bottom,0px)] sm:pb-0',
          maxWidthClass,
          className
        )}
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-card)',
          contain: 'layout paint style',
        }}
      >
        {/* Iconic iPhone Sheet Drag Handle Pill (triggers pull-down dismiss without blocking inner form scroll) */}
        <div
          onPointerDown={(e) => {
            if (isPhone) dragControls.start(e);
          }}
          className="sm:hidden w-full flex justify-center pt-3 pb-1.5 shrink-0 cursor-grab active:cursor-grabbing touch-none"
          aria-hidden="true"
        >
          <span className="w-10 h-1 rounded-full bg-white/25" />
        </div>

        {children}
      </motion.div>
    </div>
  );
};
