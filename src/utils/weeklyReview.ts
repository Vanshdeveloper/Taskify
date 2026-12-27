import type { FocusSessionRecord, HabitLog, ShieldBlockEvent, Task, Transaction } from '../types';
import { formatLocalDate } from './date';
import { formatFocusDuration, formatReadableAppName } from './focusAnalytics';

export interface WeeklyReviewSummary {
  startDate: string;
  endDate: string;
  rangeLabel: string;
  tasksCompleted: number;
  carryOverTasks: number;
  habitsCompleted: number;
  focusSeconds: number;
  focusFormatted: string;
  completedFocusSessions: number;
  totalBlocks: number;
  topDistractions: Array<{ label: string; count: number }>;
  weeklySpent: number;
  budgetPaceLabel: string;
}

export function computeWeeklyReviewSummary(params: {
  tasks: Task[];
  habitLogs: HabitLog[];
  transactions: Transaction[];
  monthlyBudget: number;
  focusSessions: FocusSessionRecord[];
  shieldEvents: ShieldBlockEvent[];
  now?: Date;
}): WeeklyReviewSummary {
  const { tasks, habitLogs, transactions, monthlyBudget, focusSessions, shieldEvents, now = new Date() } = params;

  const endObj = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  const startObj = new Date(endObj);
  startObj.setDate(endObj.getDate() - 6);

  const startDate = formatLocalDate(startObj);
  const endDate = formatLocalDate(endObj);
  const rangeLabel = `${startObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} to ${endObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;

  const inWeek = (dateStr?: string) => Boolean(dateStr && dateStr >= startDate && dateStr <= endDate);

  let tasksCompleted = 0;
  let carryOverTasks = 0;
  for (const t of tasks) {
    if (t.deletedAt) continue;
    if (t.status === 'completed') {
      const doneDate = t.completedAt ? formatLocalDate(new Date(t.completedAt)) : t.dueDate;
      if (inWeek(doneDate)) tasksCompleted += 1;
    } else if (t.dueDate && t.dueDate <= endDate) {
      carryOverTasks += 1;
    }
  }

  let habitsCompleted = 0;
  for (const l of habitLogs) {
    if (l.completed && inWeek(l.date)) habitsCompleted += 1;
  }

  let focusSeconds = 0;
  let completedFocusSessions = 0;
  for (const s of focusSessions) {
    if (s.mode !== 'focus' || !inWeek(s.date)) continue;
    focusSeconds += Math.max(0, s.durationSeconds || 0);
    if (s.status === 'completed') completedFocusSessions += 1;
  }

  const blockCounts = new Map<string, { label: string; count: number }>();
  let totalBlocks = 0;
  for (const ev of shieldEvents) {
    if (!inWeek(ev.date)) continue;
    totalBlocks += 1;
    const key = (ev.appId || ev.appLabel || 'app').toLowerCase();
    const label = formatReadableAppName(ev.appLabel || ev.appId);
    const existing = blockCounts.get(key);
    if (existing) existing.count += 1;
    else blockCounts.set(key, { label, count: 1 });
  }
  const topDistractions = Array.from(blockCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const monthPrefix = endDate.slice(0, 7);
  let weeklySpent = 0;
  let monthlySpent = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.date) continue;
    if (inWeek(tx.date.slice(0, 10))) weeklySpent += tx.amount;
    if (tx.date.startsWith(monthPrefix)) monthlySpent += tx.amount;
  }

  let budgetPaceLabel = 'No budget set';
  if (monthlyBudget > 0) {
    const daysInMonth = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
    const expected = (monthlyBudget / daysInMonth) * Math.max(1, now.getDate());
    if (monthlySpent > expected * 1.1) budgetPaceLabel = 'Above plan';
    else if (monthlySpent < expected * 0.9) budgetPaceLabel = 'Under plan';
    else budgetPaceLabel = 'On track';
  }

  return {
    startDate,
    endDate,
    rangeLabel,
    tasksCompleted,
    carryOverTasks,
    habitsCompleted,
    focusSeconds,
    focusFormatted: formatFocusDuration(focusSeconds),
    completedFocusSessions,
    totalBlocks,
    topDistractions,
    weeklySpent,
    budgetPaceLabel,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderWeeklyCardPngDataUrl(params: {
  summary: WeeklyReviewSummary;
  userName: string;
  currency: string;
  bgCanvas?: string;
  bgCard?: string;
  accent?: string;
}): string | null {
  if (typeof document === 'undefined') return null;
  const {
    summary,
    userName,
    currency,
    bgCanvas = '#0c0c0f',
    bgCard = '#18181b',
    accent = '#f26a36',
  } = params;

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Clean flat matte editorial background (zero radial gradients)
  ctx.fillStyle = bgCanvas;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle solid top accent bar & crisp inset frame
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 10);

  drawRoundedRect(ctx, 40, 48, canvas.width - 80, canvas.height - 96, 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header wordmark + dot (left) and date range (right)
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Taskify', 88, 134);
  const w = ctx.measureText('Taskify').width;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(88 + w + 18, 121, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(summary.rangeLabel, canvas.width - 88, 132);
  ctx.textAlign = 'left';

  // Editorial Title & Hairline
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 74px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Weekly Recap', 88, 256);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '500 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(userName || 'My week', 88, 308);

  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(88, 356, canvas.width - 176, 2);

  // 2x2 Flat Matte Metric Tiles
  const tiles = [
    { label: 'TASKS DONE', value: String(summary.tasksCompleted), sub: `${summary.carryOverTasks} open` },
    { label: 'FOCUS TIME', value: summary.focusFormatted, sub: `${summary.completedFocusSessions} sessions` },
    { label: 'HABITS', value: String(summary.habitsCompleted), sub: 'check-ins' },
    { label: 'SPENT', value: `${currency}${Math.round(summary.weeklySpent).toLocaleString()}`, sub: summary.budgetPaceLabel },
  ];

  const tileW = 432;
  const tileH = 264;
  const gap = 40;
  tiles.forEach((tile, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 88 + col * (tileW + gap);
    const y = 404 + row * (tileH + gap);

    drawRoundedRect(ctx, x, y, tileW, tileH, 32);
    ctx.fillStyle = bgCard;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (i === 1) {
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, x + 36, y + 40, 36, 6, 3);
      ctx.fill();
    }

    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 21px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(tile.label, x + 36, y + (i === 1 ? 82 : 66));

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 70px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(tile.value, x + 36, y + 170);

    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 25px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(tile.sub, x + 36, y + 220);
  });

  // Top Paused Apps strip
  const stripY = 404 + 2 * (tileH + gap) + 12;
  drawRoundedRect(ctx, 88, stripY, 904, 184, 32);
  ctx.fillStyle = bgCard;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 21px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('DISTRACTIONS PAUSED', 124, stripY + 60);

  ctx.fillStyle = '#ffffff';
  ctx.font = '600 32px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const pausedLine =
    summary.topDistractions.length > 0
      ? summary.topDistractions.map((d) => `${d.label} (${d.count}x)`).join('  ·  ')
      : summary.totalBlocks > 0
      ? `${summary.totalBlocks} paused this week`
      : 'No distracting apps opened during focus';
  ctx.fillText(pausedLine.slice(0, 48), 124, stripY + 124);

  // Clean centered footer
  ctx.fillStyle = '#71717a';
  ctx.font = '500 23px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Made locally on device with Taskify', canvas.width / 2, 1258);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}
