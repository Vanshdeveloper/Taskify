export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type NotificationStyle = 'executive' | 'coach' | 'playful' | 'explorer';
export type TaskStatus = 'todo' | 'in_progress' | 'completed';
export type ReminderPreset = 'at_due' | '15m_before' | '1h_before' | '1d_before' | 'custom';
export type TaskRecurrenceFrequency = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

export interface TaskRecurrence {
  frequency: TaskRecurrenceFrequency;
  interval?: number;
  daysOfWeek?: number[]; // 0=Sun..6=Sat
  dayOfMonth?: number; // 1..31
  endDate?: string; // YYYY-MM-DD
}

export interface SyncMetadata {
  updatedAt?: number;
  deletedAt?: number;
  updatedBy?: string;
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // HH:MM (e.g. "14:30")
  durationMinutes?: number; // Optional time-block length for schedule view
  recurrence?: TaskRecurrence;
  reminderEnabled?: boolean;
  reminderPreset?: ReminderPreset;
  reminderTime?: string; // HH:MM (e.g. "14:15")
  reminderTimes?: string[]; // Multiple reminder times (e.g. ["13:45", "14:00"])
  category: string;
  tags?: string[];
  createdAt: number;
  completedAt?: number;
  subtasks?: Subtask[];
  isTemplate?: boolean;
  updatedAt?: number;
  deletedAt?: number;
  updatedBy?: string;
}

export interface TaskTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  priority: Priority;
  icon?: string;
  estimatedMinutes?: number;
  tags?: string[];
  subtasks?: { title: string }[];
}

export type TaskSortBy = 'dueDate' | 'priority' | 'title' | 'createdAt';
export type TaskSortOrder = 'asc' | 'desc';


export type HabitTimeOfDay = 'anytime' | 'morning' | 'afternoon' | 'evening';
export type HabitFrequency = 'daily' | 'weekdays' | 'weekends';

export interface Habit {
  id: string;
  name: string;
  description?: string;
  category: string;
  targetCount: number;
  unit: string;
  frequency: HabitFrequency;
  timeOfDay: HabitTimeOfDay;
  color: string;
  icon: string;
  reminderEnabled?: boolean;
  reminderMode?: 'fixed' | 'random' | 'interval';
  reminderIntervalHours?: number; // 1, 2, 3, or 4 hours when reminderMode === 'interval'
  reminderTimes?: string[]; // Array of "HH:MM", e.g. ["09:00", "13:00", "18:00"]
  createdAt: number;
  updatedAt?: number;
  deletedAt?: number;
  updatedBy?: string;
}

export interface ReminderAlert {
  id: string;
  type: 'task' | 'habit' | 'poke' | 'daypart';
  entityId: string;
  title: string;
  subtitle: string;
  time: string;
}

export interface HabitLog {
  id: string;
  habitId: string;
  date: string; // YYYY-MM-DD
  currentCount: number;
  completed: boolean;
  timestamp: number;
  updatedAt?: number;
  deletedAt?: number;
  updatedBy?: string;
}

export type TransactionType = 'expense' | 'income';
export type PaymentMethod = 'card' | 'cash' | 'transfer' | 'apple_pay' | 'other';

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  createdAt: number;
  updatedAt?: number;
  deletedAt?: number;
  updatedBy?: string;
}

export interface RecurringBill {
  id: string;
  name: string;
  amount: number;
  category: string;
  frequency: 'monthly' | 'weekly' | 'yearly';
  dayOfMonth?: number;
  nextDueDate: string; // YYYY-MM-DD
  lastPostedDate?: string;
  active: boolean;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  targetDate?: string;
}

export type NavbarHeight = 'compact' | 'default' | 'spacious';
export type NavbarGlass = 'solid' | 'glass' | 'frosted' | 'vibrant';

export type AppAesthetic =
  | 'dynamic-theme'
  | 'espresso-terracotta'
  | 'kyoto-matcha'
  | 'lavender-mist'
  | 'nordic-sky'
  | 'minimal-obsidian'
  | 'molten-amber'
  | 'text-dot'
  | 'text-brackets'
  | 'text-caps'
  | 'text-terminal'
  | 'text-spark'
  | 'letter-t'
  | 'letter-serif'
  | 'retro-stamp'
  | 'retro-pixel'
  | 'retro-crt'
  | 'retro-keycap';

export type HapticSoundStyle = 'precision' | 'apple' | 'mechanical' | 'pop' | 'subtle' | 'mute';
export type SurfaceMaterial = 'classic-solid';
export type FocusSoundscapeMode = 'off' | 'brown' | 'rain' | 'air';

export interface FocusSessionRecord {
  id: string;
  mode: 'focus' | 'shortBreak' | 'longBreak';
  status: 'completed' | 'stopped';
  durationSeconds: number;
  targetDurationSeconds: number;
  startedAt: number;
  endedAt: number;
  date: string; // YYYY-MM-DD local date
  taskId?: string | null;
  taskTitle?: string | null;
  tag?: string | null;
  shieldActive?: boolean;
  shieldedApps?: string[];
}

export interface ShieldBlockEvent {
  id: string;
  appId: string;
  appLabel: string;
  platform: 'android' | 'desktop' | 'web';
  timestamp: number;
  date: string; // YYYY-MM-DD local date
}

export interface UserSettings {
  monthlyBudget: number;
  currency: string;
  currencyExplicit?: boolean;
  userName: string;
  darkMode: boolean;
  theme?: AppTheme;
  surfaceMaterial?: SurfaceMaterial;
  appAesthetic?: AppAesthetic;
  navbarHeight?: NavbarHeight;
  navbarGlass?: NavbarGlass;
  hapticSound?: HapticSoundStyle;
  focusEdgeProgress?: boolean;
  focusAutoDim?: boolean;
  focusEdgeRadius?: number | 'auto';
  focusEdgeInset?: number;
  focusLockEnabled?: boolean;
  focusBlockedApps?: string[];
  focusLockStrictMode?: boolean;
  focusTileAutoStartTimer?: boolean;
  focusAutoStartBreaks?: boolean;
  focusSoundscape?: FocusSoundscapeMode;
  focusSoundscapeVolume?: number;
  dailyBriefingEnabled?: boolean;
  smartNudgesEnabled?: boolean;
  notificationStyle?: NotificationStyle;
  morningBriefingTime?: string; // HH:MM in userTimeZone (default "09:30")
  eveningBriefingTime?: string; // HH:MM in userTimeZone (default "20:00")
  userTimeZone?: string; // "auto" or IANA timezone (e.g. "Asia/Kolkata")
  hasSeenTour?: boolean;
}

export interface ScratchCard {
  id: string;
  title: string;
  content: string;
  backContent?: string;
  isTwoSided?: boolean;
  isPinned?: boolean;
  category?: string;
  color?: string;
  createdAt: string;
  updatedAt: string;
  syncUpdatedAt?: number;
  deletedAt?: number;
  updatedBy?: string;
}

export type ActiveTab = 'today' | 'tasks' | 'habits' | 'streaks' | 'finance' | 'scratchpad' | 'settings';
export type ThemeCategory = 'all' | 'soft' | 'dark' | 'minimalist' | 'custom';

export type AppTheme =
  | 'espresso-terracotta'
  | 'forest-rose'
  | 'pistachio-cream'
  | 'velvet-burgundy'
  | 'obsidian-pure'
  | 'nordic-frost'
  | 'tokyo-neon'
  | 'kyoto-matcha'
  | 'amber-dune'
  | (string & {});

declare global {
  interface Window {
    electronAPI?: {
      setAppIcon: (dataUrl: string) => void;
      syncFocusShield?: (state: {
        active: boolean;
        enabled: boolean;
        strictMode: boolean;
        blockedApps: string[];
        remainingMs: number;
        boundTaskTitle?: string | null;
      }) => Promise<{ success: boolean }>;
      getInstalledDesktopApps?: () => Promise<{
        apps: Array<{ id: string; label: string; category?: string }>;
      }>;
      getDesktopFocusStatus?: () => Promise<{
        active: boolean;
        lastBlockedApp?: string | null;
      }>;
      getLocalSyncHubInfo?: () => Promise<{
        ok: boolean;
        port: number;
        addresses: string[];
        displayAddress: string;
        wsUrl: string;
      }>;
      onTrayFocusToggle?: (
        callback: (payload: { action: 'toggle' | 'open-shield' | 'end' }) => void
      ) => () => void;
      onDesktopShieldBlocked?: (
        callback: (payload: { appName: string; timestamp: number }) => void
      ) => () => void;
      syncTimerAlert?: (payload: {
        running: boolean;
        remainingMs: number;
        mode: 'focus' | 'shortBreak' | 'longBreak';
        boundTaskTitle?: string | null;
      }) => Promise<{ success: boolean }>;
      onDesktopTimerCompleted?: (
        callback: (payload: { mode: 'focus' | 'shortBreak' | 'longBreak'; timestamp: number }) => void
      ) => () => void;
      onGlobalQuickCapture?: (
        callback: (payload: { timestamp: number }) => void
      ) => () => void;
    };
  }
}
