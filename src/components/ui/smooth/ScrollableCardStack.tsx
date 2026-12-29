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
import { SIGNATURE_TRANSITIONS } from '../../../utils/motion';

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
  /** Vertical offset for peeking deck edge behind active card (negative peeks upward) */
  frameOffset?: number;
  /** Scale decrement for peeking deck edge behind active card */
  scaleFactor?: number;
  /** Total visible layers (capped cleanly so cards never ghost or stack clutter) */
  visibleDepth?: number;
  /** Fixed pixel height of the stage so switching cards causes zero Flexbox reflow */
  minHeight?: number;
  /** Changing this key resets the stack index back to 0 cleanly */
  resetKey?: string | number;
  /** Optional external callback when the active index changes */
  onIndexChange?: (index: number, item: T | undefined) => void;
  /** Accessible label for the interactive card stack */
  ariaLabel?: string;
}

const REDUCED_TRANSITION = {
  duration: 0.01,
};

const DRAG_SWIPE_THRESHOLD = 36;
const DRAG_VELOCITY_THRESHOLD = 0.32; // px/ms
const WHEEL_STEP_THRESHOLD = 36;
const WHEEL_COOLDOWN_MS = 160;
const WHEEL_DECAY_MS = 120;

export function ScrollableCardStack<T>({
  items,
  getKey,
  renderCard,
  className,
  cardClassName,
  frameOffset = -8,
  scaleFactor = 0.035,
  visibleDepth = 3,
  minHeight = 254,
  resetKey,
  onIndexChange,
  ariaLabel = 'Interactive focus card stack',
}: ScrollableCardStackProps<T>) {
  const prefersReducedMotion = useReducedMotion();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [navDirection, setNavDirection] = useState<1 | -1>(1);
  const [isDraggingVertical, setIsDraggingVertical] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelAccumRef = useRef(0);
  const lastWheelTsRef = useRef(0);
  const lastStepTsRef = useRef(0);
  const lastWheelDirRef = useRef<1 | -1 | 0>(0);
  const lastStepDirRef = useRef<1 | -1 | 0>(0);

  // Pointer gesture state stored strictly in refs (zero re-renders while dragging)
  const pointerDownRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const pointerStartXRef = useRef(0);
  const pointerStartYRef = useRef(0);
  const pointerIntentLockedRef = useRef<'vertical' | 'ignored' | null>(null);
  const velocitySamplesRef = useRef<Array<{ y: number; t: number }>>([]);

  // Pure 2D GPU-composited motion values (no 3D perspective / blur passes)
  const dragY = useMotionValue(0);
  const activeCardY = useTransform(dragY, (v) => (prefersReducedMotion ? 0 : v * 0.42));
  const activeCardScale = useTransform(dragY, (v) =>
    prefersReducedMotion ? 1 : 1 - Math.min(Math.abs(v), 120) * 0.0002
  );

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
    setNavDirection(1);
    dragY.set(0);
  }, [resetKey, dragY]);

  useEffect(() => {
    onIndexChange?.(safeIndex, items[safeIndex]);
  }, [safeIndex, items, onIndexChange]);

  const cardTransition = prefersReducedMotion ? REDUCED_TRANSITION : SIGNATURE_TRANSITIONS.cardStack;

  const snapDragBack = useCallback(() => {
    animate(dragY, 0, cardTransition);
  }, [dragY, cardTransition]);

  const goToIndex = useCallback(
    (nextIndex: number, silent = false) => {
      if (items.length === 0) return;
      const clamped = Math.max(0, Math.min(nextIndex, items.length - 1));
      if (clamped !== safeIndex) {
        setNavDirection(clamped > safeIndex ? 1 : -1);
        if (!silent) {
          feedback.playClick();
        }
        setCurrentIndex(clamped);
        dragY.set(0);
      } else {
        snapDragBack();
      }
    },
    [items.length, safeIndex, dragY, snapDragBack]
  );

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

      const pullingPastStart = safeIndex === 0 && dy > 0;
      const pullingPastEnd = safeIndex === items.length - 1 && dy < 0;
      const clampedDy = pullingPastStart || pullingPastEnd ? dy * 0.24 : dy;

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

        snapDragBack();
      }
    },
    [dragY, goToIndex, items.length, safeIndex, snapDragBack]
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

  const activeItem = items[safeIndex];
  const activeKey = activeItem !== undefined ? getKey(activeItem, safeIndex) : 'empty';
  const hasStack = items.length > 1;
  const maxBackLayers = Math.max(0, Math.min(Math.max(1, visibleDepth) - 1, items.length - 1 - safeIndex));
  const hasUpcomingPeek = maxBackLayers > 0;
  const reservedBackLayers = Math.max(0, Math.min(Math.max(1, visibleDepth) - 1, items.length - 1));
  const topStackRoom = hasStack ? Math.abs(frameOffset) * reservedBackLayers + 4 : 0;
  const backLayerDepths = useMemo(
    () => Array.from({ length: maxBackLayers }, (_, i) => maxBackLayers - i),
    [maxBackLayers]
  );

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
      {/* Single Active Card + Inert Solid Backplate (Zero Ghosting, Zero Multi-Slider DOM Thrash) */}
      <div
        ref={stageRef}
        className="relative flex-1 w-full"
        data-no-swipe={hasStack ? 'true' : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerDrag}
        onPointerCancel={finishPointerDrag}
        style={{
          paddingTop: `${topStackRoom}px`,
          touchAction: hasStack ? 'pan-x' : 'auto',
          cursor: hasStack ? (isDraggingVertical ? 'grabbing' : 'grab') : undefined,
        }}
      >
        <div
          className="relative w-full grid"
          style={{
            minHeight: `${minHeight}px`,
          }}
        >
          {/* Crisp iOS-style layered solid deck rims peeking behind active card (up to 3 total visible cards, zero ghosting) */}
          {hasUpcomingPeek &&
            backLayerDepths.map((depth) => {
              const offsetY = frameOffset * depth;
              const scaleVal = Math.max(0.84, 1 - scaleFactor * depth);
              const isDeepest = depth >= 2;
              return (
                <div
                  key={`deck-layer-${depth}`}
                  aria-hidden="true"
                  className="col-start-1 row-start-1 rounded-[24px] border pointer-events-none origin-top transition-transform duration-200 ease-out"
                  style={{
                    backgroundColor: isDeepest
                      ? 'color-mix(in srgb, var(--bg-subtle) 82%, black 18%)'
                      : 'var(--bg-subtle)',
                    borderColor: isDeepest
                      ? 'var(--border-subtle)'
                      : 'color-mix(in srgb, var(--border-card) 85%, transparent)',
                    boxShadow: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.08)',
                    opacity: isDeepest ? 0.65 : 0.9,
                    transform: `translate3d(0, ${offsetY}px, 0) scale(${scaleVal})`,
                    zIndex: Math.max(0, 2 - depth),
                  }}
                />
              );
            })}

          {/* Active Card with Pure GPU Directional Slide */}
          {activeItem !== undefined && (
            <motion.div
              key={activeKey}
              initial={
                prefersReducedMotion
                  ? false
                  : {
                      y: navDirection * 14,
                      opacity: 0.72,
                      scale: 0.985,
                    }
              }
              animate={{
                y: 0,
                opacity: 1,
                scale: 1,
              }}
              transition={cardTransition}
              className="col-start-1 row-start-1 origin-top flex flex-col min-w-0"
              style={{ zIndex: 2 }}
            >
              <motion.div
                className={cn('w-full h-full flex flex-col rounded-[24px] min-w-0', cardClassName)}
                style={{
                  y: activeCardY,
                  scale: activeCardScale,
                }}
              >
                <div className="relative w-full h-full flex flex-col rounded-[inherit] min-w-0">
                  {renderCard(activeItem, { index: safeIndex, isActive: true, offsetIndex: 0 })}
                </div>
              </motion.div>
            </motion.div>
          )}
        </div>
      </div>

      {/* Pagination Dots + Stepper Bar */}
      {hasStack && (
        <div className="mt-3 flex items-center justify-between gap-3 px-1">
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
                  className="relative h-2 w-4 rounded-full cursor-pointer focus:outline-none overflow-hidden"
                  style={{
                    transform: selected ? 'scaleX(1.25)' : 'scaleX(0.5)',
                    backgroundColor: selected ? 'var(--accent-primary)' : 'var(--border-card)',
                    opacity: selected ? 1 : 0.7,
                    transition:
                      'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), background-color 140ms ease, opacity 140ms ease',
                  }}
                />
              );
            })}
          </div>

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
