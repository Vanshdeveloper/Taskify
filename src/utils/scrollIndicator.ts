export interface ScrollIndicatorMetrics {
  canScroll: boolean;
  thumbHeightPct: number;
  thumbTopPct: number;
}

export function computeScrollIndicatorMetrics(params: {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
}): ScrollIndicatorMetrics {
  const { clientHeight, scrollHeight, scrollTop } = params;
  if (clientHeight <= 0 || scrollHeight <= clientHeight + 4) {
    return { canScroll: false, thumbHeightPct: 100, thumbTopPct: 0 };
  }

  const ratio = clientHeight / scrollHeight;
  const thumbHeightPct = Math.max(14, Math.min(88, ratio * 100));
  const maxTopPct = 100 - thumbHeightPct;
  const maxScroll = Math.max(1, scrollHeight - clientHeight);
  const progress = Math.max(0, Math.min(1, scrollTop / maxScroll));

  return {
    canScroll: true,
    thumbHeightPct,
    thumbTopPct: progress * maxTopPct,
  };
}
