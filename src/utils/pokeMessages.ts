/**
 * Daily Poke Service
 * Generates witty, varied, contextual poke notifications:
 * - If tasks are pending: Nudges user with "Stop doing other things and complete this task!" style prompts.
 * - If all work is completed: Celebrates with "You own this rest!" style reward messages.
 * Ensures notifications rotate dynamically and are never repetitive.
 */

export interface PokeMessage {
  id: string;
  emoji: string;
  title: string;
  body: string;
  category: 'pending_nudge' | 'rest_reward';
}

/**
 * Daily recurring poke schedule times (7 times a day: 2 baseline + 5 additional daytime checks)
 * Perfectly spaced every 2 hours from 09:30 AM to 09:30 PM.
 */
export const DAILY_POKE_SCHEDULE = [
  { time: '09:30', hour: 9, minute: 30, slotId: 'morning-kickoff', label: 'Morning Check-in' },
  { time: '11:30', hour: 11, minute: 30, slotId: 'mid-morning', label: 'Mid-Morning Focus' },
  { time: '13:30', hour: 13, minute: 30, slotId: 'post-lunch', label: 'Afternoon Focus' },
  { time: '15:30', hour: 15, minute: 30, slotId: 'afternoon-slump', label: 'Mid-Afternoon Check-in' },
  { time: '17:30', hour: 17, minute: 30, slotId: 'evening-wrap', label: 'Late Afternoon Wrap' },
  { time: '19:30', hour: 19, minute: 30, slotId: 'evening-review', label: 'Evening Review' },
  { time: '21:30', hour: 21, minute: 30, slotId: 'night-reflection', label: 'Night Wrap-Up' },
] as const;

export const DAILY_POKE_TIMES: readonly string[] = DAILY_POKE_SCHEDULE.map((s) => s.time);

const PENDING_TASKS_POKES = [
  (name: string, pending: number, topTask?: string) => ({
    emoji: '',
    title: 'Back to your focus',
    body: topTask
      ? `${name}, "${topTask}" is next. ${pending} open today.`
      : `${name}, you have ${pending} open ${pending === 1 ? 'task' : 'tasks'} today.`,
  }),
  (name: string, pending: number, topTask?: string) => ({
    emoji: '',
    title: 'Quick focus check',
    body: topTask
      ? `Make progress on "${topTask}", ${name}.`
      : `Pick one of your ${pending} open tasks and finish it.`,
  }),
  (name: string, pending: number) => ({
    emoji: '',
    title: 'One task at a time',
    body: `${name}, finishing one item now clears ${pending > 1 ? 'the way for the rest' : 'your list'}.`,
  }),
  (name: string, _pending: number, topTask?: string) => ({
    emoji: '',
    title: 'Five minutes helps',
    body: topTask
      ? `Spend 5 minutes on "${topTask}", ${name}.`
      : `Spend 5 minutes on your next task, ${name}.`,
  }),
  (name: string, pending: number) => ({
    emoji: '',
    title: 'Still on your list',
    body: `${pending} ${pending === 1 ? 'task' : 'tasks'} remaining today, ${name}.`,
  }),
];

const ALL_COMPLETED_POKES = [
  (name: string) => ({
    emoji: '',
    title: 'All clear for today',
    body: `Everything on your list is finished, ${name}.`,
  }),
  (name: string) => ({
    emoji: '',
    title: 'Clean sweep',
    body: `Zero pending tasks, ${name}. Enjoy your evening.`,
  }),
  (name: string) => ({
    emoji: '',
    title: 'Done for the day',
    body: `Every task is finished, ${name}. Time to rest.`,
  }),
  (name: string) => ({
    emoji: '',
    title: 'List complete',
    body: `Nothing left on your list, ${name}. Rest well.`,
  }),
];

// Memory pointer to ensure successive poke notifications within a session rotate and never repeat
let lastPokeIndex = -1;

/**
 * Returns a customized poke notification that dynamically adapts to pending tasks status:
 * - If tasks are pending: Direct, witty "Stop doing other things & complete this task" prompts.
 * - If all work is completed: Celebratory "You own this rest!" reward prompts.
 */
export function getPokeNotification(
  userName: string = 'Alex',
  pendingCount: number = 0,
  topTaskTitle?: string
): PokeMessage {
  const pool = pendingCount > 0 ? PENDING_TASKS_POKES : ALL_COMPLETED_POKES;
  
  // Advance index to guarantee the notification is never the same as the previous one
  let nextIndex = (lastPokeIndex + 1) % pool.length;
  if (nextIndex === lastPokeIndex && pool.length > 1) {
    nextIndex = (nextIndex + 1) % pool.length;
  }
  lastPokeIndex = nextIndex;

  const fn = pool[nextIndex];
  const item = (fn as any)(userName, pendingCount, topTaskTitle);

  return {
    id: `poke-${Date.now()}-${nextIndex}`,
    ...item,
    category: pendingCount > 0 ? 'pending_nudge' : 'rest_reward',
  };
}

/**
 * Deterministic daily poke generator for background scheduling.
 */
export function getDailyPoke(
  userName: string = 'Alex',
  pendingCount: number = 0,
  slotNumber: number = 1
): PokeMessage {
  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / (1000 * 60 * 60 * 24)
  );

  const pool = pendingCount > 0 ? PENDING_TASKS_POKES : ALL_COMPLETED_POKES;
  const idx = Math.abs((dayOfYear * 7 + slotNumber) % pool.length);
  const fn = pool[idx];
  const item = (fn as any)(userName, pendingCount);

  return {
    id: `daily-poke-${dayOfYear}-${slotNumber}`,
    ...item,
    category: pendingCount > 0 ? 'pending_nudge' : 'rest_reward',
  };
}

/**
 * Random poke generator for manual tests and triggers.
 */
export function getRandomPoke(
  userName: string = 'Alex',
  pendingCount: number = 0,
  _streakCount: number = 1
): PokeMessage {
  return getPokeNotification(userName, pendingCount);
}
