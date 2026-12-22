import React, { Suspense, useRef, useEffect, useState, useMemo } from 'react';
import { useAppNavigation } from '../../context/AppContext';
import { TodayView } from '../today/TodayView';
import { TasksView } from '../tasks/TasksView';
import { feedback } from '../../utils/feedback';
import { projectMomentum } from '../../utils/motion';
import { detectGlassyHardwareTier } from '../glassyui/GlassSurface';
import type { ActiveTab } from '../../types';

const HabitsView = React.lazy(() =>
  import('../habits/HabitsView').then((m) => ({ default: m.HabitsView }))
);
const FinanceView = React.lazy(() =>
  import('../finance/FinanceView').then((m) => ({ default: m.FinanceView }))
);
const ScratchpadView = React.lazy(() =>
  import('../scratchpad/ScratchpadView').then((m) => ({ default: m.ScratchpadView }))
);

export const MAIN_SLIDE_TABS: ActiveTab[] = ['today', 'tasks', 'habits', 'finance', 'scratchpad'];

interface LiquidTabViewportProps {
  openSearchModal: () => void;
}

const MemoTodayView = React.memo(TodayView);
const MemoTasksView = React.memo(TasksView);

export const LiquidTabViewport: React.FC<LiquidTabViewportProps> = ({ openSearchModal }) => {
  const { activeTab, setActiveTab } = useAppNavigation();
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const currentSlideTab = MAIN_SLIDE_TABS.includes(activeTab) ? activeTab : 'today';
  const activeSlideIndex = MAIN_SLIDE_TABS.indexOf(currentSlideTab);

  const isPerformanceTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);

  // Quietly warm lazy tab chunks after cold boot settles so switching tabs never stutters on first visit
  useEffect(() => {
    const timer = setTimeout(() => {
      import('../habits/HabitsView').catch(() => {});
      import('../finance/FinanceView').catch(() => {});
      import('../scratchpad/ScratchpadView').catch(() => {});
    }, 950);
    return () => clearTimeout(timer);
  }, []);

  // On performance-tier low-end phones keep only current tab mounted at rest so offscreen trees never waste RAM/VRAM;
  // during an active horizontal drag, mount the neighbor in the drag direction so users never swipe into a blank column.
  const [mountedTabs, setMountedTabs] = useState<Set<ActiveTab>>(
    () => new Set<ActiveTab>([currentSlideTab])
  );
  const [dragNeighbor, setDragNeighbor] = useState<ActiveTab | null>(null);

  useEffect(() => {
    setMountedTabs((prev) => {
      if (isPerformanceTier) {
        if (prev.size === 1 && prev.has(currentSlideTab)) return prev;
        return new Set<ActiveTab>([currentSlideTab]);
      }
      let changed = false;
      const next = new Set(prev);
      MAIN_SLIDE_TABS.forEach((t, i) => {
        if (Math.abs(i - activeSlideIndex) <= 1 && !next.has(t)) {
          next.add(t);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [activeSlideIndex, currentSlideTab, isPerformanceTier]);

  // Gesture state stored in refs to prevent ANY React re-rendering during drag
  const isPointerDown = useRef(false);
  const isDragging = useRef(false);
  const isIntentDecided = useRef(false);
  const isSwipeTransitioning = useRef(false);
  const pointerId = useRef<number | null>(null);
  const startX = useRef(0);
  const startY = useRef(0);
  const currentOffset = useRef(0);
  const containerWidth = useRef(typeof window !== 'undefined' ? window.innerWidth || 1 : 1);
  const velocityHistory = useRef<{ x: number; t: number }[]>([]);

  // Update track position when activeSlideIndex changes externally (e.g. dock click)
  const prevSlideIndexRef = useRef(activeSlideIndex);
  useEffect(() => {
    const prevIndex = prevSlideIndexRef.current;
    prevSlideIndexRef.current = activeSlideIndex;

    // If the transition was already triggered directly by swipe momentum, do not interrupt
    if (isSwipeTransitioning.current) {
      isSwipeTransitioning.current = false;
      return;
    }

    if (trackRef.current && !isDragging.current) {
      const distance = Math.abs(activeSlideIndex - prevIndex);
      if (isPerformanceTier || distance > 1) {
        // Snap track without sweeping over blank unmounted columns on performance tier or multi-tab jumps
        trackRef.current.style.transition = 'none';
        trackRef.current.style.transform = `translate3d(-${activeSlideIndex * 100}%, 0, 0)`;
        return;
      }
      trackRef.current.style.willChange = 'transform';
      trackRef.current.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
      trackRef.current.style.transform = `translate3d(-${activeSlideIndex * 100}%, 0, 0)`;
    }
  }, [activeSlideIndex, isPerformanceTier]);

  const handlePointerDown = (e: React.PointerEvent) => {
    // Only primary button (mouse left-click or touch)
    if (e.button !== 0) return;

    // Do not capture drag if user is interacting with text inputs, range sliders, or designated non-swipe components
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, [type="range"], [data-no-swipe], .no-tab-swipe')) {
      return;
    }

    // On desktop mouse, exclude cursor-pointer interactive elements to maintain precision clicking
    if (
      e.pointerType === 'mouse' &&
      target.closest('button, a, [role="button"], [role="tab"], .pressable, .cursor-pointer, .segmented-track, [data-chip]')
    ) {
      return;
    }

    isPointerDown.current = true;
    isDragging.current = false;
    isIntentDecided.current = false;
    pointerId.current = e.pointerId;
    startX.current = e.clientX;
    startY.current = e.clientY;
    currentOffset.current = 0;
    containerWidth.current = containerRef.current?.offsetWidth || window.innerWidth || 1;
    velocityHistory.current = [{ x: e.clientX, t: performance.now() }];
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isPointerDown.current) return;

    const dx = e.clientX - startX.current;
    const dy = e.clientY - startY.current;

    // Disambiguate gesture intent: horizontal swipe vs vertical page scroll
    if (!isIntentDecided.current) {
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
        isIntentDecided.current = true;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          // Horizontal swipe confirmed! Capture pointer and track 1:1
          isDragging.current = true;
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch {}
          if (trackRef.current) {
            trackRef.current.style.willChange = 'transform';
          }
        } else {
          // Vertical scroll confirmed! Cancel horizontal tracking immediately
          // Native compositor scrolling handles vertical page scroll with 0 JS latency
          isPointerDown.current = false;
          return;
        }
      }
    }

    if (isDragging.current && trackRef.current) {
      // Record position history for velocity handoff
      const now = performance.now();
      velocityHistory.current.push({ x: e.clientX, t: now });
      if (velocityHistory.current.length > 5) velocityHistory.current.shift();

      // 1:1 Direct Manipulation with fluid boundary rubber-banding
      if (isPerformanceTier) {
        const neighborIdx = dx < 0 ? activeSlideIndex + 1 : dx > 0 ? activeSlideIndex - 1 : -1;
        const neighborTab = neighborIdx >= 0 && neighborIdx < MAIN_SLIDE_TABS.length ? MAIN_SLIDE_TABS[neighborIdx] : null;
        if (neighborTab && neighborTab !== dragNeighbor) {
          setDragNeighbor(neighborTab);
        }
      }
      const isAtLeftBoundary = activeSlideIndex === 0 && dx > 0;
      const isAtRightBoundary = activeSlideIndex === MAIN_SLIDE_TABS.length - 1 && dx < 0;
      const offset = isAtLeftBoundary || isAtRightBoundary ? dx * 0.28 : dx;
      currentOffset.current = offset;

      // Pure flat 2D GPU compositor transform update: zero React re-render, zero raster overhead
      trackRef.current.style.transition = 'none';
      trackRef.current.style.transform = `translate3d(calc(-${activeSlideIndex * 100}% + ${offset}px), 0, 0)`;
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isPointerDown.current) return;

    if (isDragging.current && trackRef.current) {
      // Suppress any accidental click on the source element when an intentional drag occurred
      const preventClick = (clickEvent: MouseEvent) => {
        clickEvent.stopPropagation();
        clickEvent.preventDefault();
        window.removeEventListener('click', preventClick, { capture: true });
      };
      window.addEventListener('click', preventClick, { capture: true, once: true });
      // Ensure the capture listener never lingers to eat the user's next intentional button click
      setTimeout(() => {
        window.removeEventListener('click', preventClick, { capture: true });
      }, 60);

      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}

      const offset = currentOffset.current;
      const width = containerWidth.current;

      // Calculate release velocity in px/s from recent history
      let velocity = 0;
      const history = velocityHistory.current;
      if (history.length >= 2) {
        const last = history[history.length - 1];
        const first = history[0];
        const dt = Math.max(1, last.t - first.t);
        velocity = ((last.x - first.x) / dt) * 1000;
      }

      // Fluid exponential momentum projection
      const projectedOffset = offset + projectMomentum(velocity, 0.992);

      // Determine target tab: quick flick (>160px/s) or dragged >16% of viewport
      let targetIndex = activeSlideIndex;
      if (
        (velocity < -160 || projectedOffset < -width * 0.16 || offset < -width * 0.20) &&
        activeSlideIndex < MAIN_SLIDE_TABS.length - 1
      ) {
        targetIndex = activeSlideIndex + 1;
      } else if (
        (velocity > 160 || projectedOffset > width * 0.16 || offset > width * 0.20) &&
        activeSlideIndex > 0
      ) {
        targetIndex = activeSlideIndex - 1;
      }

      // Mark that a swipe transition is running so useEffect won't reset/restart it
      isSwipeTransitioning.current = true;

      // Brisk GPU settle duration scaled by release speed
      const duration = Math.max(0.18, Math.min(0.26, 0.24 - Math.abs(velocity) / 6000));
      const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';

      // Settle flat 2D track cleanly into resting position
      trackRef.current.style.transition = `transform ${duration.toFixed(2)}s ${easing}`;
      trackRef.current.style.transform = `translate3d(-${targetIndex * 100}%, 0, 0)`;

      if (targetIndex !== activeSlideIndex) {
        feedback.playClick();
        // Synchronize bottom nav bar tab simultaneously on the exact same frame as the slide
        React.startTransition(() => {
          setActiveTab(MAIN_SLIDE_TABS[targetIndex]);
        });
      }
    }

    isPointerDown.current = false;
    isDragging.current = false;
    isIntentDecided.current = false;
    currentOffset.current = 0;
    pointerId.current = null;
    velocityHistory.current = [];
  };

  const handleTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target === trackRef.current) {
      isSwipeTransitioning.current = false;
      if (trackRef.current) {
        trackRef.current.style.willChange = 'auto';
      }
      if (dragNeighbor) setDragNeighbor(null);
    }
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="w-full h-full overflow-hidden relative z-10 select-none"
      style={{
        touchAction: 'pan-y',
        overscrollBehaviorX: 'none',
      }}
    >
      <div
        ref={trackRef}
        onTransitionEnd={handleTransitionEnd}
        className="flex w-full h-full"
        style={{
          transform: `translate3d(-${activeSlideIndex * 100}%, 0, 0)`,
        }}
      >
        {MAIN_SLIDE_TABS.map((tab, idx) => {
          const isCurrent = idx === activeSlideIndex;
          const isAdjacent = Math.abs(idx - activeSlideIndex) <= 1;
          const isDragVisible = isPerformanceTier && dragNeighbor === tab;
          const shouldRender = isPerformanceTier
            ? isCurrent || isDragVisible
            : mountedTabs.has(tab) && (isAdjacent || isCurrent);

          return (
            <div
              key={tab}
              className="w-full h-full shrink-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 no-scrollbar"
              style={{
                touchAction: 'pan-y',
                overscrollBehaviorY: 'contain',
                WebkitOverflowScrolling: 'touch',
                contain: 'layout paint',
                pointerEvents: isCurrent ? 'auto' : 'none',
                visibility: isPerformanceTier
                  ? isCurrent || isDragVisible
                    ? 'visible'
                    : 'hidden'
                  : isAdjacent
                    ? 'visible'
                    : 'hidden',
              }}
            >
              <div
                data-tab-content={tab}
                className={`w-full h-full ${isPerformanceTier && isCurrent && !dragNeighbor ? 'tab-content-enter' : ''}`}
              >
                {shouldRender && (
                  <Suspense fallback={null}>
                    {tab === 'today' && <MemoTodayView onOpenSearch={openSearchModal} />}
                    {tab === 'tasks' && <MemoTasksView />}
                    {tab === 'habits' && <HabitsView />}
                    {tab === 'finance' && <FinanceView />}
                    {tab === 'scratchpad' && <ScratchpadView />}
                  </Suspense>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
