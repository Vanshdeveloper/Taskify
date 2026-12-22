import React, { useEffect, useMemo, useRef } from 'react';
import { useMotionValue, useReducedMotion, useSpring } from 'framer-motion';

export interface NumberTickerProps {
  value: number;
  direction?: 'up' | 'down';
  delay?: number;
  className?: string;
  decimalPlaces?: number;
  prefix?: string;
  suffix?: string;
}

export const NumberTicker: React.FC<NumberTickerProps> = ({
  value,
  delay = 0,
  className = '',
  decimalPlaces = 0,
  prefix = '',
  suffix = '',
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const formatter = useMemo(
    () =>
      new Intl.NumberFormat('en-US', {
        minimumFractionDigits: decimalPlaces,
        maximumFractionDigits: decimalPlaces,
      }),
    [decimalPlaces]
  );

  // Start at value so first paint never flashes or jumps backwards to 0
  const motionVal = useMotionValue(value);
  const springVal = useSpring(motionVal, {
    damping: 30,
    stiffness: 200,
  });

  useEffect(() => {
    if (prefersReducedMotion) {
      motionVal.jump(value);
      if (ref.current) {
        ref.current.textContent = `${prefix}${formatter.format(value)}${suffix}`;
      }
      return;
    }
    if (delay <= 0) {
      motionVal.set(value);
      return;
    }
    const timer = setTimeout(() => {
      motionVal.set(value);
    }, delay * 1000);
    return () => clearTimeout(timer);
  }, [motionVal, value, delay, prefersReducedMotion, formatter, prefix, suffix]);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const unsubscribe = springVal.on('change', (latest) => {
      if (ref.current) {
        ref.current.textContent = `${prefix}${formatter.format(Number(latest.toFixed(decimalPlaces)))}${suffix}`;
      }
    });
    return () => unsubscribe();
  }, [springVal, decimalPlaces, formatter, prefix, suffix, prefersReducedMotion]);

  return (
    <span
      ref={ref}
      className={`inline-block tabular-nums tracking-tight select-none ${className}`}
    >
      {prefix}
      {formatter.format(value)}
      {suffix}
    </span>
  );
};
