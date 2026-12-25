import type { Priority, TaskRecurrence } from '../types';
import { formatLocalDate } from './date';

export interface ParsedTaskInput {
  title: string;
  dueDate?: string;
  dueTime?: string;
  category?: string;
  priority?: Priority;
  recurrence?: TaskRecurrence;
  hasTokens: boolean;
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function nextWeekdayDate(base: Date, targetDay: number): Date {
  const dt = new Date(base);
  const diff = (targetDay - base.getDay() + 7) % 7 || 7;
  dt.setDate(base.getDate() + diff);
  return dt;
}

function capitalize(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Lightweight offline natural-language task parser.
 * Example: "Pay rent 1st of every month 9am #finance !high"
 * -> title: "Pay rent", dueDate: next 1st, dueTime: "09:00", category: "Finance",
 *    priority: "high", recurrence: { frequency: "monthly", dayOfMonth: 1 }
 */
export function parseNaturalTaskInput(rawInput: string, now: Date = new Date()): ParsedTaskInput {
  let working = (rawInput || '').trim();
  if (!working) {
    return { title: '', hasTokens: false };
  }

  let dueDate: string | undefined;
  let dueTime: string | undefined;
  let category: string | undefined;
  let priority: Priority | undefined;
  let recurrence: TaskRecurrence | undefined;

  // 1. Priority (!low, !med, !medium, !high, !urgent)
  working = working.replace(/(?:^|\s)!(urgent|high|medium|med|low)\b/gi, (_, token: string) => {
    const t = token.toLowerCase();
    priority = t === 'med' ? 'medium' : (t as Priority);
    return ' ';
  });

  // 2. Category / Tag (#finance, #work, #personal)
  working = working.replace(/(?:^|\s)#([a-z][a-z0-9_-]*)/gi, (_, tag: string) => {
    if (!category) {
      category = capitalize(tag.replace(/[-_]/g, ' '));
    }
    return ' ';
  });

  // 3. Monthly recurrence ("1st of every month", "on first of every month", "every month on the 15th", "last day of every month")
  const ORDINAL_WORDS: Record<string, number> = {
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
    eighth: 8,
    ninth: 9,
    tenth: 10,
    eleventh: 11,
    twelfth: 12,
    thirteenth: 13,
    fourteenth: 14,
    fifteenth: 15,
    sixteenth: 16,
    seventeenth: 17,
    eighteenth: 18,
    nineteenth: 19,
    twentieth: 20,
    'twenty-first': 21,
    'twenty first': 21,
    'twenty-second': 22,
    'twenty second': 22,
    'twenty-third': 23,
    'twenty third': 23,
    'twenty-fourth': 24,
    'twenty fourth': 24,
    'twenty-fifth': 25,
    'twenty fifth': 25,
    'twenty-sixth': 26,
    'twenty sixth': 26,
    'twenty-seventh': 27,
    'twenty seventh': 27,
    'twenty-eighth': 28,
    'twenty eighth': 28,
    'twenty-ninth': 29,
    'twenty ninth': 29,
    thirtieth: 30,
    'thirty-first': 31,
    'thirty first': 31,
    last: 31,
  };
  const wordAlternation = Object.keys(ORDINAL_WORDS)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/ /g, '\\s+'))
    .join('|');
  const dayTokenPattern = `(\\d{1,2}(?:st|nd|rd|th)?|${wordAlternation})`;

  const monthlyOrdinalMatch = working.match(
    new RegExp(`\\b(?:on\\s+the\\s+|on\\s+)?${dayTokenPattern}(?:\\s+day)?\\s+(?:of\\s+)?every\\s+month\\b`, 'i')
  );
  const monthlyEveryOnMatch = working.match(
    new RegExp(`\\bevery\\s+month\\s+(?:on\\s+)?(?:the\\s+)?${dayTokenPattern}(?:\\s+day)?\\b`, 'i')
  );
  const monthlyMatch = monthlyOrdinalMatch || monthlyEveryOnMatch;
  if (monthlyMatch) {
    const rawDayToken = monthlyMatch[1].toLowerCase().replace(/\s+/g, ' ').trim();
    const numericDay = parseInt(rawDayToken, 10);
    const dom = Math.max(
      1,
      Math.min(
        31,
        Number.isFinite(numericDay) && /^\d/.test(rawDayToken)
          ? numericDay
          : ORDINAL_WORDS[rawDayToken] || 1
      )
    );
    recurrence = { frequency: 'monthly', interval: 1, dayOfMonth: dom };
    const candidate = new Date(now.getFullYear(), now.getMonth(), Math.min(dom, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()), 12);
    if (formatLocalDate(candidate) < formatLocalDate(now)) {
      const nextMo = new Date(now.getFullYear(), now.getMonth() + 1, 1, 12);
      const maxDay = new Date(nextMo.getFullYear(), nextMo.getMonth() + 1, 0).getDate();
      nextMo.setDate(Math.min(dom, maxDay));
      dueDate = formatLocalDate(nextMo);
    } else {
      dueDate = formatLocalDate(candidate);
    }
    working = working.replace(monthlyMatch[0], ' ');
  } else if (/\bevery\s+weekday(s)?\b|\bweekdays\b/i.test(working)) {
    recurrence = { frequency: 'weekdays', interval: 1 };
    working = working.replace(/\b(?:every\s+weekdays?|weekdays)\b/gi, ' ');
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    dueDate = formatLocalDate(d);
  } else {
    // "every monday", "every mon, wed", "every 2 weeks"
    const everyDayMatch = working.match(
      /\bevery\s+(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/i
    );
    if (everyDayMatch) {
      const dayIdx = WEEKDAY_MAP[everyDayMatch[1].toLowerCase()];
      recurrence = { frequency: 'weekly', interval: 1, daysOfWeek: [dayIdx] };
      dueDate = formatLocalDate(nextWeekdayDate(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12), dayIdx));
      working = working.replace(everyDayMatch[0], ' ');
    } else if (/\b(?:every\s+day|daily)\b/i.test(working)) {
      recurrence = { frequency: 'daily', interval: 1 };
      dueDate = formatLocalDate(now);
      working = working.replace(/\b(?:every\s+day|daily)\b/gi, ' ');
    } else if (/\b(?:every\s+week|weekly)\b/i.test(working)) {
      recurrence = { frequency: 'weekly', interval: 1 };
      working = working.replace(/\b(?:every\s+week|weekly)\b/gi, ' ');
    } else if (/\b(?:every\s+month|monthly)\b/i.test(working)) {
      recurrence = { frequency: 'monthly', interval: 1, dayOfMonth: now.getDate() };
      working = working.replace(/\b(?:every\s+month|monthly)\b/gi, ' ');
    } else if (/\b(?:every\s+year|yearly|annually)\b/i.test(working)) {
      recurrence = { frequency: 'yearly', interval: 1 };
      working = working.replace(/\b(?:every\s+year|yearly|annually)\b/gi, ' ');
    }
  }

  // 4. Relative due dates (only if recurrence didn't already set a specific date)
  if (!dueDate) {
    if (/\btomorrow\b|\btmrw\b/i.test(working)) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
      dueDate = formatLocalDate(d);
      working = working.replace(/\b(?:tomorrow|tmrw)\b/gi, ' ');
    } else if (/\btoday\b|\btonight\b/i.test(working)) {
      dueDate = formatLocalDate(now);
      if (/\btonight\b/i.test(working) && !dueTime) dueTime = '20:00';
      working = working.replace(/\b(?:today|tonight)\b/gi, ' ');
    } else {
      const nextWdMatch = working.match(
        /\b(?:on\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i
      );
      if (nextWdMatch) {
        const dayIdx = WEEKDAY_MAP[nextWdMatch[1].toLowerCase()];
        dueDate = formatLocalDate(nextWeekdayDate(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12), dayIdx));
        working = working.replace(nextWdMatch[0], ' ');
      }
    }
  }

  // 5. Time ("9am", "9:30 pm", "at 14:30", "18:00")
  const timeMatch = working.match(/(?:^|\s)(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (timeMatch) {
    let h = Number(timeMatch[1]);
    const m = Number(timeMatch[2] || '0');
    const mer = timeMatch[3].toLowerCase();
    if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      if (mer === 'pm' && h < 12) h += 12;
      if (mer === 'am' && h === 12) h = 0;
      dueTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      working = working.replace(timeMatch[0], ' ');
    }
  } else {
    const time24Match = working.match(/(?:^|\s)(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i);
    if (time24Match) {
      dueTime = `${time24Match[1].padStart(2, '0')}:${time24Match[2]}`;
      working = working.replace(time24Match[0], ' ');
    }
  }

  // Cleanup extra punctuation/spaces
  const title = working.replace(/\s{2,}/g, ' ').replace(/^[\s,;-]+|[\s,;-]+$/g, '').trim();
  const hasTokens = Boolean(dueDate || dueTime || category || priority || recurrence);

  return {
    title: title || rawInput.trim(),
    dueDate,
    dueTime,
    category,
    priority,
    recurrence,
    hasTokens,
  };
}
