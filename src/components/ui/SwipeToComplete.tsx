import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'framer-motion';
import { Check, ChevronRight } from 'lucide-react';
import { feedback } from '../../utils/feedback';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';

interface SwipeToCompleteProps {
  onComplete: () => void;
  isCompleted?: boolean;
}

export const SwipeToComplete: React.FC<SwipeToCompleteProps> = ({
  onComplete,
  isCompleted = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasCompleted, setHasCompleted] = useState(isCompleted);
  const [maxDragPx, setMaxDragPx] = useState(170);

  const x = useMotionValue(0);
  const backgroundOpacity = useTransform(x, [0, maxDragPx], [0.16, 0.48]);

  // Synchronize internal drag state whenever task or completion prop changes
  useEffect(() => {
    setHasCompleted(isCompleted);
    if (!isCompleted) {
      x.set(0);
    }
  }, [isCompleted, x]);

  // Measure actual track travel width so thumb reaches concentric right rim across screen sizes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      // 44px accounts for left+right concentric 3px inset + 2px border + 36px circular thumb
      const travel = Math.max(110, el.clientWidth - 44);
      setMaxDragPx(travel);
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure, { passive: true });
    return () => window.removeEventListener('resize', measure);
  }, [hasCompleted]);

  const handleDragEnd = (_: any, info: { offset: { x: number }; velocity: { x: number } }) => {
    const triggerDistance = Math.max(96, maxDragPx * 0.65);
    if ((info.offset.x > triggerDistance || (info.offset.x > 64 && info.velocity.x > 420)) && !hasCompleted) {
      setHasCompleted(true);
      feedback.playSuccessChime();
      onComplete();
    } else {
      animate(x, 0, {
        ...SIGNATURE_TRANSITIONS.micro,
      });
    }
  };

  if (hasCompleted) {
    return (
      <div className="w-full h-11 px-4 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center gap-2 text-emerald-300 text-xs font-semibold">
        <Check className="w-4 h-4 stroke-[2.75] shrink-0" />
        <span className="leading-none">Completed</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-no-swipe="true"
      className="relative w-full h-11 rounded-full bg-black/30 border border-white/10 overflow-hidden flex items-center p-[3px] select-none"
    >
      {/* Background track fill on drag */}
      <motion.div
        style={{ opacity: backgroundOpacity }}
        className="absolute inset-0 bg-emerald-500 pointer-events-none"
      />

      {/* Centered guide label inside remaining open track */}
      <div className="absolute inset-y-0 left-11 right-3 flex items-center justify-center pointer-events-none text-xs font-medium text-white/85 leading-none gap-1.5">
        <span className="truncate">Drag to mark done</span>
        <span className="inline-flex items-center -space-x-1 opacity-75 shrink-0" aria-hidden="true">
          <ChevronRight className="w-3.5 h-3.5 block" />
          <ChevronRight className="w-3.5 h-3.5 block" />
          <ChevronRight className="w-3.5 h-3.5 block" />
        </span>
      </div>

      {/* Concentric circular drag handle */}
      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: maxDragPx }}
        dragElastic={0.05}
        onDragEnd={handleDragEnd}
        style={{ x }}
        whileTap={{ scale: 0.96 }}
        className="relative z-10 w-9 h-9 rounded-full bg-white text-zinc-950 flex items-center justify-center shadow-md cursor-grab active:cursor-grabbing select-none shrink-0"
      >
        <Check className="w-4 h-4 stroke-[2.5]" />
      </motion.div>
    </div>
  );
};
