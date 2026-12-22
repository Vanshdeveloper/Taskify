export interface WavyRingOptions {
  cx: number;
  cy: number;
  radius: number;
  progress: number; // 0..1
  amplitude?: number;
  waveCount?: number;
  samples?: number;
  phase?: number;
}

/**
 * Generates an SVG path for a circular progress indicator whose completed arc
 * follows a smooth sinusoidal wave around the base circle (starting at 12 o'clock).
 * Tapers wave amplitude to 0 at arc endpoints so rounded caps meet the gap cleanly.
 */
export function buildCircularWavyProgressPath({
  cx,
  cy,
  radius,
  progress,
  amplitude = 3.6,
  waveCount = 14,
  samples = 160,
  phase = 0,
}: WavyRingOptions): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  if (clamped <= 0.001 || radius <= 0) {
    return '';
  }

  const isFull = clamped >= 0.999;
  const effectiveProgress = isFull ? 1 : clamped;
  const sweep = effectiveProgress * Math.PI * 2;
  const count = Math.max(20, Math.round(samples * effectiveProgress));
  const waves = Math.max(1, Math.round(waveCount));
  const startAngle = -Math.PI / 2;

  const parts: string[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const theta = t * sweep;
    const angle = startAngle + theta;
    // Softly taper ends on partial arcs so the cap stays centered on the track radius
    const taper = isFull ? 1 : Math.min(1, Math.min(t, 1 - t) / 0.08);
    const smoothTaper = taper * taper * (3 - 2 * taper);
    const r = radius + amplitude * smoothTaper * Math.sin(waves * theta - phase);
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }

  if (isFull) {
    parts.push('Z');
  }
  return parts.join(' ');
}

export interface RemainingTrackOptions {
  cx: number;
  cy: number;
  radius: number;
  progress: number; // 0..1
  gapRad?: number;
}

/**
 * Generates an SVG arc for ONLY the remaining uncompleted portion of the ring
 * so the active wavy arc never overlaps or crosses over a linear track underneath.
 */
export function buildCircularRemainingTrackPath({
  cx,
  cy,
  radius,
  progress,
  gapRad = 0.075,
}: RemainingTrackOptions): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  if (radius <= 0 || clamped >= 0.999) {
    return '';
  }

  if (clamped <= 0.001) {
    // Full circle composed of two semicircular arcs (valid single SVG path)
    const topY = cy - radius;
    const bottomY = cy + radius;
    return `M ${cx.toFixed(2)} ${topY.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${cx.toFixed(2)} ${bottomY.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${cx.toFixed(2)} ${topY.toFixed(2)} Z`;
  }

  const fullCircle = Math.PI * 2;
  const activeEnd = -Math.PI / 2 + clamped * fullCircle;
  const startAngle = activeEnd + gapRad;
  const endAngle = -Math.PI / 2 + fullCircle - gapRad;
  const remainingSweep = endAngle - startAngle;

  if (remainingSweep <= 0.02) {
    return '';
  }

  const sx = cx + radius * Math.cos(startAngle);
  const sy = cy + radius * Math.sin(startAngle);
  const ex = cx + radius * Math.cos(endAngle);
  const ey = cy + radius * Math.sin(endAngle);
  const largeArc = remainingSweep > Math.PI ? 1 : 0;

  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

export function shouldStartAutoDimTimer(status: string, isAutoDimEnabled: boolean): boolean {
  return status === 'running' && isAutoDimEnabled;
}
