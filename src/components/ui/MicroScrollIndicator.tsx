import React, { useEffect, useState } from 'react';
import {
  computeScrollIndicatorMetrics,
  type ScrollIndicatorMetrics,
} from '../../utils/scrollIndicator';

export { computeScrollIndicatorMetrics, type ScrollIndicatorMetrics };

interface MicroScrollIndicatorProps {
  scrollRef: React.RefObject<HTMLElement | null>;
  depsKey?: string | number;
  lightSurface?: boolean;
  className?: string;
}

/**
 * Always-visible 2.5px vertical scroll progress indicator for touch/mobile WebViews
 * where OS overlay scrollbars auto-hide, letting users see remaining scroll depth at a glance.
 */
export const MicroScrollIndicator: React.FC<MicroScrollIndicatorProps> = ({
  scrollRef,
  depsKey,
  lightSurface = false,
  className = '',
}) => {
  const [metrics, setMetrics] = useState<ScrollIndicatorMetrics>({
    canScroll: false,
    thumbHeightPct: 100,
    thumbTopPct: 0,
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let rafId: number | null = null;
    const measure = () => {
      if (!scrollRef.current) return;
      const next = computeScrollIndicatorMetrics({
        clientHeight: scrollRef.current.clientHeight,
        scrollHeight: scrollRef.current.scrollHeight,
        scrollTop: scrollRef.current.scrollTop,
      });
      setMetrics((prev) =>
        prev.canScroll === next.canScroll &&
        Math.abs(prev.thumbHeightPct - next.thumbHeightPct) < 0.25 &&
        Math.abs(prev.thumbTopPct - next.thumbTopPct) < 0.25
          ? prev
          : next
      );
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    measure();
    el.addEventListener('scroll', scheduleMeasure, { passive: true });
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(scheduleMeasure);
      resizeObs.observe(el);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', scheduleMeasure);
      resizeObs?.disconnect();
    };
  }, [scrollRef, depsKey]);

  if (!metrics.canScroll) return null;

  return (
    <div
      className={`pointer-events-none select-none absolute top-2 bottom-3 right-1 w-[2.5px] rounded-full z-20 overflow-hidden md:hidden ${className}`}
      style={{
        backgroundColor: lightSurface ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)',
      }}
      aria-hidden="true"
    >
      <div
        className="w-full h-full rounded-full origin-top"
        style={{
          transform: `translate3d(0, ${metrics.thumbTopPct}%, 0) scaleY(${Math.max(0.04, metrics.thumbHeightPct / 100)})`,
          backgroundColor: 'color-mix(in srgb, var(--accent-primary) 78%, white 22%)',
        }}
      />
    </div>
  );
};
