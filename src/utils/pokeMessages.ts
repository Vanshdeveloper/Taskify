/**
 * Optional Manual Check-in Prompt Service
 * Unsolicited 2-hour background pokes are disabled by default so notifications stay calm.
 * Helpers remain available with concise, professional copy when triggered explicitly.
 */

export interface PokeMessage {
  id: string;
  emoji: string;
  title: string;
  body: string;
  category: 'pending_nudge' | 'rest_reward';
}

export const DAILY_POKE_SCHEDULE: ReadonlyArray<{
  time: string;
  hour: number;
  minute: number;
  slotId: string;
  label: string;
}> = [];

export const DAILY_POKE_TIMES: readonly string[] = DAILY_POKE_SCHEDULE.map((s) => s.time);

const PENDING_TASKS_PROMPTS = [
  (name: string, pending: number, topTask?: string) => ({
    emoji: '',
    title: 'Daily task update',
    body: topTask
      ? `Next scheduled item: "${topTask}". ${pending} open ${pending === 1 ? 'task' : 'tasks'} today.`
      : `${name}, you have ${pending} open ${pending === 1 ? 'task' : 'tasks'} remaining today.`,
  }),
  (name: string, pending: number, topTask?: string) => ({
    emoji: '',
    title: 'Scheduled items pending',
    body: topTask
      ? `"${topTask}" is still open for today (${pending} remaining).`
      : `${pending} scheduled ${pending === 1 ? 'task remains' : 'tasks remain'} open, ${name}.`,
  }),
  (name: string, pending: number) => ({
    emoji: '',
    title: 'Progress reminder',
    body: `${name}, ${pending} ${pending === 1 ? 'item is' : 'items are'} still on today's agenda.`,
  }),
];

const NO_PENDING_PROMPTS = [
  (name: string, hour: number) => ({
    emoji: '',
    title: hour < 12 ? 'Schedule clear' : 'All tasks complete',
    body:
      hour < 12
        ? `No pending tasks are scheduled yet for this morning, ${name}.`
        : `All scheduled tasks for today are complete, ${name}.`,
  }),
  (name: string, hour: number) => ({
    emoji: '',
    title: hour < 12 ? 'Open agenda' : 'Day complete',
    body:
      hour < 12
        ? `Your schedule is currently open today, ${name}.`
        : `No remaining tasks on today's list, ${name}.`,
  }),
];

let lastPokeIndex = -1;

export function getPokeNotification(
  userName: string = 'Alex',
  pendingCount: number = 0,
  topTaskTitle?: string,
  localHour: number = new Date().getHours()
): PokeMessage {
  const name = userName?.trim() || 'Alex';
  const pool = pendingCount > 0 ? PENDING_TASKS_PROMPTS : NO_PENDING_PROMPTS;
  const nextIndex = (lastPokeIndex + 1) % pool.length;
  lastPokeIndex = nextIndex;

  const item =
    pendingCount > 0
      ? (pool[nextIndex] as (n: string, p: number, t?: string) => { emoji: string; title: string; body: string })(
          name,
          pendingCount,
          topTaskTitle
        )
      : (pool[nextIndex] as (n: string, h: number) => { emoji: string; title: string; body: string })(
          name,
          localHour
        );

  return {
    id: `poke-${Date.now()}-${nextIndex}`,
    ...item,
    category: pendingCount > 0 ? 'pending_nudge' : 'rest_reward',
  };
}

export function getDailyPoke(
  userName: string = 'Alex',
  pendingCount: number = 0,
  slotNumber: number = 1,
  localHour: number = new Date().getHours()
): PokeMessage {
  const name = userName?.trim() || 'Alex';
  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / (1000 * 60 * 60 * 24)
  );

  const pool = pendingCount > 0 ? PENDING_TASKS_PROMPTS : NO_PENDING_PROMPTS;
  const idx = Math.abs((dayOfYear * 7 + slotNumber) % pool.length);
  const item =
    pendingCount > 0
      ? (pool[idx] as (n: string, p: number, t?: string) => { emoji: string; title: string; body: string })(
          name,
          pendingCount
        )
      : (pool[idx] as (n: string, h: number) => { emoji: string; title: string; body: string })(
          name,
          localHour
        );

  return {
    id: `daily-poke-${dayOfYear}-${slotNumber}`,
    ...item,
    category: pendingCount > 0 ? 'pending_nudge' : 'rest_reward',
  };
}

export function getRandomPoke(
  userName: string = 'Alex',
  pendingCount: number = 0,
  _streakCount: number = 1,
  localHour: number = new Date().getHours()
): PokeMessage {
  return getPokeNotification(userName, pendingCount, undefined, localHour);
}
