import React from 'react';
import { Capacitor } from '@capacitor/core';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type GlassTier = 'performance' | 'rich';
export type GlassVariant = 'surface' | 'panel' | 'card' | 'pill' | 'dock';
export type GlassStrength = 'subtle' | 'standard' | 'prominent';

export function detectGlassyHardwareTier(): GlassTier {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'performance';
  }
  const prefersReducedTransparency =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(prefers-reduced-transparency: reduce)').matches ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  if (prefersReducedTransparency) return 'performance';

  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
  const mem = typeof (navigator as any).deviceMemory === 'number' ? (navigator as any).deviceMemory : 8;

  if (Capacitor.isNativePlatform() || cores <= 4 || mem <= 4) {
    return 'performance';
  }
  return 'rich';
}

let hasBoundTierListeners = false;

export function initGlassyThemeAttributes(): GlassTier {
  const tier = detectGlassyHardwareTier();
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-lg-theme', 'dark');
    root.setAttribute('data-lg-tier', tier);
  }
  if (!hasBoundTierListeners && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    hasBoundTierListeners = true;
    const syncTier = () => {
      document.documentElement.setAttribute('data-lg-tier', detectGlassyHardwareTier());
    };
    window.matchMedia('(prefers-reduced-transparency: reduce)').addEventListener?.('change', syncTier);
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', syncTier);
  }
  return tier;
}

export interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant;
  strength?: GlassStrength;
  interactive?: boolean;
  asChild?: boolean;
}

const VARIANT_CLASSES: Record<GlassVariant, string> = {
  // Anchored floating chrome uses optical frosted glass scaled via --lg-blur
  dock: 'glass-expo rounded-full border',
  panel: 'glass-expo rounded-[24px] border',
  pill: 'glass-expo-pill rounded-full border',
  // Scrollable content surfaces skip framebuffer backdrop-filter and keep GPU-zero-cost specular rims
  card: 'glassy-ios-card rounded-[24px] border',
  surface: 'glassy-ios-surface rounded-2xl border',
};

const STRENGTH_RING_CLASSES: Record<GlassStrength, string> = {
  subtle: 'border-white/10',
  standard: 'border-white/15',
  prominent: 'border-white/22',
};

export const GlassSurface = React.forwardRef<HTMLDivElement, GlassSurfaceProps>(
  (
    {
      variant = 'surface',
      strength = 'standard',
      interactive = false,
      className,
      children,
      ...rest
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={cn(
          VARIANT_CLASSES[variant],
          STRENGTH_RING_CLASSES[strength],
          interactive && 'glassy-pressable cursor-pointer touch-manipulation',
          className
        )}
        {...rest}
      >
        {children}
      </div>
    );
  }
);

GlassSurface.displayName = 'GlassSurface';
