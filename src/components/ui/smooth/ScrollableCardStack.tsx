import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { feedback } from '../../../utils/feedback';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ScrollableCardStackProps<T> {
  items: T[];
  getKey: (item: T, index: number) => string | number;
  renderCard: (
    item: T,
    meta: { index: number; isActive: boolean; offsetIndex: number }
  ) => React.ReactNode;
  className?: string;
  cardClassName?: string;
  /** Vertical offset per depth step behind front card (negative peeks upward) */
  frameOffset?: number;
  /** Scale decrement per depth step behind front card */
  scaleFactor?: number;
  /** Total visible depth cards including the active card */
  visibleDepth?: number;
  /** CSS perspective for 3D depth */
  perspective?: number;
  /** Minimum height of the active card area */
  minHeight?: number;
  /** Changing this key resets the stack index back to 0 cleanly */
  resetKey?: string | number;
  /** Optional external callback when the active index changes */
  onIndexChange?: (index: number, item: T | undefined) => void;
  /** Accessible label for the interactive card stack */
  ariaLabel?: string;
}

// Smooth fluid spring (~0.75-0.8 damping ratio, ~0.30s response, zero blur repaint)
const STACK_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 27,
  mass: 0.85,
};

const REDUCED_SPRING = {
  duration: 0.01,
};

const DRAG_SWIPE_THRESHOLD = 42;
const DRAG_VELOCITY_THRESHOLD = 0.35; // px/ms
const WHEEL_STEP_THRESHOLD = 36;
const WHEEL_COOLDOWN_MS = 175;
const WHEEL_DECAY_MS = 130;

export function ScrollableCardStack<T>({
  items,
  getKey,
  renderCard,
  className,
  cardClassName,
  frameOffset = -12,
  scaleFactor = 0.045,
  visibleDepth = 3,
  perspective = 1000,
  minHeight = 236,
  resetKey,
  onIndexChange,
  ariaLabel = 'Interactive focus card stack',
}: ScrollableCardStackProps<T>) {
  const prefersReducedMotion = useReducedMotion();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isDraggingVertical, setIsDraggingVertical] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelAccumRef = useRef(0);
  const lastWheelTsRef = useRef(0);
  const lastStepTsRef = useRef(0);
  const lastWheelDirRef = useRef<1 | -1 | 0>(0);
  const lastStepDirRef = useRef<1 | -1 | 0>(0);

  // Pointer gesture state (direct 1:1 manipulation on card body without blocking SwipeToComplete)
  const pointerDownRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const pointerStartXRef = useRef(0);
  const pointerStartYRef = useRef(0);
  const pointerIntentLockedRef = useRef<'vertical' | 'ignored' | null>(null);
  const velocitySamplesRef = useRef<Array<{ y: number; t: number }>>([]);

  // Direct GPU-composited motion values for active card (0 React re-renders during drag)
  const dragY = useMotionValue(0);
  const activeCardY = useTransform(dragY, (v) => (prefersReducedMotion ? 0 : v * 0.42));
  const activeCardScale = useTransform(dragY, (v) =>
    prefersReducedMotion ? 1 : 1 - Math.min(Math.abs(v), 120) * 0.00022
  );
  const activeCardRotateX = useTransform(dragY, (v) =>
    prefersReducedMotion ? 0 : Math.max(-4.5, Math.min(4.5, -v * 0.045))
  );

  // Clamp currentIndex safely if list shrinks
  const safeIndex = useMemo(() => {
    if (items.length === 0) return 0;
    return Math.max(0, Math.min(currentIndex, items.length - 1));
  }, [currentIndex, items.length]);

  useEffect(() => {
    if (safeIndex !== currentIndex) {
      setCurrentIndex(safeIndex);
    }
  }, [safeIndex, currentIndex]);

  useEffect(() => {
    setCurrentIndex(0);
    dragY.set(0);
  }, [resetKey, dragY]);

  useEffect(() => {
    onIndexChange?.(safeIndex, items[safeIndex]);
  }, [safeIndex, items, onIndexChange]);

  const springToRestDrag = useCallback(() => {
    animate(dragY, 0, {
      type: 'spring',
      stiffness: 420,
      damping: 32,
      mass: 0.7,
    });
  }, [dragY]);

  const goToIndex = useCallback(
    (nextIndex: number, silent = false) => {
      if (items.length === 0) return;
      const clamped = Math.max(0, Math.min(nextIndex, items.length - 1));
      if (clamped !== safeIndex) {
        if (!silent) {
          feedback.playClick();
        }
        setCurrentIndex(clamped);
      }
      springToRestDrag();
    },
    [items.length, safeIndex, springToRestDrag]
  );

  // Non-passive native wheel listener so vertical stack scrolling doesn't bounce outer page
  // while cleanly bubbling once the user hits index 0 (up) or last index (down).
  useEffect(() => {
    const el = stageRef.current;
    if (!el || items.length <= 1) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;

      const dir: 1 | -1 = e.deltaY > 0 ? 1 : -1;
      const canAdvance =
        (dir === 1 && safeIndex < items.length - 1) || (dir === -1 && safeIndex > 0);

      if (!canAdvance) {
        wheelAccumRef.current = 0;
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const now = performance.now();
      if (now - lastWheelTsRef.current > WHEEL_DECAY_MS || lastWheelDirRef.current !== dir) {
        wheelAccumRef.current = 0;
      }
      lastWheelTsRef.current = now;
      lastWheelDirRef.current = dir;
      wheelAccumRef.current += e.deltaY;

      const sameDirCooldown =
        dir === lastStepDirRef.current && now - lastStepTsRef.current < WHEEL_COOLDOWN_MS;

      if (Math.abs(wheelAccumRef.current) >= WHEEL_STEP_THRESHOLD && !sameDirCooldown) {
        lastStepTsRef.current = now;
        lastStepDirRef.current = dir;
        wheelAccumRef.current = 0;
        goToIndex(safeIndex + dir);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [items.length, safeIndex, goToIndex]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (items.length <= 1 || e.button > 0) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        // Yield completely to child SwipeToComplete sliders, edit buttons, inputs, or interactive controls
        const interactive = target.closest(
          'button, a, input, textarea, select, [role="button"], [role="slider"], [role="tab"], [data-no-swipe="true"]'
        );
        if (interactive && interactive !== e.currentTarget && e.currentTarget.contains(interactive)) {
          pointerDownRef.current = false;
          return;
        }
      }

      pointerDownRef.current = true;
      pointerIdRef.current = e.pointerId;
      pointerStartXRef.current = e.clientX;
      pointerStartYRef.current = e.clientY;
      pointerIntentLockedRef.current = null;
      velocitySamplesRef.current = [{ y: e.clientY, t: performance.now() }];
    },
    [items.length]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId) return;

      const dx = e.clientX - pointerStartXRef.current;
      const dy = e.clientY - pointerStartYRef.current;

      if (!pointerIntentLockedRef.current) {
        if (Math.abs(dy) > 8 || Math.abs(dx) > 8) {
          if (Math.abs(dy) >= Math.abs(dx) * 1.15) {
            pointerIntentLockedRef.current = 'vertical';
            setIsDraggingVertical(true);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
          } else {
            pointerIntentLockedRef.current = 'ignored';
            pointerDownRef.current = false;
            return;
          }
        } else {
          return;
        }
      }

      if (pointerIntentLockedRef.current !== 'vertical') return;

      const now = performance.now();
      velocitySamplesRef.current.push({ y: e.clientY, t: now });
      if (velocitySamplesRef.current.length > 5) {
        velocitySamplesRef.current.shift();
      }

      // Apply subtle boundary resistance when pulling past first or last card
      const pullingPastStart = safeIndex === 0 && dy > 0;
      const pullingPastEnd = safeIndex === items.length - 1 && dy < 0;
      const clampedDy = pullingPastStart || pullingPastEnd ? dy * 0.28 : dy;

      dragY.set(clampedDy);
    },
    [dragY, items.length, safeIndex]
  );

  const finishPointerDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId) return;

      const wasVertical = pointerIntentLockedRef.current === 'vertical';
      pointerDownRef.current = false;
      pointerIdRef.current = null;
      pointerIntentLockedRef.current = null;
      setIsDraggingVertical(false);

      if (wasVertical) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {}

        const dy = dragY.get();
        let vy = 0;
        const samples = velocitySamplesRef.current;
        if (samples.length >= 2) {
          const first = samples[0];
          const last = samples[samples.length - 1];
          const dt = Math.max(1, last.t - first.t);
          vy = (last.y - first.y) / dt;
        }

        // Swipe UP (dy < 0 or vy < -threshold) moves forward to next card; swipe DOWN goes previous
        if (
          (dy < -DRAG_SWIPE_THRESHOLD || vy < -DRAG_VELOCITY_THRESHOLD) &&
          safeIndex < items.length - 1
        ) {
          goToIndex(safeIndex + 1);
          return;
        }
        if ((dy > DRAG_SWIPE_THRESHOLD || vy > DRAG_VELOCITY_THRESHOLD) && safeIndex > 0) {
          goToIndex(safeIndex - 1);
          return;
        }

        springToRestDrag();
      }
    },
    [dragY, goToIndex, items.length, safeIndex, springToRestDrag]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (items.length <= 1) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        goToIndex(safeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        goToIndex(safeIndex - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToIndex(items.length - 1);
      }
    },
    [goToIndex, items.length, safeIndex]
  );

  // Visible stacked window: 1 exiting card (-1) + visibleDepth cards (0..visibleDepth-1)
  const visibleSlice = useMemo(() => {
    const start = Math.max(0, safeIndex - 1);
    const end = Math.min(items.length, safeIndex + visibleDepth);
    return items.slice(start, end).map((item, idx) => {
      const actualIndex = start + idx;
      return {
        item,
        index: actualIndex,
        offsetIndex: actualIndex - safeIndex,
        key: getKey(item, actualIndex),
      };
    });
  }, [items, safeIndex, visibleDepth, getKey]);

  const hasStack = items.length > 1;
  const topStackRoom = hasStack ? Math.abs(frameOffset) * (visibleDepth - 1) + 4 : 0;
  const cardTransition = prefersReducedMotion ? REDUCED_SPRING : STACK_SPRING;

  // Sliding window of up to 7 pagination pills so active indicator stays visible for long lists
  const dotWindow = useMemo(() => {
    const maxDots = 7;
    if (items.length <= maxDots) {
      return { start: 0, slice: items };
    }
    const half = Math.floor(maxDots / 2);
    const start = Math.max(0, Math.min(safeIndex - half, items.length - maxDots));
    return { start, slice: items.slice(start, start + maxDots) };
  }, [items, safeIndex]);

  return (
    <div
      className={cn('relative flex flex-col flex-1 w-full select-none outline-none', className)}
      data-no-swipe={hasStack ? 'true' : undefined}
      onKeyDown={handleKeyDown}
      aria-label={ariaLabel}
    >
      {/* Deck Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 flex flex-col w-full"
        data-no-swipe={hasStack ? 'true' : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerDrag}
        onPointerCancel={finishPointerDrag}
        style={{
          perspective: `${perspective}px`,
          paddingTop: `${topStackRoom}px`,
          touchAction: hasStack ? 'pan-x' : 'auto',
          cursor: hasStack ? (isDraggingVertical ? 'grabbing' : 'grab') : undefined,
        }}
      >
        <div
          className="relative w-full flex-1 flex flex-col"
          style={{
            minHeight: `${minHeight}px`,
            transformStyle: 'preserve-3d',
          }}
        >
          {visibleSlice.map(({ item, index, offsetIndex, key }) => {
            const isActive = offsetIndex === 0;
            const isPassed = offsetIndex < 0;

            const targetY = isPassed ? 24 : offsetIndex * frameOffset;
            const targetScale = isPassed ? 1.02 : 1 - offsetIndex * scaleFactor;
            const targetOpacity = isPassed ? 0 : Math.max(0.45, 1 - offsetIndex * 0.14);
            const zIndex = isPassed ? items.length + 2 : items.length - offsetIndex;

            return (
              <motion.div
                key={key}
                initial={{
                  y: isPassed ? -12 : offsetIndex * frameOffset - 8,
                  scale: isPassed ? 1 : Math.max(0.84, 1 - offsetIndex * scaleFactor),
                  opacity: isPassed ? 0 : Math.max(0.3, 1 - offsetIndex * 0.2),
                }}
                animate={{
                  y: targetY,
                  scale: targetScale,
                  opacity: targetOpacity,
                }}
                transition={{
                  y: cardTransition,
                  scale: cardTransition,
                  opacity: { duration: prefersReducedMotion ? 0.01 : 0.2, ease: 'easeOut' },
                }}
                aria-hidden={!isActive}
                className={cn(
                  'inset-x-0 origin-top will-change-transform flex flex-col',
                  isActive ? 'relative flex-1' : 'absolute inset-0 pointer-events-none'
                )}
                style={{
                  zIndex,
                  minHeight: `${minHeight}px`,
                }}
              >
                <motion.div
                  className={cn('w-full flex-1 flex flex-col rounded-[24px]', cardClassName)}
                  style={
                    isActive
                      ? {
                          y: activeCardY,
                          scale: activeCardScale,
                          rotateX: activeCardRotateX,
                          transformStyle: 'preserve-3d',
                        }
                      : undefined
                  }
                >
                  <div className="relative w-full flex-1 flex flex-col rounded-[inherit]">
                    {renderCard(item, { index, isActive, offsetIndex })}

                    {/* Depth darkening scrim on behind cards instead of costly pixel blur filters */}
                    {offsetIndex > 0 && (
                      <div
                        className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200"
                        style={{
                          backgroundColor: '#000000',
                          opacity: Math.min(0.42, offsetIndex * 0.18),
                        }}
                      />
                    )}
                  </div>
                </motion.div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* SmoothUI Pagination Dots + Stepper Bar (shown when 2+ cards exist) */}
      {hasStack && (
        <div className="mt-3 flex items-center justify-between gap-3 px-1">
          {/* Interactive SmoothUI Pill Indicators */}
          <div
            role="tablist"
            aria-label="Task card navigation"
            className="flex items-center gap-1.5"
          >
            {dotWindow.slice.map((item, localIdx) => {
              const idx = dotWindow.start + localIdx;
              const selected = idx === safeIndex;
              return (
                <button
                  key={getKey(item, idx)}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={`Focus card ${idx + 1} of ${items.length}`}
                  onClick={() => goToIndex(idx)}
                  className="relative h-2 rounded-full cursor-pointer focus:outline-none"
                  style={{
                    width: selected ? 20 : 8,
                    backgroundColor: selected ? 'var(--accent-primary)' : 'var(--border-card)',
                    opacity: selected ? 1 : 0.7,
                    transition:
                      'width 240ms cubic-bezier(0.22, 1, 0.36, 1), background-color 200ms ease, opacity 200ms ease',
                  }}
                />
              );
            })}
          </div>

          {/* Index counter + smooth up/down stepper buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-mono font-semibold text-zinc-400 tabular-nums mr-1">
              {safeIndex + 1} / {items.length}
            </span>
            <button
              type="button"
              onClick={() => goToIndex(safeIndex - 1)}
              disabled={safeIndex === 0}
              aria-label="Previous focus card"
              className="w-7 h-7 rounded-full border flex items-center justify-center pressable cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => goToIndex(safeIndex + 1)}
              disabled={safeIndex === items.length - 1}
              aria-label="Next focus card"
              className="w-7 h-7 rounded-full border flex items-center justify-center pressable cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
