/**
 * Formats a Date instance into local YYYY-MM-DD (never converting via UTC toISOString).
 */
export function formatLocalDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalTodayString(): string {
  return formatLocalDate(new Date());
}

/**
 * Adds a signed number of calendar days to a local YYYY-MM-DD string.
 */
export function addDaysToLocalDate(dateStr: string, offsetDays: number): string {
  const cleanStr = dateStr?.includes('T') ? dateStr.split('T')[0] : dateStr;
  const d = new Date(`${cleanStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + offsetDays);
    return formatLocalDate(fallback);
  }
  d.setDate(d.getDate() + offsetDays);
  return formatLocalDate(d);
}
