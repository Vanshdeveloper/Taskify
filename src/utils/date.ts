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

/**
 * Computes the active streak count of completed days while allowing frozenDates
 * to bridge missed days without breaking the run or inflating the count.
 */
export function computeCurrentStreak(
  completedDates: ReadonlySet<string>,
  todayStr: string,
  frozenDates?: ReadonlySet<string>
): number {
  if (!completedDates || completedDates.size === 0) return 0;

  let streak = 0;
  let cursor = todayStr;

  if (completedDates.has(todayStr)) {
    streak++;
    cursor = addDaysToLocalDate(todayStr, -1);
  } else {
    cursor = addDaysToLocalDate(todayStr, -1);
  }

  // Safety cap prevents infinite loops on malformed dates
  for (let steps = 0; steps < 3650; steps++) {
    if (completedDates.has(cursor)) {
      streak++;
      cursor = addDaysToLocalDate(cursor, -1);
    } else if (frozenDates?.has(cursor)) {
      cursor = addDaysToLocalDate(cursor, -1);
    } else {
      break;
    }
  }

  return streak;
}
