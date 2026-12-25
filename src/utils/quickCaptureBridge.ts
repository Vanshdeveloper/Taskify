export interface QuickCapturePrefill {
  title?: string;
  description?: string;
  mimeType?: string;
  timestamp: number;
}

const PREFILL_KEY = 'taskify_qc_prefill';
let memoryPrefill: QuickCapturePrefill | null = null;

export function setQuickCapturePrefill(prefill: Omit<QuickCapturePrefill, 'timestamp'>): void {
  const payload: QuickCapturePrefill = { ...prefill, timestamp: Date.now() };
  memoryPrefill = payload;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PREFILL_KEY, JSON.stringify(payload));
    }
  } catch {}
}

export function consumeQuickCapturePrefill(): QuickCapturePrefill | null {
  if (memoryPrefill) {
    const out = memoryPrefill;
    memoryPrefill = null;
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(PREFILL_KEY);
    } catch {}
    return out;
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(PREFILL_KEY);
      if (raw) {
        sessionStorage.removeItem(PREFILL_KEY);
        return JSON.parse(raw) as QuickCapturePrefill;
      }
    }
  } catch {}
  return null;
}
