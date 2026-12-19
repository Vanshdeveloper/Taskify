// Unified fluid motion tokens for consistent 60-120fps physics

/**
 * Standard Fluid Design System Spring Tokens
 * - modal: Critically damped (zeta = 1.0, duration = 0.35s) for zero overshoot dialog presentation.
 * - sheet: Critically damped (zeta = 1.0, duration = 0.35s) for slide-over side drawers and bottom sheets.
 * - snappy: Snappy response (duration = 0.30s, damping = 28, stiffness = 380) for slider rebounds and flicks.
 */
export const FLUID_SPRINGS = {
  modal: {
    type: 'spring' as const,
    damping: 38,
    stiffness: 410,
    bounce: 0,
    duration: 0.28,
  },
  sheet: {
    type: 'spring' as const,
    damping: 36,
    stiffness: 390,
    bounce: 0,
    duration: 0.28,
  },
  snappy: {
    type: 'spring' as const,
    damping: 30,
    stiffness: 430,
    bounce: 0,
    duration: 0.24,
  },
} as const;

export const APPLE_SPRINGS = FLUID_SPRINGS;

export const SPRING_LIQUID = {
  type: 'spring' as const,
  damping: 31,
  stiffness: 350,
  mass: 0.65,
};

export const SPRING_TACTILE = {
  type: 'spring' as const,
  damping: 22,
  stiffness: 400,
};

export const SPRING_PILL = {
  type: 'spring' as const,
  damping: 26,
  stiffness: 420,
};

// Aliases for backwards compatibility across existing components
export const SPRING_MODAL = APPLE_SPRINGS.modal;
export const SPRING_SHEET = APPLE_SPRINGS.sheet;
export const SPRING_SNAPPY = APPLE_SPRINGS.snappy;

// Viscous fluid damping (newly greased / oiled glass glide)
export const SPRING_VISCOUS_FLUID = {
  type: 'spring' as const,
  damping: 32,
  stiffness: 220,
  mass: 0.85,
};

// Fast reactive spring calibrated to sync with LiquidTabViewport glides
export const SPRING_DOCK_LIQUID = {
  type: 'spring' as const,
  damping: 30,
  stiffness: 400,
  mass: 0.62,
};

/**
 * Unified Taskify Signature Transitions (Strictly GPU Transform/Opacity Only)
 * Engineered for low-end mobile WebViews: brisk response, zero layout thrash, zero 3D perspective overhead.
 */
export const SIGNATURE_TRANSITIONS = {
  cardStack: {
    type: 'tween' as const,
    duration: 0.2,
    ease: [0.22, 1, 0.36, 1] as const,
  },
  sheet: {
    type: 'tween' as const,
    duration: 0.2,
    ease: [0.22, 1, 0.36, 1] as const,
  },
  overlay: {
    type: 'tween' as const,
    duration: 0.16,
    ease: [0.22, 1, 0.36, 1] as const,
  },
  micro: {
    type: 'tween' as const,
    duration: 0.18,
    ease: [0.22, 1, 0.36, 1] as const,
  },
} as const;

/**
 * Fluid exponential momentum projection.
 * Projects resting endpoint from gesture release velocity without snapping abruptly.
 * @param velocity Initial gesture velocity in px/s
 * @param decelerationRate Rate of decay (0.992 for viscous oil feel, 0.998 for normal scroll)
 */
export function projectMomentum(velocity: number, decelerationRate = 0.992): number {
  return (velocity / 1000) * decelerationRate / (1 - decelerationRate);
}
