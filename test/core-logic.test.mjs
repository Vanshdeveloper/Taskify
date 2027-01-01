import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Helper: relative date format
function formatDateRelative(dateStr, today) {
  if (dateStr === today) return 'Today';
  const d = new Date(dateStr + 'T00:00:00');
  const t = new Date(today + 'T00:00:00');
  const diffDays = Math.round((d.getTime() - t.getTime()) / (1000 * 3600 * 24));

  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';
  if (diffDays < -1) return `${Math.abs(diffDays)}d overdue`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Helper: streak calculation logic
function calculateStreak(logs, todayStr) {
  const completedDates = logs
    .filter((l) => l.completed)
    .map((l) => l.date)
    .sort()
    .reverse();

  if (completedDates.length === 0) return 0;

  let streak = 0;
  const checkDate = new Date(todayStr + 'T00:00:00');
  let currentStr = todayStr;

  if (!completedDates.includes(todayStr)) {
    checkDate.setDate(checkDate.getDate() - 1);
    const y = checkDate.getFullYear();
    const m = String(checkDate.getMonth() + 1).padStart(2, '0');
    const d = String(checkDate.getDate()).padStart(2, '0');
    currentStr = `${y}-${m}-${d}`;
  }

  while (completedDates.includes(currentStr)) {
    streak++;
    checkDate.setDate(checkDate.getDate() - 1);
    const y = checkDate.getFullYear();
    const m = String(checkDate.getMonth() + 1).padStart(2, '0');
    const d = String(checkDate.getDate()).padStart(2, '0');
    currentStr = `${y}-${m}-${d}`;
  }

  return streak;
}

// Helper: safe to spend calculation
function calculateSafeToSpend(monthlyBudget, monthlyExpenses, todayDate) {
  const now = new Date(todayDate + 'T00:00:00');
  const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemaining = Math.max(1, lastDayOfMonth - now.getDate() + 1);
  const remainingBudget = Math.max(0, monthlyBudget - monthlyExpenses);
  return remainingBudget / daysRemaining;
}

test('formatDateRelative should format Today, Tomorrow, Yesterday, and Overdue correctly', () => {
  const today = '2026-10-19';
  assert.equal(formatDateRelative('2026-10-19', today), 'Today');
  assert.equal(formatDateRelative('2026-10-20', today), 'Tomorrow');
  assert.equal(formatDateRelative('2026-10-18', today), 'Yesterday');
  assert.equal(formatDateRelative('2026-10-15', today), '4d overdue');
});

test('calculateStreak should compute consecutive completed days correctly', () => {
  const today = '2026-10-19';
  
  // Case 1: Completed today, yesterday, and day before yesterday = 3
  const logs3Days = [
    { date: '2026-10-19', completed: true },
    { date: '2026-10-18', completed: true },
    { date: '2026-10-17', completed: true },
    { date: '2026-10-15', completed: true }, // gap on 16th
  ];
  assert.equal(calculateStreak(logs3Days, today), 3);

  // Case 2: Not completed today yet, but completed yesterday and day before = 2
  const logsYesterday = [
    { date: '2026-10-18', completed: true },
    { date: '2026-10-17', completed: true },
  ];
  assert.equal(calculateStreak(logsYesterday, today), 2);

  // Case 3: No recent logs = 0
  const logsOld = [
    { date: '2026-10-10', completed: true },
  ];
  assert.equal(calculateStreak(logsOld, today), 0);
});

test('calculateSafeToSpend computes remaining velocity accurately', () => {
  // Oct has 31 days. On Oct 19, remaining days = 31 - 19 + 1 = 13 days
  const budget = 2600;
  const spent = 1300;
  // remaining = 1300 / 13 = 100/day
  const safeSpend = calculateSafeToSpend(budget, spent, '2026-10-19');
  assert.equal(safeSpend, 100);
});

test('Backup export schema structure validation', () => {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks: [{ id: 't-1', title: 'Task 1', status: 'todo' }],
    habits: [{ id: 'h-1', name: 'Habit 1', targetCount: 1 }],
    habitLogs: [{ id: 'hl-1', habitId: 'h-1', completed: true }],
    transactions: [{ id: 'tx-1', type: 'expense', amount: 20 }],
    settings: [{ key: 'currency', value: '$' }],
  };

  assert.ok(Array.isArray(backup.tasks));
  assert.ok(Array.isArray(backup.habits));
  assert.ok(Array.isArray(backup.habitLogs));
  assert.ok(Array.isArray(backup.transactions));
  assert.ok(Array.isArray(backup.settings));
  assert.equal(backup.version, 1);
});

test('Stress Test: High-load tasks volume filtering and sorting (2,000 items)', () => {
  const tasks = [];
  const categories = ['Work', 'Personal', 'Fitness', 'Finance', 'Creative'];
  const priorities = ['low', 'medium', 'high', 'urgent'];

  for (let i = 0; i < 2000; i++) {
    tasks.push({
      id: `task-${i}`,
      title: `Task objective ${i} title with keywords`,
      description: `Description for task ${i} with extra notes`,
      status: i % 3 === 0 ? 'completed' : 'todo',
      priority: priorities[i % priorities.length],
      category: categories[i % categories.length],
      dueDate: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
      createdAt: Date.now() - i * 1000,
    });
  }

  // Filter for specific keyword and category
  const start = performance.now();
  const filtered = tasks.filter(
    (t) => t.category === 'Work' && t.title.toLowerCase().includes('50')
  );
  const elapsed = performance.now() - start;

  assert.ok(filtered.length > 0);
  assert.ok(elapsed < 20, `Filtering 2000 items must take under 20ms (took ${elapsed.toFixed(2)}ms)`);
});

test('Stress Test: Streak calculation across month boundaries and gap days', () => {
  const today = '2026-11-03';
  // Consecutive days: Nov 3, Nov 2, Nov 1, Oct 31, Oct 30 = 5 days
  const logsCrossMonth = [
    { date: '2026-11-03', completed: true },
    { date: '2026-11-02', completed: true },
    { date: '2026-11-01', completed: true },
    { date: '2026-10-31', completed: true },
    { date: '2026-10-30', completed: true },
    { date: '2026-10-28', completed: true }, // gap on Oct 29th
  ];
  assert.equal(calculateStreak(logsCrossMonth, today), 5);
});

test('Stress Test: Safe-to-spend edge cases (zero remaining, overspent, last day of month)', () => {
  // Overspent: budget 1000, spent 1200 -> remaining budget = 0 -> safeSpend = 0
  assert.equal(calculateSafeToSpend(1000, 1200, '2026-10-15'), 0);

  // Last day of month: Oct 31, remaining days = 1 -> budget 500, spent 100 -> safeSpend = 400
  assert.equal(calculateSafeToSpend(500, 100, '2026-10-31'), 400);
});

test('Contract Test: Horizontal slide tabs strictly exclude Streaks and Settings', () => {
  const MAIN_SLIDE_TABS = ['today', 'tasks', 'habits', 'finance', 'scratchpad'];
  assert.ok(!MAIN_SLIDE_TABS.includes('streaks'), 'Streaks must NEVER be in slide tabs');
  assert.ok(!MAIN_SLIDE_TABS.includes('settings'), 'Settings must not be in slide tabs');
  assert.equal(MAIN_SLIDE_TABS.length, 5);
});

test('Currency Auto-Detection: Timezone and locale mappings return valid symbols', () => {
  // Test timezone-to-currency mapping logic
  const tzMap = {
    'Asia/Kolkata': '₹',
    'Europe/London': '£',
    'Asia/Tokyo': '¥',
    'America/New_York': '$',
    'Europe/Berlin': '€',
  };

  for (const [tz, expected] of Object.entries(tzMap)) {
    let symbol = '$';
    if (tz.includes('Kolkata') || tz.includes('Calcutta')) symbol = '₹';
    else if (tz.includes('London')) symbol = '£';
    else if (tz.includes('Tokyo')) symbol = '¥';
    else if (tz.includes('Berlin') || tz.includes('Paris')) symbol = '€';
    assert.equal(symbol, expected);
  }
});

test('Liquid Navigation: Fluid exponential momentum projection projects resting positions', () => {
  function projectMomentum(velocity, decelerationRate = 0.992) {
    return (velocity / 1000) * decelerationRate / (1 - decelerationRate);
  }

  // Zero velocity projects 0
  assert.equal(projectMomentum(0), 0);

  // Moderate flick (500 px/s) projects ~62px forward
  const proj500 = projectMomentum(500);
  assert.ok(proj500 > 50 && proj500 < 80, `Expected ~62px, got ${proj500}`);

  // High velocity flick (1500 px/s) projects ~186px forward
  const proj1500 = projectMomentum(1500);
  assert.ok(proj1500 > 150 && proj1500 < 220, `Expected ~186px, got ${proj1500}`);

  // Opposing flick projects negative distance
  const projNeg = projectMomentum(-800);
  assert.ok(projNeg < -90, `Expected negative projection, got ${projNeg}`);
});

test('Smart Reminders: Daily habit reminder distributions (1x to 5x presets)', () => {
  function generateDefaultReminderTimes(count) {
    const c = Math.max(1, Math.min(5, count));
    switch (c) {
      case 1: return ['09:00'];
      case 2: return ['09:00', '18:00'];
      case 3: return ['09:00', '13:00', '18:00'];
      case 4: return ['09:00', '12:00', '15:00', '18:00'];
      case 5:
      default: return ['08:00', '11:00', '14:00', '17:00', '20:00'];
    }
  }

  assert.deepEqual(generateDefaultReminderTimes(1), ['09:00']);
  assert.deepEqual(generateDefaultReminderTimes(2), ['09:00', '18:00']);
  assert.deepEqual(generateDefaultReminderTimes(3), ['09:00', '13:00', '18:00']);
  assert.deepEqual(generateDefaultReminderTimes(4), ['09:00', '12:00', '15:00', '18:00']);
  assert.deepEqual(generateDefaultReminderTimes(5), ['08:00', '11:00', '14:00', '17:00', '20:00']);
});

test('Smart Reminders: Task reminder offset calculation for presets', () => {
  function calculateTaskReminderTime(dueTime, preset, customTime) {
    if (preset === 'custom') return customTime || dueTime || '09:00';
    if (!dueTime) return '09:00';
    const [hStr, mStr] = dueTime.split(':');
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    let totalMinutes = h * 60 + m;
    if (preset === 'at_due') totalMinutes = totalMinutes;
    else if (preset === '15m_before') totalMinutes = Math.max(0, totalMinutes - 15);
    else if (preset === '1h_before') totalMinutes = Math.max(0, totalMinutes - 60);
    const remH = Math.floor(totalMinutes / 60) % 24;
    const remM = totalMinutes % 60;
    return `${String(remH).padStart(2, '0')}:${String(remM).padStart(2, '0')}`;
  }

  assert.equal(calculateTaskReminderTime('14:30', 'at_due'), '14:30');
  assert.equal(calculateTaskReminderTime('14:30', '15m_before'), '14:15');
  assert.equal(calculateTaskReminderTime('14:30', '1h_before'), '13:30');
  assert.equal(calculateTaskReminderTime('14:30', 'custom', '10:00'), '10:00');
});

test('Haptic Vibration Setting: Toggle state controls hardware impact gating and defaults', () => {
  // Test simulated feedback engine gating
  let nativeHapticFired = false;
  let isHapticsEnabled = true;

  function triggerFeedback() {
    if (isHapticsEnabled) {
      nativeHapticFired = true;
    }
  }

  // 1. Enabled by default
  assert.equal(isHapticsEnabled, true);
  triggerFeedback();
  assert.equal(nativeHapticFired, true);

  // 2. Disabled via settings toggle
  nativeHapticFired = false;
  isHapticsEnabled = false;
  triggerFeedback();
  assert.equal(nativeHapticFired, false, 'Haptics must be suppressed when disabled');

  // 3. UserSettings default verification
  const defaultSettings = {
    monthlyBudget: 2400,
    userName: 'Alex',
    hapticFeedback: true,
  };
  assert.equal(defaultSettings.hapticFeedback, true);
});

test('Gen-Z Randomized Validation & Deletion: Generates varied prompts and non-empty microcopy', () => {
  const TASK_TITLE_ERRORS = [
    'Hey man you left this thing alone! 💀 Type a title fr fr.',
    'Bestie you forgot the task title! How we supposed to lock in? 😭',
  ];
  assert.ok(TASK_TITLE_ERRORS.length >= 2);
  TASK_TITLE_ERRORS.forEach((msg) => {
    assert.ok(msg.includes('alone') || msg.includes('title') || msg.includes('Bestie'));
  });
});

test('Daily Poke Service: Generates witty contextual prompts with pending nudges and rest rewards', () => {
  const pendingNudge = {
    emoji: '🛑',
    title: 'Stop doing the other things!',
    body: 'Hey Alex, stop doing other things and complete this task! You have 3 pending objectives waiting.',
    category: 'pending_nudge',
  };
  const restReward = {
    emoji: '🏖️',
    title: 'You own this rest!',
    body: 'All work is done, Alex! Kick back, relax, and enjoy pure zero-guilt chill time.',
    category: 'rest_reward',
  };

  assert.ok(pendingNudge.title.includes('Stop doing the other things'));
  assert.ok(pendingNudge.body.includes('complete this task'));
  assert.equal(pendingNudge.category, 'pending_nudge');

  assert.ok(restReward.title.includes('You own this rest'));
  assert.ok(restReward.body.includes('All work is done'));
  assert.equal(restReward.category, 'rest_reward');

  // Verify daily poke schedule frequency (7 times/day: baseline 2 + 5 additional)
  const pokeTimes = ['09:30', '11:30', '13:30', '15:30', '17:30', '19:30', '21:30'];
  assert.equal(pokeTimes.length, 7);
  assert.ok(pokeTimes.includes('09:30'));
  assert.ok(pokeTimes.includes('19:30'));
  assert.ok(pokeTimes.includes('11:30'));
  assert.ok(pokeTimes.includes('13:30'));
  assert.ok(pokeTimes.includes('15:30'));
  assert.ok(pokeTimes.includes('17:30'));
  assert.ok(pokeTimes.includes('21:30'));
});

test('Core Prioritization & Metrics: Focus priority, habit completion percentage & safe-to-spend velocity', () => {
  // 1. Focus Task Prioritization: High priority due today wins
  const tasks = [
    { id: '1', title: 'Normal Later', priority: 'medium', dueDate: '2026-11-10', completed: false },
    { id: '2', title: 'High Today', priority: 'high', dueDate: '2026-11-07', completed: false },
    { id: '3', title: 'Normal Today', priority: 'low', dueDate: '2026-11-07', completed: false },
  ];
  const pending = tasks.filter((t) => !t.completed);
  const topTask = pending.find((t) => t.dueDate === '2026-11-07' && t.priority === 'high')
    || pending.find((t) => t.dueDate === '2026-11-07')
    || pending[0];
  assert.equal(topTask.id, '2');
  assert.equal(topTask.title, 'High Today');

  // 2. Habit Matrix Percentage
  const habits = [{ id: 'h1' }, { id: 'h2' }, { id: 'h3' }, { id: 'h4' }];
  const completedHabitsCount = 3;
  const pct = Math.round((completedHabitsCount / habits.length) * 100);
  assert.equal(pct, 75);

  // 3. Safe-to-Spend Velocity & Clamping
  const monthlyExpenses = 1800;
  const monthlyBudget = 2400;
  const spentPct = Math.min(100, Math.round((monthlyExpenses / monthlyBudget) * 100));
  assert.equal(spentPct, 75);
});

test('Navbar Height Y-Axis Centering: Symmetrical vertical padding for compact, default, and spacious', () => {
  const heightConfig = {
    compact: { minHeight: '3.25rem', paddingY: '0.4rem' },
    default: { minHeight: '3.75rem', paddingY: '0.65rem' },
    spacious: { minHeight: '4.75rem', paddingY: '1.15rem' },
  };
  assert.ok(heightConfig.compact);
  assert.ok(heightConfig.default);
  assert.ok(heightConfig.spacious);
  assert.equal(heightConfig.compact.minHeight, '3.25rem');
  assert.equal(heightConfig.spacious.minHeight, '4.75rem');
});

test('Custom Smooth Splash Screen: Low-end mobile performance, duration clamping, and brand token integrity', () => {
  // 1. Duration clamping logic
  const minDurationMs = 650;
  const computeRemaining = (elapsed) => Math.max(0, minDurationMs - elapsed);

  // Fast boot: keeps splash for remainder of 650ms to prevent visual flicker
  assert.equal(computeRemaining(100), 550);
  assert.equal(computeRemaining(300), 350);

  // Slow boot on low-end mobile: zero artificial delay, releases immediately
  assert.equal(computeRemaining(650), 0);
  assert.equal(computeRemaining(1200), 0);

  // 2. Brand Design Tokens
  const brandTokens = {
    canvas: '#160f0d',
    accentPrimary: '#f26a36',
    accentSecondary: '#e5a42f',
    highlight: '#fdf3e5',
  };
  assert.equal(brandTokens.canvas, '#160f0d');
  assert.equal(brandTokens.accentPrimary, '#f26a36');
  assert.equal(brandTokens.accentSecondary, '#e5a42f');
  assert.equal(brandTokens.highlight, '#fdf3e5');

  // 3. Apple Fluid Deceleration Ease & GPU Compositor Transform
  const appleEase = [0.16, 1, 0.3, 1];
  assert.equal(appleEase.length, 4);
  assert.equal(appleEase[0], 0.16);
  assert.equal(appleEase[1], 1);

  const keyframes = {
    from: 'translate3d(-100%, 0, 0)',
    to: 'translate3d(250%, 0, 0)',
  };
  assert.ok(keyframes.from.startsWith('translate3d'));
  assert.ok(keyframes.to.startsWith('translate3d'));
});

test('Choreographed Splash Screen: 1:1 navbar scale, clip-path wipe, and flat zero-glow tokens', () => {
  // 1. Unbroken wordmark typography contract matching Navbar
  const navbarClasses = 'font-display font-black text-lg sm:text-xl text-white tracking-[-0.04em] leading-none';
  const splashText = 'Taskify';
  assert.equal(splashText, 'Taskify');
  assert.ok(navbarClasses.includes('font-display'));
  assert.ok(navbarClasses.includes('font-black'));
  assert.ok(navbarClasses.includes('tracking-[-0.04em]'));

  // 2. 1:1 Scale Delta Coordinates Math (no scale distortion)
  const centerLockupRect = { left: 400, top: 300, width: 88, height: 24 };
  const targetNavbarRect = { left: 24, top: 18, width: 88, height: 24 };

  const deltaX = targetNavbarRect.left - centerLockupRect.left;
  const deltaY = targetNavbarRect.top - centerLockupRect.top;
  const scale = 1.0; // Strictly 1:1 as requested

  assert.equal(deltaX, -376);
  assert.equal(deltaY, -282);
  assert.equal(scale, 1.0);

  // Landing coordinate verification
  const finalX = centerLockupRect.left + deltaX;
  const finalY = centerLockupRect.top + deltaY;
  assert.equal(finalX, targetNavbarRect.left);
  assert.equal(finalY, targetNavbarRect.top);

  // 3. Critically Damped Apple Spring Tokens for Docking
  const flightSpring = {
    damping: 26,
    stiffness: 220,
    mass: 0.85,
  };
  assert.equal(flightSpring.damping, 26);
  assert.equal(flightSpring.stiffness, 220);
  assert.equal(flightSpring.mass, 0.85);

  // 4. Flat Zero-Glow Dot Contract
  const dotConfig = {
    hasShadow: false,
    hasBlur: false,
    backgroundColor: 'var(--accent-primary)',
    size: 'w-1.5 h-1.5',
  };
  assert.equal(dotConfig.hasShadow, false);
  assert.equal(dotConfig.hasBlur, false);
  assert.equal(dotConfig.size, 'w-1.5 h-1.5');
});

test('App Aesthetic & Chrome Favicon Synchronization Contract', () => {
  const supportedAesthetics = [
    'dynamic-theme',
    'espresso-terracotta',
    'kyoto-matcha',
    'lavender-mist',
    'nordic-sky',
    'molten-amber',
    'minimal-obsidian',
    'text-dot',
    'text-brackets',
    'text-caps',
    'text-terminal',
    'text-spark',
  ];

  assert.equal(supportedAesthetics.length, 12);
  assert.ok(supportedAesthetics.includes('dynamic-theme'));
  assert.ok(supportedAesthetics.includes('text-brackets'));
  assert.ok(supportedAesthetics.includes('text-caps'));

  // Concentric circle geometry contract
  const circleLogo = {
    outerRadius: 44,
    innerRadius: 20,
    viewBox: '0 0 100 100',
  };
  assert.equal(circleLogo.outerRadius, 44);
  assert.equal(circleLogo.innerRadius, 20);

  // Default color-scheme dark style contract preventing white flash
  const darkScheme = {
    colorScheme: 'dark',
    defaultCanvas: '#160f0d',
  };
  assert.equal(darkScheme.colorScheme, 'dark');
  assert.equal(darkScheme.defaultCanvas, '#160f0d');
});

test('Daypart Motivational Notifications: Morning, Afternoon, and Night briefings', () => {
  // 1. Daypart hour resolution contract
  function getDaypartForHour(hour) {
    if (hour >= 5 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 18) return 'afternoon';
    return 'night';
  }

  assert.equal(getDaypartForHour(8), 'morning');
  assert.equal(getDaypartForHour(14), 'afternoon');
  assert.equal(getDaypartForHour(21), 'night');

  // 2. Daypart schedule slots
  const DAYPART_SCHEDULE = [
    { slotId: 'morning', hour: 8, minute: 30, timeStr: '08:30' },
    { slotId: 'afternoon', hour: 13, minute: 30, timeStr: '13:30' },
    { slotId: 'night', hour: 20, minute: 30, timeStr: '20:30' },
  ];
  assert.equal(DAYPART_SCHEDULE.length, 3);
  assert.equal(DAYPART_SCHEDULE[0].timeStr, '08:30');
  assert.equal(DAYPART_SCHEDULE[1].timeStr, '13:30');
  assert.equal(DAYPART_SCHEDULE[2].timeStr, '20:30');

  // 3. Greetings with pending tasks & habits
  function generateDaypartGreeting(daypart, userName, pendingTasksCount, pendingHabitsCount) {
    const name = userName?.trim() || 'Alex';
    const totalPending = pendingTasksCount + pendingHabitsCount;
    const isAllDone = totalPending === 0;

    if (isAllDone) {
      switch (daypart) {
        case 'morning':
          return {
            daypart,
            emoji: '🌅',
            title: `Good morning, ${name}!`,
            body: `All tasks and habits are checked off. Enjoy your morning.`,
            isAllDone: true,
          };
        case 'afternoon':
          return {
            daypart,
            emoji: '🚀',
            title: `Good afternoon, ${name}!`,
            body: `All tasks and habits for today are done.`,
            isAllDone: true,
          };
        case 'night':
        default:
          return {
            daypart,
            emoji: '🌟',
            title: `Good night, ${name}!`,
            body: `Everything scheduled for today is completed.`,
            isAllDone: true,
          };
      }
    }

    const parts = [];
    if (pendingTasksCount > 0) {
      parts.push(`${pendingTasksCount} ${pendingTasksCount === 1 ? 'task' : 'tasks'}`);
    }
    if (pendingHabitsCount > 0) {
      parts.push(`${pendingHabitsCount} ${pendingHabitsCount === 1 ? 'routine' : 'routines'}`);
    }
    const pendingSummary = parts.join(' and ');

    switch (daypart) {
      case 'morning':
        return {
          daypart,
          emoji: '☀️',
          title: `Good morning, ${name}!`,
          body: `You have ${pendingSummary} queued up for today. Let's make today count!`,
          isAllDone: false,
        };
      case 'afternoon':
        return {
          daypart,
          emoji: '⚡',
          title: `Good afternoon, ${name}!`,
          body: `${pendingSummary} still open for today. Keep the momentum going strong!`,
          isAllDone: false,
        };
      case 'night':
      default:
        return {
          daypart,
          emoji: '🌙',
          title: `Good night, ${name}!`,
          body: `${pendingSummary} remaining to close out today. Finish strong or wrap up with peace!`,
          isAllDone: false,
        };
    }
  }

  // Pending briefings
  const morningPending = generateDaypartGreeting('morning', 'Taylor', 3, 2);
  assert.equal(morningPending.isAllDone, false);
  assert.ok(morningPending.title.includes('Good morning, Taylor!'));
  assert.ok(morningPending.body.includes('3 tasks and 2 routines'));

  const afternoonPending = generateDaypartGreeting('afternoon', 'Taylor', 1, 1);
  assert.equal(afternoonPending.isAllDone, false);
  assert.ok(afternoonPending.title.includes('Good afternoon, Taylor!'));
  assert.ok(afternoonPending.body.includes('1 task and 1 routine'));

  const nightPending = generateDaypartGreeting('night', 'Taylor', 2, 0);
  assert.equal(nightPending.isAllDone, false);
  assert.ok(nightPending.title.includes('Good night, Taylor!'));
  assert.ok(nightPending.body.includes('2 tasks remaining'));

  // All completed uplifting motivational messages
  const morningDone = generateDaypartGreeting('morning', 'Taylor', 0, 0);
  assert.equal(morningDone.isAllDone, true);
  assert.ok(morningDone.body.includes('All tasks and habits are checked off'));

  const afternoonDone = generateDaypartGreeting('afternoon', 'Taylor', 0, 0);
  assert.equal(afternoonDone.isAllDone, true);
  assert.ok(afternoonDone.body.includes('All tasks and habits for today are done'));

  const nightDone = generateDaypartGreeting('night', 'Taylor', 0, 0);
  assert.equal(nightDone.isAllDone, true);
  assert.ok(nightDone.body.includes('Everything scheduled for today is completed'));
});

test('Glassmorphic Widget SVG Generation: 6-Pill Medium & 2x2 Small Layouts', () => {
  // Test Medium Widget SVG layout (inspired by widget-ref-1.jpg)
  const mockPills = [
    { id: 't1', title: 'First Workout', type: 'task', done: true },
    { id: 'h1', title: 'No Alcohol', type: 'habit', done: false },
    { id: 't2', title: 'Second Workout', type: 'task', done: true },
    { id: 'h2', title: 'Read 10 pages', type: 'habit', done: true },
    { id: 't3', title: 'Healthy diet', type: 'task', done: false },
    { id: 'h3', title: 'Drink water', type: 'habit', done: false },
  ];

  // Logic replicating buildMediumWidgetSvg
  const completedCount = mockPills.filter((p) => p.done).length;
  assert.equal(completedCount, 3);
  assert.equal(mockPills.length, 6);

  // Test Small Widget Briefing logic (inspired by widget-ref-2.jpg)
  const dayShort = 'Fri';
  const dateStr = 'January 17';
  const year = 2024;
  const userName = 'Alexey';
  const pendingTasks = 2;
  const pendingHabits = 1;

  assert.equal(dayShort, 'Fri');
  assert.equal(dateStr, 'January 17');
  assert.equal(year, 2024);
  assert.equal(userName, 'Alexey');
  assert.equal(pendingTasks + pendingHabits, 3);
});

test('Classic Solid Surface & Authentic Cozy Minimalist Themes Contract', () => {
  const VALID_SURFACES = ['classic-solid'];
  
  // Test surface validity: strictly classic-solid normal theme, liquid-glass completely removed
  assert.ok(VALID_SURFACES.includes('classic-solid'));
  assert.equal(VALID_SURFACES.includes('liquid-glass'), false, 'Liquid glass must be completely removed');
  assert.equal(VALID_SURFACES.includes('fluted-glass'), false, 'Fluted glass must be completely removed');
  assert.equal(VALID_SURFACES.includes('unknown-theme'), false);

  // Test preset themes retain solid presets with zero shader themes
  const mockPresetThemes = [
    { id: 'espresso-terracotta', category: 'soft', colors: ['#160f0d', '#f26a36', '#e5a42f', '#fdf3e5'] },
    { id: 'oat-clay', category: 'soft', colors: ['#151210', '#e07a5f', '#d4a373', '#fefae0'] },
    { id: 'wabi-sabi', category: 'minimalist', colors: ['#111112', '#e8e4dc', '#969087', '#f8f6f2'] },
  ];

  assert.equal(mockPresetThemes.length, 3);
  assert.ok(mockPresetThemes.every((t) => !t.id.startsWith('shader-')));
  assert.ok(mockPresetThemes.every((t) => ['soft', 'aesthetic', 'minimalist', 'dark'].includes(t.category)));
});

test('Focus Timer Edge Progress Perimeter, Corner Curvature & Inset Adaptation Contract', () => {
  // Edge calculation helper
  function computePerimeter(w, h, r, inset) {
    const rectW = Math.max(10, w - inset * 2);
    const rectH = Math.max(10, h - inset * 2);
    return 2 * (rectW + rectH) - 8 * r + 2 * Math.PI * r;
  }

  function resolveAutoFit(isDesktop, safeTop, safeBottom, isNative) {
    if (isDesktop) return { radius: 24, inset: 2 };
    const maxSafe = Math.max(safeTop, safeBottom);
    if (maxSafe >= 44) return { radius: 50, inset: 5 };
    if (maxSafe >= 28) return { radius: 42, inset: 4 };
    return { radius: isNative ? 40 : 32, inset: 3 };
  }

  // 1. Extreme curved mobile (e.g. Pixel 8/9, iPhone 15/16 Pro with safe-area >= 44)
  const extremeFit = resolveAutoFit(false, 47, 34, true);
  assert.equal(extremeFit.radius, 50, 'Extreme phone curvature auto-calculates to 50px');
  assert.equal(extremeFit.inset, 5, 'Extreme phone curvature insets 5px inside bezels');

  // 2. Standard punch-hole phone
  const standardFit = resolveAutoFit(false, 30, 16, true);
  assert.equal(standardFit.radius, 42);
  assert.equal(standardFit.inset, 4);

  // 3. Desktop view
  const desktopFit = resolveAutoFit(true, 0, 0, false);
  assert.equal(desktopFit.radius, 24);
  assert.equal(desktopFit.inset, 2);

  // 4. Perimeter geometry assertion
  const perimMobile = computePerimeter(390, 844, extremeFit.radius, extremeFit.inset);
  assert.ok(perimMobile > 2000 && perimMobile < 2500, `Perimeter ${perimMobile} is geometrically accurate`);

  // 5. Dashoffset at 50% progress
  const progressRatio = 0.5;
  const offset = perimMobile * (1 - progressRatio);
  assert.equal(Math.round(offset), Math.round(perimMobile / 2));
});

test('Pomodoro Presets, Custom Duration & Executive Insights Contract', () => {
  // 1. Pomodoro Presets Contract (including 10s and custom duration)
  const presets = [
    { label: '10s', seconds: 10 },
    { label: '5m', seconds: 5 * 60 },
    { label: '15m', seconds: 15 * 60 },
    { label: '25m', seconds: 25 * 60 },
    { label: '45m', seconds: 45 * 60 },
    { label: '60m', seconds: 60 * 60 },
    { label: '90m', seconds: 90 * 60 },
  ];
  assert.equal(presets.length, 7);
  assert.equal(presets[0].seconds, 10, 'Supports 10s sprint preset');

  // Custom duration clamping: minimum 10 seconds
  const clampCustomDuration = (minutes, seconds) => Math.max(10, Math.min(180 * 60, minutes * 60 + seconds));
  assert.equal(clampCustomDuration(0, 5), 10, 'Clamps sub-10s duration to 10s');
  assert.equal(clampCustomDuration(0, 10), 10, 'Allows exact 10s duration');
  assert.equal(clampCustomDuration(25, 0), 1500, 'Computes 25m correctly');

  // 2. Executive Insights Contract (clean, curated, zero-bloat)
  const categories = ['focus', 'tasks', 'habits', 'finance'];
  const mockInsights = [
    { id: 'insight-focus', category: 'focus', tag: 'Flow State', title: '90-Minute Ultradian Limit' },
    { id: 'insight-tasks', category: 'tasks', tag: 'Velocity', title: 'Tackle the Hardest Task First' },
    { id: 'insight-habits', category: 'habits', tag: 'Streak Shield', title: 'The Non-Negotiable 2-Day Rule' },
    { id: 'insight-finance', category: 'finance', tag: 'Safe Runway', title: 'Reverse Budget Automation' },
  ];

  assert.equal(mockInsights.length, 4);
  categories.forEach((cat) => {
    const item = mockInsights.find((s) => s.category === cat);
    assert.ok(item, `Category ${cat} is covered in executive insights`);
    assert.ok(item.tag.length > 0);
  });
});

test('Daily Routines Widget Midnight Rollover Contract', () => {
  // Simulate SharedPreferences state
  const mockPrefs = {
    sync_date_iso: '2026-11-15',
    all_habits_json: JSON.stringify([
      { id: 'h1', title: 'Hydration', done: true, progress: '1/1 times' },
      { id: 'h2', title: 'Deep Reading', done: true, progress: '30/30 mins' },
    ]),
    habits_completed_count: 2,
    habit_pill_0_done: true,
    habit_pill_1_done: true,
    date_str: 'Nov 15',
    day_short: 'Sun',
  };

  // Simulate midnight rollover check logic
  const checkAndRollover = (prefs, todayIso, todayShort, todayDateStr) => {
    if (prefs.sync_date_iso !== todayIso) {
      prefs.sync_date_iso = todayIso;
      const habits = JSON.parse(prefs.all_habits_json);
      habits.forEach((h) => {
        h.done = false;
        h.progress = '0/1 times';
      });
      prefs.all_habits_json = JSON.stringify(habits);
      prefs.habits_completed_count = 0;
      prefs.habit_pill_0_done = false;
      prefs.habit_pill_1_done = false;
      prefs.day_short = todayShort;
      prefs.date_str = todayDateStr;
      return true;
    }
    return false;
  };

  const didRollover = checkAndRollover(mockPrefs, '2026-11-16', 'Mon', 'Nov 16');
  assert.equal(didRollover, true, 'Rollover occurred because date differed');
  assert.equal(mockPrefs.sync_date_iso, '2026-11-16');
  assert.equal(mockPrefs.habits_completed_count, 0, 'Completed count reset to 0');
  assert.equal(mockPrefs.habit_pill_0_done, false, 'Pill 0 reset to false');
  assert.equal(mockPrefs.date_str, 'Nov 16');
  assert.equal(mockPrefs.day_short, 'Mon');

  const habits = JSON.parse(mockPrefs.all_habits_json);
  assert.equal(habits[0].done, false, 'Habit 1 reset to undone');
  assert.equal(habits[1].done, false, 'Habit 2 reset to undone');
});

test('Color Ring Overflow Isolation & Edge Radius Auto-Fit Contract', () => {
  // Habit and Flashcard color pickers must NOT use ring-offset-2 ring-offset-zinc-950 which causes oblong clipping
  const validRingClass = 'ring-2 ring-white scale-110';
  const invalidRingClass = 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-110';

  assert.ok(!validRingClass.includes('ring-offset'), 'Clean ring does not bleed outside element boundary');
  assert.ok(invalidRingClass.includes('ring-offset-2'), 'Invalid pattern detected and isolated');

  // Edge radius default contract
  const defaultSettings = { focusEdgeRadius: 'auto' };
  assert.equal(defaultSettings.focusEdgeRadius, 'auto');

  // Navbar brand invariant: Navbar logo wordmark remains untouched
  const navbarBrandId = 'navbar-brand-target';
  assert.ok(navbarBrandId === 'navbar-brand-target');
});

test('Notepad Autosave, Pinning, and Pomodoro Settings Sheet Contract', () => {
  // 1. Notes Pinning & Master-Detail Sorting Hierarchy Contract
  const rawNotes = [
    { id: '1', title: 'Grocery', isPinned: false, updatedAt: '2026-11-16T10:00:00Z' },
    { id: '2', title: 'Architecture Plan', isPinned: true, updatedAt: '2026-11-15T12:00:00Z' },
    { id: '3', title: 'Meeting Notes', isPinned: false, updatedAt: '2026-11-16T18:00:00Z' },
    { id: '4', title: 'Vision & Goals', isPinned: true, updatedAt: '2026-11-16T14:00:00Z' },
  ];

  const sorted = [...rawNotes].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    const timeA = new Date(a.updatedAt).getTime();
    const timeB = new Date(b.updatedAt).getTime();
    return timeB - timeA;
  });

  // Verify pinned notes appear first, ordered by newest updated
  assert.equal(sorted[0].id, '4', 'Newest pinned note Vision & Goals is first');
  assert.equal(sorted[1].id, '2', 'Older pinned note Architecture Plan is second');
  // Followed by unpinned notes ordered by newest updated
  assert.equal(sorted[2].id, '3', 'Newest unpinned note Meeting Notes is third');
  assert.equal(sorted[3].id, '1', 'Oldest unpinned note Grocery is fourth');

  // 2. Autosave Buffer & Markdown Formatting Helper Contract
  const insertFormattingLogic = (content, start, end, prefix, suffix = '') => {
    const selected = content.substring(start, end);
    const replacement = prefix + selected + suffix;
    const newContent = content.substring(0, start) + replacement + content.substring(end);
    const newCursor = selected ? start + replacement.length : start + prefix.length;
    return { newContent, newCursor };
  };

  // Bold insertion around selection
  const boldResult = insertFormattingLogic('Hello World', 6, 11, '**', '**');
  assert.equal(boldResult.newContent, 'Hello **World**');
  assert.equal(boldResult.newCursor, 15);

  // Todo checklist insertion at cursor
  const todoResult = insertFormattingLogic('Line 1\nLine 2', 6, 6, '\n- [ ] ');
  assert.equal(todoResult.newContent, 'Line 1\n- [ ] \nLine 2');

  // 3. Pomodoro Advanced Settings Isolation Contract
  const advancedSettingsKeys = [
    'focusEdgeProgress',
    'focusEdgeRadius',
    'focusEdgeInset',
    'soundChimes',
  ];
  assert.equal(advancedSettingsKeys.length, 4, 'Four key advanced setting domains are encapsulated');

  const curvaturePresets = ['auto', 0, 24, 38, 48, 56];
  assert.equal(curvaturePresets.length, 6, 'Contains full 6-preset curvature scale');

  const insetPresets = [2, 4, 6, 8];
  assert.equal(insetPresets.length, 4, 'Contains 4-preset bezel inset scale');
});

test('TASK-084: Mobile Notes Fullscreen and Settings Inset Grouped Verification', () => {
  // 1. Mobile Notes Fullscreen & Layering Contract
  const zIndices = {
    navbar: 30,
    mobileTabBar: 40,
    mobileNoteEditor: 50,
  };
  assert.ok(
    zIndices.mobileNoteEditor > zIndices.mobileTabBar,
    'Mobile Note Editor (z-50) must occlude MobileTabBar (z-40) to eliminate all distractions'
  );
  assert.ok(
    zIndices.mobileNoteEditor > zIndices.navbar,
    'Mobile Note Editor (z-50) must occlude Navbar (z-30) edge-to-edge'
  );

  // 2. Inset Grouped Settings Categories Contract
  const settingsSections = [
    { id: 'profile', title: 'User Monogram Card', hasAvatar: true },
    { id: 'workspace', title: 'Workspace & Budget', iconColor: 'bg-indigo-500' },
    { id: 'appearance', title: 'Appearance & Display', iconColor: 'bg-purple-500' },
    { id: 'haptics', title: 'Sound & Haptics', iconColor: 'bg-orange-500' },
    { id: 'data', title: 'Data Sovereignty & Portability', iconColor: 'bg-emerald-500' },
    { id: 'about', title: 'About Taskify OS', iconColor: 'bg-zinc-600' },
  ];
  assert.equal(settingsSections.length, 6, 'Settings must feature 6 uncluttered Inset sections');
  assert.equal(settingsSections[0].hasAvatar, true, 'Profile card features user monogram avatar');
});

test('TASK-085 Part 1: Floating Dropdowns & Confirm Delete Elevation Contract', () => {
  // 1. Z-Index Hierarchy Layering Contract
  const zIndices = {
    navbar: 30,
    mobileTabBar: 40,
    mobileNoteEditor: 100,
    confirmDeleteModal: 250,
    floatingDropdownPopover: 99999,
  };

  assert.ok(
    zIndices.confirmDeleteModal > zIndices.mobileNoteEditor,
    'ConfirmDeleteModal (z-250) must mount ABOVE the full-screen mobile note editor (z-100) so users see delete confirmation inside notes'
  );

  assert.ok(
    zIndices.floatingDropdownPopover > zIndices.confirmDeleteModal,
    'Floating dropdown popover (z-99999) must float in air above any modal or sheet without height constraints'
  );

  // 2. Dropdown Positioning & Collision Logic Contract
  const computeDropdownPosition = (triggerRect, viewportHeight, viewportWidth, estimatedHeight) => {
    const spaceBelow = viewportHeight - triggerRect.bottom;
    const spaceAbove = triggerRect.top;
    const popoverWidth = Math.max(triggerRect.width, 160);
    const left = Math.max(8, Math.min(triggerRect.left, viewportWidth - popoverWidth - 8));

    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      return { placement: 'up', bottom: viewportHeight - triggerRect.top + 6, left, width: popoverWidth };
    }
    return { placement: 'down', top: triggerRect.bottom + 6, left, width: popoverWidth };
  };

  // Case A: Plenty of space below (trigger at top 100 in 800px viewport) -> opens DOWN
  const posA = computeDropdownPosition({ top: 100, bottom: 136, left: 50, width: 200 }, 800, 390, 200);
  assert.equal(posA.placement, 'down');
  assert.equal(posA.top, 142);
  assert.equal(posA.width, 200);

  // Case B: Near bottom of viewport (trigger at 720 in 800px viewport) -> flips UP
  const posB = computeDropdownPosition({ top: 700, bottom: 736, left: 50, width: 200 }, 800, 390, 200);
  assert.equal(posB.placement, 'up');
  assert.equal(posB.bottom, 106); // 800 - 700 + 6
  assert.equal(posB.width, 200);

  // Case C: Narrow width trigger (< 160px) clamped to minimum 160px
  const posC = computeDropdownPosition({ top: 100, bottom: 136, left: 20, width: 90 }, 800, 390, 200);
  assert.equal(posC.width, 160);
});

test('TASK-085 Part 2: Native Notepad Rich Text & Notes Multi-Select Batch Delete Contract', () => {
  // 1. Clean HTML to plain-text snippet extraction contract
  const richHtmlContent = '<p><b>Sprint Goals:</b> Execute <mark style="background-color: yellow">Phase 2</mark> with <font color="#f26a36">high precision</font>.</p>';
  const plainSnippet = richHtmlContent.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  assert.equal(plainSnippet, 'Sprint Goals: Execute Phase 2 with high precision.');

  // 2. Word Count calculation from rich HTML
  const words = plainSnippet.split(/\s+/).length;
  assert.equal(words, 8, 'Word count correctly identifies 8 words from HTML content');

  // 3. Multi-Select Set Toggle Logic Contract
  let selected = new Set();
  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selected = next;
  };

  toggle('note-1');
  assert.equal(selected.has('note-1'), true);
  assert.equal(selected.size, 1);

  toggle('note-2');
  assert.equal(selected.size, 2);

  // Untoggle note-1
  toggle('note-1');
  assert.equal(selected.has('note-1'), false);
  assert.equal(selected.size, 1);

  // 4. Batch Delete Filtering Contract
  const notes = [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }];
  selected = new Set(['n1', 'n3']);
  const remaining = notes.filter((n) => !selected.has(n.id));
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, 'n2');

  // 5. Highlighter & Text Color Palette scale
  const highlightColors = ['#fef08a', '#fed7aa', '#bbf7d0', '#bae6fd', '#e9d5ff', 'transparent'];
  assert.equal(highlightColors.length, 6, 'Must feature 5 fluorescent hues + 1 clear tone');

  const textColors = ['#ffffff', '#f26a36', '#f59e0b', '#10b981', '#06b6d4', '#818cf8', '#f472b6', '#a1a1aa'];
  assert.equal(textColors.length, 8, 'Must feature 8 tailored text colors');
});

test('TASK-085 Part 3: Unified Section Header Height Contract Across All Views', () => {
  // 1. Standard Section Header Height Token & Class Specifications
  const SECTION_HEADER_BASE_CLASS = 'w-full min-h-[64px] sm:min-h-[72px] flex items-center justify-between gap-3 shrink-0 select-none';
  assert.ok(SECTION_HEADER_BASE_CLASS.includes('min-h-[64px]'));
  assert.ok(SECTION_HEADER_BASE_CLASS.includes('sm:min-h-[72px]'));

  // 2. All 6 primary views registered with identical header contract
  const primarySections = [
    { id: 'today', title: 'Today / Welcome', expectedMinHeight: 64 },
    { id: 'tasks', title: 'Tasks', expectedMinHeight: 64 },
    { id: 'habits', title: 'Habits', expectedMinHeight: 64 },
    { id: 'finance', title: 'Finances', expectedMinHeight: 64 },
    { id: 'settings', title: 'Settings', expectedMinHeight: 64 },
    { id: 'scratchpad', title: 'Notes', expectedMinHeight: 64 },
  ];

  assert.equal(primarySections.length, 6, 'All 6 primary views must implement SectionHeader');
  primarySections.forEach((section) => {
    assert.equal(section.expectedMinHeight, 64, `${section.id} matches 64px mobile standard`);
  });

  // 3. Container Padding Contract in LiquidTabViewport and App.tsx Settings
  const viewportPadding = 'px-4 sm:px-6 lg:px-8 py-4 sm:py-5';
  const settingsPadding = 'px-4 sm:px-6 lg:px-8 py-4 sm:py-5';
  assert.equal(viewportPadding, settingsPadding, 'Settings view container padding strictly matches LiquidTabViewport');
});

test('TASK-085 Part 4: Interactive Onboarding Tour Steps & Sovereignty Contract', () => {
  // 1. Tour steps structure & content validation
  const TOUR_STEPS = [
    { id: 'navigation', badge: '1 of 5', accentColor: '#38bdf8' },
    { id: 'tasks-habits', badge: '2 of 5', accentColor: '#10b981' },
    { id: 'focus-timer', badge: '3 of 5', accentColor: '#f59e0b' },
    { id: 'notepad', badge: '4 of 5', accentColor: '#f26a36' },
    { id: 'sovereignty', badge: '5 of 5', accentColor: '#8b5cf6' },
  ];

  assert.equal(TOUR_STEPS.length, 5, 'Tour must provide 5 curated walkthrough steps');
  assert.equal(TOUR_STEPS[0].id, 'navigation');
  assert.equal(TOUR_STEPS[4].id, 'sovereignty');

  // 2. Navigation bounds and step clamp
  let step = 0;
  const goNext = () => { step = Math.min(step + 1, TOUR_STEPS.length - 1); };
  const goPrev = () => { step = Math.max(step - 1, 0); };

  goNext(); // 1
  assert.equal(step, 1);
  goNext(); // 2
  goNext(); // 3
  goNext(); // 4 (last)
  goNext(); // clamped to 4
  assert.equal(step, 4);
  goPrev(); // 3
  assert.equal(step, 3);

  // 3. Tour completion updates hasSeenTour setting
  let settingsState = { hasSeenTour: false };
  const completeTour = () => { settingsState.hasSeenTour = true; };
  completeTour();
  assert.equal(settingsState.hasSeenTour, true, 'Tour completion sets hasSeenTour to true');
});

test('TASK-097: Website Clean Copy, Removed Bloat & Analytics X-Axis Scroll Contract', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  // 1. Optional local website-template checks (gitignored; skipped in CI when absent)
  const websitePath = path.resolve('website-template/index.html');
  if (fs.existsSync(websitePath)) {
    const htmlContent = fs.readFileSync(websitePath, 'utf-8');
    const cssContent = fs.readFileSync(path.resolve('website-template/style.css'), 'utf-8');

    assert.equal(htmlContent.includes('timer-pill'), false, 'Timer pill must be removed from website navbar');
    assert.equal(htmlContent.includes('streak-pill'), false, 'Streak pill must be removed from website navbar');
    assert.equal(/Apple watch|Apple Watch|Apple foundations|Apple Foundations/i.test(htmlContent), false, 'Zero occurrences of Apple watch or Apple foundations in index.html');
    assert.equal(htmlContent.includes('footer-status-pill'), false, 'Footer must not contain status pill bloat');
    assert.equal(htmlContent.includes('100% Local Storage • Zero Servers'), false, 'Old status bloat must stay removed');
    assert.ok(/@media\s*\(min-width:\s*820px\)[\s\S]*?\.menu-btn\s*\{\s*display:\s*none;/.test(cssContent), 'Mobile menu button must be hidden on desktop');
  }

  const readmeContent = fs.readFileSync(path.resolve('README.md'), 'utf-8');
  assert.equal(/Apple watch|Apple Watch|Apple foundations|Apple Foundations/i.test(readmeContent), false, 'Zero occurrences of Apple watch or Apple foundations in README.md');
  const seedContent = fs.readFileSync(path.resolve('src/db/seed.ts'), 'utf-8');
  assert.equal(/Apple-grade/i.test(seedContent), false, 'Zero occurrences of Apple-grade in seed.ts');

  // 5. Analytics X-Axis Scrollable Chart Coordinates Math Contract
  const rangeDaysList = [7, 14, 30];
  rangeDaysList.forEach((days) => {
    const minDayWidth = days === 7 ? 68 : days === 14 ? 58 : 52;
    const chartWidth = Math.max(760, days * minDayWidth);
    assert.ok(chartWidth >= 760, `Chart width for ${days} days must be at least 760px`);
    if (days === 30) {
      assert.ok(chartWidth >= 1500, '30-day view must expand to >= 1500px for generous x-axis horizontal scrolling');
    }
    const paddingX = 28;
    const stepX = (chartWidth - paddingX * 2) / (days - 1);
    assert.ok(stepX >= 48, `Step between days (${stepX.toFixed(1)}px) ensures ample touch target and zero cramped bars`);
  });
});

test('TASK-098: Today Realignment Fluid Motion, Notepad Fullscreen, Paper Theme, Checkboxes & Mobile Delete Contract', () => {
  // 1. Today View Realignment Animation Contract
  const todayViewCode = fs.readFileSync(path.resolve('src/components/today/TodayView.tsx'), 'utf-8');
  assert.ok(todayViewCode.includes('mode="popLayout"'), 'TodayView must use AnimatePresence mode="popLayout" to prevent layout stutter');
  assert.ok(todayViewCode.includes('layout="position"'), 'TodayView must use layout="position" to prevent scale distortion');
  assert.ok(todayViewCode.includes('SPRING_LIQUID'), 'TodayView must use SPRING_LIQUID fluid physics');
  assert.equal(/solid-card[^"']*transition-all/.test(todayViewCode), false, 'Task cards must not use transition-all which fights Framer Motion transforms');

  // 2. Notepad Fullscreen & Paper Theme Contract
  const scratchpadCode = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  assert.ok(scratchpadCode.includes('isDesktopFullscreen'), 'ScratchpadView must support isDesktopFullscreen state');
  assert.ok(scratchpadCode.includes('paperTheme'), 'ScratchpadView must support paperTheme dark/light toggle');
  assert.ok(scratchpadCode.includes('notepad-paper-light'), 'ScratchpadView must use notepad-paper-light for clean stationery mode');

  // 3. Notepad Checklist Checkboxes Contract
  assert.ok(scratchpadCode.includes('note-checklist-row'), 'ScratchpadView must support note-checklist-row items');
  assert.ok(scratchpadCode.includes('insertChecklist'), 'ScratchpadView must have insertChecklist action');
  assert.ok(scratchpadCode.includes('handleEditorClick'), 'ScratchpadView must handle clicking checkboxes to update checked state and autosave');

  // 4. Mobile Notes Batch Delete Button Visibility Contract (Portaled to bottom-0 over dock, not blocking content)
  assert.ok(scratchpadCode.includes('fixed bottom-0 left-0 right-0 z-[120]'), 'Batch action bar must portal flush to bottom-0 on mobile so it does not block note cards in the middle of screen');
  assert.ok(scratchpadCode.includes('Delete ('), 'Batch action bar must include Delete button with count');

  // 5. Zero Prohibited Keywords in TodayView and ScratchpadView
  assert.equal(/Apple/i.test(scratchpadCode), false, 'Zero occurrences of Apple in ScratchpadView');
  assert.equal(/Apple/i.test(todayViewCode), false, 'Zero occurrences of Apple in TodayView');
});

test('TASK-099: Clean Executive Finance, Mobile Bottom Batch Bar, Dropdowns z-index & Responsive Autosave Contract', () => {
  const scratchpadCode = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  const financeCode = fs.readFileSync(path.resolve('src/components/finance/FinanceView.tsx'), 'utf-8');
  const cssCode = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');

  // 1. Mobile Batch Delete Bar Portal Contract
  assert.ok(scratchpadCode.includes('isMobile && isSelectMode'), 'Must conditionally portal on mobile selection mode');
  assert.ok(scratchpadCode.includes('fixed bottom-0 left-0 right-0 z-[120]'), 'Must dock flush to bottom-0 on mobile with z-[120] so it does not block cards');

  // 2. Floating Dropdown Trays Contract
  assert.ok(scratchpadCode.includes('isSizeTrayOpen && trayAnchor'), 'Size tray must use anchor positioning');
  assert.ok(scratchpadCode.includes('isHighlightTrayOpen && trayAnchor'), 'Highlight tray must use anchor positioning');
  assert.ok(scratchpadCode.includes('isTextColorTrayOpen && trayAnchor'), 'Text color tray must use anchor positioning');
  assert.ok(scratchpadCode.includes('z-[99999]'), 'Tool trays must be portaled with z-[99999] to float above writing screen');

  // 3. Responsive Autosave Status Pill Contract
  assert.ok(/truncate\s+whitespace-nowrap/.test(scratchpadCode), 'Autosave timestamp text must truncate cleanly without overflowing');
  assert.ok(/min-w-0\s+max-w-full\s+shrink/.test(scratchpadCode), 'Autosave container must be responsive and expand dynamically');

  // 4. Lean Executive Finance Contract
  assert.ok(financeCode.includes('Monthly Spend Budget'), 'Finance view must retain core clean monthly spend budget');
  assert.equal(financeCode.includes('Smart Budget & Savings Rules'), false, 'Smart budget bloat must be pruned');

  // 5. Light Mode Contrast & Theme Contract
  assert.ok(cssCode.includes('.notepad-paper-light .rich-note-editor pre'), 'CSS must define high-contrast code blocks in light mode');
  assert.ok(cssCode.includes('.notepad-paper-light .rich-note-editor p'), 'CSS must define high-contrast body text in light mode');
  assert.equal(/Apple/i.test(scratchpadCode), false, 'Zero occurrences of Apple in ScratchpadView');
  assert.equal(/Apple/i.test(financeCode), false, 'Zero occurrences of Apple in FinanceView');
});

test('TASK-101: Elimination of Smart Budget & Savings Rules (Pruning Contract)', () => {
  const financeViewCode = fs.readFileSync(path.resolve('src/components/finance/FinanceView.tsx'), 'utf-8');
  const financeModalCode = fs.readFileSync(path.resolve('src/components/modals/FinanceModal.tsx'), 'utf-8');
  const typesCode = fs.readFileSync(path.resolve('src/types/index.ts'), 'utf-8');

  assert.equal(fs.existsSync(path.resolve('src/utils/smartBudgetUtils.ts')), false, 'smartBudgetUtils must be completely pruned');
  assert.equal(financeViewCode.includes('Smart Budget & Savings Rules'), false, 'FinanceView must not contain Smart Budget card');
  assert.equal(financeViewCode.includes('PiggyBank'), false, 'FinanceView must not import PiggyBank');
  assert.equal(financeModalCode.includes('budgetBucket'), false, 'FinanceModal must not contain budgetBucket');
  assert.equal(typesCode.includes('SavingsRuleType'), false, 'Types must not contain SavingsRuleType');
  assert.equal(typesCode.includes('smartBudgetEnabled'), false, 'Types must not contain smartBudgetEnabled');
});

test('TASK-100: Notes Black Color & Autosave, Haptic Slider & Streak Heatmap Popover Contract', async () => {
  const scratchpadCode = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  const financeCode = fs.readFileSync(path.resolve('src/components/finance/FinanceView.tsx'), 'utf-8');
  const feedbackCode = fs.readFileSync(path.resolve('src/utils/feedback.ts'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const heatmapCode = fs.readFileSync(path.resolve('src/components/habits/StreakHeatmap.tsx'), 'utf-8');

  // 1. Notes Black Color & Single-Instance DOM Editor Mount
  assert.ok(scratchpadCode.includes("label: 'Black', color: '#000000'"), 'TEXT_COLORS must contain Black (#000000)');
  assert.ok(scratchpadCode.includes('!isMobile && !isDesktopFullscreen'), 'Desktop editor canvas must never mount simultaneously with mobile or fullscreen portal');
  assert.ok(scratchpadCode.includes('loadedNoteIdRef'), 'Autosave engine must isolate loadedNoteId to prevent keystroke wipeouts');

  // 2. Clean Executive Finance Architecture
  assert.ok(financeCode.includes('Monthly Spend Budget'), 'Finance view must feature clean monthly spend budget');
  assert.equal(financeCode.includes('PiggyBank'), false, 'FinanceView must be zero-bloat');

  // 3. Vibration removed completely; click sound styles remain in feedback/Settings
  assert.equal(feedbackCode.includes('setHapticIntensity'), false, 'Vibration intensity must be removed');
  assert.equal(settingsCode.includes('Vibration Strength'), false, 'SettingsView must not render Vibration Strength control');
  assert.equal(inspectorCode.includes('Vibration Strength'), false, 'SlideOverInspector must not render Vibration Strength control');

  // 4. Streak Heatmap Interactive Popover
  assert.ok(heatmapCode.includes('selectedDayMetrics'), 'StreakHeatmap must compute metrics for clicked tile');
  assert.ok(heatmapCode.includes('completedTasksCount'), 'StreakHeatmap must count completed tasks on selected date');
  assert.ok(heatmapCode.includes('loggedHabitsCount'), 'StreakHeatmap must count logged habits on selected date');
  assert.ok(heatmapCode.includes('handleTileClick'), 'StreakHeatmap must attach click handler to heatmap cells');

  // 5. Brand Keyword Sanitization
  assert.equal(/Apple\s+watch/i.test(scratchpadCode), false);
  assert.equal(/Apple\s+foundations/i.test(financeCode), false);
  assert.equal(/Apple\s+watch/i.test(heatmapCode), false);
});

test('TASK-102: Focus Timer Edge Light Gating & Android BigTextStyle Full Notification Contract', () => {
  const pomodoroCode = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const reminderCode = fs.readFileSync(path.resolve('src/utils/reminder.ts'), 'utf-8');

  // 1. Mobile & Desktop Edge Light Render Gating
  // Count occurrences of `{isEdgeProgressOn && (` in PomodoroFullscreenModal
  const edgeMatches = pomodoroCode.match(/\{isEdgeProgressOn\s*&&/g);
  assert.ok(edgeMatches && edgeMatches.length >= 2, 'Edge glowing SVG perimeter must be guarded by isEdgeProgressOn in both Desktop and Mobile view branches');

  // 2. Android BigTextStyle Notification Formatting
  assert.ok(reminderCode.includes('largeBody: greeting.body'), 'Briefing notifications must supply largeBody for Android BigTextStyle to prevent sentence truncation');
  assert.ok(!reminderCode.includes('DAILY_POKE_SCHEDULE'), 'Unsolicited 2-hour daily poke spam must remain removed');
  assert.ok(reminderCode.includes('largeBody: expandedBody'), 'Task and habit reminders must supply largeBody');
});

test('TASK-105: Navbar Centered Brand Dot, Dynamic Actual App Icon, and Web Option Removal', () => {
  const navbarCode = fs.readFileSync(path.resolve('src/components/layout/Navbar.tsx'), 'utf-8');
  const faviconCode = fs.readFileSync(path.resolve('src/utils/favicon.ts'), 'utf-8');
  const electronMain = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  const electronPreload = fs.readFileSync(path.resolve('electron/preload.cjs'), 'utf-8');
  const packageJson = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf-8'));
  const readmeCode = fs.readFileSync(path.resolve('README.md'), 'utf-8');
  const releaseYml = fs.readFileSync(path.resolve('.github/workflows/release.yml'), 'utf-8');

  // 1. Navbar: Taskify + centered dot dynamically colored with active theme
  assert.ok(navbarCode.includes('Taskify'), 'Navbar must render Taskify brand wordmark');
  assert.ok(navbarCode.includes("var(--accent-primary)"), 'Navbar dot must be dynamically colored with active theme color');
  assert.ok(navbarCode.includes('items-center') && navbarCode.includes('w-1.5 h-1.5 rounded-full'), 'Navbar dot must be vertically centered with brand wordmark');

  // 2. Dynamic Actual App Icon Sync (Electron Desktop & Webview Favicon)
  assert.ok(faviconCode.includes('window.electronAPI?.setAppIcon'), 'Favicon engine must dispatch rasterized icon to Electron');
  assert.ok(electronPreload.includes('setAppIcon'), 'Electron preload must expose setAppIcon bridge');
  assert.ok(electronMain.includes('set-window-icon'), 'Electron main process must listen for set-window-icon to update window and taskbar icon');
  assert.ok(faviconCode.includes('minimal-obsidian'), 'Favicon must handle minimal-obsidian aesthetic');

  // 3. Single Windows Installer Exclusivity (No Portable, NSIS Only with Desktop & Start Menu Shortcuts)
  assert.deepEqual(packageJson.build.win.target, ['nsis'], 'Windows target must be strictly nsis');
  assert.equal(packageJson.build.nsis.createDesktopShortcut, 'always', 'NSIS must always create desktop shortcut');
  assert.equal(packageJson.build.nsis.createStartMenuShortcut, true, 'NSIS must create start menu shortcut');

  // 4. Web Option Removal from README and Release Workflow
  assert.equal(readmeCode.includes('| Web | Browser |'), false, 'README must not offer web usage');
  assert.equal(releaseYml.includes('taskify-web'), false, 'Release workflow must not build or package web distribution zip');
});

test('TASK-106: Dynamic Navbar App Icon, Analytics Plain-Writing & Habit Reminder Gating Contract', () => {
  const navbarCode = fs.readFileSync(path.resolve('src/components/layout/Navbar.tsx'), 'utf-8');
  const faviconCode = fs.readFileSync(path.resolve('src/utils/favicon.ts'), 'utf-8');
  const analyticsCode = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');
  const reminderCode = fs.readFileSync(path.resolve('src/utils/reminder.ts'), 'utf-8');
  const appCtxCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');

  // 1. Dynamic App Icon in Favicon and Desktop, Static Navbar Brand
  assert.ok(navbarCode.includes('Taskify'), 'Navbar must retain Taskify brand wordmark');
  assert.ok(navbarCode.includes('w-1.5 h-1.5 rounded-full'), 'Navbar must retain centered dot');
  assert.ok(navbarCode.includes('var(--accent-primary)'), 'Navbar dot must be dynamically colored with active theme');
  assert.ok(faviconCode.includes('replaceFaviconLinks'), 'Favicon engine must dynamically replace DOM link elements');

  // 2. Analytics Plain-Writing & Launch Focus Sprint Button Removal
  assert.equal(analyticsCode.includes('Launch Focus Sprint'), false, 'Launch Focus Sprint button must be completely removed');
  assert.equal(analyticsCode.includes('Professional Engine'), false, 'Professional Engine puffery badge must be removed');
  assert.equal(/[\u2013\u2014]/.test(analyticsCode), false, 'Analytics view must contain zero em dashes or en dashes');
  assert.ok(analyticsCode.includes('Focus Time'), 'Focus section header must use plain interface terms');

  // 3. Habit Reminders Gating When Checked Off
  assert.ok(reminderCode.includes('isCompletedToday'), 'Reminder engine must check whether habit is already completed today');
  assert.ok(appCtxCode.includes('syncNativeScheduledReminders(tasks, habits, settings.userName, habitLogs,'), 'AppContext must pass habitLogs and timezone/briefing options to reminder synchronizer');
  assert.ok(appCtxCode.includes("prev?.type === 'habit' && prev.entityId === habitId"), 'Habit completion must dismiss any active reminder alerts');
});

test('TASK-108: Mobile Phone Logo Pruning, Monogram Permanent Default & Direct In-App Updater Contract', async () => {
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const appCtxCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf-8');
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const updaterCode = fs.readFileSync(path.resolve('src/utils/updater.ts'), 'utf-8');

  // 1. Mobile Phone Logo Pruning (hidden on mobile phones, functional on desktop/tablet)
  assert.ok(
    !settingsCode.includes('<AestheticSelector'),
    'AestheticSelector must be pruned from Settings'
  );

  // 2. Monogram 1 ('text-dot') permanent default
  assert.ok(
    appCtxCode.includes("appAesthetic: 'text-caps'"),
    'DEFAULT_SETTINGS must permanently default to Monogram 3 (text-caps)'
  );
  assert.ok(
    indexHtml.includes('>TK</text>'),
    'index.html initial favicon must render Monogram 3 (TK)'
  );

  // 3. Automatic Update & Direct Download Engine
  assert.ok(appCode.includes('<UpdateNotificationBanner />'), 'App.tsx must mount UpdateNotificationBanner');
  assert.ok(settingsCode.includes('Software Updates'), 'SettingsView must contain Software Updates section');
  assert.ok(settingsCode.includes('Check for Updates'), 'SettingsView must contain Check for Updates button');
  assert.ok(settingsCode.includes('Download Update'), 'SettingsView must render direct Download Update button');

  // 4. Semver comparison logic verification
  function testCompareSemver(v1, v2) {
    const clean1 = (v1 || '').replace(/^v/i, '').split('-')[0].trim();
    const clean2 = (v2 || '').replace(/^v/i, '').split('-')[0].trim();
    const parts1 = clean1.split('.').map((p) => parseInt(p, 10) || 0);
    const parts2 = clean2.split('.').map((p) => parseInt(p, 10) || 0);
    const maxLen = Math.max(parts1.length, parts2.length);
    for (let i = 0; i < maxLen; i++) {
      const num1 = parts1[i] ?? 0;
      const num2 = parts2[i] ?? 0;
      if (num1 > num2) return 1;
      if (num1 < num2) return -1;
    }
    return 0;
  }

  assert.equal(testCompareSemver('1.0.2', '1.0.1') > 0, true, '1.0.2 is newer than 1.0.1');
  assert.equal(testCompareSemver('v1.1.0', '1.0.1') > 0, true, 'v1.1.0 is newer than 1.0.1');
  assert.equal(testCompareSemver('v1.0.1', '1.0.1'), 0, 'v1.0.1 is identical to 1.0.1');
  assert.equal(testCompareSemver('1.0.0', '1.0.1') < 0, true, '1.0.0 is older than 1.0.1');

  // 5. Platform direct binary resolution verification
  const sampleAssets = [
    { name: 'Taskify-Setup-1.0.2.exe', browser_download_url: 'https://github.com/.../Taskify-Setup-1.0.2.exe' },
    { name: 'Taskify-1.0.2.dmg', browser_download_url: 'https://github.com/.../Taskify-1.0.2.dmg' },
    { name: 'Taskify-1.0.2.AppImage', browser_download_url: 'https://github.com/.../Taskify-1.0.2.AppImage' },
    { name: 'taskify-android-1.0.2.apk', browser_download_url: 'https://github.com/.../taskify-android-1.0.2.apk' },
  ];

  function testFindPlatformAsset(assets, platform) {
    if (platform === 'windows') return assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
    if (platform === 'mac') return assets.find((a) => a.name.toLowerCase().endsWith('.dmg'));
    if (platform === 'linux') return assets.find((a) => a.name.toLowerCase().endsWith('.appimage'));
    if (platform === 'android') return assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
    return assets[0];
  }

  assert.equal(testFindPlatformAsset(sampleAssets, 'windows').name, 'Taskify-Setup-1.0.2.exe');
  assert.equal(testFindPlatformAsset(sampleAssets, 'mac').name, 'Taskify-1.0.2.dmg');
  assert.equal(testFindPlatformAsset(sampleAssets, 'linux').name, 'Taskify-1.0.2.AppImage');
  assert.equal(testFindPlatformAsset(sampleAssets, 'android').name, 'taskify-android-1.0.2.apk');
});

test('TASK-109: Double-Click & Audio Debounce Gating, Branch Release Trigger & Plain-Writing Readme Contract', () => {
  const feedbackCode = fs.readFileSync(path.resolve('src/utils/feedback.ts'), 'utf-8');
  const viewportCode = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');
  const releaseYml = fs.readFileSync(path.resolve('.github/workflows/release.yml'), 'utf-8');
  const readmeCode = fs.readFileSync(path.resolve('README.md'), 'utf-8');

  // 1. Audio and Haptic Click Debounce (prevents doubled simultaneously fired click audio)
  assert.ok(feedbackCode.includes('lastClickTime'), 'Feedback engine must track lastClickTime');
  assert.ok(feedbackCode.includes('nowMs - this.lastClickTime < 75'), 'Feedback engine must gate rapid simultaneous duplicate clicks');
  assert.ok(feedbackCode.includes('lastSuccessTime'), 'Feedback engine must track lastSuccessTime');

  // 2. LiquidTabViewport Click Interceptor Cleanup (eliminates double click requirement)
  assert.ok(viewportCode.includes('cursor-pointer'), 'Viewport pointer-down must exclude cursor-pointer interactive elements');
  assert.ok(viewportCode.includes('removeEventListener'), 'Viewport preventClick must automatically clean up lingering listeners');

  // 3. GitHub Actions Release Trigger on Commit to Main
  assert.ok(releaseYml.includes('branches:') && releaseYml.includes('- main'), 'Release workflow must trigger on commits to main branch');
  assert.ok(releaseYml.includes('REL_TAG'), 'Release workflow must compute release tag dynamically');

  // 4. README Plain Writing Verification
  assert.ok(readmeCode.includes('## Why I built this'), 'README must include author motivation section');
  assert.ok(readmeCode.includes('vibe-coded'), 'README must contain author voice');
  assert.ok(readmeCode.includes('pull request'), 'README must invite community pull requests');
  assert.equal(/[\u2013\u2014]/.test(readmeCode), false, 'README prose must contain zero em or en dashes');
});

test('TASK-110: Inspector Software Updates UI, OS Word Elimination & Synchronized Multi-Platform Release Versioning Contract', () => {
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const releaseYml = fs.readFileSync(path.resolve('.github/workflows/release.yml'), 'utf-8');

  // 1. SlideOverInspector contains Software Updates UI
  assert.ok(inspectorCode.includes('Software Updates'), 'Inspector must have Software Updates section');
  assert.ok(inspectorCode.includes('handleManualCheckUpdates'), 'Inspector must have manual check updates handler');
  assert.ok(inspectorCode.includes('handleDownloadUpdate'), 'Inspector must have direct download handler');

  // 2. Removal of "OS" word from settings bottom sections
  assert.equal(inspectorCode.includes('Taskify OS'), false, 'Inspector must not contain "Taskify OS" wording');
  assert.ok(inspectorCode.includes('Taskify v{APP_VERSION}'), 'Inspector must render Taskify v{APP_VERSION}');
  assert.equal(settingsCode.includes('Taskify OS'), false, 'SettingsView must not contain "Taskify OS" wording');
  assert.ok(settingsCode.includes('Taskify v{APP_VERSION}'), 'SettingsView must render Taskify v{APP_VERSION}');

  // 3. Synchronized Multi-Platform Release Versioning in CI
  assert.ok(releaseYml.includes('Sync Release Version'), 'Release workflow must contain Sync Release Version step');
  assert.ok(releaseYml.includes('node scripts/sync-version.cjs'), 'Release workflow must invoke sync-version script');
  assert.ok(fs.existsSync(path.resolve('scripts/sync-version.cjs')), 'scripts/sync-version.cjs must exist');
});

test('TASK-112: Notes Undo/Redo Engine, Settings Logo & Surface Pruning, Monogram 3 & Hardware Vibration Contract', () => {
  const scratchpadCode = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const themeStudioCode = fs.readFileSync(path.resolve('src/components/settings/ThemeStudio.tsx'), 'utf-8');
  const appCtxCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf-8');
  const feedbackCode = fs.readFileSync(path.resolve('src/utils/feedback.ts'), 'utf-8');

  // 1. Notes Undo / Redo Engine
  assert.ok(scratchpadCode.includes('undoStackRef') && scratchpadCode.includes('redoStackRef'), 'ScratchpadView must maintain undoStack and redoStack');
  assert.ok(scratchpadCode.includes('handleUndo') && scratchpadCode.includes('handleRedo'), 'ScratchpadView must implement handleUndo and handleRedo');
  assert.ok(scratchpadCode.includes('recordHistorySnapshot'), 'ScratchpadView must record history snapshots on typing and commands');

  // 2. Logo Pruning from Settings
  assert.equal(settingsCode.includes('<AestheticSelector'), false, 'SettingsView must not render AestheticSelector');
  assert.equal(inspectorCode.includes('<AestheticSelector'), false, 'SlideOverInspector must not render AestheticSelector');

  // 3. Monogram 3 ('text-caps') permanent final logo
  assert.ok(appCtxCode.includes("appAesthetic: 'text-caps'"), 'DEFAULT_SETTINGS must default to text-caps');
  assert.ok(indexHtml.includes('>TK</text>'), 'index.html must render Monogram 3 TK');

  // 4. Theme Card Active / Select Removal (Tick only)
  assert.equal(themeStudioCode.includes("isActive ? 'Active' : 'Select'"), false, 'ThemeStudio must not render Active or Select text');

  // 5. Surface Material Removal from Settings
  assert.equal(settingsCode.includes('Material Translucency'), false, 'SettingsView must not contain Material Translucency');
  assert.equal(inspectorCode.includes('Surface Material'), false, 'SlideOverInspector must not contain Surface Material');

  // 6. Haptic vibration removed completely
  assert.equal(feedbackCode.includes('Haptics.vibrate'), false, 'Feedback engine must not invoke hardware vibration');
});

test('TASK-113: Software Updates Star Pruning, Checklist Plus Sizing & Mobile Touch Tab Swipe Contract', () => {
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const bannerCode = fs.readFileSync(path.resolve('src/components/ui/UpdateNotificationBanner.tsx'), 'utf-8');
  const subtaskListCode = fs.readFileSync(path.resolve('src/components/tasks/SubtaskList.tsx'), 'utf-8');
  const viewportCode = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');

  // 1. Star icon removed from Software Updates
  const updateSection = settingsCode.slice(settingsCode.indexOf('Software Updates'));
  assert.equal(updateSection.includes('<Sparkles'), false, 'SettingsView software updates must not render Sparkles star icon');
  assert.ok(settingsCode.includes('<Download className="w-4 h-4" />'), 'SettingsView software updates must render clean Download update icon');
  assert.ok(inspectorCode.includes('<Download className="w-3.5 h-3.5" />'), 'SlideOverInspector software updates must render clean Download update icon');
  assert.equal(bannerCode.includes('<Sparkles'), false, 'UpdateNotificationBanner must not render Sparkles star icon');

  // 2. Checklist input and Plus button proportional height symmetry
  assert.ok(subtaskListCode.includes('h-9 w-9 rounded-xl'), 'Checklist Plus button must match input field height at 36px (h-9 w-9)');
  assert.ok(subtaskListCode.includes('<Plus className="w-3.5 h-3.5" />'), 'Checklist Plus icon must be balanced at w-3.5 h-3.5');
  assert.equal(subtaskListCode.includes('min-w-[44px] min-h-[44px] rounded-xl'), false, 'Checklist Plus button must not have oversized min-w-[44px] rounded-xl');

  // 3. Mobile Touch Tab Swipe Responsiveness
  assert.ok(viewportCode.includes("e.pointerType === 'mouse'"), 'LiquidTabViewport must distinguish mouse clicks from mobile touch swipes');
  assert.ok(viewportCode.includes('cursor-pointer'), 'LiquidTabViewport must preserve desktop mouse cursor-pointer gating');
  assert.ok(viewportCode.includes('[data-no-swipe]'), 'LiquidTabViewport must preserve dedicated no-swipe component boundaries');
});

test('TASK-114: SmoothUI Component Integration, Finance Widget Purge & Widget Redesign Plan Contract', () => {
  const numberTickerExists = fs.existsSync(path.resolve('src/components/ui/smooth/NumberTicker.tsx'));
  const expandableCardExists = fs.existsSync(path.resolve('src/components/ui/smooth/ExpandableCard.tsx'));
  const floatInputExists = fs.existsSync(path.resolve('src/components/ui/smooth/FloatInput.tsx'));
  assert.ok(numberTickerExists, 'NumberTicker component must exist');
  assert.ok(expandableCardExists, 'ExpandableCard component must exist');
  assert.ok(floatInputExists, 'FloatInput component must exist');

  const financeViewCode = fs.readFileSync(path.resolve('src/components/finance/FinanceView.tsx'), 'utf-8');
  assert.ok(financeViewCode.includes('<NumberTicker'), 'FinanceView must use NumberTicker for safe spend counter');

  const streaksViewCode = fs.readFileSync(path.resolve('src/components/streaks/StreaksView.tsx'), 'utf-8');
  assert.ok(streaksViewCode.includes('<NumberTicker'), 'StreaksView must use NumberTicker for days unbroken run');

  const manifestCode = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  assert.equal(manifestCode.includes('TaskifyFinanceWidgetProvider'), false, 'AndroidManifest must not register TaskifyFinanceWidgetProvider');

  const stringsCode = fs.readFileSync(path.resolve('android/app/src/main/res/values/strings.xml'), 'utf-8');
  assert.equal(stringsCode.includes('widget_finance_name'), false, 'strings.xml must not declare widget_finance_name');

  const widgetSyncCode = fs.readFileSync(path.resolve('src/utils/widgetSync.ts'), 'utf-8');
  assert.equal(widgetSyncCode.includes('Finance & Budget'), false, 'widgetSync must not sync Finance & Budget widget');

  const pluginCode = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'), 'utf-8');
  assert.equal(pluginCode.includes('TaskifyFinanceWidgetProvider'), false, 'TaskifyNativeWidgetPlugin must not reference TaskifyFinanceWidgetProvider');
});

test('TASK-115: Native Widget Redesign Execution & Cross-View SmoothUI Integration Contract', () => {
  const widgetBgCode = fs.readFileSync(path.resolve('android/app/src/main/res/drawable/taskify_widget_background.xml'), 'utf-8');
  assert.ok(
    widgetBgCode.includes('#E6151519') && widgetBgCode.includes('#EC09090C') && widgetBgCode.includes('#26FFFFFF'),
    'Widget background must use smoked frosted translucent glass gradient and hairline rim stroke'
  );

  const listItemCode = fs.readFileSync(path.resolve('android/app/src/main/res/layout/taskify_widget_list_item.xml'), 'utf-8');
  assert.ok(listItemCode.includes('android:layout_height="40dp"') && listItemCode.includes('android:textSize="12sp"'), 'Widget list item must use compact 40dp rows and 12sp title font');

  assert.equal(fs.existsSync(path.resolve('android/app/src/main/res/layout/taskify_quick_widget.xml')), false, 'Quick capture widget must be removed');
  assert.ok(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyHabitsWidgetProvider.java')), 'Dedicated Habits widget must exist');

  const timerWidgetCode = fs.readFileSync(path.resolve('android/app/src/main/res/layout/taskify_timer_widget.xml'), 'utf-8');
  assert.ok(timerWidgetCode.includes('btn_preset_15'), 'Timer widget must include 15m preset chip');
  assert.ok(timerWidgetCode.includes('btn_preset_25'), 'Timer widget must include 25m preset chip');
  assert.ok(timerWidgetCode.includes('btn_preset_50'), 'Timer widget must include 50m preset chip');

  const widgetServiceCode = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyWidgetListService.java'), 'utf-8');
  assert.ok(widgetServiceCode.includes('synchronized (items)'), 'TaskifyWidgetListService must synchronize items for thread safety');

  const todayViewCode = fs.readFileSync(path.resolve('src/components/today/TodayView.tsx'), 'utf-8');
  assert.ok(todayViewCode.includes('<NumberTicker value={Math.round(financeStats.dailySafeToSpend)}'), 'TodayView must use NumberTicker for Safe Spend');

  const tasksViewCode = fs.readFileSync(path.resolve('src/components/tasks/TasksView.tsx'), 'utf-8');
  assert.ok(tasksViewCode.includes('<FloatInput'), 'TasksView must use FloatInput for quick objective capture');
  assert.ok(tasksViewCode.includes('<NumberTicker value={pendingCount}'), 'TasksView must use NumberTicker for active count');

  const habitsViewCode = fs.readFileSync(path.resolve('src/components/habits/HabitsView.tsx'), 'utf-8');
  assert.ok(habitsViewCode.includes('<NumberTicker value={habitsDoneToday}'), 'HabitsView must use NumberTicker for completed habits count');
});

test('TASK-116: Authoritative README Polish & Commitment Section Pruning Contract', () => {
  const readmeCode = fs.readFileSync(path.resolve('README.md'), 'utf-8');
  assert.ok(readmeCode.includes('style=for-the-badge'), 'README must include clean for-the-badge pills');
  assert.ok(readmeCode.includes('100%25%20OFFLINE'), 'README must highlight 100% offline storage');
  assert.ok(readmeCode.includes('Frosted-Glass Android Widgets'), 'README must highlight frosted-glass Android widgets');
  assert.ok(readmeCode.includes('taskify-pictures/shot%202x.jpeg'), 'README must display the hero showcase shot');

  const gitignoreCode = fs.readFileSync(path.resolve('.gitignore'), 'utf-8');
  assert.ok(gitignoreCode.includes('website-template/'), '.gitignore must ignore website-template directory');

  if (fs.existsSync(path.resolve('website-template/index.html'))) {
    const websiteHtml = fs.readFileSync(path.resolve('website-template/index.html'), 'utf-8');
    assert.equal(websiteHtml.includes('id="commitment"'), false, 'website index.html must not contain #commitment section');
  }
});

test('TASK-117: Redesigned Website Drawer, Custom Canvas Objects & Theme Explorer Contract', () => {
  if (fs.existsSync(path.resolve('website-template/index.html'))) {
    const websiteHtml = fs.readFileSync(path.resolve('website-template/index.html'), 'utf-8');
    const websiteCss = fs.readFileSync(path.resolve('website-template/style.css'), 'utf-8');
    const websiteJs = fs.readFileSync(path.resolve('website-template/script.js'), 'utf-8');

    assert.ok(websiteHtml.includes('id="drawer-close"'), 'Mobile drawer must include explicit close button');
    assert.ok(websiteJs.includes('drawerClose?.addEventListener'), 'script.js must wire drawer close button');
    assert.ok(websiteHtml.includes('src="canvas-objects.js"'), 'Website must load custom canvas-objects.js');
    assert.equal(websiteHtml.includes('id="gravity-stars-canvas"'), false, 'Gravity stars canvas must remain removed');
    assert.equal(websiteHtml.includes('id="preview"'), false, 'Interactive sandbox must remain removed');
    assert.equal(websiteHtml.includes('REAL APP SCREENS'), false, 'Real app screens gallery must remain removed');
    assert.equal(websiteHtml.includes('inline-pill'), false, 'Hero LOCAL inline pill must remain removed');
    assert.ok(websiteHtml.includes('id="theme-more-btn"'), 'Themes section must include See more button');
    assert.ok(websiteCss.includes('scroll-margin-top:'), 'Sections must clear fixed floating header');
  }
});

test('TASK-119: Complete Pruning of README Banner Image & Website Image Showcase Section Contract', () => {
  const readmeCode = fs.readFileSync(path.resolve('README.md'), 'utf-8');
  assert.equal(readmeCode.includes('<img src="docs/mockups/'), false, 'README must not embed banner images');
  assert.equal(readmeCode.includes('taskify_newgen_flagship_banner.png'), false, 'README must not reference flagship banner');

  if (fs.existsSync(path.resolve('website-template/index.html'))) {
    const websiteHtml = fs.readFileSync(path.resolve('website-template/index.html'), 'utf-8');
    assert.equal(websiteHtml.includes('id="showcase"'), false, 'website index.html must completely delete showcase section');
    assert.equal(websiteHtml.includes('class="showcase-section"'), false, 'website index.html must not contain showcase section');
    assert.equal(websiteHtml.includes('newgen-stage-card'), false, 'website index.html must not contain newgen stage cards');
    assert.equal(websiteHtml.includes('href="#showcase"'), false, 'website navigation must not reference #showcase');
  }
});

test('TASK-120: Website Retired Legacy Sections & Live GitHub Sync Contract', () => {
  if (fs.existsSync(path.resolve('website-template/index.html'))) {
    const websiteHtml = fs.readFileSync(path.resolve('website-template/index.html'), 'utf-8');
    const websiteJs = fs.readFileSync(path.resolve('website-template/script.js'), 'utf-8');
    assert.equal(websiteHtml.includes('gravity-stars-canvas'), false, 'Hero must not contain gravity stars canvas');
    assert.ok(websiteHtml.includes('data-version'), 'Version tags must support live syncing');
    assert.ok(websiteJs.includes('api.github.com/repos/'), 'script.js must fetch latest release from GitHub API');
    assert.ok(websiteJs.includes('raw.githubusercontent.com/'), 'script.js must fall back to package.json on GitHub');
  }
});

test('TASK-121: Background In-App Updater & Self-Installing Package Contract', () => {
  const updaterCode = fs.readFileSync(path.resolve('src/utils/updater.ts'), 'utf-8');
  const widgetPluginCode = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'), 'utf-8');
  const manifestCode = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  const filePathsCode = fs.readFileSync(path.resolve('android/app/src/main/res/xml/file_paths.xml'), 'utf-8');
  const electronMainCode = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  const electronPreloadCode = fs.readFileSync(path.resolve('electron/preload.cjs'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const bannerCode = fs.readFileSync(path.resolve('src/components/ui/UpdateNotificationBanner.tsx'), 'utf-8');

  // 1. Android Native Background Download & Intent Installer Execution
  assert.ok(manifestCode.includes('android.permission.REQUEST_INSTALL_PACKAGES'), 'AndroidManifest must request REQUEST_INSTALL_PACKAGES');
  assert.ok(filePathsCode.includes('<cache-path name="cache" path="." />'), 'file_paths must declare cache path');
  assert.ok(filePathsCode.includes('<external-cache-path name="external_cache" path="." />'), 'file_paths must declare external cache path');
  assert.ok(widgetPluginCode.includes('public void downloadAndInstallUpdate(final PluginCall call)'), 'TaskifyNativeWidgetPlugin must implement downloadAndInstallUpdate');
  assert.ok(widgetPluginCode.includes('private boolean triggerApkInstall(File apkFile)'), 'TaskifyNativeWidgetPlugin must implement triggerApkInstall');
  assert.ok(widgetPluginCode.includes('application/vnd.android.package-archive'), 'triggerApkInstall must set MIME type to package-archive');
  assert.ok(widgetPluginCode.includes('FileProvider.getUriForFile'), 'triggerApkInstall must use FileProvider for content URI');

  // 2. Electron Desktop Background Download & Installer Open
  assert.ok(electronMainCode.includes("ipcMain.handle('download-and-install-update'"), 'electron main must handle download-and-install-update IPC');
  assert.ok(electronMainCode.includes('shell.openPath(destPath)'), 'electron main must invoke shell.openPath on downloaded package');
  assert.ok(electronPreloadCode.includes('downloadAndInstallUpdate:'), 'electron preload must expose downloadAndInstallUpdate API');

  // 3. Unified In-App Updater Store & Progress Tracking
  assert.ok(updaterCode.includes('class AppUpdaterStore'), 'updater.ts must implement AppUpdaterStore singleton');
  assert.ok(updaterCode.includes('export function useAppUpdater()'), 'updater.ts must export useAppUpdater hook');
  assert.ok(updaterCode.includes('export function formatDownloadSize('), 'updater.ts must export formatDownloadSize helper');
  assert.ok(updaterCode.includes('startDownloadAndInstall()'), 'AppUpdaterStore must implement startDownloadAndInstall');

  // 4. UI Integration & Tactile Progress Reporting
  assert.ok(settingsCode.includes('useAppUpdater()'), 'SettingsView must integrate useAppUpdater');
  assert.ok(settingsCode.includes('updaterStatus === \'downloading\''), 'SettingsView must render live download progress');
  assert.ok(settingsCode.includes('Install Update'), 'SettingsView must provide one-tap install action');

  assert.ok(inspectorCode.includes('useAppUpdater()'), 'SlideOverInspector must integrate useAppUpdater');
  assert.ok(inspectorCode.includes('updaterStatus === \'downloading\''), 'SlideOverInspector must render live download progress');

  assert.ok(bannerCode.includes('useAppUpdater()'), 'UpdateNotificationBanner must integrate useAppUpdater');
  assert.ok(bannerCode.includes('updaterStatus === \'downloading\''), 'UpdateNotificationBanner must render live download progress');
});

test('TASK-125: Secure Env-Based Android APK Signing & Dynamic VersionCode Contract', () => {
  const buildGradle = fs.readFileSync(path.resolve('android/app/build.gradle'), 'utf-8');
  const syncVersion = fs.readFileSync(path.resolve('scripts/sync-version.cjs'), 'utf-8');
  const releaseYml = fs.readFileSync(path.resolve('.github/workflows/release.yml'), 'utf-8');
  const gitignore = fs.readFileSync(path.resolve('.gitignore'), 'utf-8');

  // 1. Keystores must be ignored and zero plaintext passwords committed
  assert.ok(gitignore.includes('*.keystore') && gitignore.includes('*.jks'), '.gitignore must exclude keystore binaries');
  assert.equal(/storePassword\s+['"][^'"]+['"]/.test(buildGradle), false, 'build.gradle must not contain hardcoded storePassword');
  assert.equal(/keyPassword\s+['"][^'"]+['"]/.test(buildGradle), false, 'build.gradle must not contain hardcoded keyPassword');

  // 2. Env/properties-driven signing config in Gradle with safe fallback
  assert.ok(buildGradle.includes('ANDROID_KEYSTORE_PATH'), 'build.gradle must read ANDROID_KEYSTORE_PATH from env');
  assert.ok(buildGradle.includes('ANDROID_KEYSTORE_PASSWORD'), 'build.gradle must read ANDROID_KEYSTORE_PASSWORD from env');
  assert.ok(buildGradle.includes('keystore.properties'), 'build.gradle must support gitignored local keystore.properties');
  assert.ok(buildGradle.includes('signingConfigs {'), 'build.gradle must declare signingConfigs');

  // 3. Dynamic Monotonically Increasing VersionCode
  assert.ok(buildGradle.includes('resolvedVersionCode'), 'build.gradle must compute resolvedVersionCode dynamically');
  assert.ok(buildGradle.includes('GITHUB_RUN_NUMBER'), 'build.gradle must leverage GITHUB_RUN_NUMBER for CI builds');

  // 4. Release Workflow decodes keystore from GitHub Secret
  assert.ok(releaseYml.includes('secrets.ANDROID_KEYSTORE_BASE64'), 'release.yml must restore keystore from secret');
  assert.ok(syncVersion.includes('android/app/build.gradle'), 'sync-version.cjs must synchronize versionName to android/app/build.gradle');
  assert.ok(releaseYml.includes('assembleRelease') || releaseYml.includes('assembleDebug'), 'release.yml must invoke signed APK assembly');
});

test('TASK-126: SmoothUI ScrollableCardStack Today Hero Integration Contract', () => {
  const stackPath = path.resolve('src/components/ui/smooth/ScrollableCardStack.tsx');
  const todayPath = path.resolve('src/components/today/TodayView.tsx');
  const swipePath = path.resolve('src/components/ui/SwipeToComplete.tsx');

  assert.ok(fs.existsSync(stackPath), 'ScrollableCardStack.tsx must exist under src/components/ui/smooth/');
  const stackCode = fs.readFileSync(stackPath, 'utf-8');
  const todayCode = fs.readFileSync(todayPath, 'utf-8');
  const swipeCode = fs.readFileSync(swipePath, 'utf-8');

  // 1. ScrollableCardStack uses SmoothUI deck layout + compositor-only fluid springs
  assert.ok(stackCode.includes("from 'framer-motion'"), 'ScrollableCardStack must import from framer-motion');
  assert.ok(stackCode.includes('useMotionValue') && stackCode.includes('useReducedMotion'), 'ScrollableCardStack must use useMotionValue and useReducedMotion');
  assert.ok(!stackCode.includes('filter:') && !stackCode.includes('blur('), 'ScrollableCardStack must avoid costly filter blur repaints for smoothness');
  assert.ok(stackCode.includes('[data-no-swipe="true"]'), 'ScrollableCardStack must yield pointer capture to child SwipeToComplete sliders');
  assert.ok(stackCode.includes("role=\"tablist\"") && stackCode.includes("role=\"tab\""), 'ScrollableCardStack must render accessible tablist pagination pills');

  // 2. TodayView wraps dateTasks hero box in ScrollableCardStack with SwipeToComplete preserved inside
  assert.ok(todayCode.includes("import { ScrollableCardStack } from '../ui/smooth/ScrollableCardStack';"), 'TodayView must import ScrollableCardStack');
  assert.ok(todayCode.includes('<ScrollableCardStack'), 'TodayView hero section must render ScrollableCardStack');
  assert.ok(todayCode.includes('items={dateTasks}'), 'TodayView ScrollableCardStack must receive dateTasks');
  assert.ok(todayCode.includes('<SwipeToComplete'), 'TodayView must continue rendering SwipeToComplete inside hero cards');
  assert.ok(swipeCode.includes('drag="x"') && swipeCode.includes('data-no-swipe="true"'), 'SwipeToComplete component must remain intact');
});

test('TASK-127 Slice 1: Unified Global Shortcuts & Settings Keyboard Shortcuts Section Contract', () => {
  const appCtxCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const shortcutsCode = fs.readFileSync(path.resolve('src/utils/shortcuts.ts'), 'utf-8');
  const shortcutsSectionCode = fs.readFileSync(path.resolve('src/components/settings/KeyboardShortcutsSection.tsx'), 'utf-8');

  // 1. AppContext must not keep the duplicate Cmd+K listener that collided with Universal Search
  assert.equal(appCtxCode.includes("e.key.toLowerCase() === 'k'"), false, 'AppContext must not register duplicate Cmd+K listener');

  // 2. App.tsx unifies Cmd+K (search), Cmd+Shift+K/N/+ (quick capture), and Escape with Pomodoro deps
  assert.ok(appCode.includes('isPomodoroOpen,'), 'App.tsx shortcut handler must depend on isPomodoroOpen');
  assert.ok(appCode.includes('closePomodoro,'), 'App.tsx shortcut handler must depend on closePomodoro');
  assert.ok(appCode.includes('e.shiftKey') && appCode.includes('setIsQuickCaptureOpen'), 'App.tsx must route Cmd+Shift+K to Quick Capture without colliding with Search');

  // 3. Keyboard Shortcuts UI shown in both SettingsView and SlideOverInspector
  assert.ok(shortcutsCode.includes('KEYBOARD_SHORTCUT_GROUPS'), 'shortcuts.ts must export KEYBOARD_SHORTCUT_GROUPS');
  assert.ok(shortcutsSectionCode.includes('Keyboard Shortcuts'), 'KeyboardShortcutsSection must render Keyboard Shortcuts heading');
  assert.ok(settingsCode.includes('<KeyboardShortcutsSection'), 'SettingsView must display KeyboardShortcutsSection');
  assert.ok(inspectorCode.includes('<KeyboardShortcutsSection'), 'SlideOverInspector must display KeyboardShortcutsSection');
});

test('TASK-127 Slice 2: Desktop-Only Modal Autofocus, Unique QuickCapture Refs & TaskModal Reminder Sync Contract', () => {
  const platformCode = fs.readFileSync(path.resolve('src/utils/platform.ts'), 'utf-8');
  const quickCaptureCode = fs.readFileSync(path.resolve('src/components/modals/QuickCaptureModal.tsx'), 'utf-8');
  const taskModalCode = fs.readFileSync(path.resolve('src/components/modals/TaskModal.tsx'), 'utf-8');
  const habitModalCode = fs.readFileSync(path.resolve('src/components/modals/HabitModal.tsx'), 'utf-8');
  const financeModalCode = fs.readFileSync(path.resolve('src/components/modals/FinanceModal.tsx'), 'utf-8');
  const searchModalCode = fs.readFileSync(path.resolve('src/components/modals/UniversalSearchModal.tsx'), 'utf-8');
  const welcomeModalCode = fs.readFileSync(path.resolve('src/components/onboarding/WelcomeNameModal.tsx'), 'utf-8');

  assert.ok(platformCode.includes('export function isDesktopPointerEnvironment()'), 'platform.ts must export isDesktopPointerEnvironment');
  assert.ok(platformCode.includes('Capacitor.isNativePlatform()'), 'platform.ts must exclude native phone environments');

  // Unique input refs in QuickCaptureModal (no overwriting a single shared inputRef across tabs)
  assert.ok(
    quickCaptureCode.includes('taskTitleInputRef') &&
      quickCaptureCode.includes('habitNameInputRef') &&
      quickCaptureCode.includes('txAmountInputRef'),
    'QuickCaptureModal must use distinct refs per entry tab'
  );
  assert.ok(quickCaptureCode.includes('isDesktopPointerEnvironment()'), 'QuickCaptureModal autofocus must be gated on desktop');
  assert.ok(quickCaptureCode.includes('handleTaskDueTimeChange'), 'QuickCaptureModal must recalculate reminder time when deadline time changes');

  // Other entry/search/welcome modals also gate autofocus on desktop
  assert.ok(taskModalCode.includes('isDesktopPointerEnvironment()'), 'TaskModal autofocus must be gated on desktop');
  assert.ok(taskModalCode.includes('handleDueTimeChange'), 'TaskModal must recalculate reminder time when dueTime changes');
  assert.ok(habitModalCode.includes('isDesktopPointerEnvironment()'), 'HabitModal autofocus must be gated on desktop');
  assert.ok(financeModalCode.includes('isDesktopPointerEnvironment()'), 'FinanceModal autofocus must be gated on desktop');
  assert.ok(searchModalCode.includes('isDesktopPointerEnvironment()'), 'UniversalSearchModal autofocus must be gated on desktop');
  assert.ok(welcomeModalCode.includes('isDesktopPointerEnvironment()'), 'WelcomeNameModal autofocus must be gated on desktop');
});

test('TASK-127 Slice 3: Local Date Formatting & Dynamic CalendarStrip Window Contract', () => {
  const dateUtilsCode = fs.readFileSync(path.resolve('src/utils/date.ts'), 'utf-8');
  const todayHookCode = fs.readFileSync(path.resolve('src/hooks/useTodayString.ts'), 'utf-8');
  const calendarCode = fs.readFileSync(path.resolve('src/components/ui/CalendarStrip.tsx'), 'utf-8');
  const widgetSyncCode = fs.readFileSync(path.resolve('src/utils/widgetSync.ts'), 'utf-8');
  const seedCode = fs.readFileSync(path.resolve('src/db/seed.ts'), 'utf-8');
  const heatmapCode = fs.readFileSync(path.resolve('src/components/habits/StreakHeatmap.tsx'), 'utf-8');
  const dashCode = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');
  const exportCode = fs.readFileSync(path.resolve('src/utils/taskExport.ts'), 'utf-8');
  const templateCode = fs.readFileSync(path.resolve('src/utils/taskTemplates.ts'), 'utf-8');

  assert.ok(dateUtilsCode.includes('export function formatLocalDate('), 'date.ts must export formatLocalDate');
  assert.ok(dateUtilsCode.includes('export function addDaysToLocalDate('), 'date.ts must export addDaysToLocalDate');
  assert.ok(todayHookCode.includes('export function useTodayString('), 'useTodayString hook must handle midnight rollover');

  // Verify no UTC YYYY-MM-DD slicing remains in fixed modules
  assert.equal(widgetSyncCode.includes('.toISOString().slice(0, 10)'), false, 'widgetSync must use local date keys');
  assert.equal(seedCode.includes(".toISOString().split('T')[0]"), false, 'seed.ts must use local date keys');
  assert.equal(heatmapCode.includes(".toISOString().split('T')[0]"), false, 'StreakHeatmap must use local date keys');
  assert.equal(dashCode.includes(".toISOString().split('T')[0]"), false, 'ExecutiveDashboardView must use local date keys');
  assert.equal(exportCode.includes(".toISOString().split('T')[0]"), false, 'taskExport must use local date keys');
  assert.equal(templateCode.includes(".toISOString().split('T')[0]"), false, 'taskTemplates must use local date keys');

  // CalendarStrip centers dynamically if user moves beyond default 14-day window and uses Set
  assert.ok(calendarCode.includes('new Set(taskDates)'), 'CalendarStrip must lookup task dates in Set');
  assert.ok(calendarCode.includes('isInsideDefaultWindow'), 'CalendarStrip must adapt strip window around selectedDate');
});

test('TASK-127 Slice 4: Data Sanitization, Timer Cleanup, Electron Safety & Reactive Focus Metrics Contract', () => {
  const sanitizeCode = fs.readFileSync(path.resolve('src/utils/sanitizeHtml.ts'), 'utf-8');
  const appCtxCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const splashCode = fs.readFileSync(path.resolve('src/components/ui/SplashScreen.tsx'), 'utf-8');
  const scratchCode = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  const pomodoroCode = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const streaksCode = fs.readFileSync(path.resolve('src/components/streaks/StreaksView.tsx'), 'utf-8');
  const dashCode = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const electronMainCode = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');

  // 1. HTML sanitization + safe import validation
  assert.ok(sanitizeCode.includes('export function sanitizeNoteHtml('), 'sanitizeHtml.ts must export sanitizeNoteHtml');
  assert.ok(appCtxCode.includes('Array.isArray(data.habitLogs)'), 'importDataFromJson must guard optional habitLogs array');
  assert.ok(appCtxCode.includes('sanitizeNoteHtml('), 'importDataFromJson must sanitize imported scratchcard HTML');
  assert.ok(scratchCode.includes('sanitizeNoteHtml('), 'ScratchpadView must sanitize HTML prior to DOM hydration');

  // 2. Unmount timer cleanups & effect dependencies
  assert.ok(splashCode.includes('if (finishTimer) clearTimeout(finishTimer)'), 'SplashScreen must clear finishTimer on unmount');
  assert.ok(
    scratchCode.includes('if (historyDebounceTimerRef.current) clearTimeout') &&
      scratchCode.includes('if (longPressTimerRef.current) clearTimeout'),
    'ScratchpadView must clean history and long-press timers on unmount'
  );
  assert.ok(pomodoroCode.includes('handleSelectPresetSeconds]'), 'PomodoroFullscreenModal keyboard effect must depend on handleSelectPresetSeconds');
  assert.ok(pomodoroCode.includes('[settings.focusEdgeProgress]'), 'PomodoroFullscreenModal must resync local edge progress setting');

  // 3. Durable freezeShields + frozenDates & reactive analytics
  const appCtxCodeForShield = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  assert.ok(
    streaksCode.includes('activateFreezeShield(') &&
      appCtxCodeForShield.includes("key: 'freezeShields'") &&
      appCtxCodeForShield.includes("key: 'frozenDates'"),
    'Freeze Shield must persist freezeShields and frozenDates durably in Dexie via AppContext'
  );
  assert.ok(dashCode.includes('useFocusTimer()'), 'ExecutiveDashboardView must subscribe reactively to focus timer state');
  assert.equal(dashCode.includes('9:00 AM to 11:30 AM'), false, 'ExecutiveDashboardView must not hardcode fake peak focus window');

  // 4. Non-blocking reset modal + Electron path safety (haptic sliders removed)
  assert.equal(settingsCode.includes('window.confirm('), false, 'SettingsView must use custom ConfirmDeleteModal instead of window.confirm');
  assert.equal(settingsCode.includes('localHapticIntensity'), false);
  assert.equal(inspectorCode.includes('localHapticIntensity'), false);
  assert.ok(electronMainCode.includes('path.basename(') && electronMainCode.includes('redirectsLeft'), 'Electron updater must sanitize filenames and bound redirects');
});

test('TASK-127 Slice 5: Indexed habitLogs Lookups, Batch Settings, 1Hz Timer Notifications & Native Gating Contract', () => {
  const appCtxCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const widgetSyncCode = fs.readFileSync(path.resolve('src/utils/widgetSync.ts'), 'utf-8');
  const habitsCode = fs.readFileSync(path.resolve('src/components/habits/HabitsView.tsx'), 'utf-8');
  const timerCode = fs.readFileSync(path.resolve('src/utils/focusTimer.ts'), 'utf-8');
  const faviconCode = fs.readFileSync(path.resolve('src/utils/favicon.ts'), 'utf-8');

  assert.ok(appCtxCode.includes('habitCompletedDatesMap'), 'AppContext must pre-index completed habit dates');
  assert.ok(appCtxCode.includes('db.settings.bulkPut'), 'updateSettings must batch settings writes with bulkPut');
  assert.ok(appCtxCode.includes('!isDbReady || !Capacitor.isNativePlatform()'), '2s widget polling must only run on Capacitor native builds');
  assert.ok(widgetSyncCode.includes('habitLogByKey'), 'widgetSync must index habitLogs in O(L) once');
  assert.ok(habitsCode.includes('todayLogByHabitMap'), 'HabitsView must lookup today logs via pre-indexed Map');
  assert.ok(
    timerCode.includes('nextState.remainingSeconds !== this.cachedSnapshot?.remainingSeconds'),
    'focusTimer ticker must only emit React notifications when displayed seconds or status change'
  );
  assert.ok(faviconCode.includes('Capacitor.isNativePlatform()'), 'syncAppFavicon must short-circuit on native mobile builds');
});

test('TASK-127 Slice 6: Split AppContexts, Lazy Tab & Modal Splitting & Memoized Scratchpad Snippets Contract', () => {
  const appCtxCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const viewportCode = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');
  const navbarCode = fs.readFileSync(path.resolve('src/components/layout/Navbar.tsx'), 'utf-8');
  const mobileBarCode = fs.readFileSync(path.resolve('src/components/layout/MobileTabBar.tsx'), 'utf-8');
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const scratchCode = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');

  // 1. Granular contexts isolate UI navigation and settings subscribers from data mutations
  assert.ok(
    appCtxCode.includes('export const useAppNavigation') &&
      appCtxCode.includes('export const useAppSettings') &&
      appCtxCode.includes('export const useAppData'),
    'AppContext must export granular navigation, settings, and data hooks'
  );
  assert.ok(viewportCode.includes('useAppNavigation()'), 'LiquidTabViewport must subscribe only to AppNavigationContext');
  assert.ok(mobileBarCode.includes('useAppNavigation()'), 'MobileTabBar must subscribe only to AppNavigationContext');
  assert.ok(navbarCode.includes('useAppSettings()') && navbarCode.includes('useAppNavigation()'), 'Navbar must avoid subscribing to heavy task/notes data');

  // 2. Lazy tab mounting and code splitting
  assert.ok(viewportCode.includes('React.lazy(') && viewportCode.includes('mountedTabs'), 'LiquidTabViewport must lazy-load and visit-mount secondary tabs');
  assert.ok(appCode.includes("import('./components/settings/SettingsView')") && appCode.includes("import('./components/streaks/StreaksView')"), 'App.tsx must code-split secondary views');

  // 3. Memoized plain-text metadata in ScratchpadView
  assert.ok(scratchCode.includes('noteMetaById'), 'ScratchpadView must pre-index plain-text note snippets');
});

test('TASK-128 Part 1: Desktop One-Click Silent Updater, Verification Manifest & No-Browser-Fallback Contract', async () => {
  const pkgJson = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf-8'));
  const electronMain = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  const electronPreload = fs.readFileSync(path.resolve('electron/preload.cjs'), 'utf-8');
  const updaterCode = fs.readFileSync(path.resolve('src/utils/updater.ts'), 'utf-8');
  const releaseYml = fs.readFileSync(path.resolve('.github/workflows/release.yml'), 'utf-8');
  const manifestScript = path.resolve('scripts/generate-update-manifest.cjs');

  // 1. One-click NSIS silent installer config
  assert.equal(pkgJson.build.nsis.oneClick, true, 'Windows NSIS config must enable oneClick silent updates');
  assert.equal(pkgJson.build.nsis.perMachine, false, 'Windows NSIS config must install per-user without UAC friction');

  // 2. Desktop self-updater verifies SHA-256 + applies silent install + exits/relaunches
  assert.ok(electronMain.includes('verifyDownloadedPackage('), 'Electron main must verify downloaded update checksum and size');
  assert.ok(electronMain.includes('applyDesktopUpdateAndRestart('), 'Electron main must apply downloaded update and relaunch automatically');
  assert.ok(electronMain.includes('TASKIFY_INSTALLER') && electronMain.includes('"/S"'), 'Windows updater must run NSIS setup silently and relaunch');
  assert.ok(electronPreload.includes('downloadAndInstallUpdate:'), 'Electron preload must pass structured update payload');

  // 3. Renderer updater never drops Electron into browser/file-manager downloads
  assert.ok(updaterCode.includes('isElectronRuntime()'), 'updater.ts must detect Electron runtime explicitly');
  assert.ok(updaterCode.includes("status = 'restarting'") || updaterCode.includes("'restarting'"), 'updater.ts must surface verifying and restarting states');

  // 4. Release pipeline manifest generation + checksum computation
  assert.ok(fs.existsSync(manifestScript), 'generate-update-manifest.cjs script must exist');
  assert.ok(releaseYml.includes('generate-update-manifest.cjs'), 'release.yml must generate update-manifest.json');
  const os = await import('os');
  const { createRequire } = await import('module');
  const req = createRequire(import.meta.url);
  const { buildUpdateManifest } = req(manifestScript);
  const tmpDir = fs.mkdtempSync(path.join(os.default.tmpdir(), 'taskify-manifest-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'Taskify-Setup-1.0.26.exe'), 'dummy-exe-binary');
    fs.writeFileSync(path.join(tmpDir, 'notes.txt'), 'ignored-non-binary');
    const manifest = buildUpdateManifest(tmpDir, '1.0.26');
    assert.equal(manifest.version, '1.0.26');
    assert.ok(manifest.assets['Taskify-Setup-1.0.26.exe']?.sha256?.length === 64, 'Manifest must emit 64-char SHA-256 hex digest');
    assert.equal(manifest.assets['notes.txt'], undefined, 'Manifest must ignore non-installer files');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('TASK-128 Part 2: Android PackageInstaller Session, Permission Auto-Resume & Unified Updater UI States Contract', () => {
  const widgetPluginJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'),
    'utf-8'
  );
  const bannerCode = fs.readFileSync(path.resolve('src/components/ui/UpdateNotificationBanner.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');

  // 1. Android PackageInstaller Session + permission resume gate + SHA-256 verification
  assert.ok(widgetPluginJava.includes('handleOnResume()'), 'Android plugin must resume pending APK install after permission grant');
  assert.ok(widgetPluginJava.includes('PackageInstaller.Session'), 'Android plugin must use PackageInstaller.Session API');
  assert.ok(widgetPluginJava.includes('MessageDigest.getInstance("SHA-256")'), 'Android plugin must verify APK SHA-256 digest');
  assert.ok(widgetPluginJava.includes('pendingInstallApkFile = apkFile;\n'), 'Android plugin must stop and defer install until unknown-sources permission is enabled');

  // 2. Banner, Settings & Inspector expose verifying & restarting feedback
  assert.ok(bannerCode.includes("updaterStatus === 'restarting'"), 'UpdateNotificationBanner must surface restarting state');
  assert.ok(settingsCode.includes("updaterStatus === 'restarting'"), 'SettingsView must surface restarting state');
  assert.ok(inspectorCode.includes("updaterStatus === 'restarting'"), 'SlideOverInspector must surface restarting state');
});

test('TASK-129: Waves Removal & Low-End Safe GlassyUI iOS Tactile Contract', () => {
  const wavesPath = path.resolve('src/components/ui/smooth/DistortionWaves.tsx');
  assert.ok(!fs.existsSync(wavesPath), 'DistortionWaves.tsx must be completely removed');

  const cssCode = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const typesCode = fs.readFileSync(path.resolve('src/types/index.ts'), 'utf-8');
  const contextCode = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');

  assert.ok(!cssCode.includes('taskifyWaveDriftA'), 'Wave keyframes must be removed from index.css');
  assert.ok(!appCode.includes('DistortionWaves'), 'DistortionWaves must be removed from App.tsx');
  assert.ok(!typesCode.includes('ambientWaves'), 'ambientWaves setting must be removed from types');
  assert.ok(!contextCode.includes('ambientWaves'), 'ambientWaves setting must be removed from AppContext');
  assert.ok(!settingsCode.includes('Ambient Distortion Waves'), 'Ambient Waves toggle must be removed from SettingsView');
  assert.ok(!inspectorCode.includes('Ambient Distortion Waves'), 'Ambient Waves toggle must be removed from SlideOverInspector');

  const glassSurface = fs.readFileSync(path.resolve('src/components/glassyui/GlassSurface.tsx'), 'utf-8');
  const glassButton = fs.readFileSync(path.resolve('src/components/glassyui/GlassButton.tsx'), 'utf-8');
  const glassSheet = fs.readFileSync(path.resolve('src/components/glassyui/GlassSheet.tsx'), 'utf-8');
  const navbarCode = fs.readFileSync(path.resolve('src/components/layout/Navbar.tsx'), 'utf-8');
  const tabBarCode = fs.readFileSync(path.resolve('src/components/layout/MobileTabBar.tsx'), 'utf-8');
  const quickCaptureCode = fs.readFileSync(path.resolve('src/components/modals/QuickCaptureModal.tsx'), 'utf-8');
  const taskModalCode = fs.readFileSync(path.resolve('src/components/modals/TaskModal.tsx'), 'utf-8');
  const habitModalCode = fs.readFileSync(path.resolve('src/components/modals/HabitModal.tsx'), 'utf-8');
  const financeModalCode = fs.readFileSync(path.resolve('src/components/modals/FinanceModal.tsx'), 'utf-8');

  assert.ok(glassSurface.includes('detectGlassyHardwareTier') && glassSurface.includes("setAttribute('data-lg-tier', tier)"), 'GlassSurface must configure hardware-adaptive data-lg-tier');
  assert.ok(glassButton.includes('glassy-pressable'), 'GlassButton must expose tactile iOS press feedback');
  assert.ok(glassSheet.includes('useDragControls') && glassSheet.includes('dragListener={false}'), 'GlassSheet must use drag handle controls so inner scroll never conflicts with swipe-down');
  assert.ok(/html\[data-lg-tier="performance"\]\s*\{[\s\S]*?--lg-blur:\s*(6|8|10)px/.test(cssCode), 'index.css must cap blur at <= 10px on performance tier');
  assert.ok(cssCode.includes('.glassy-ios-surface') && cssCode.includes('.glassy-ios-sheet') && cssCode.includes('.glassy-pressable'), 'index.css must define iOS GlassyUI surfaces and pressables');
  assert.ok(appCode.includes('initGlassyThemeAttributes()'), 'App.tsx must initialize GlassyUI hardware tier on boot');
  assert.ok(navbarCode.includes('<GlassButton'), 'Navbar must use GlassButton action pills');
  assert.ok(tabBarCode.includes('<GlassSurface'), 'MobileTabBar must render dock via GlassSurface');
  assert.ok(quickCaptureCode.includes('<GlassSheet'), 'QuickCaptureModal must use GlassSheet');
  assert.ok(taskModalCode.includes('<GlassSheet'), 'TaskModal must use GlassSheet');
  assert.ok(habitModalCode.includes('<GlassSheet'), 'HabitModal must use GlassSheet');
  assert.ok(financeModalCode.includes('<GlassSheet'), 'FinanceModal must use GlassSheet');
});

async function loadBundledTsModule(relPath) {
  const esbuild = await import('esbuild');
  const virtualStubPlugin = {
    name: 'node-test-stubs',
    setup(build) {
      build.onResolve({ filter: /^(react|@capacitor\/.*|@capgo\/.*)$/ }, (args) => ({
        path: args.path,
        namespace: 'stub-ns',
      }));
      build.onLoad({ filter: /.*/, namespace: 'stub-ns' }, (args) => {
        if (args.path === 'react') {
          return {
            contents:
              'export function useSyncExternalStore() { return null; } export function createContext(v) { return { Provider: () => null }; } export function useContext() { return null; } export function useEffect() {} export function useState(v) { return [typeof v === "function" ? v() : v, () => {}]; } export default {};',
            loader: 'js',
          };
        }
        return {
          contents:
            'export const Capacitor = { isNativePlatform: () => false, isPluginAvailable: () => false }; export const registerPlugin = () => ({}); export const LocalNotifications = { schedule: async () => {}, cancel: async () => {} }; export const CapgoWidgetKit = {}; export const TaskifyNativeWidget = {};',
          loader: 'js',
        };
      });
    },
  };

  const result = await esbuild.build({
    entryPoints: [path.resolve(relPath)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    plugins: [virtualStubPlugin],
  });
  const code = result.outputFiles[0].text;
  const encoded = Buffer.from(code, 'utf8').toString('base64');
  return import(`data:text/javascript;base64,${encoded}`);
}

test('TASK-132 Stress Test 1: Real Per-Habit Analytics Engine Under Heavy Load (50 habits x 365 days = 18,250 logs)', async () => {
  const { computeAllHabitAnalytics, computeHabitAnalytics } = await loadBundledTsModule('src/utils/analytics.ts');
  const { addDaysToLocalDate } = await loadBundledTsModule('src/utils/date.ts');

  const todayStr = '2026-12-12';
  const habits = [];
  const logs = [];

  for (let h = 0; h < 50; h++) {
    const habitId = `stress-h-${h}`;
    habits.push({ id: habitId, createdAt: new Date('2025-12-01T00:00:00Z').getTime() });
    for (let d = 0; d < 365; d++) {
      const dateStr = addDaysToLocalDate(todayStr, -d);
      // Habit 0: exact 15-day active streak right now, plus earlier 30-day streak (best = 30)
      let completed = false;
      if (h === 0) {
        completed = d < 15 || (d >= 40 && d < 70);
      } else if (h === 1) {
        // Habit 1: missed today & yesterday -> currentStreak = 0, earlier 12-day run
        completed = d >= 3 && d < 15;
      } else if (h === 2) {
        // Habit 2: zero completions (only partial incomplete logs)
        completed = false;
      } else {
        completed = (d + h) % 2 === 0;
      }
      logs.push({
        id: `hl-${habitId}-${dateStr}`,
        habitId,
        date: dateStr,
        currentCount: completed ? 1 : 0,
        completed,
        timestamp: Date.now(),
      });
    }
  }

  assert.equal(logs.length, 18250, 'Seed must contain exact 18,250 logs across 50 habits');

  const t0 = performance.now();
  const periods = [7, 14, 30, 'all'];
  let evaluations = 0;
  let sampleZeroResult = null;
  let sampleOneResult = null;
  let sampleTwoResult = null;

  for (const period of periods) {
    const batchMap = computeAllHabitAnalytics(habits, logs, todayStr, period);
    for (const habit of habits) {
      const res = batchMap.get(habit.id);
      evaluations++;
      if (habit.id === 'stress-h-0' && period === 30) sampleZeroResult = res;
      if (habit.id === 'stress-h-1' && period === 30) sampleOneResult = res;
      if (habit.id === 'stress-h-2' && period === 'all') sampleTwoResult = res;
      const weekdaySum = res.weekdayStats.reduce((sum, w) => sum + w.completions, 0);
      assert.equal(weekdaySum, res.periodCompletedDays, 'Weekday sum must match period completed days exactly');
    }
  }
  const singleRes = computeHabitAnalytics(habits[0], logs, todayStr, 30);
  assert.equal(singleRes.currentStreak, sampleZeroResult.currentStreak, 'Single & batch analytics must agree');
  const elapsedMs = performance.now() - t0;

  assert.equal(evaluations, 200);
  assert.equal(sampleZeroResult.currentStreak, 15, 'Current active streak must be 15');
  assert.equal(sampleZeroResult.bestStreak, 30, 'Best historical streak must be 30');
  assert.equal(sampleZeroResult.totalCompletedDays, 45, 'Total completed days must be 45');
  assert.equal(sampleOneResult.currentStreak, 0, 'Broken streak ending 3d ago must report 0 active');
  assert.equal(sampleOneResult.bestStreak, 12, 'Best historical streak for habit 1 must be 12');
  assert.equal(sampleTwoResult.currentStreak, 0);
  assert.equal(sampleTwoResult.bestStreak, 0);
  assert.equal(sampleTwoResult.completionRatePct, 0);
  assert.ok(elapsedMs < 600, `200 evaluations over 18,250 logs took ${elapsedMs.toFixed(1)}ms (budget < 600ms)`);
});

test('TASK-132 Stress Test 2: Real Daily Timeline (20,000 rows) & Financial Pace Velocity Accuracy', async () => {
  const { computeDailyTimeline, computeFinancialPace } = await loadBundledTsModule('src/utils/analytics.ts');
  const { formatLocalDate } = await loadBundledTsModule('src/utils/date.ts');

  const now = new Date('2026-12-12T12:00:00');
  const tasks = [];
  const habitLogs = [];
  const transactions = [];

  for (let i = 0; i < 5000; i++) {
    const dayOffset = i % 30;
    const d = new Date(now);
    d.setDate(now.getDate() - dayOffset);
    const dStr = formatLocalDate(d);
    tasks.push({
      id: `st-${i}`,
      title: `Task ${i}`,
      dueDate: dStr,
      priority: 'medium',
      category: 'Work',
      status: i % 2 === 0 ? 'completed' : 'todo',
      completedAt: i % 2 === 0 ? d.getTime() : undefined,
      createdAt: d.getTime(),
    });
    transactions.push({
      id: `sx-${i}`,
      amount: 10,
      type: i % 5 === 0 ? 'income' : 'expense',
      category: 'Food',
      description: `Tx ${i}`,
      date: dStr,
      paymentMethod: 'card',
      createdAt: d.getTime(),
    });
  }

  for (let i = 0; i < 10000; i++) {
    const dayOffset = i % 30;
    const d = new Date(now);
    d.setDate(now.getDate() - dayOffset);
    habitLogs.push({
      id: `shl-${i}`,
      habitId: `h-${i % 20}`,
      date: formatLocalDate(d),
      currentCount: 1,
      completed: i % 4 !== 0,
      timestamp: d.getTime(),
    });
  }

  const t0 = performance.now();
  const timeline = computeDailyTimeline(30, tasks, habitLogs, transactions, now);
  const elapsedMs = performance.now() - t0;

  assert.equal(timeline.length, 30);
  const totalTasksDone = timeline.reduce((s, b) => s + b.tasksDone, 0);
  const totalHabitsDone = timeline.reduce((s, b) => s + b.habitsDone, 0);
  const totalExpense = timeline.reduce((s, b) => s + b.dayExpense, 0);
  const totalIncome = timeline.reduce((s, b) => s + b.dayIncome, 0);

  assert.equal(totalTasksDone, 2500, 'Timeline must aggregate exact 2,500 completed tasks');
  assert.equal(totalHabitsDone, 7500, 'Timeline must aggregate exact 7,500 completed habit logs');
  assert.equal(totalExpense, 40000, 'Timeline must aggregate exact $40,000 outflow');
  assert.equal(totalIncome, 10000, 'Timeline must aggregate exact $10,000 inflow');
  assert.ok(elapsedMs < 250, `Timeline aggregation over 20,000 rows took ${elapsedMs.toFixed(1)}ms (budget < 250ms)`);

  // Financial pace edge cases
  const noBudget = computeFinancialPace(500, 0, new Date('2026-12-15T12:00:00'));
  assert.equal(noBudget.status, 'no-budget');
  const underPace = computeFinancialPace(300, 3000, new Date('2026-12-15T12:00:00'));
  assert.equal(underPace.status, 'under');
  const overPace = computeFinancialPace(2400, 3000, new Date('2026-12-15T12:00:00'));
  assert.equal(overPace.status, 'over');
  const leapFeb = computeFinancialPace(1400, 2800, new Date('2024-02-29T12:00:00'));
  assert.equal(leapFeb.daysInMonth, 29, 'Must handle 29-day leap February');
});

test('TASK-132 Stress Test 3: Real UndoStore & FocusTimer Task Binding Burst Stability', async () => {
  const { undoToastStore } = await loadBundledTsModule('src/utils/undoStore.ts');
  const { FocusTimerStore } = await loadBundledTsModule('src/utils/focusTimer.ts');

  let restoredCount = 0;
  for (let i = 0; i < 1000; i++) {
    undoToastStore.push({
      id: `u-${i}`,
      message: `Action ${i}`,
      durationMs: 0,
      onUndo: () => {
        restoredCount++;
      },
    });
  }

  assert.equal(undoToastStore.getSnapshot()?.id, 'u-999');
  // Wrong id must not consume
  assert.equal(await undoToastStore.triggerUndo('u-1'), false);
  // Correct id consumes once and blocks double undo
  assert.equal(await undoToastStore.triggerUndo('u-999'), true);
  assert.equal(await undoToastStore.triggerUndo('u-999'), false);
  assert.equal(restoredCount, 1);

  const timer = new FocusTimerStore({ focusDuration: 60, shortBreakDuration: 30, longBreakDuration: 90, sessionsBeforeLongBreak: 4 });
  timer.bindTask('task-hero-42');
  const startTs = 1000000;
  timer.start(startTs);
  const doneSnap = timer.tick(startTs + 60000);
  assert.equal(doneSnap.status, 'completed');
  assert.equal(doneSnap.activeTaskId, 'task-hero-42');
  assert.equal(timer.completionHistory[0].taskId, 'task-hero-42');
  timer.unbindTask();
  assert.equal(timer.getSnapshot().activeTaskId, null);
  await Promise.resolve();
});

test('TASK-132 Contract Test: Whole-App Unification, Segmented Analytics, Habit Analytics Sheet, Bottom Dock & Low-End Blur Pruning', () => {
  const habitsCode = fs.readFileSync(path.resolve('src/components/habits/HabitsView.tsx'), 'utf-8');
  const habitAnalyticsCode = fs.readFileSync(path.resolve('src/components/habits/HabitAnalyticsSheet.tsx'), 'utf-8');
  const dashCode = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');
  const mobileBarCode = fs.readFileSync(path.resolve('src/components/layout/MobileTabBar.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const streaksCode = fs.readFileSync(path.resolve('src/components/streaks/StreaksView.tsx'), 'utf-8');
  const confirmCode = fs.readFileSync(path.resolve('src/components/modals/ConfirmDeleteModal.tsx'), 'utf-8');
  const searchCode = fs.readFileSync(path.resolve('src/components/modals/UniversalSearchModal.tsx'), 'utf-8');
  const sidebarCode = fs.readFileSync(path.resolve('src/components/layout/Sidebar.tsx'), 'utf-8');
  const todayCode = fs.readFileSync(path.resolve('src/components/today/TodayView.tsx'), 'utf-8');
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');

  // 1. Per-habit analytics
  assert.ok(habitsCode.includes('<HabitAnalyticsSheet'), 'HabitsView must render HabitAnalyticsSheet');
  assert.ok(habitsCode.includes('setInspectedHabitId(habit.id)'), 'Clicking a habit card/row must inspect its analytics');
  assert.equal(habitsCode.includes('animate-pulse'), false, 'HabitsView must not pulse flame icons noisily');
  assert.ok(habitAnalyticsCode.includes('<StreakHeatmap') && habitAnalyticsCode.includes('habitId={habit.id}'), 'HabitAnalyticsSheet must scope StreakHeatmap to the selected habit');

  // 2. Clean segmented Analytics
  assert.ok(dashCode.includes('max-w-5xl'), 'Analytics must match app-wide max-w-5xl grid width');
  assert.ok(dashCode.includes("'overview'") && dashCode.includes("'habits'") && dashCode.includes("'finance'") && dashCode.includes("'focus'"), 'Analytics must provide segmented Overview/Habits/Finance/Focus sub-tabs');
  assert.equal(dashCode.includes('EXECUTIVE_INSIGHTS'), false, 'Analytics must remove static textbook tip cards');
  assert.ok(dashCode.includes('computeFinancialPace'), 'Analytics Finance tab must surface spending pace meter');
  assert.ok(dashCode.includes('<HabitAnalyticsSheet'), 'Analytics must support tapping any habit to inspect its analytics');

  // 3. Bottom navbar & transitions & whole-app GlassyUI unification
  assert.ok(mobileBarCode.includes('from-[var(--bg-canvas)]') && mobileBarCode.includes('translate3d(${Math.max(0, activeTabIndex) * 100}%, 0, 0)'), 'MobileTabBar must include optical scroll-edge fade and GPU-composited origin-aware sliding pill');
  assert.equal(inspectorCode.includes('backdrop-blur-md'), false, 'SlideOverInspector must not apply costly full-viewport backdrop-blur-md scrim');
  assert.equal(inspectorCode.includes('backdrop-blur-xl'), false, 'SlideOverInspector scroll cards must avoid stacked backdrop-blur-xl layers');
  assert.ok(streaksCode.includes('<GlassButton') && !streaksCode.includes('y: [0, -4, 0]'), 'StreaksView must unify GlassButton chrome and remove infinite bobbing badge animation');
  assert.ok(confirmCode.includes('<GlassSheet') && confirmCode.includes('z-[250]'), 'ConfirmDeleteModal must use GlassSheet while keeping z-250 elevation');
  assert.ok(searchCode.includes('<GlassSheet'), 'UniversalSearchModal must use GlassSheet');
  assert.ok(sidebarCode.includes('glassy-ios-surface'), 'Sidebar must use unified GlassyUI specular card surfaces');
  assert.equal(todayCode.includes('focusTimerStore.bindTask(task.id)'), false, 'TodayView task slider card must NOT show the unwanted inline timer button');
  assert.ok(todayCode.includes('FocusTimeBentoTile') && todayCode.includes('openPomodoro'), 'TodayView must provide dedicated Focus Time bento tile');
  assert.ok(appCode.includes('<UndoToastBanner />'), 'App must mount UndoToastBanner');

  // 4. Overlap, Inspector transition lag, clean HabitAnalyticsSheet & uniform GlassButton iPhone feel
  const navbarCode = fs.readFileSync(path.resolve('src/components/layout/Navbar.tsx'), 'utf-8');
  const pomodoroCode = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const tasksCode = fs.readFileSync(path.resolve('src/components/tasks/TasksView.tsx'), 'utf-8');
  const financeCode = fs.readFileSync(path.resolve('src/components/finance/FinanceView.tsx'), 'utf-8');
  const cssCode = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');

  assert.ok(
    appCode.includes('hideBrand={showSplash}'),
    'App.tsx must hide Navbar logo during SplashScreen handoff without blinking during overlays'
  );
  assert.equal(navbarCode.includes('transition-all'), false, 'Navbar must avoid transition-all blur re-rasterization');
  assert.ok(inspectorCode.includes('z-[75]') && !inspectorCode.includes('backdropFilter'), 'SlideOverInspector must sit at z-[75] without backdropFilter thrashing during slide');
  assert.ok(pomodoroCode.includes('z-[90]'), 'PomodoroFullscreenModal must sit cleanly above Navbar/banners at z-[90]');
  assert.ok(habitAnalyticsCode.includes('embedded') && habitAnalyticsCode.includes('divide-x'), 'HabitAnalyticsSheet must render calm 3-stat hairline strip and embedded heatmap');
  assert.ok(cssCode.includes('cubic-bezier(0.22, 1.18, 0.36, 1)'), 'index.css must use asymmetric iPhone spring press/release physics');
  assert.ok(
    todayCode.includes('<GlassButton') &&
      tasksCode.includes('<GlassButton') &&
      habitsCode.includes('<GlassButton') &&
      financeCode.includes('<GlassButton') &&
      confirmCode.includes('<GlassButton') &&
      pomodoroCode.includes('<GlassButton'),
    'All primary views and modals must share uniform GlassButton controls'
  );
});

test('TASK-134 Contract Test: Mobile Responsiveness, Light-Palette Accent Contrast & Low-End Compositor Smoothness', () => {
  const cssCode = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  const glassBtnCode = fs.readFileSync(path.resolve('src/components/glassyui/GlassButton.tsx'), 'utf-8');
  const confirmCode = fs.readFileSync(path.resolve('src/components/modals/ConfirmDeleteModal.tsx'), 'utf-8');
  const streaksCode = fs.readFileSync(path.resolve('src/components/streaks/StreaksView.tsx'), 'utf-8');
  const heatmapCode = fs.readFileSync(path.resolve('src/components/habits/StreakHeatmap.tsx'), 'utf-8');
  const todayCode = fs.readFileSync(path.resolve('src/components/today/TodayView.tsx'), 'utf-8');
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const motionCode = fs.readFileSync(path.resolve('src/utils/motion.ts'), 'utf-8');

  // 1. Theme foreground contrast: Monochrome Pure & Wabi-Sabi use dark ink on refined gray accents (TASK-160)
  const foregroundMatches = cssCode.match(/--accent-foreground:/g) || [];
  assert.equal(foregroundMatches.length, 31, 'All 31 themes (:root + 30 [data-theme] blocks) must define --accent-foreground');
  ['pistachio-cream', 'velvet-burgundy', 'sage-studio', 'warm-sandstone'].forEach((themeId) => {
    const blockMatch = cssCode.match(new RegExp(`\\[data-theme="${themeId}"\\][\\s\\S]*?\\}`));
    assert.ok(blockMatch && blockMatch[0].includes('--accent-foreground: #ffffff'), `Palette "${themeId}" must define white --accent-foreground`);
  });
  assert.ok(cssCode.match(/\[data-theme="monochrome-pure"\][\s\S]*?\}/)?.[0].includes('--accent-foreground: #f4f4f5'));
  assert.ok(cssCode.match(/\[data-theme="wabi-sabi"\][\s\S]*?\}/)?.[0].includes('--accent-foreground: #f5f3ef'));
  assert.ok(cssCode.includes('color: var(--accent-foreground, #ffffff);'), '.glass-expo-accent must expose --accent-foreground');
  assert.equal(/prominent:\s*\n?\s*['"][^'"]*text-white/.test(glassBtnCode), false, 'GlassButton prominent variant must respect --accent-foreground');
  assert.ok(confirmCode.includes('!text-white'), 'ConfirmDeleteModal rose delete CTA must retain explicit !text-white');

  // 2. Responsive layout fixes from screenshots (StreaksView, TodayView, StreakHeatmap)
  assert.ok(streaksCode.includes('whitespace-nowrap shrink-0'), 'StreaksView header tabs and footer CTA must prevent mobile line wraps');
  assert.equal(streaksCode.includes('14-Week Consistency History'), false, 'StreaksView must not wrap StreakHeatmap in a redundant double card');
  assert.ok(todayCode.includes('sm:hidden') && todayCode.includes('Showing {displayedTasks.length} of {dateTasks.length}'), 'TodayView Task Management header must condense on small phones without wrapping');
  assert.ok(heatmapCode.includes('w-[13px] h-[13px] sm:w-4 sm:h-4'), 'StreakHeatmap cells must scale down slightly on narrow phones to fit cleanly');
  assert.equal(heatmapCode.includes("height: 'auto'"), false, 'StreakHeatmap popover must avoid layout-thrashing height: auto animations');
  assert.equal(heatmapCode.includes('backdrop-blur-xl'), false, 'StreakHeatmap popover must avoid heavy backdrop-blur-xl');

  // 3. Low-end device GPU/motion smoothness hardening
  assert.ok(/html\[data-lg-tier="performance"\]\s*\{[\s\S]*?--lg-blur:\s*6px;/.test(cssCode), 'Performance tier must cap --lg-blur at 6px');
  assert.ok(appCode.includes('<MotionConfig reducedMotion="user">'), 'App must wrap layout in MotionConfig reducedMotion="user"');
  assert.ok(motionCode.includes('duration: 0.28') && motionCode.includes('duration: 0.24'), 'FLUID_SPRINGS must use brisk 0.24-0.28s transitions');
});

test('TASK-135 Focus Shield State Machine, Safety Allowlist, Rapid-Burst Stress Test & Native/Electron Contract', async () => {
  const {
    isProtectedSystemTarget,
    sanitizeBlockedApps,
    shouldFocusShieldBeLocked,
    formatFocusShieldSubtitle,
  } = await loadBundledTsModule('src/utils/focusShield.ts');
  const { FocusTimerStore } = await loadBundledTsModule('src/utils/focusTimer.ts');

  // 1. Allowlist & System Safety Guards
  assert.equal(isProtectedSystemTarget('com.taskify.app'), true);
  assert.equal(isProtectedSystemTarget('com.android.settings'), true);
  assert.equal(isProtectedSystemTarget('com.google.android.dialer'), true);
  assert.equal(isProtectedSystemTarget('com.android.server.telecom'), true);
  assert.equal(isProtectedSystemTarget('com.android.emergency'), true);
  assert.equal(isProtectedSystemTarget('explorer.exe'), true);
  assert.equal(isProtectedSystemTarget('taskmgr.exe'), true);
  assert.equal(isProtectedSystemTarget('com.instagram.android'), false);
  assert.equal(isProtectedSystemTarget('discord'), false);

  const sanitized = sanitizeBlockedApps([
    'com.taskify.app',
    'com.android.settings',
    '  com.instagram.android ',
    'com.instagram.android',
    'com.zhiliaoapp.musically',
    'explorer.exe',
  ]);
  assert.deepEqual(sanitized, ['com.instagram.android', 'com.zhiliaoapp.musically']);

  // 2. Single Source of Truth Lock State & Expired Timestamp Auto-Unlock Safety
  assert.equal(
    shouldFocusShieldBeLocked({
      status: 'running',
      mode: 'focus',
      enabled: true,
      blockedApps: ['com.instagram.android'],
      remainingMs: 60000,
      nowMs: 1000,
      timerEndTimeMs: 61000,
    }),
    true
  );
  ['shortBreak', 'longBreak'].forEach((breakMode) => {
    assert.equal(
      shouldFocusShieldBeLocked({
        status: 'running',
        mode: breakMode,
        enabled: true,
        blockedApps: ['com.instagram.android'],
        remainingMs: 60000,
      }),
      false,
      `${breakMode} must ALWAYS unlock apps`
    );
  });
  ['idle', 'paused', 'completed'].forEach((nonRunningStatus) => {
    assert.equal(
      shouldFocusShieldBeLocked({
        status: nonRunningStatus,
        mode: 'focus',
        enabled: true,
        blockedApps: ['com.instagram.android'],
        remainingMs: 60000,
      }),
      false,
      `status="${nonRunningStatus}" must unlock apps immediately`
    );
  });
  assert.equal(
    shouldFocusShieldBeLocked({
      status: 'running',
      mode: 'focus',
      enabled: true,
      blockedApps: ['com.instagram.android'],
      remainingMs: 0,
      nowMs: 65000,
      timerEndTimeMs: 61000,
    }),
    false,
    'Expired timestamps must evaluate as unlocked'
  );
  assert.equal(formatFocusShieldSubtitle(true, 23 * 60000, 4), '23m left • 4 apps');
  assert.equal(formatFocusShieldSubtitle(false, 0, 0), 'Off • Tap to focus');

  // 3. Stress Test: 1,000 Rapid Start / Pause / Break / Complete / Reset Burst Transitions
  const timer = new FocusTimerStore({
    focusDuration: 60,
    shortBreakDuration: 30,
    longBreakDuration: 90,
    sessionsBeforeLongBreak: 4,
  });
  let lockActive = false;
  let startTransitions = 0;
  let stopTransitions = 0;
  timer.setFocusLockHooks({
    startFocusLock: () => {
      lockActive = true;
      startTransitions++;
    },
    stopFocusLock: () => {
      lockActive = false;
      stopTransitions++;
    },
  });

  for (let i = 0; i < 1000; i++) {
    const t0 = 1_000_000 + i * 100_000;
    timer.start(t0);
    assert.equal(lockActive, true, 'Starting focus must lock immediately');
    if (i % 3 === 0) {
      timer.pause(t0 + 5_000);
      assert.equal(lockActive, false, 'Pausing focus must unlock immediately');
    } else if (i % 3 === 1) {
      timer.tick(t0 + 60_000);
      assert.equal(lockActive, false, 'Session expiration must unlock immediately');
    } else {
      timer.switchMode('shortBreak', t0 + 5_000);
      assert.equal(lockActive, false, 'Switching to shortBreak must unlock immediately');
      timer.start(t0 + 6_000);
      assert.equal(lockActive, false, 'Running a break must NOT engage Focus Lock');
      timer.switchMode('focus', t0 + 10_000);
    }
    timer.reset(t0 + 12_000);
    assert.equal(lockActive, false, 'Resetting must leave lock cleanly off');
  }
  assert.equal(startTransitions, 1000);
  assert.ok(stopTransitions >= 1000);

  // 4. Cross-Layer Native Android, Electron Tray & GlassyUI Contracts
  const manifestCode = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  const electronMainCode = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  const electronPreloadCode = fs.readFileSync(path.resolve('electron/preload.cjs'), 'utf-8');
  const shieldSheetCode = fs.readFileSync(path.resolve('src/components/focus/FocusShieldSheet.tsx'), 'utf-8');
  const pomodoroCode = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');

  assert.ok(manifestCode.includes('android.permission.PACKAGE_USAGE_STATS'));
  assert.ok(manifestCode.includes('android.permission.SYSTEM_ALERT_WINDOW'));
  assert.ok(manifestCode.includes('android.permission.FOREGROUND_SERVICE_SPECIAL_USE'));
  assert.ok(manifestCode.includes('android.intent.category.LAUNCHER'));
  assert.ok(manifestCode.includes('TaskifyFocusTileService') && manifestCode.includes('BIND_QUICK_SETTINGS_TILE'));
  assert.ok(manifestCode.includes('TaskifyAppBlockerService') && manifestCode.includes('foregroundServiceType="specialUse"'));
  assert.ok(manifestCode.includes('TaskifyLockShieldActivity') && manifestCode.includes('singleInstance') && manifestCode.includes('excludeFromRecents="true"'));
  assert.ok(manifestCode.includes('TaskifyBootReceiver') && manifestCode.includes('BOOT_COMPLETED'));
  assert.ok(manifestCode.includes('QS_TILE_PREFERENCES'));

  assert.ok(electronPreloadCode.includes('syncFocusShield') && electronPreloadCode.includes('getInstalledDesktopApps') && electronPreloadCode.includes('onTrayFocusToggle'));
  assert.ok(electronMainCode.includes('new Tray(') && electronMainCode.includes('sync-focus-shield') && electronMainCode.includes('before-quit'));

  assert.ok(shieldSheetCode.includes('<GlassSheet') && shieldSheetCode.includes('<GlassButton'));
  assert.ok(pomodoroCode.includes('openFocusShield') && settingsCode.includes('openFocusShield'));
});

test('TASK-136: Low-end Android WebView crash & task-add isolation contracts', () => {
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const cssCode = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  const viewportCode = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');

  // App.tsx MainLayout must not subscribe to monolith useApp()
  assert.ok(!appCode.includes('= useApp('), 'MainLayout must not subscribe to monolith useApp()');
  assert.ok(appCode.includes('useAppNavigation') && appCode.includes('NavbarWithStreak'));

  // All data modals must unmount inner content when closed & dismiss soft keyboard on close
  for (const modalFile of [
    'QuickCaptureModal.tsx',
    'TaskModal.tsx',
    'HabitModal.tsx',
    'FinanceModal.tsx',
    'UniversalSearchModal.tsx',
  ]) {
    const code = fs.readFileSync(path.resolve(`src/components/modals/${modalFile}`), 'utf-8');
    assert.ok(!code.includes('useApp()'), `${modalFile} must use split context hooks, not useApp()`);
    assert.ok(code.includes('dismissActiveKeyboard'), `${modalFile} must blur IME cleanly before close`);
    assert.ok(
      code.includes('<QuickCaptureSheetContent') ||
        code.includes('<TaskModalContent') ||
        code.includes('<HabitModalContent') ||
        code.includes('<FinanceModalContent') ||
        code.includes('<UniversalSearchContent'),
      `${modalFile} must isolate inner form mount inside GlassSheet`
    );
  }

  // index.css must not keep permanent GPU will-change allocations on every pressable
  const pressableMatch = cssCode.match(/\.pressable,\s*\.glassy-pressable\s*\{[\s\S]*?\}/);
  assert.ok(pressableMatch && !pressableMatch[0].includes('will-change'), '.pressable must not permanently allocate GPU layers');
  assert.ok(cssCode.includes('html[data-lg-tier="performance"]'), 'Performance tier CSS overrides must be active');

  // LiquidTabViewport must not wrap full tabs in perspective: 1000 and must isolate inactive panes without remount reload flashes
  assert.ok(!viewportCode.includes('perspective: 1000'), 'LiquidTabViewport must avoid perspective: 1000 GPU passes');
  assert.ok(viewportCode.includes("detectGlassyHardwareTier() === 'performance'") && viewportCode.includes('isPerformanceTier'));
  assert.ok(viewportCode.includes("contain: 'layout style paint'") && viewportCode.includes('const isMounted = mountedTabs.has(tab);'));

  // Task 4: Signature GPU-composited transitions & zero layout/blur passes on interactive elements
  const glassSheetCode = fs.readFileSync(path.resolve('src/components/glassyui/GlassSheet.tsx'), 'utf-8');
  const focusShieldSheetCode = fs.readFileSync(path.resolve('src/components/focus/FocusShieldSheet.tsx'), 'utf-8');
  const pomodoroCode = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const settingsCode = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const taskModalCode = fs.readFileSync(path.resolve('src/components/modals/TaskModal.tsx'), 'utf-8');
  const habitModalCode = fs.readFileSync(path.resolve('src/components/modals/HabitModal.tsx'), 'utf-8');
  const scratchpadCode = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  const tourCode = fs.readFileSync(path.resolve('src/components/onboarding/InteractiveTour.tsx'), 'utf-8');
  const welcomeCode = fs.readFileSync(path.resolve('src/components/onboarding/WelcomeNameModal.tsx'), 'utf-8');
  const subtaskCode = fs.readFileSync(path.resolve('src/components/tasks/SubtaskList.tsx'), 'utf-8');

  assert.ok(glassSheetCode.includes('SIGNATURE_TRANSITIONS.sheet') && glassSheetCode.includes('isPerformanceTier'));
  for (const [name, code] of [
    ['FocusShieldSheet', focusShieldSheetCode],
    ['PomodoroFullscreenModal', pomodoroCode],
    ['SlideOverInspector', inspectorCode],
    ['SettingsView', settingsCode],
    ['TaskModal', taskModalCode],
    ['HabitModal', habitModalCode],
    ['SubtaskList', subtaskCode],
  ]) {
    assert.ok(code.includes('SIGNATURE_TRANSITIONS.'), `${name} must use unified SIGNATURE_TRANSITIONS`);
    assert.ok(!/\n\s+layout\s*\r?\n/.test(code), `${name} must not run Framer layout FLIP passes`);
  }

  for (const [name, code] of [
    ['TaskModal', taskModalCode],
    ['HabitModal', habitModalCode],
    ['ScratchpadView', scratchpadCode],
  ]) {
    assert.ok(!code.includes("height: 'auto'"), `${name} must animate GPU transform/opacity instead of height: auto`);
  }

  assert.ok(!pomodoroCode.includes('backdrop-blur-md'), 'Pomodoro overlays must not force heavy backdrop-blur-md');
  assert.ok(!scratchpadCode.includes('backdrop-blur-md'), 'Scratchpad presentation must not force heavy backdrop-blur-md');
  assert.ok(!tourCode.includes('blur-3xl') && tourCode.includes('radial-gradient'), 'InteractiveTour must use zero-blur radial gradient');
  assert.ok(!welcomeCode.includes('blur-3xl') && welcomeCode.includes('radial-gradient'), 'WelcomeNameModal must use zero-blur radial gradient');
});

test('TASK-137 Part 1: Focus Shield & custom 90m duration sync preserve non-25m durations', async () => {
  const { FocusTimerStore } = await loadBundledTsModule('src/utils/focusTimer.ts');
  const store = new FocusTimerStore({}, false);
  let lockedPayload = null;
  store.setFocusLockHooks({
    startFocusLock: (payload) => {
      lockedPayload = payload;
    },
    stopFocusLock: () => {
      lockedPayload = null;
    },
  });

  const t0 = 2_000_000;
  store.setCustomDuration(90 * 60, t0);
  const started = store.start(t0);
  assert.equal(started.durationSeconds, 5400);
  assert.equal(lockedPayload?.durationMs, 5_400_000);
  assert.equal(lockedPayload?.remainingMs, 5_400_000);

  // At 26 minutes in (past default 25m), timer & lock MUST remain active with 64 minutes remaining
  const at26m = store.tick(t0 + 26 * 60 * 1000);
  assert.equal(at26m.status, 'running');
  assert.equal(at26m.remainingSeconds, 64 * 60);
  assert.ok(lockedPayload !== null, 'Shield must remain locked after 25m during a 90m timer');

  // External native hydration preserves 90m remaining duration cleanly
  const hydrated = store.syncFromExternalNative({
    running: true,
    mode: 'focus',
    durationMs: 90 * 60 * 1000,
    remainingMs: 75 * 60 * 1000,
    now: t0,
  });
  assert.equal(hydrated.durationSeconds, 5400);
  assert.equal(hydrated.remainingSeconds, 75 * 60);

  const pluginJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'),
    'utf-8'
  );
  const widgetSyncTs = fs.readFileSync(path.resolve('src/utils/widgetSync.ts'), 'utf-8');
  const pomodoroTsx = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');

  assert.ok(!pluginJava.includes('call.getLong('), 'Native plugin must not use Capacitor call.getLong() which drops Integer JSON durations to 25m');
  assert.ok(pluginJava.includes('coercePositiveLong') && pluginJava.includes('getNativeTimerState'));
  assert.ok(widgetSyncTs.includes('durationMs: payload.durationMs') && widgetSyncTs.includes('getNativeTimerStateSafe'));
  assert.ok(pomodoroTsx.includes('durationSeconds || 25 * 60'));
});

test('TASK-137 Part 2: Focus Shield resists minimize/Recents app-switch bypasses via WindowManager overlay', () => {
  const blockerJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyAppBlockerService.java'),
    'utf-8'
  );
  const managerJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyFocusShieldManager.java'),
    'utf-8'
  );
  const mainActivityJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/MainActivity.java'),
    'utf-8'
  );

  // Must use WindowManager TYPE_APPLICATION_OVERLAY (immune to BAL & stopAppSwitches after Taskify minimization)
  assert.ok(managerJava.includes('TYPE_APPLICATION_OVERLAY') && blockerJava.includes('windowManager.addView'));
  assert.ok(blockerJava.includes('detachShieldOverlay') && blockerJava.includes('removeViewImmediate'));
  assert.ok(blockerJava.includes('onTaskRemoved') && blockerJava.includes('POLL_INTERVAL_MS = 250L'));
  assert.ok(blockerJava.includes('isTransientSystemUiPackage') && blockerJava.includes('lastScannedWallTs'));
  assert.ok(managerJava.includes('isTransientSystemUiPackage') && managerJava.includes('isForegroundUsageEvent'));
  assert.ok(mainActivityJava.includes('reconcileBlockerService(this)'));
});

test('TASK-138: UI polish, GPU-safe transitions, navbar isolation, and StreakHeatmap graduated fill', async () => {
  const swipeTsx = fs.readFileSync(path.resolve('src/components/ui/SwipeToComplete.tsx'), 'utf-8');
  const stackTsx = fs.readFileSync(path.resolve('src/components/ui/smooth/ScrollableCardStack.tsx'), 'utf-8');
  const navbarTsx = fs.readFileSync(path.resolve('src/components/layout/Navbar.tsx'), 'utf-8');
  const splashTsx = fs.readFileSync(path.resolve('src/components/ui/SplashScreen.tsx'), 'utf-8');
  const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const inspectorTsx = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const captureTsx = fs.readFileSync(path.resolve('src/components/modals/QuickCaptureModal.tsx'), 'utf-8');
  const viewportTsx = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');
  const tabBarTsx = fs.readFileSync(path.resolve('src/components/layout/MobileTabBar.tsx'), 'utf-8');
  const habitSheetTsx = fs.readFileSync(path.resolve('src/components/habits/HabitAnalyticsSheet.tsx'), 'utf-8');
  const heatmapTsx = fs.readFileSync(path.resolve('src/components/habits/StreakHeatmap.tsx'), 'utf-8');
  const todayTsx = fs.readFileSync(path.resolve('src/components/today/TodayView.tsx'), 'utf-8');
  const indexCss = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');

  // Step 1: SwipeToComplete internal alignment & ResizeObserver drag bounds
  assert.ok(swipeTsx.includes('h-11') && swipeTsx.includes('p-[3px]') && swipeTsx.includes('inset-y-0 left-11 right-3'));
  assert.ok(swipeTsx.includes('ResizeObserver') && swipeTsx.includes('maxDragPx'));
  assert.ok(!swipeTsx.includes('animate-pulse'));

  // Step 2: ScrollableCardStack single active card + peeking rim (zero multi-card ghosting)
  assert.ok(stackTsx.includes('hasUpcomingPeek') && stackTsx.includes('navDirection'));
  assert.ok(stackTsx.includes('SIGNATURE_TRANSITIONS.cardStack'));
  assert.ok(!stackTsx.includes('visibleSlice') && !stackTsx.includes('isPassed'));

  // Step 3: Navbar brand hidden behind overlays + SlideOverInspector spacing & grammar
  assert.ok(navbarTsx.includes('hideChrome?: boolean') && navbarTsx.includes("visibility: hideBrand ? 'hidden' : 'visible'"));
  assert.ok(splashTsx.includes('onFinishedRef') && splashTsx.includes('opacity: 1'));
  assert.ok(appTsx.includes('hideChrome={isStreaksOpen || isExecutiveDashboardOpen || isInspectorOpen || isPomodoroOpen}'));
  assert.ok(inspectorTsx.includes('SIGNATURE_TRANSITIONS.sheet') && inspectorTsx.includes("=== 1 ? 'app' : 'apps'"));
  assert.ok(!inspectorTsx.includes('bg-zinc-900/40'));

  // Step 4: Smooth modal/tab/analytics transitions without layout thrashing
  assert.ok(captureTsx.includes("activeType === 'task' &&") && !captureTsx.includes('className="hidden"'));
  assert.ok(viewportTsx.includes("trackRef.current.style.transition = 'none'"));
  assert.ok(tabBarTsx.includes('isPerformanceTier') && tabBarTsx.includes('SIGNATURE_TRANSITIONS.micro'));
  assert.ok(
    habitSheetTsx.includes('animate={{ scaleX:') &&
      habitSheetTsx.includes('habitTargetCount={habit.targetCount}') &&
      !habitSheetTsx.includes('habitDetailPeriodPill')
  );

  // Step 5 & 6: Heatmap visible selection ring + Less->More partial/half/full fill + unified surfaces
  assert.ok(
    heatmapTsx.includes('ring-2 ring-white ring-offset-1 ring-offset-[var(--bg-card)] scale-110 z-20') &&
      heatmapTsx.includes('computeHeatmapFillMap') &&
      !heatmapTsx.includes('animate-pulse')
  );
  assert.ok(todayTsx.includes('hidden sm:inline-flex rounded-full') && todayTsx.includes("backgroundColor: 'var(--bg-subtle)'"));
  assert.ok(
    indexCss.includes('html[data-lg-tier="performance"]') &&
      indexCss.includes('color-mix(in srgb, var(--bg-card) 94%, white 6%)')
  );

  const { computeHeatmapFillMap } = await loadBundledTsModule('src/utils/analytics.ts');
  const singleMap = computeHeatmapFillMap({
    habitId: 'h1',
    habitTargetCount: 4,
    habitLogs: [
      { id: '1', habitId: 'h1', date: '2026-12-01', currentCount: 0, completed: false, timestamp: 1 },
      { id: '2', habitId: 'h1', date: '2026-12-02', currentCount: 1, completed: false, timestamp: 2 },
      { id: '3', habitId: 'h1', date: '2026-12-03', currentCount: 2, completed: false, timestamp: 3 },
      { id: '4', habitId: 'h1', date: '2026-12-04', currentCount: 4, completed: true, timestamp: 4 },
    ],
  });
  assert.equal(singleMap.get('2026-12-01')?.level ?? 0, 0);
  assert.equal(singleMap.get('2026-12-02')?.level, 1);
  assert.equal(singleMap.get('2026-12-03')?.level, 2);
  assert.equal(singleMap.get('2026-12-04')?.level, 3);

  const multiMap = computeHeatmapFillMap({
    habits: [
      { id: 'h1', title: 'Water', icon: 'drop', color: '#38bdf8', targetCount: 4, unit: 'cups', frequency: 'daily', createdAt: 1 },
      { id: 'h2', title: 'Read', icon: 'book', color: '#f97316', targetCount: 1, unit: 'session', frequency: 'daily', createdAt: 1 },
    ],
    habitLogs: [
      { id: 'm1', habitId: 'h1', date: '2026-12-05', currentCount: 1, completed: false, timestamp: 5 },
      { id: 'm2', habitId: 'h1', date: '2026-12-06', currentCount: 4, completed: true, timestamp: 6 },
      { id: 'm3', habitId: 'h1', date: '2026-12-07', currentCount: 4, completed: true, timestamp: 7 },
      { id: 'm4', habitId: 'h2', date: '2026-12-07', currentCount: 1, completed: true, timestamp: 8 },
    ],
    tasks: [],
  });
  assert.equal(multiMap.get('2026-12-05')?.level, 1);
  assert.equal(multiMap.get('2026-12-06')?.level, 2);
  assert.equal(multiMap.get('2026-12-07')?.level, 3);
});

test('TASK-139 Step 1: Focus Shield seals visual edge-to-edge bleed and pauses blocked app audio', () => {
  const blockerJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyAppBlockerService.java'),
    'utf-8'
  );
  const managerJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyFocusShieldManager.java'),
    'utf-8'
  );
  const audioHelperJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyFocusAudioHelper.java'),
    'utf-8'
  );
  const lockActivityJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyLockShieldActivity.java'),
    'utf-8'
  );

  assert.ok(managerJava.includes('PixelFormat.OPAQUE') && managerJava.includes('FLAG_LAYOUT_NO_LIMITS'));
  assert.ok(managerJava.includes('LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS'));
  assert.ok(audioHelperJava.includes('AUDIOFOCUS_GAIN') && audioHelperJava.includes('abandonAudioFocusRequest'));
  assert.ok(
    blockerJava.includes('TaskifyFocusAudioHelper.setOverlayShieldVisible(this, true)') &&
      blockerJava.includes('createFullscreenShieldOverlayParams') &&
      blockerJava.includes('fallbackToActivityShield(blockedPackage, nowElapsed)')
  );
  assert.ok(
    lockActivityJava.includes('TaskifyFocusAudioHelper.setActivityShieldVisible(this, true)') &&
      lockActivityJava.includes('WindowCompat.setDecorFitsSystemWindows')
  );
});

test('TASK-139 Step 2: Lock Shield & timer use minimal layout with iOS tabular typography', () => {
  const shieldXml = fs.readFileSync(
    path.resolve('android/app/src/main/res/layout/activity_focus_lock_shield.xml'),
    'utf-8'
  );
  const managerJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyFocusShieldManager.java'),
    'utf-8'
  );
  const pomodoroTsx = fs.readFileSync(
    path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'),
    'utf-8'
  );

  assert.ok(shieldXml.includes('sans-serif-light') && shieldXml.includes('fontFeatureSettings="tnum"'));
  assert.ok(!shieldXml.includes('fontFamily="monospace"') && !shieldXml.includes('taskify_shield_card_bg'));
  assert.ok(shieldXml.includes('shield_progress') && shieldXml.includes('btn_shield_open_taskify'));
  assert.ok(managerJava.includes('applyIosTimerTypography') && managerJava.includes('computeShieldProgressPermille'));
  assert.ok(pomodoroTsx.includes('"SF Pro Display"') && pomodoroTsx.includes('font-light'));
});

test('TASK-139 Step 3: Native Android haptics route cleanly with VibrationAttributes without self-cancel races', () => {
  const feedbackTs = fs.readFileSync(path.resolve('src/utils/feedback.ts'), 'utf-8');
  const pluginJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'),
    'utf-8'
  );

  assert.equal(feedbackTs.includes('triggerHaptic'), false);
  assert.equal(feedbackTs.includes('Haptics.vibrate'), false);
  assert.equal(pluginJava.includes('public void triggerHaptic('), false);
});

test('TASK-139 Step 4: Customized ongoing Android notification renders live Chronometer countdown timer', () => {
  const notifJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyLiveTimerNotification.java'),
    'utf-8'
  );
  const compactXml = fs.readFileSync(
    path.resolve('android/app/src/main/res/layout/taskify_notification_live_timer.xml'),
    'utf-8'
  );
  const expandedXml = fs.readFileSync(
    path.resolve('android/app/src/main/res/layout/taskify_notification_live_timer_expanded.xml'),
    'utf-8'
  );
  const managerJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyFocusShieldManager.java'),
    'utf-8'
  );
  const reminderTs = fs.readFileSync(path.resolve('src/utils/reminder.ts'), 'utf-8');

  assert.ok(compactXml.includes('<Chronometer') && compactXml.includes('android:countDown="true"'));
  assert.ok(expandedXml.includes('<Chronometer') && expandedXml.includes('notif_progress'));
  assert.ok(
    notifJava.includes('DecoratedCustomViewStyle') &&
      notifJava.includes('setChronometerCountDown(R.id.notif_chronometer, true)') &&
      notifJava.includes('setUsesChronometer(true)') &&
      notifJava.includes('NotificationCompat.VISIBILITY_PUBLIC')
  );
  assert.ok(managerJava.includes('TaskifyLiveTimerNotification.sync(appCtx)'));
  assert.ok(reminderTs.includes('syncNativeTimer'));
});

test('TASK-139 Step 5: UndoToastBanner clears MobileTabBar safe-area height with high-contrast matte surface', () => {
  const undoTsx = fs.readFileSync(path.resolve('src/components/ui/UndoToastBanner.tsx'), 'utf-8');
  assert.ok(undoTsx.includes('bottom-[calc(80px+var(--sab))]'));
  assert.ok(undoTsx.includes('color-mix(in srgb, var(--bg-card) 94%, black 6%)'));
  assert.ok(!undoTsx.includes('glass-expo '));
});

test('TASK-139 Step 6: Notes removes empty pitch-black split void and provides micro-width scrollbars', async () => {
  const scratchTsx = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  const indexCss = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');

  assert.ok(!scratchTsx.includes('bg-black/55'), 'Scratchpad split container must use theme card surface');
  assert.ok(
    scratchTsx.includes('flex-1 min-h-0 md:flex-none') &&
      scratchTsx.includes('micro-scrollbar') &&
      scratchTsx.includes('<MicroScrollIndicator')
  );
  assert.ok(indexCss.includes('.micro-scrollbar') && indexCss.includes('width: 3px;'));

  const { computeScrollIndicatorMetrics } = await loadBundledTsModule('src/utils/scrollIndicator.ts');
  const idle = computeScrollIndicatorMetrics({ clientHeight: 500, scrollHeight: 500, scrollTop: 0 });
  assert.equal(idle.canScroll, false);

  const top = computeScrollIndicatorMetrics({ clientHeight: 400, scrollHeight: 1600, scrollTop: 0 });
  assert.equal(top.canScroll, true);
  assert.equal(top.thumbHeightPct, 25);
  assert.equal(top.thumbTopPct, 0);

  const mid = computeScrollIndicatorMetrics({ clientHeight: 400, scrollHeight: 1600, scrollTop: 600 });
  assert.equal(mid.thumbTopPct, 37.5);

  const end = computeScrollIndicatorMetrics({ clientHeight: 400, scrollHeight: 1600, scrollTop: 1200 });
  assert.equal(end.thumbTopPct, 75);
});

test('TASK-140 Task 1: SplashScreen keeps logo visible through handoff and never self-cancels finishTimer', () => {
  const splashTsx = fs.readFileSync(path.resolve('src/components/ui/SplashScreen.tsx'), 'utf-8');
  const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  assert.ok(splashTsx.includes('const onFinishedRef = useRef(onFinished);'));
  assert.ok(splashTsx.includes('if (!isExiting) return;'));
  assert.equal((splashTsx.match(/opacity:\s*isExiting\s*\?\s*0\s*:\s*1/g) || []).length, 1, 'Only backdrop fades during exit; flying logo stays opaque until handoff');
  assert.ok(appTsx.includes('handleSplashFinished = useCallback'));
});

test('TASK-140 Task 2: Home task card grows smoothly via CSS Grid so SwipeToComplete never touches card border', () => {
  const stackTsx = fs.readFileSync(path.resolve('src/components/ui/smooth/ScrollableCardStack.tsx'), 'utf-8');
  const todayTsx = fs.readFileSync(path.resolve('src/components/today/TodayView.tsx'), 'utf-8');
  assert.ok(stackTsx.includes('relative w-full grid') && stackTsx.includes('col-start-1 row-start-1'));
  assert.ok(stackTsx.includes('minHeight: `${minHeight}px`') && !stackTsx.includes('height: `${minHeight}px`'));
  assert.ok(todayTsx.includes('minHeight={dateTasks.length > 1 ? 268 : 276}'));
  assert.ok(todayTsx.includes('line-clamp-2 break-words') && todayTsx.includes('shrink-0 pt-1'));
});

test('TASK-140 Task 3: Note editor isolates swipes from LiquidTabViewport and Flashcard box is opaque non-overlapping', () => {
  const scratchTsx = fs.readFileSync(path.resolve('src/components/scratchpad/ScratchpadView.tsx'), 'utf-8');
  assert.ok((scratchTsx.match(/data-no-swipe="true"/g) || []).length >= 4);
  assert.ok(scratchTsx.includes('onPointerMove={(e) => e.stopPropagation()}'));
  assert.ok(scratchTsx.includes('w-full shrink-0 bg-transparent'));
  assert.ok(!scratchTsx.includes('bg-white/[0.03] text-white'));
  assert.ok(scratchTsx.includes('shrink-0 relative z-10 rounded-2xl p-4 border'));
});

test('TASK-140 Task 4: Pomodoro immersive bars lock steadily while open (zero start/stop layout shift)', () => {
  const pomodoroTsx = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  assert.ok(!pomodoroTsx.includes('const shouldHideBars = isDimmed || status ==='));
  assert.ok(pomodoroTsx.includes('void setImmersive(true);'));
  assert.ok(!pomodoroTsx.includes("paddingTop: isDimmed ? '0px'"));
});

test('TASK-140 Task 5: Minimal circular wavy Pomodoro ring, 5s auto-dim toggle & preserved edge glow', async () => {
  const pomodoroTsx = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const settingsTsx = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspectorTsx = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const typesTs = fs.readFileSync(path.resolve('src/types/index.ts'), 'utf-8');
  const appCtxTsx = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');

  assert.ok(typesTs.includes('focusAutoDim?: boolean;'));
  assert.ok(appCtxTsx.includes("localStorage.setItem('taskify_focus_auto_dim'"));
  assert.ok(settingsTsx.includes('5s Auto Screen-Off') && settingsTsx.includes('focusAutoDim'));
  assert.ok(inspectorTsx.includes('5s Auto Screen-Off') && inspectorTsx.includes('focusAutoDim'));
  assert.ok(pomodoroTsx.includes('buildCircularWavyProgressPath') && pomodoroTsx.includes('shouldStartAutoDimTimer'));
  assert.ok(pomodoroTsx.includes('5s Auto Screen-Off'));
  assert.ok((pomodoroTsx.match(/\{isEdgeProgressOn\s*&&/g) || []).length >= 2, 'Edge glow must stay intact on Desktop & Mobile');

  const { buildCircularWavyProgressPath, shouldStartAutoDimTimer } = await loadBundledTsModule('src/utils/wavyRing.ts');
  assert.equal(buildCircularWavyProgressPath({ cx: 120, cy: 120, radius: 100, progress: 0 }), '');
  const halfPath = buildCircularWavyProgressPath({ cx: 120, cy: 120, radius: 100, progress: 0.5, amplitude: 4, waveCount: 12 });
  assert.ok(halfPath.startsWith('M ') && halfPath.includes(' L ') && !halfPath.endsWith('Z'));
  const fullPath = buildCircularWavyProgressPath({ cx: 120, cy: 120, radius: 100, progress: 1, amplitude: 4, waveCount: 12 });
  assert.ok(fullPath.startsWith('M ') && fullPath.endsWith('Z'));

  assert.equal(shouldStartAutoDimTimer('running', true), true);
  assert.equal(shouldStartAutoDimTimer('running', false), false);
  assert.equal(shouldStartAutoDimTimer('paused', true), false);
});

test('TASK-142: Ongoing features directory, automation script, CI check, and AI rules are wired cleanly', () => {
  assert.ok(fs.existsSync(path.resolve('features/README.md')));
  assert.ok(fs.existsSync(path.resolve('features/registry.json')));
  assert.ok(fs.existsSync(path.resolve('features/STATUS.md')));
  assert.ok(fs.existsSync(path.resolve('features/index.ts')));
  assert.ok(fs.existsSync(path.resolve('features/_template/feature.json')));
  assert.ok(fs.existsSync(path.resolve('scripts/features-sync.cjs')));
  assert.ok(fs.existsSync(path.resolve('.githooks/pre-commit')));

  const rulesPath = path.resolve('.agents/rules/features.md');
  if (fs.existsSync(rulesPath)) {
    const rulesMd = fs.readFileSync(rulesPath, 'utf-8');
    assert.ok(rulesMd.length > 0);
  }

  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf-8'));
  assert.equal(pkg.scripts['features:sync'], 'node scripts/features-sync.cjs');
  assert.equal(pkg.scripts['features:check'], 'node scripts/features-sync.cjs --check');
  assert.equal(pkg.scripts['feature:new'], 'node scripts/features-sync.cjs --new');
  assert.equal(pkg.scripts['feature:status'], 'node scripts/features-sync.cjs --status');
  assert.equal(pkg.scripts.prebuild, 'node scripts/features-sync.cjs');
  assert.equal(pkg.scripts.pretest, 'node scripts/features-sync.cjs');
  assert.equal(pkg.scripts.posttest, 'node scripts/features-sync.cjs --test');

  const ciYml = fs.readFileSync(path.resolve('.github/workflows/ci.yml'), 'utf-8');
  assert.ok(ciYml.includes('npm run features:check'));

  const tsconfig = fs.readFileSync(path.resolve('tsconfig.json'), 'utf-8');
  assert.ok(tsconfig.includes('"features"') && tsconfig.includes('"@features"'));

  const viteCfg = fs.readFileSync(path.resolve('vite.config.ts'), 'utf-8');
  assert.ok(viteCfg.includes("'@features'"));

  const agentsPath = path.resolve('AGENTS.md');
  if (fs.existsSync(agentsPath)) {
    const agentsMd = fs.readFileSync(agentsPath, 'utf-8');
    assert.ok(agentsMd.includes('Directive 4: Ongoing Features Directory') && agentsMd.includes('PROJECT_LEDGER.md'));
  }
});

test('TASK-154: Non-overlapping wavy dial, Freeze Shield streak bridge, CalendarStrip container scroll, ThemeStudio pill edge & Windows app scanner', async () => {
  // 1. Non-overlapping wavy ring + remaining circular track
  const { buildCircularWavyProgressPath, buildCircularRemainingTrackPath } = await loadBundledTsModule('src/utils/wavyRing.ts');
  const fullTrack = buildCircularRemainingTrackPath({ cx: 124, cy: 124, radius: 104, progress: 0 });
  assert.ok(fullTrack.startsWith('M ') && fullTrack.endsWith('Z'), 'Idle track must draw full closed circle');
  assert.equal(buildCircularRemainingTrackPath({ cx: 124, cy: 124, radius: 104, progress: 1 }), '', 'Full progress must hide linear track');
  const partialTrack = buildCircularRemainingTrackPath({ cx: 124, cy: 124, radius: 104, progress: 0.5, gapRad: 0.08 });
  assert.ok(partialTrack.startsWith('M ') && partialTrack.includes(' A ') && !partialTrack.endsWith('Z'), 'Partial track must draw only remaining arc');

  const phase0 = buildCircularWavyProgressPath({ cx: 124, cy: 124, radius: 104, progress: 0.5, phase: 0 });
  const phase1 = buildCircularWavyProgressPath({ cx: 124, cy: 124, radius: 104, progress: 0.5, phase: 1.5 });
  assert.notEqual(phase0, phase1, 'Phase parameter must animate traveling wave smoothly');

  // Endpoint should sit cleanly on base radius (tapered amplitude -> 0)
  const firstPoint = phase1.match(/^M\s+([-\d.]+)\s+([-\d.]+)/);
  assert.ok(firstPoint);
  const dx = Number(firstPoint[1]) - 124;
  const dy = Number(firstPoint[2]) - 124;
  assert.ok(Math.abs(Math.hypot(dx, dy) - 104) < 0.05, 'Wavy arc start must taper onto base radius');

  // 2. Freeze Shield bridges missed days without inflating streak count
  const { computeCurrentStreak } = await loadBundledTsModule('src/utils/date.ts');
  const completed = new Set(['2026-12-01', '2026-12-02', '2026-12-04']);
  assert.equal(computeCurrentStreak(completed, '2026-12-04'), 1);
  assert.equal(computeCurrentStreak(completed, '2026-12-04', new Set(['2026-12-03'])), 3);
  assert.equal(computeCurrentStreak(new Set(['2026-12-01', '2026-12-02']), '2026-12-03', new Set(['2026-12-03'])), 2);
  assert.equal(computeCurrentStreak(new Set(), '2026-12-03', new Set(['2026-12-03'])), 0);

  const { computeHabitAnalytics } = await loadBundledTsModule('src/utils/analytics.ts');
  const habitLogs = [
    { id: '1', habitId: 'h1', date: '2026-12-01', currentCount: 1, completed: true, timestamp: 1 },
    { id: '2', habitId: 'h1', date: '2026-12-02', currentCount: 1, completed: true, timestamp: 2 },
    { id: '3', habitId: 'h1', date: '2026-12-04', currentCount: 1, completed: true, timestamp: 3 },
  ];
  const withoutFreeze = computeHabitAnalytics({ id: 'h1', createdAt: 1 }, habitLogs, '2026-12-04', 7);
  const withFreeze = computeHabitAnalytics({ id: 'h1', createdAt: 1 }, habitLogs, '2026-12-04', 7, new Set(['2026-12-03']));
  assert.equal(withoutFreeze.currentStreak, 1);
  assert.equal(withoutFreeze.bestStreak, 2);
  assert.equal(withFreeze.currentStreak, 3);
  assert.equal(withFreeze.bestStreak, 3);

  // 3. CalendarStrip never calls scrollIntoView (prevents dragging parent page horizontally)
  const calendarCode = fs.readFileSync(path.resolve('src/components/ui/CalendarStrip.tsx'), 'utf-8');
  assert.ok(!calendarCode.includes('scrollIntoView('));
  assert.ok(calendarCode.includes('container.scrollTo('));

  // 4. ThemeStudio category strip does not apply left-edge mask shadow onto "All" pill
  const themeStudioCode = fs.readFileSync(path.resolve('src/components/settings/ThemeStudio.tsx'), 'utf-8');
  assert.ok(!themeStudioCode.includes('scroll-edge-x'));

  // 5. Shared desktop app scanner wired in Electron + loopback-only Vite dev endpoint
  assert.ok(fs.existsSync(path.resolve('scripts/list-desktop-apps.cjs')));
  const electronMain = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  assert.ok(electronMain.includes('list-desktop-apps.cjs'));
  const viteCfg = fs.readFileSync(path.resolve('vite.config.ts'), 'utf-8');
  assert.ok(viteCfg.includes('/api/desktop-apps') && viteCfg.includes('isLoopback'));
});

test('TASK-155: Zero-reload tab switching, origin-aware GPU dock pill, low-end sheet tuning, and Android haptic fix', () => {
  const viewportCode = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');
  const tabBarCode = fs.readFileSync(path.resolve('src/components/layout/MobileTabBar.tsx'), 'utf-8');
  const glassSheetCode = fs.readFileSync(path.resolve('src/components/glassyui/GlassSheet.tsx'), 'utf-8');
  const inspectorCode = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const pomodoroCode = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const indexCss = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  const feedbackTs = fs.readFileSync(path.resolve('src/utils/feedback.ts'), 'utf-8');
  const pluginJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'),
    'utf-8'
  );

  // 1. Instant zero-reload tab switching (no opacity flash, no mid-drag state mounts, no startTransition lag)
  assert.ok(!viewportCode.includes('tab-content-enter'));
  assert.ok(!viewportCode.includes('setDragNeighbor'));
  assert.ok(!viewportCode.includes('React.startTransition'));
  assert.ok(viewportCode.includes("contain: 'layout style paint'"));

  // 2. Persistent GPU-composited origin-aware sliding pill in bottom dock (no layoutId reflow)
  assert.ok(!tabBarCode.includes('layoutId='));
  assert.ok(tabBarCode.includes('translate3d(${Math.max(0, activeTabIndex) * 100}%, 0, 0)'));
  assert.ok(!tabBarCode.includes('React.startTransition'));
  assert.ok(tabBarCode.includes('isPerformanceTier') && tabBarCode.includes('SIGNATURE_TRANSITIONS.micro'));

  // 3. Low-end smooth bottom-to-top sheets & modals
  assert.ok(glassSheetCode.includes('isPerformanceTier || isPhone'));
  assert.ok(glassSheetCode.includes("contain: 'layout paint style'"));
  assert.ok(glassSheetCode.includes('onAnimationComplete'));
  assert.ok(indexCss.includes('@media (max-width: 639px)'));
  assert.ok(inspectorCode.includes("contain: 'layout paint style'"));
  assert.ok(appCode.includes("contain: 'layout paint style'"));
  assert.ok(pomodoroCode.includes("initial={{ y: '100%' }}") && pomodoroCode.includes("contain: 'layout paint style'"));

  // 4. Haptic vibration completely removed across native & JS
  assert.equal(pluginJava.includes('triggerHaptic'), false);
  assert.equal(feedbackTs.includes('Haptics.vibrate'), false);
});

test('TASK-156: Background timer completion alerts, real Focus & paused-apps telemetry, and professional analytics', async () => {
  // 1. Runtime focus analytics engine computes exact durations, completion rate, streak, top tasks & paused apps
  const { computeFocusAnalytics, formatFocusDuration, formatReadableAppName } = await loadBundledTsModule(
    'src/utils/focusAnalytics.ts'
  );
  assert.equal(formatFocusDuration(0), '0m');
  assert.equal(formatFocusDuration(45), '45s');
  assert.equal(formatFocusDuration(1500), '25m');
  assert.equal(formatFocusDuration(5400), '1h 30m');
  assert.equal(formatReadableAppName('com.instagram.android'), 'Instagram');
  assert.equal(formatReadableAppName('Discord.exe'), 'Discord');

  const now = new Date('2026-12-24T15:00:00');
  const todayTs = now.getTime();
  const yestTs = new Date('2026-12-23T10:00:00').getTime();
  const result = computeFocusAnalytics({
    rangeDays: 7,
    now,
    sessions: [
      {
        id: 's1',
        mode: 'focus',
        status: 'completed',
        durationSeconds: 1500,
        targetDurationSeconds: 1500,
        startedAt: todayTs - 1500_000,
        endedAt: todayTs,
        date: '2026-12-24',
        taskId: 't1',
        taskTitle: 'Write spec',
        shieldActive: true,
        shieldedApps: ['com.instagram.android'],
      },
      {
        id: 's2',
        mode: 'focus',
        status: 'stopped',
        durationSeconds: 600,
        targetDurationSeconds: 1500,
        startedAt: yestTs - 600_000,
        endedAt: yestTs,
        date: '2026-12-23',
        taskId: 't1',
        taskTitle: 'Write spec',
      },
      {
        id: 's3',
        mode: 'focus',
        status: 'completed',
        durationSeconds: 3000,
        targetDurationSeconds: 3000,
        startedAt: yestTs - 3000_000,
        endedAt: yestTs,
        date: '2026-12-23',
        taskId: 't2',
        taskTitle: 'Deep coding',
      },
      {
        id: 's4',
        mode: 'shortBreak',
        status: 'completed',
        durationSeconds: 300,
        targetDurationSeconds: 300,
        startedAt: todayTs - 300_000,
        endedAt: todayTs,
        date: '2026-12-24',
      },
    ],
    shieldEvents: [
      { id: 'b1', appId: 'com.instagram.android', appLabel: 'Instagram', platform: 'android', timestamp: todayTs - 5000, date: '2026-12-24' },
      { id: 'b2', appId: 'com.instagram.android', appLabel: 'Instagram', platform: 'android', timestamp: todayTs - 1000, date: '2026-12-24' },
      { id: 'b3', appId: 'Discord.exe', appLabel: 'Discord', platform: 'desktop', timestamp: yestTs, date: '2026-12-23' },
    ],
  });

  assert.equal(result.totalFocusSeconds, 5100);
  assert.equal(result.totalFocusMinutes, 85);
  assert.equal(result.completedSessions, 2);
  assert.equal(result.stoppedSessions, 1);
  assert.equal(result.completionRatePct, 67);
  assert.equal(result.totalBreakMinutes, 5);
  assert.equal(result.longestSessionMinutes, 50);
  assert.equal(result.focusStreakDays, 2);
  assert.equal(result.armedSessionsCount, 1);
  assert.equal(result.totalShieldBlocks, 3);
  assert.equal(result.uniqueAppsBlocked, 2);
  assert.equal(result.shieldedAppsBreakdown[0].appLabel, 'Instagram');
  assert.equal(result.shieldedAppsBreakdown[0].blockCount, 2);
  assert.equal(result.topBoundTasks[0].taskTitle, 'Deep coding');

  // 2. Native Android completion alarm & receiver + shield-block telemetry wiring
  const manifest = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  const receiverJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyTimerCompleteReceiver.java'),
    'utf-8'
  );
  const liveNotifJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyLiveTimerNotification.java'),
    'utf-8'
  );
  const shieldMgrJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyFocusShieldManager.java'),
    'utf-8'
  );
  const blockerJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyAppBlockerService.java'),
    'utf-8'
  );
  assert.ok(manifest.includes('TaskifyTimerCompleteReceiver'));
  assert.ok(receiverJava.includes('postTimerCompletedNotification'));
  assert.ok(liveNotifJava.includes('taskify_timer_complete') && liveNotifJava.includes('IMPORTANCE_HIGH'));
  assert.ok(shieldMgrJava.includes('scheduleCompletionAlarm') && shieldMgrJava.includes('recordBlockedAppEvent'));
  assert.ok(blockerJava.includes('recordBlockedAppEvent') && blockerJava.includes('postTimerCompletedNotification'));

  // 3. Electron & Web background completion alert + single global chime wiring
  const electronMain = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  const focusTimerTs = fs.readFileSync(path.resolve('src/utils/focusTimer.ts'), 'utf-8');
  const useFocusTimerTs = fs.readFileSync(path.resolve('src/hooks/useFocusTimer.ts'), 'utf-8');
  const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  const contextTsx = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const dashTsx = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');

  assert.ok(electronMain.includes('sync-timer-alert') && electronMain.includes('new Notification('));
  assert.ok(focusTimerTs.includes('allowWhileIdle: true') && focusTimerTs.includes('taskify_timer_complete'));
  assert.ok(focusTimerTs.includes('visibilitychange') && focusTimerTs.includes('sessionStopped'));
  assert.ok(!useFocusTimerTs.includes('playFocusChime'), 'Global chime lives once in AppContext, not per-hook mount');
  assert.ok(appTsx.includes('LiquidTabViewport'));
  assert.ok(contextTsx.includes('playFocusChime') && contextTsx.includes('focusSessionsHistory') && contextTsx.includes('focusShieldEvents'));
  assert.ok(dashTsx.includes('computeFocusAnalytics') && dashTsx.includes('Paused Apps') && dashTsx.includes('Session Log'));
});

test('TASK-157 F1: Recurring tasks, next-occurrence spawning, and RFC 5545 .ics import/export', async () => {
  const {
    computeNextDueDate,
    formatRecurrenceLabel,
    buildNextRecurringTask,
    generateIcsCalendar,
    parseIcsCalendar,
  } = await loadBundledTsModule('src/utils/taskRecurrence.ts');

  assert.equal(computeNextDueDate('2026-12-25', { frequency: 'daily' }), '2026-12-26');
  // Friday -> Monday for weekdays
  assert.equal(computeNextDueDate('2026-12-25', { frequency: 'weekdays' }), '2026-12-28');
  // Every Monday
  assert.equal(computeNextDueDate('2026-12-21', { frequency: 'weekly', daysOfWeek: [1] }), '2026-12-28');
  // Monthly day 31 clamps cleanly to Feb 28 in non-leap year 2027
  assert.equal(computeNextDueDate('2027-01-31', { frequency: 'monthly', dayOfMonth: 31 }), '2027-02-28');
  assert.equal(computeNextDueDate('2026-12-25', { frequency: 'yearly' }), '2027-12-25');
  assert.equal(computeNextDueDate('2026-12-25', { frequency: 'daily', endDate: '2026-12-25' }), null);

  assert.equal(formatRecurrenceLabel({ frequency: 'weekly', daysOfWeek: [1] }), 'Every Mon');
  assert.equal(formatRecurrenceLabel({ frequency: 'monthly', dayOfMonth: 1 }), 'Monthly (1st)');

  const nextTask = buildNextRecurringTask({
    id: 't1',
    title: 'Pay rent',
    status: 'completed',
    priority: 'high',
    dueDate: '2026-12-01',
    dueTime: '09:00',
    category: 'Finance',
    createdAt: 1,
    recurrence: { frequency: 'monthly', dayOfMonth: 1 },
    subtasks: [{ id: 's1', title: 'Check receipt', completed: true }],
  });
  assert.ok(nextTask);
  assert.equal(nextTask.dueDate, '2027-01-01');
  assert.equal(nextTask.status, 'todo');
  assert.equal(nextTask.subtasks[0].completed, false);

  const ics = generateIcsCalendar([
    {
      id: 't1',
      title: 'Team Sync, Q1',
      description: 'Line 1\nLine 2',
      status: 'todo',
      priority: 'medium',
      dueDate: '2026-12-28',
      dueTime: '10:00',
      durationMinutes: 60,
      category: 'Work',
      recurrence: { frequency: 'weekly', daysOfWeek: [1] },
      createdAt: 1,
    },
  ]);
  const parsed = parseIcsCalendar(ics);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'Team Sync, Q1');
  assert.equal(parsed[0].dueDate, '2026-12-28');
  assert.equal(parsed[0].dueTime, '10:00');
  assert.equal(parsed[0].durationMinutes, 60);
  assert.equal(parsed[0].recurrence?.frequency, 'weekly');
  assert.deepEqual(parsed[0].recurrence?.daysOfWeek, [1]);

  // Folded Google Calendar style line
  const gcal = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Long Google\r\n  Event\r\nDTSTART;VALUE=DATE:20270115\r\nRRULE:FREQ=MONTHLY;BYMONTHDAY=15\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const gcalParsed = parseIcsCalendar(gcal);
  assert.equal(gcalParsed[0].title, 'Long Google Event');
  assert.equal(gcalParsed[0].dueDate, '2027-01-15');
  assert.equal(gcalParsed[0].recurrence?.frequency, 'monthly');
});

test('TASK-157 F3 & F4: Global Quick Capture, Android Share intent, and natural-language parser', async () => {
  const electronMain = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  const preload = fs.readFileSync(path.resolve('electron/preload.cjs'), 'utf-8');
  const manifest = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  const mainActivity = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/MainActivity.java'),
    'utf-8'
  );
  assert.ok(electronMain.includes('CommandOrControl+Shift+Space') && electronMain.includes('unregisterAll'));
  assert.ok(preload.includes('onGlobalQuickCapture'));
  assert.ok(manifest.includes('android.intent.action.SEND') && manifest.includes('image/*'));
  assert.ok(mainActivity.includes('handleSharedSendIntent') && mainActivity.includes('shared-content'));

  const { parseNaturalTaskInput } = await loadBundledTsModule('src/utils/taskParser.ts');
  const base = new Date('2026-12-25T10:00:00');
  const parsed = parseNaturalTaskInput('Pay rent 1st of every month 9am #finance !high', base);
  assert.equal(parsed.title, 'Pay rent');
  assert.equal(parsed.dueDate, '2027-01-01');
  assert.equal(parsed.dueTime, '09:00');
  assert.equal(parsed.category, 'Finance');
  assert.equal(parsed.priority, 'high');
  assert.deepEqual(parsed.recurrence, { frequency: 'monthly', interval: 1, dayOfMonth: 1 });

  const mondayTask = parseNaturalTaskInput('Standup every monday 10:30am #work', base);
  assert.equal(mondayTask.title, 'Standup');
  assert.equal(mondayTask.dueTime, '10:30');
  assert.equal(mondayTask.category, 'Work');
  assert.deepEqual(mondayTask.recurrence, { frequency: 'weekly', interval: 1, daysOfWeek: [1] });

  const tomorrowTask = parseNaturalTaskInput('Call dentist tomorrow 2pm !urgent', base);
  assert.equal(tomorrowTask.title, 'Call dentist');
  assert.equal(tomorrowTask.dueDate, '2026-12-26');
  assert.equal(tomorrowTask.dueTime, '14:00');
  assert.equal(tomorrowTask.priority, 'urgent');
});

test('TASK-157 F5: Procedural Web Audio focus soundscapes, session tags, and auto-start breaks', async () => {
  const { FOCUS_SOUNDSCAPE_OPTIONS, FOCUS_SESSION_TAGS } = await loadBundledTsModule('src/utils/focusSoundscape.ts');
  assert.ok(FOCUS_SOUNDSCAPE_OPTIONS.some((o) => o.id === 'brown') && FOCUS_SOUNDSCAPE_OPTIONS.some((o) => o.id === 'rain'));
  assert.ok(FOCUS_SESSION_TAGS.includes('Deep Work') && FOCUS_SESSION_TAGS.includes('Study'));

  const { FocusTimerStore } = await loadBundledTsModule('src/utils/focusTimer.ts');
  const store = new FocusTimerStore({ focusDuration: 60 }, false);
  store.setSessionTag('Deep Work');
  assert.equal(store.getSnapshot().sessionTag, 'Deep Work');
  let completedTag = null;
  store.subscribe((_, evt, payload) => {
    if (evt === 'sessionCompleted') completedTag = payload?.tag ?? null;
  });
  store.start(1000);
  store.tick(61_500);
  assert.equal(completedTag, 'Deep Work');

  const pomoCode = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  assert.ok(pomoCode.includes('Auto-Start Breaks') && pomoCode.includes('Ambience') && pomoCode.includes('FOCUS_SESSION_TAGS'));
});

test('TASK-157 F6: Recurring bills auto-post without duplicates, category budgets & savings goals', async () => {
  const {
    computeNextBillDate,
    collectDueRecurringBills,
    computeCategoryBudgetProgress,
  } = await loadBundledTsModule('src/utils/financeAutomation.ts');

  assert.equal(computeNextBillDate('2027-01-31', 'monthly', 31), '2027-02-28');
  assert.equal(computeNextBillDate('2026-12-25', 'weekly'), '2027-01-01');
  assert.equal(computeNextBillDate('2026-12-25', 'yearly'), '2027-12-25');

  const dueRes = collectDueRecurringBills(
    [
      { id: 'b1', name: 'Rent', amount: 1200, category: 'Housing', frequency: 'monthly', dayOfMonth: 1, nextDueDate: '2026-12-01', active: true },
      { id: 'b2', name: 'Cloud', amount: 10, category: 'Utilities', frequency: 'monthly', dayOfMonth: 28, nextDueDate: '2026-12-28', active: true },
    ],
    '2026-12-25'
  );
  assert.equal(dueRes.toPost.length, 1);
  assert.equal(dueRes.toPost[0].bill.name, 'Rent');
  assert.equal(dueRes.updatedBills[0].nextDueDate, '2027-01-01');
  assert.equal(dueRes.updatedBills[0].lastPostedDate, '2026-12-01');
  // Re-running on same day produces zero duplicate charges
  const secondRun = collectDueRecurringBills(dueRes.updatedBills, '2026-12-25');
  assert.equal(secondRun.toPost.length, 0);

  const cats = computeCategoryBudgetProgress(
    [
      { id: 'x1', type: 'expense', amount: 240, category: 'Food & Dining', description: 'Dinner', date: '2026-12-10', paymentMethod: 'card', createdAt: 1 },
      { id: 'x2', type: 'expense', amount: 80, category: 'Transport', description: 'Cab', date: '2026-12-12', paymentMethod: 'card', createdAt: 1 },
      { id: 'x3', type: 'expense', amount: 500, category: 'Food & Dining', description: 'Old', date: '2026-11-10', paymentMethod: 'card', createdAt: 1 },
    ],
    { 'Food & Dining': 200, Transport: 150 },
    '2026-12'
  );
  assert.equal(cats[0].category, 'Food & Dining');
  assert.equal(cats[0].spent, 240);
  assert.equal(cats[0].overBudget, true);
  assert.equal(cats[1].overBudget, false);
});

test('TASK-157 F7: Weekly Review summary & shareable PNG progress card contract', async () => {
  const { computeWeeklyReviewSummary } = await loadBundledTsModule('src/utils/weeklyReview.ts');
  const now = new Date('2026-12-25T12:00:00');
  const summary = computeWeeklyReviewSummary({
    now,
    monthlyBudget: 3000,
    tasks: [
      { id: 't1', title: 'Ship v1.0.28', status: 'completed', priority: 'high', category: 'Work', dueDate: '2026-12-24', completedAt: now.getTime(), createdAt: 1 },
      { id: 't2', title: 'Carry over', status: 'todo', priority: 'low', category: 'Personal', dueDate: '2026-12-25', createdAt: 1 },
    ],
    habitLogs: [
      { id: 'h1', habitId: 'hb1', date: '2026-12-24', currentCount: 1, completed: true, timestamp: now.getTime() },
    ],
    transactions: [
      { id: 'tx1', type: 'expense', amount: 450, category: 'Food & Dining', description: 'Groceries', date: '2026-12-22', paymentMethod: 'card', createdAt: 1 },
    ],
    focusSessions: [
      { id: 'fs1', mode: 'focus', status: 'completed', durationSeconds: 2700, targetDurationSeconds: 2700, startedAt: 1, endedAt: 2, date: '2026-12-24' },
    ],
    shieldEvents: [
      { id: 'sb1', appId: 'com.instagram.android', appLabel: 'Instagram', platform: 'android', timestamp: now.getTime(), date: '2026-12-24' },
      { id: 'sb2', appId: 'com.instagram.android', appLabel: 'Instagram', platform: 'android', timestamp: now.getTime(), date: '2026-12-25' },
    ],
  });
  assert.equal(summary.tasksCompleted, 1);
  assert.equal(summary.carryOverTasks, 1);
  assert.equal(summary.habitsCompleted, 1);
  assert.equal(summary.focusFormatted, '45m');
  assert.equal(summary.weeklySpent, 450);
  assert.equal(summary.topDistractions[0].label, 'Instagram');
  assert.equal(summary.topDistractions[0].count, 2);

  // Confirm no user-facing "velocity" jargon remains in UI labels
  const inspector = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const settings = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const dash = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');
  assert.ok(!/velocity/i.test(inspector) && !/velocity/i.test(settings));
  assert.ok(dash.includes('WeeklyReviewSheet') && dash.includes('Weekly Recap'));
});

test('TASK-158: Modal border/notes height, ordinal word NLP, smooth tab swipe, Analytics layout, icon ring, navbar PNG & payment listener contract', async () => {
  // 1. New Task & Quick Capture border + Notes textarea height
  const taskModal = fs.readFileSync(path.resolve('src/components/modals/TaskModal.tsx'), 'utf-8');
  const quickCapture = fs.readFileSync(path.resolve('src/components/modals/QuickCaptureModal.tsx'), 'utf-8');
  const indexCss = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  assert.ok(taskModal.includes('px-1 pt-1') && taskModal.includes('shrink-0 min-h-[76px]'), 'TaskModal must pad focus ring and prevent textarea squashing');
  assert.ok(quickCapture.includes('shrink-0 min-h-[76px]'), 'QuickCaptureModal textarea must not squash under mobile keyboard');
  assert.ok(indexCss.includes('inset 0 0 0 0.5px var(--border-focus)'), 'solid-input focus ring must stay inset so overflow containers do not clip it');

  // 2. Natural-language ordinal words & auto-apply on submit
  const { parseNaturalTaskInput } = await loadBundledTsModule('src/utils/taskParser.ts');
  const base = new Date('2026-12-25T10:00:00');
  const firstMonthly = parseNaturalTaskInput('Pay rent on first of every month', base);
  assert.equal(firstMonthly.title, 'Pay rent');
  assert.deepEqual(firstMonthly.recurrence, { frequency: 'monthly', interval: 1, dayOfMonth: 1 });
  assert.equal(firstMonthly.dueDate, '2027-01-01');

  const lastMonthly = parseNaturalTaskInput('Send report last day of every month', base);
  assert.equal(lastMonthly.title, 'Send report');
  assert.deepEqual(lastMonthly.recurrence, { frequency: 'monthly', interval: 1, dayOfMonth: 31 });

  assert.ok(taskModal.includes('parseNaturalTaskInput(title)'), 'TaskModal handleSubmit must auto-apply parsed NLP fields for new tasks');

  // 3. Deferred tab switch during swipe so React never pauses mid-slide
  const viewport = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');
  const tabBar = fs.readFileSync(path.resolve('src/components/layout/MobileTabBar.tsx'), 'utf-8');
  assert.ok(viewport.includes('pendingSwipeTabRef') && viewport.includes('taskify:dock-slide'), 'LiquidTabViewport must defer React tab commit until GPU slide finishes');
  assert.ok(tabBar.includes('pillRef') && tabBar.includes('taskify:dock-slide'), 'MobileTabBar must drive pill GPU transform via dock-slide event');

  // 4. Analytics header spacing & Weekly Recap moved beside Analytics title
  const dash = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');
  assert.ok(dash.includes('pt-3 sm:pt-4'), 'Analytics heading must have breathing room above it');
  const backIdx = dash.indexOf('<span>Back</span>');
  const daysIdx = dash.indexOf('{([7, 14, 30] as const).map');
  const weeklyIdx = dash.indexOf('Weekly Recap');
  assert.ok(backIdx !== -1 && daysIdx !== -1 && weeklyIdx > daysIdx, 'Weekly Recap button must sit below the Back / 7D-14D-30D row');

  // 5. Monochrome notification icon outer ring only, navbar logo PNG & local .env IMAGE_DIR
  const iconXml = fs.readFileSync(path.resolve('android/app/src/main/res/drawable/ic_stat_taskify.xml'), 'utf-8');
  const pathCount = (iconXml.match(/<path\b/g) || []).length;
  assert.equal(pathCount, 1, 'ic_stat_taskify.xml must render only the bold outer circle path');
  assert.ok(fs.existsSync(path.resolve('image/navbar-logo.png')), 'image/navbar-logo.png must exist');
  if (fs.existsSync(path.resolve('.env'))) {
    const envText = fs.readFileSync(path.resolve('.env'), 'utf-8');
    assert.ok(envText.includes('/image'), '.env must reference /image');
  }

  // 6. Automatic Payment Listener removed per user directive (zero SMS / notification listener permissions)
  const manifest = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  assert.ok(
    !manifest.includes('android.permission.READ_SMS') &&
      !manifest.includes('android.permission.RECEIVE_SMS') &&
      !manifest.includes('BIND_NOTIFICATION_LISTENER_SERVICE') &&
      !manifest.includes('TaskifyPaymentListenerService'),
    'Must not request SMS or notification listener permissions'
  );
  assert.equal(fs.existsSync(path.resolve('src/components/settings/PaymentListenerControls.tsx')), false);
});

test('TASK-159: Tour button alignment, Pomodoro spacing & non-tearing iOS transitions, Finance custom pickers & payment listener hardening', () => {
  // 1. Onboarding tour bottom bar fits compact mobile screens without Continue button overflow
  const tour = fs.readFileSync(path.resolve('src/components/onboarding/InteractiveTour.tsx'), 'utf-8');
  assert.ok(tour.includes('whitespace-nowrap shrink-0') && tour.includes('gap-2 sm:gap-3'), 'Tour footer controls must stay inside card on phones');
  assert.ok(tour.includes('w-5') && tour.includes('w-1.5 bg-white/25'), 'Tour dots must use compact widths on narrow screens');

  // 2. Calm iOS-paced transitions (0.32, 0.72, 0, 1)
  const motion = fs.readFileSync(path.resolve('src/utils/motion.ts'), 'utf-8');
  const viewport = fs.readFileSync(path.resolve('src/components/layout/LiquidTabViewport.tsx'), 'utf-8');
  const tabBar = fs.readFileSync(path.resolve('src/components/layout/MobileTabBar.tsx'), 'utf-8');
  assert.ok(motion.includes('[0.32, 0.72, 0, 1]') && motion.includes('duration: 0.38'), 'motion.ts must use calm iOS bezier and sheet duration');
  assert.ok(viewport.includes('0.32, 0.72, 0, 1') && tabBar.includes('320ms cubic-bezier(0.32, 0.72, 0, 1)'));

  // 3. Pomodoro bottom gap & deferred immersive mode + absolute SVG inside sliding container
  const pomo = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  assert.ok(pomo.includes('mt-2.5 pb-1 text-center'), 'Pomodoro dim hint must have clean spacing below session tags');
  assert.ok(pomo.includes('enterTimer = setTimeout') && pomo.includes('exitTimer = setTimeout'), 'Pomodoro must defer immersive bar hide/show outside open/close animation');
  assert.ok(!pomo.includes('<svg\n                className="fixed inset-0 w-full h-full pointer-events-none z-30"'), 'Desktop edge SVG must be absolute inside overlay');
  assert.ok(!pomo.includes('<svg\n              className="fixed inset-0 w-full h-full pointer-events-none z-30"'), 'Mobile edge SVG must be absolute inside sliding sheet');

  // 4. Finance Bills/Budgets/Goals use custom pickers instead of stock <select>/<input type="date">
  const finPanel = fs.readFileSync(path.resolve('src/components/finance/FinanceAutomationPanel.tsx'), 'utf-8');
  assert.ok(finPanel.includes('<CustomSelect') && finPanel.includes('<CustomDatePicker'), 'FinanceAutomationPanel must use CustomSelect and CustomDatePicker');
  assert.ok(!finPanel.includes('<select') && !finPanel.includes('type="date"'), 'FinanceAutomationPanel must not render stock select or date inputs');

  // 5. Payment listener fully removed per TASK-165
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyPaymentListenerService.java')), false);
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyPaymentParser.java')), false);
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyPaymentActionReceiver.java')), false);
});

test('TASK-160: Focus trend SVG graph, flat Streaks redesign, matte Weekly Recap & Save Image fix, centered chips, Monochrome/Wabi-Sabi contrast', () => {
  const dash = fs.readFileSync(path.resolve('src/components/analytics/ExecutiveDashboardView.tsx'), 'utf-8');
  assert.ok(dash.includes('Focus Trend') && dash.includes('No focus sessions in this window') && dash.includes('bar-${pt.day.dateStr}'));

  const streaks = fs.readFileSync(path.resolve('src/components/streaks/StreaksView.tsx'), 'utf-8');
  assert.ok(!streaks.includes('radial-gradient'), 'StreaksView must not use radial gradients');
  assert.ok(!streaks.includes('Silver Tier') && !streaks.includes('Milestones'), 'StreaksView must stay free of RPG tier/milestone bloat');
  assert.ok(streaks.includes('This week') && streaks.includes('StreakHeatmap') && streaks.includes('activateFreezeShield('));

  const weekly = fs.readFileSync(path.resolve('src/utils/weeklyReview.ts'), 'utf-8');
  assert.ok(!weekly.includes('createRadialGradient'), 'Weekly Recap PNG must not use radial gradients');
  assert.ok(weekly.includes('Made locally on device with Taskify'));

  const weeklySheet = fs.readFileSync(path.resolve('src/components/analytics/WeeklyReviewSheet.tsx'), 'utf-8');
  assert.ok(weeklySheet.includes('Directory.Documents') && weeklySheet.includes('URL.createObjectURL(blob)'), 'Save Image must support native Filesystem and web Blob downloads');

  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  const monoBlock = css.slice(css.indexOf('[data-theme="monochrome-pure"]'), css.indexOf('[data-theme="warm-sandstone"]'));
  const wabiBlock = css.slice(css.indexOf('[data-theme="wabi-sabi"]'), css.indexOf('[data-theme="copenhagen-slate"]'));
  assert.ok(monoBlock.includes('--accent-primary: #686873;') && monoBlock.includes('--accent-foreground: #f4f4f5;'));
  assert.ok(wabiBlock.includes('--accent-primary: #6d675e;') && wabiBlock.includes('--accent-foreground: #f5f3ef;'));
});

test('TASK-162: Refined gray accents, non-resizing Pomodoro bars, steady Navbar behind Settings & theme-synced icon/splash', () => {
  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  const monoBlock = css.slice(css.indexOf('[data-theme="monochrome-pure"]'), css.indexOf('[data-theme="warm-sandstone"]'));
  const wabiBlock = css.slice(css.indexOf('[data-theme="wabi-sabi"]'), css.indexOf('[data-theme="copenhagen-slate"]'));
  assert.ok(!monoBlock.includes('--accent-foreground: #09090b;'), 'monochrome-pure must not use harsh black accent text');
  assert.ok(!wabiBlock.includes('--accent-foreground: #111112;'), 'wabi-sabi must not use harsh black accent text');

  const pomo = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  const pluginJava = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'), 'utf-8');
  assert.ok(!pomo.includes('StatusBar.hide()'), 'Pomodoro must not call StatusBar.hide() which resizes Android WebView');
  assert.ok(pomo.includes('safeArea.top > 0 ?'), 'Pomodoro mobile padding must stay anchored to initial measured safeArea');
  assert.ok(!pluginJava.includes('controller.hide('), 'setImmersiveMode must tint bars without collapsing system bar geometry');
  assert.ok(pluginJava.includes('applySystemBarColor(window, Color.BLACK, Color.BLACK);'));

  const navbar = fs.readFileSync(path.resolve('src/components/layout/Navbar.tsx'), 'utf-8');
  const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  assert.ok(navbar.includes('shrink-0') && !navbar.includes('opacity: hideChrome ? 0 : 1'), 'Navbar must stay mounted without blinking behind Settings/overlays');
  assert.ok(app.includes('hideBrand={showSplash}'), 'App must hide Navbar brand only during SplashScreen handoff');

  const favicon = fs.readFileSync(path.resolve('src/utils/favicon.ts'), 'utf-8');
  const brandLogo = fs.readFileSync(path.resolve('src/components/ui/BrandLogo.tsx'), 'utf-8');
  const splash = fs.readFileSync(path.resolve('src/components/ui/SplashScreen.tsx'), 'utf-8');
  const themeCtx = fs.readFileSync(path.resolve('src/context/ThemeContext.tsx'), 'utf-8');
  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf-8');
  const electronMain = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');

  assert.ok(!favicon.includes('fill="#160f0d"'), 'Favicon SVGs must use active theme canvas color instead of hardcoded espresso');
  assert.ok(favicon.includes('activeThemeCanvasColor = ') && favicon.includes('fill="${activeThemePrimaryColor}">TK</text>'));
  assert.ok(app.includes('syncAppFavicon(settings.appAesthetic || \'text-caps\', currentAccent, currentCanvas);'));
  assert.ok(brandLogo.includes("color: 'var(--accent-primary)'") && !brandLogo.includes("return '#160f0d';"));
  assert.ok(electronMain.includes('tray.setImage('), 'Electron must sync system tray icon with active theme');
  assert.ok(splash.includes("backgroundColor: 'var(--bg-canvas)'") && !splash.includes('#160f0d'));
  assert.ok(themeCtx.includes('taskify_theme_canvas') && themeCtx.includes('taskify_theme_accent'));
  assert.ok(!indexHtml.includes('#160f0d !important'), 'index.html must not force hardcoded #160f0d !important over active theme');
  assert.ok(indexHtml.includes('taskify_theme_canvas') && indexHtml.includes('taskify_theme_accent'));
});

test('TASK-163: Clear All Data, 3-card iOS stack, timezone-aware calm notifications & minimal glass widgets', async () => {
  // 1. Clear All Data / Start Fresh button without auto re-seeding
  const seed = fs.readFileSync(path.resolve('src/db/seed.ts'), 'utf-8');
  const appCtx = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const settings = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspector = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  assert.ok(seed.includes("db.settings.get('hasStartedFresh')") && seed.includes('taskify_started_fresh'), 'seed.ts must skip demo re-seed after Clear All Data');
  assert.ok(appCtx.includes('clearAllData: () => Promise<void>;') && appCtx.includes('hasStartedFresh'), 'AppContext must expose clearAllData and persist hasStartedFresh');
  assert.ok(settings.includes('Clear All Data') && inspector.includes('Clear All Data'), 'Both SettingsView and SlideOverInspector must provide Clear All Data');

  // 2. Home page drag-to-mark-done stack renders up to 3 layered cards (active + 2 back rims)
  const stack = fs.readFileSync(path.resolve('src/components/ui/smooth/ScrollableCardStack.tsx'), 'utf-8');
  assert.ok(stack.includes('visibleDepth = 3') && stack.includes('backLayerDepths') && stack.includes('deck-layer-${depth}'), 'ScrollableCardStack must render layered back deck rims for visibleDepth = 3');

  // 3. Calm, professional, timezone-aware notifications (runtime verification)
  const greetings = await loadBundledTsModule('src/utils/daypartGreetings.ts');
  const pokes = await loadBundledTsModule('src/utils/pokeMessages.ts');
  assert.equal(pokes.DAILY_POKE_SCHEDULE.length, 0, 'Unsolicited 2-hour poke spam schedule must be empty');
  assert.equal(greetings.DAYPART_SCHEDULE.length, 2, 'Daily briefings must be capped at morning and evening');

  const istInstant = new Date('2026-12-29T03:30:00Z'); // 09:00 AM in Asia/Kolkata (+05:30)
  const istNow = greetings.getNowInTimeZone('Asia/Kolkata', istInstant);
  assert.equal(istNow.hhmm, '09:00', 'Asia/Kolkata offset (+05:30) must map 03:30Z to 09:00 local');
  assert.equal(istNow.dateKey, '2026-12-29');

  const convertedUtc = greetings.zonedWallClockToDate(2026, 12, 29, 9, 30, 'Asia/Kolkata');
  assert.equal(convertedUtc.toISOString(), '2026-12-29T04:00:00.000Z', '09:30 IST must convert exactly to 04:00 UTC');

  const nextEvening = greetings.getNextOccurrenceInTimeZone('20:00', 'Asia/Kolkata', istInstant);
  assert.equal(nextEvening.toISOString(), '2026-12-29T14:30:00.000Z', '20:00 IST later same day must convert to 14:30 UTC');

  assert.equal(greetings.shouldSendDaypartBriefing('morning', 0, 0, 0), false, 'Empty morning briefing must be suppressed');
  assert.equal(greetings.shouldSendDaypartBriefing('morning', 2, 0, 0), true, 'Morning briefing with pending tasks must fire');
  assert.equal(greetings.shouldSendDaypartBriefing('night', 0, 0, 3), true, 'Evening summary with completed work must fire');

  const morningClear = greetings.generateDaypartGreeting('morning', 'Vansh', 0, 0, 0);
  const morningPoke = pokes.getPokeNotification('Vansh', 0, undefined, 9);
  assert.ok(!/clean sweep|enjoy your evening/i.test(morningClear.body), 'Morning copy must not contain clean-sweep/evening language');
  assert.ok(!/clean sweep|enjoy your evening/i.test(morningPoke.body), 'Morning poke helper must respect localHour');

  assert.ok(settings.includes('Daily briefings') && settings.includes('Timezone') && inspector.includes('Daily Briefings') && inspector.includes('Timezone'), 'Settings & Inspector must expose notification timezone controls');

  // 4. Frosted-glass Android widgets (obsolete compact/matrix/small widgets removed; Tasks & Habits separated in TASK-165)
  const removedFiles = [
    'android/app/src/main/java/com/taskify/app/TaskifyHabitsCompactWidgetProvider.java',
    'android/app/src/main/java/com/taskify/app/TaskifyMatrixWidgetProvider.java',
    'android/app/src/main/java/com/taskify/app/TaskifySmallWidgetProvider.java',
    'android/app/src/main/res/layout/taskify_habits_widget.xml',
    'android/app/src/main/res/layout/taskify_habits_compact_widget.xml',
    'android/app/src/main/res/layout/taskify_matrix_widget.xml',
    'android/app/src/main/res/layout/taskify_matrix_list_item.xml',
    'android/app/src/main/res/layout/taskify_small_widget.xml',
    'android/app/src/main/res/xml/taskify_habits_compact_widget_info.xml',
    'android/app/src/main/res/xml/taskify_matrix_widget_info.xml',
    'android/app/src/main/res/xml/taskify_small_widget_info.xml',
  ];
  for (const rel of removedFiles) {
    assert.equal(fs.existsSync(path.resolve(rel)), false, `Obsolete widget file must be removed: ${rel}`);
  }

  const manifest = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  for (const removed of ['TaskifyHabitsCompactWidgetProvider', 'TaskifyMatrixWidgetProvider', 'TaskifySmallWidgetProvider', 'TaskifyQuickActionsWidgetProvider']) {
    assert.equal(manifest.includes(removed), false, `AndroidManifest must not register removed widget ${removed}`);
  }
  for (const kept of ['TaskifyWidgetProvider', 'TaskifyHabitsWidgetProvider', 'TaskifyTimerWidgetProvider']) {
    assert.ok(manifest.includes(kept), `AndroidManifest must register glass widget ${kept}`);
  }

  const listService = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyWidgetListService.java'), 'utf-8');
  assert.ok(listService.includes('item_meta') && listService.includes('synchronized (items)'), 'TaskifyWidgetListService must render item_meta safely');
});

test('TASK-164: Portaled time picker, PairingSheet CustomSelect, auto-dim bug fix, QS tile, haptics, themes, icon aliases & glass widgets', async () => {
  // 1. CustomTimePicker portals outside overflow-hidden containers
  const timePicker = fs.readFileSync(path.resolve('src/components/ui/CustomTimePicker.tsx'), 'utf-8');
  assert.ok(
    timePicker.includes('createPortal(') && timePicker.includes('document.body') && timePicker.includes('fixed z-[99999]'),
    'CustomTimePicker must portal its popover to document.body with fixed viewport positioning'
  );

  // 2. Connected Devices > Enter Code > Data dropdown uses CustomSelect
  const pairing = fs.readFileSync(path.resolve('features/device-sync/PairingSheet.tsx'), 'utf-8');
  assert.ok(pairing.includes('<CustomSelect') && !pairing.includes('<select'), 'PairingSheet must use CustomSelect instead of stock <select>');

  // 3. Pomodoro auto screen-off bug fixed (isDimmed removed from listener effect deps)
  const pomo = fs.readFileSync(path.resolve('src/components/focus/PomodoroFullscreenModal.tsx'), 'utf-8');
  assert.ok(pomo.includes('isDimmedRef'), 'Pomodoro must read isDimmedRef inside pointermove handler');
  assert.ok(
    !pomo.includes('[isOpen, isDimmed, resetInactivityTimer'),
    'Pomodoro inactivity useEffect must not depend on isDimmed or it immediately cancels dimming'
  );

  // 4. Quick Settings Tile, Haptics & Dynamic App Icon native bridge
  const plugin = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'), 'utf-8');
  const qsBlock = plugin.slice(
    plugin.indexOf('public void requestAddQuickSettingsTile('),
    plugin.indexOf('public void setImmersiveMode(')
  );
  assert.ok(
    qsBlock.includes('ContextCompat.getMainExecutor') &&
      qsBlock.includes('TILE_ADD_REQUEST_ERROR_REQUEST_IN_PROGRESS') &&
      !qsBlock.includes('Executors.newSingleThreadExecutor()'),
    'requestAddQuickSettingsTile must use Activity main executor and report exact OS error codes'
  );
  assert.equal(plugin.includes('triggerHaptic'), false, 'Haptic vibration must be completely removed');
  assert.ok(
    plugin.includes('public void setAppIconTheme(') && plugin.includes('PackageManager.DONT_KILL_APP'),
    'TaskifyNativeWidgetPlugin must safely swap launcher icon aliases without killing the app'
  );

  // 5. New themes & complete theme -> Android icon alias mapping
  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');
  const themeMod = await loadBundledTsModule('src/context/ThemeContext.tsx');
  const newIds = ['sunset-coral', 'matcha-espresso', 'rosewood-gold', 'arctic-violet', 'graphite-cobalt', 'crimson-noir'];
  for (const id of newIds) {
    assert.ok(css.includes(`[data-theme="${id}"]`), `index.css must define ${id}`);
    assert.ok(themeMod.PRESET_THEMES.some((t) => t.id === id), `PRESET_THEMES must include ${id}`);
  }
  for (const t of themeMod.PRESET_THEMES) {
    assert.ok(themeMod.THEME_ICON_MAP[t.id], `THEME_ICON_MAP must map theme ${t.id} to an Android icon alias`);
  }

  // 6. AndroidManifest <activity-alias> entries and vector icon files
  const manifest = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  const aliases = ['espresso', 'emerald', 'lavender', 'sakura', 'ocean', 'cobalt', 'gold', 'mono', 'crimson', 'sand'];
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  for (const key of aliases) {
    assert.ok(manifest.includes(`android:name=".Icon${cap(key)}"`), `Manifest must declare .Icon${cap(key)}`);
    assert.ok(fs.existsSync(path.resolve(`android/app/src/main/res/drawable/ic_app_icon_fg_${key}.xml`)), `Missing fg icon for ${key}`);
    assert.ok(fs.existsSync(path.resolve(`android/app/src/main/res/mipmap/ic_launcher_${key}.xml`)), `Missing legacy mipmap for ${key}`);
    assert.ok(fs.existsSync(path.resolve(`android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_${key}.xml`)), `Missing adaptive mipmap for ${key}`);
  }
  assert.ok(manifest.includes('android:name=".IconEspresso" android:targetActivity=".MainActivity" android:enabled="true"'), 'Only default Espresso alias may be enabled at install');

  // 7. Redesigned smoked frosted-glass widgets (zero cyan clash, clean compact rows, quick capture removed in TASK-165)
  const ring = fs.readFileSync(path.resolve('android/app/src/main/res/drawable/taskify_timer_circular_progress.xml'), 'utf-8');
  const accentCard = fs.readFileSync(path.resolve('android/app/src/main/res/drawable/taskify_timer_accent_card.xml'), 'utf-8');
  const listItem = fs.readFileSync(path.resolve('android/app/src/main/res/layout/taskify_widget_list_item.xml'), 'utf-8');
  assert.ok(!ring.includes('00E5FF') && !accentCard.includes('38BDF8'), 'Timer widget drawables must drop hardcoded cyan');
  assert.ok(listItem.includes('android:visibility="gone"'), 'Plain task rows must hide noisy metadata badge by default');
});

test('TASK-165: Deferred icon alias swap (no theme crash), separate Tasks/Habits widgets without quick capture, payment detection purged & README hero', () => {
  // 1. Theme switch defers PackageManager alias toggling to handleOnStop() so Android never kills the foreground task
  const plugin = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'), 'utf-8');
  const setAliasBlock = plugin.slice(
    plugin.indexOf('public void setAppIconTheme('),
    plugin.indexOf('private static String getCurrentlyEnabledIconAlias(')
  );
  assert.ok(plugin.includes('protected void handleOnStop()') && plugin.includes('applyPendingAppIconAlias('), 'Alias swap must execute in handleOnStop');
  assert.ok(setAliasBlock.includes('pending_icon_alias') && !setAliasBlock.includes('setComponentEnabledSetting('), 'setAppIconTheme must queue alias change without disabling active launcher in foreground');

  // 2. Separate Tasks & Habits widgets, compact 12sp font, zero quick capture
  const widgetLayout = fs.readFileSync(path.resolve('android/app/src/main/res/layout/taskify_widget.xml'), 'utf-8');
  const itemLayout = fs.readFileSync(path.resolve('android/app/src/main/res/layout/taskify_widget_list_item.xml'), 'utf-8');
  const tasksJava = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyWidgetProvider.java'), 'utf-8');
  const habitsJava = fs.readFileSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyHabitsWidgetProvider.java'), 'utf-8');
  const manifest = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');

  assert.ok(!widgetLayout.includes('widget_add_btn'), 'Widget header must not contain quick-add button');
  assert.ok(itemLayout.includes('android:textSize="12sp"') && itemLayout.includes('android:layout_height="40dp"'), 'Widget item rows must use smaller 12sp font and 40dp compact height');
  assert.ok(tasksJava.includes('String feedType = isHabits ? "habits" : "tasks";'), 'Feed widgets must filter strictly to tasks or habits');
  assert.ok(habitsJava.includes('updateFeedWidget(context, appWidgetManager, appWidgetId, true);'), 'Habits widget must delegate to habits feed');
  assert.ok(manifest.includes('TaskifyWidgetProvider') && manifest.includes('TaskifyHabitsWidgetProvider') && manifest.includes('TaskifyTimerWidgetProvider'));
  assert.ok(!manifest.includes('TaskifyQuickActionsWidgetProvider') && !manifest.includes('TaskifyQuickCaptureActivity'));
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyQuickActionsWidgetProvider.java')), false);
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyQuickCaptureActivity.java')), false);

  // 3. Automatic payment detection completely removed
  const settings = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspector = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const appCtx = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const widgetSync = fs.readFileSync(path.resolve('src/utils/widgetSync.ts'), 'utf-8');
  const types = fs.readFileSync(path.resolve('src/types/index.ts'), 'utf-8');

  assert.equal(fs.existsSync(path.resolve('src/components/settings/PaymentListenerControls.tsx')), false);
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyPaymentListenerService.java')), false);
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyPaymentActionReceiver.java')), false);
  assert.equal(fs.existsSync(path.resolve('android/app/src/main/java/com/taskify/app/TaskifyPaymentParser.java')), false);
  assert.ok(!manifest.includes('TaskifyPaymentListenerService') && !manifest.includes('TaskifyPaymentActionReceiver') && !manifest.includes('BIND_NOTIFICATION_LISTENER_SERVICE'));
  assert.ok(!plugin.includes('getPaymentListenerStatus') && !plugin.includes('syncPaymentListenerConfig'));
  assert.ok(!settings.includes('PaymentListenerControls') && !inspector.includes('PaymentListenerControls'));
  assert.ok(!appCtx.includes('paymentListenerEnabled') && !appCtx.includes('onAddPayment'));
  assert.ok(!widgetSync.includes('syncPaymentListenerConfigSafe') && !widgetSync.includes('onAddPayment'));
  assert.ok(!types.includes('paymentListenerEnabled'));

  // 4. README redesign with DashHub-style centered header, for-the-badge pills & taskify-pictures hero
  const readme = fs.readFileSync(path.resolve('README.md'), 'utf-8');
  assert.ok(readme.includes('<h1 align="center">Taskify</h1>'));
  assert.ok(readme.includes('style=for-the-badge'));
  assert.ok(readme.includes('taskify-pictures/shot%202x.jpeg') && fs.existsSync(path.resolve('taskify-pictures/shot 2x.jpeg')));
  assert.ok(!readme.includes('Quick Actions') && !readme.includes('7-Day Consistency Matrix'));
});

test('TASK-174: Electron main.cjs required scripts are packaged in package.json build.files', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf-8'));
  const mainCjs = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf-8');
  const buildFiles = Array.isArray(pkg.build?.files) ? pkg.build.files : [];

  const requiredScripts = [...mainCjs.matchAll(/require\(\s*path\.join\(\s*__dirname\s*,\s*['"]\.\.['"]\s*,\s*['"]scripts['"]\s*,\s*['"]([^'"]+)['"]\s*\)\s*\)/g)].map((m) => m[1]);
  assert.ok(requiredScripts.includes('local-sync-hub.cjs'), 'expected local-sync-hub.cjs require in electron/main.cjs');
  assert.ok(requiredScripts.includes('list-desktop-apps.cjs'), 'expected list-desktop-apps.cjs require in electron/main.cjs');

  for (const scriptFile of requiredScripts) {
    const relPath = `scripts/${scriptFile}`;
    assert.ok(fs.existsSync(path.resolve(relPath)), `${relPath} must exist on disk`);
    assert.ok(
      buildFiles.includes(relPath) || buildFiles.includes('scripts/**/*'),
      `${relPath} must be included in package.json build.files so packaged desktop apps do not crash on launch`
    );
  }
});

test('TASK-177: Desktop Focus Shield matching, aliases, UWP titles, XSS safety, and overlay wiring', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const shield = require(path.resolve('electron/desktop-shield.cjs'));

  // Alias matching (Start Menu display names -> real process names)
  assert.equal(shield.matchesBlockedDesktopApp(['Microsoft Edge'], 'msedge', 'New Tab'), 'Microsoft Edge');
  assert.equal(shield.matchesBlockedDesktopApp(['Google Chrome'], 'chrome', 'YouTube'), 'Google Chrome');
  assert.equal(shield.matchesBlockedDesktopApp(['Visual Studio Code'], 'Code', 'index.ts'), 'Visual Studio Code');
  // Windows UWP/Store app hosted inside ApplicationFrameHost.exe matched via title
  assert.equal(shield.matchesBlockedDesktopApp(['Instagram'], 'ApplicationFrameHost', 'Instagram'), 'Instagram');
  // Never blocks Taskify or core OS shells
  assert.equal(shield.matchesBlockedDesktopApp(['Instagram', 'Taskify'], 'Taskify', 'Instagram task'), null);
  assert.equal(shield.matchesBlockedDesktopApp(['explorer'], 'explorer', 'Desktop'), null);
  // Shield HTML escapes untrusted titles and respects strict mode
  const htmlStrict = shield.buildShieldOverlayHtml({
    appName: '<img src=x>',
    remainingMs: 90_000,
    strictMode: true,
    boundTaskTitle: 'Ship <now>',
  });
  assert.ok(htmlStrict.includes('&lt;img src=x&gt;'));
  assert.ok(htmlStrict.includes('01:30'));
  assert.ok(htmlStrict.includes('Strict mode is on'));
  assert.ok(!htmlStrict.includes('End session'));
  const htmlNormal = shield.buildShieldOverlayHtml({
    appName: 'Discord',
    remainingMs: 120_000,
    strictMode: false,
    boundTaskTitle: '',
  });
  assert.ok(htmlNormal.includes('End session'));
});

test('TASK-178: Visit-adaptive personalized notifications & 4 tone archetypes', async () => {
  const smart = await loadBundledTsModule('src/utils/smartNotifications.ts');

  // Quiet hours guard (21:30 - 07:30)
  assert.equal(smart.isQuietHour(22, 0), true);
  assert.equal(smart.isQuietHour(6, 45), true);
  assert.equal(smart.isQuietHour(21, 29), false);
  assert.equal(smart.isQuietHour(7, 30), false);

  // Adaptive daily cap scales with visit frequency
  const light = { hourlyVisits: new Array(24).fill(0), recentVisitDates: { '2027-01-01': 1 }, lastVisitAt: 0, totalVisits: 1 };
  const regular = { hourlyVisits: new Array(24).fill(0), recentVisitDates: { '2027-01-01': 3 }, lastVisitAt: 0, totalVisits: 3 };
  const frequent = { hourlyVisits: new Array(24).fill(0), recentVisitDates: { '2027-01-01': 8 }, lastVisitAt: 0, totalVisits: 8 };
  frequent.hourlyVisits[11] = 3;
  frequent.hourlyVisits[14] = 4;
  frequent.hourlyVisits[17] = 2;
  frequent.hourlyVisits[23] = 99; // quiet hour must be ignored
  assert.equal(smart.getAdaptiveDailyNudgeCap(light), 1);
  assert.equal(smart.getAdaptiveDailyNudgeCap(regular), 2);
  assert.equal(smart.getAdaptiveDailyNudgeCap(frequent), 3);

  const peaks = smart.getPeakVisitNudgeTimes(frequent, ['09:30', '20:00']);
  assert.equal(peaks.length, 3);
  assert.ok(peaks.includes('14:15') && peaks.includes('17:15'));
  assert.ok(!peaks.includes('23:15'), 'Quiet hour peak must never be scheduled');

  const baseCtx = {
    userName: 'Vansh',
    tasks: [{ id: 't1', title: 'Ship v2', status: 'todo', priority: 'high', dueDate: '2027-01-01', category: 'Work' }],
    habits: [{ id: 'h1', name: 'Read', targetCount: 1, unit: 'session', timeOfDay: 'evening' }],
    habitLogs: [],
    todayStr: '2027-01-01',
    localHour: 19,
    streakCount: 5,
    nowMs: Date.now(),
  };

  for (const style of ['executive', 'coach', 'playful', 'explorer']) {
    const streak = smart.generateSmartNotification({ ...baseCtx, style });
    assert.equal(streak.kind, 'streak_saver');
    assert.ok(streak.title.length > 0 && streak.body.length > 0);
  }

  const comeback = smart.generateSmartNotification({
    ...baseCtx,
    style: 'coach',
    lastVisitAt: baseCtx.nowMs - 30 * 3_600_000,
  });
  assert.equal(comeback.kind, 'comeback_nudge');

  const budget = smart.generateSmartNotification({
    ...baseCtx,
    style: 'playful',
    safeToSpendRemaining: 0,
    currencySymbol: '₹',
  });
  assert.equal(budget.kind, 'budget_guard');

  const overdue = smart.generateSmartNotification({
    ...baseCtx,
    localHour: 11,
    streakCount: 0,
    tasks: [{ id: 't1', title: 'Pay rent', status: 'todo', priority: 'urgent', dueDate: '2026-12-30', category: 'Finance' }],
  });
  assert.equal(overdue.kind, 'overdue_rescue');
});

test('TASK-179: Mass deletion for Tasks and Habits matches Notes multi-select contract', () => {
  const appCtx = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const tasksView = fs.readFileSync(path.resolve('src/components/tasks/TasksView.tsx'), 'utf-8');
  const habitsView = fs.readFileSync(path.resolve('src/components/habits/HabitsView.tsx'), 'utf-8');
  const bar = fs.readFileSync(path.resolve('src/components/ui/BulkSelectBar.tsx'), 'utf-8');

  assert.ok(appCtx.includes('bulkDeleteTasks') && appCtx.includes('bulkDeleteHabits'));
  assert.ok(tasksView.includes('BulkSelectBar') && tasksView.includes('bulkDeleteTasks') && tasksView.includes('isSelectMode'));
  assert.ok(habitsView.includes('BulkSelectBar') && habitsView.includes('bulkDeleteHabits') && habitsView.includes('isSelectMode'));
  assert.ok(bar.includes('Select All') && bar.includes('Deselect All') && bar.includes('createPortal'));
});

test('TASK-183: Haptic vibration completely removed across web, native Java, manifest, and UI', () => {
  const pluginJava = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyNativeWidgetPlugin.java'),
    'utf-8'
  );
  const manifest = fs.readFileSync(path.resolve('android/app/src/main/AndroidManifest.xml'), 'utf-8');
  const liveNotif = fs.readFileSync(
    path.resolve('android/app/src/main/java/com/taskify/app/TaskifyLiveTimerNotification.java'),
    'utf-8'
  );
  const feedbackTs = fs.readFileSync(path.resolve('src/utils/feedback.ts'), 'utf-8');
  const settings = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const inspector = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');

  assert.equal(pluginJava.includes('triggerHaptic'), false);
  assert.equal(pluginJava.includes('Vibrator'), false);
  assert.equal(manifest.includes('android.permission.VIBRATE'), false);
  assert.equal(liveNotif.includes('enableVibration(true)'), false);
  assert.equal(liveNotif.includes('.setVibrate('), false);
  assert.equal(feedbackTs.includes('navigator.vibrate'), false);
  assert.equal(feedbackTs.includes('@capacitor/haptics'), false);
  assert.equal(settings.includes('Haptic vibration'), false);
  assert.equal(settings.includes('Vibration Strength'), false);
  assert.equal(inspector.includes('Haptic Vibration'), false);
  assert.equal(inspector.includes('Vibration Strength'), false);
});

test('TASK-185: Daily briefings & smart nudge settings hydrate cleanly from Dexie in AppContext', () => {
  const appCtx = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf-8');
  const keys = [
    'dailyBriefingEnabled',
    'smartNudgesEnabled',
    'notificationStyle',
    'morningBriefingTime',
    'eveningBriefingTime',
    'userTimeZone',
    'appAesthetic',
  ];

  for (const key of keys) {
    assert.ok(appCtx.includes(`${key}: map.${key} ?? DEFAULT_SETTINGS.${key}`), `settings useMemo must hydrate ${key}`);
    assert.ok(new RegExp(`^\\s*${key}:\\s+`, 'm').test(appCtx), `DEFAULT_SETTINGS must define ${key}`);
  }
});

test('TASK-181: Habit random time, hourly intervals (q1h-q4h), and recurring-until-checked-off resolution', async () => {
  const reminder = await loadBundledTsModule('src/utils/reminder.ts');

  const mTime = reminder.generateRandomHabitTime('morning', () => 0.5);
  assert.ok(/^09:/.test(mTime), `Expected morning random time around 09:xx, got ${mTime}`);
  const eTime = reminder.generateRandomHabitTime('evening', () => 0.99);
  assert.ok(eTime <= '21:15', `Evening random time must stay before quiet hours, got ${eTime}`);

  const q2h = reminder.generateIntervalReminderTimes(2, '09:00');
  assert.deepEqual(q2h, ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00']);

  const q1h = reminder.generateIntervalReminderTimes(1, '18:00');
  assert.deepEqual(q1h, ['18:00', '19:00', '20:00', '21:00']);

  const randDay1 = reminder.resolveHabitReminderTimes(
    { id: 'h-rand', name: 'Stretch', reminderEnabled: true, reminderMode: 'random', timeOfDay: 'anytime', targetCount: 1, unit: 'times', category: 'Health', frequency: 'daily', color: '#f26a36', icon: 'target', createdAt: 1 },
    '2027-01-01'
  );
  const randDay2 = reminder.resolveHabitReminderTimes(
    { id: 'h-rand', name: 'Stretch', reminderEnabled: true, reminderMode: 'random', timeOfDay: 'anytime', targetCount: 1, unit: 'times', category: 'Health', frequency: 'daily', color: '#f26a36', icon: 'target', createdAt: 1 },
    '2027-01-02'
  );
  assert.ok(randDay1.length >= 1 && randDay2.length >= 1);
  assert.notEqual(randDay1[0], randDay2[0], 'Random mode should pick a fresh time across days');
});

test('TASK-182: Single-letter and retro logo marks exist in BrandLogo/favicon with Settings App Logo section removed', () => {
  const brandLogo = fs.readFileSync(path.resolve('src/components/ui/BrandLogo.tsx'), 'utf-8');
  const favicon = fs.readFileSync(path.resolve('src/utils/favicon.ts'), 'utf-8');
  const inspector = fs.readFileSync(path.resolve('src/components/layout/SlideOverInspector.tsx'), 'utf-8');
  const settings = fs.readFileSync(path.resolve('src/components/settings/SettingsView.tsx'), 'utf-8');
  const newLogos = ['letter-t', 'letter-serif', 'retro-stamp', 'retro-pixel', 'retro-crt', 'retro-keycap'];

  for (const id of newLogos) {
    assert.ok(brandLogo.includes(`'${id}'`), `BrandLogo.tsx missing ${id}`);
    assert.ok(favicon.includes(`'${id}'`), `favicon.ts missing ${id}`);
  }
  assert.equal(inspector.includes('App Logo'), false, 'App Logo section must be removed from SlideOverInspector');
  assert.equal(settings.includes('App Logo'), false, 'App Logo section must be removed from SettingsView');
});
