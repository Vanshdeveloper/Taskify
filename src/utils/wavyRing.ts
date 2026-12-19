export interface WavyRingOptions {
  cx: number;
  cy: number;
  radius: number;
  progress: number; // 0..1
  amplitude?: number;
  waveCount?: number;
  samples?: number;
}

/**
 * Generates an SVG path for a circular progress indicator whose completed arc
 * follows a smooth sinusoidal wave around the base circle (starting at 12 o'clock).
 */
export function buildCircularWavyProgressPath({
  cx,
  cy,
  radius,
  progress,
  amplitude = 3.6,
  waveCount = 14,
  samples = 140,
}: WavyRingOptions): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  if (clamped <= 0.001 || radius <= 0) {
    return '';
  }

  const isFull = clamped >= 0.999;
  const effectiveProgress = isFull ? 1 : clamped;
  const sweep = effectiveProgress * Math.PI * 2;
  const count = Math.max(12, Math.round(samples * effectiveProgress));
  const waves = Math.max(1, Math.round(waveCount));
  const startAngle = -Math.PI / 2;

  const parts: string[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const theta = t * sweep;
    const angle = startAngle + theta;
    const r = radius + amplitude * Math.sin(waves * theta);
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }

  if (isFull) {
    parts.push('Z');
  }
  return parts.join(' ');
}

export function shouldStartAutoDimTimer(status: string, isAutoDimEnabled: boolean): boolean {
  return status === 'running' && isAutoDimEnabled;
}
