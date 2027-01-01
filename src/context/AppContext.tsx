import React, { createContext, useContext, useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { useMotionValue, type MotionValue } from 'framer-motion';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getTodayString } from '../db';
import { computeCurrentStreak } from '../utils/date';
import { seedInitialDataIfNeeded } from '../db/seed';
import type {
  Task,
  Habit,
  HabitLog,
  Transaction,
  UserSettings,
  ActiveTab,
  ReminderAlert,
  TaskTemplate,
  Subtask,
  ScratchCard,
  FocusSessionRecord,
  ShieldBlockEvent,
  RecurringBill,
  SavingsGoal,
} from '../types';
import type { DeleteConfirmOptions } from '../components/modals/ConfirmDeleteModal';
import { feedback, triggerCompletionConfetti } from '../utils/feedback';
import { formatTime12Hour, sendNativeNotification, requestNotificationPermission, syncNativeScheduledReminders, resolveHabitReminderTimes } from '../utils/reminder';
import { autodetectCurrency } from '../utils/currency';
import {
  buildBriefingSchedule,
  DEFAULT_EVENING_BRIEFING_TIME,
  DEFAULT_MORNING_BRIEFING_TIME,
  generateDaypartGreeting,
  getNowInTimeZone,
  shouldSendDaypartBriefing,
} from '../utils/daypartGreetings';
import {
  generateSmartNotification,
  getPeakVisitNudgeTimes,
  isQuietHour,
  loadVisitProfile,
  recordAppVisit,
} from '../utils/smartNotifications';
import { BUILTIN_TASK_TEMPLATES, duplicateTaskData, createTaskFromTemplateData } from '../utils/taskTemplates';
import { buildNextRecurringTask } from '../utils/taskRecurrence';
import { setQuickCapturePrefill } from '../utils/quickCaptureBridge';
import { collectDueRecurringBills } from '../utils/financeAutomation';
import {
  syncWidgetData,
  pollWidgetEvents,
  syncFocusShieldState,
  getNativeTimerStateSafe,
} from '../utils/widgetSync';
import { focusTimerStore, type FocusSessionEventPayload } from '../utils/focusTimer';
import { focusSoundscapeEngine } from '../utils/focusSoundscape';
import { sanitizeBlockedApps, shouldFocusShieldBeLocked } from '../utils/focusShield';
import { sanitizeNoteHtml } from '../utils/sanitizeHtml';
import { undoToastStore } from '../utils/undoStore';
import { deviceSyncEngine } from '@features/device-sync';

function syncStamp() {
  return {
    updatedAt: Date.now(),
    updatedBy: deviceSyncEngine.getDeviceId(),
  };
}

function formatDateKeyFromTimestamp(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface FinanceStats {
  monthlyIncome: number;
  monthlyExpenses: number;
  netBalance: number;
  todaySpend: number;
  dailySafeToSpend: number;
  monthlyBudget: number;
}

interface AppContextType {
  isDbReady: boolean;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  slideProgress: MotionValue<number>;
  isQuickCaptureOpen: boolean;
  setIsQuickCaptureOpen: (open: boolean) => void;

  // Tasks
  tasks: Task[];
  addTask: (data: Omit<Task, 'id' | 'createdAt'>) => Promise<string>;
  toggleTask: (id: string, event?: React.MouseEvent, options?: { silent?: boolean }) => Promise<void>;
  updateTask: (id: string, updates: Partial<Task>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  bulkDeleteTasks: (ids: string[]) => Promise<void>;
  duplicateTask: (id: string) => Promise<string>;
  createTaskFromTemplate: (templateIdOrData: string | TaskTemplate) => Promise<string>;
  updateTaskSubtasks: (taskId: string, subtasks: Subtask[]) => Promise<void>;


  // Habits
  habits: Habit[];
  habitLogs: HabitLog[];
  addHabit: (data: Omit<Habit, 'id' | 'createdAt'>) => Promise<string>;
  updateHabit: (id: string, updates: Partial<Habit>) => Promise<void>;
  incrementHabit: (id: string, event?: React.MouseEvent, options?: { silent?: boolean }) => Promise<void>;
  decrementHabit: (id: string) => Promise<void>;
  toggleHabit: (id: string, event?: React.MouseEvent) => Promise<void>;
  deleteHabit: (id: string) => Promise<void>;
  bulkDeleteHabits: (ids: string[]) => Promise<void>;
  getHabitTodayLog: (id: string) => HabitLog | undefined;
  getHabitStreak: (id: string) => number;
  freezeShields: number;
  frozenDates: string[];
  activateFreezeShield: (dateStr?: string) => Promise<{ ok: boolean; reason?: 'none-left' | 'already-protected' }>;

  // Focus & Shield Telemetry
  focusSessions: FocusSessionRecord[];
  shieldBlockEvents: ShieldBlockEvent[];

  // Smart Finance Automation
  recurringBills: RecurringBill[];
  categoryBudgets: Record<string, number>;
  savingsGoals: SavingsGoal[];
  addRecurringBill: (bill: Omit<RecurringBill, 'id' | 'active'>) => Promise<void>;
  deleteRecurringBill: (id: string) => Promise<void>;
  setCategoryBudget: (category: string, limit: number | null) => Promise<void>;
  addSavingsGoal: (goal: Omit<SavingsGoal, 'id'>) => Promise<void>;
  contributeSavingsGoal: (id: string, amount: number) => Promise<void>;
  deleteSavingsGoal: (id: string) => Promise<void>;

  // Finance
  transactions: Transaction[];
  addTransaction: (data: Omit<Transaction, 'id' | 'createdAt'> & { id?: string }) => Promise<string>;
  updateTransaction: (id: string, updates: Partial<Transaction>) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  financeStats: FinanceStats;

  // Scratchpad & Flashcards
  scratchCards: ScratchCard[];
  addScratchCard: (data: Omit<ScratchCard, 'id' | 'createdAt' | 'updatedAt'>, silent?: boolean) => Promise<string>;
  updateScratchCard: (id: string, updates: Partial<ScratchCard>, silent?: boolean) => Promise<void>;
  deleteScratchCard: (id: string) => Promise<void>;
  bulkDeleteScratchCards: (ids: string[]) => Promise<void>;

  // Settings & Storage
  settings: UserSettings;
  updateSettings: (updates: Partial<UserSettings>) => Promise<void>;
  exportDataAsJson: () => Promise<string>;
  importDataFromJson: (jsonString: string) => Promise<boolean>;
  resetToDefaults: () => Promise<void>;
  clearAllData: () => Promise<void>;

  // Gen-Z Delete Confirmation
  isDeleteConfirmOpen: boolean;
  deleteConfirmOptions: DeleteConfirmOptions | null;
  requestDelete: (options: DeleteConfirmOptions) => void;
  closeDeleteConfirm: () => void;

  // Reminders & Notifications
  activeReminderAlert: ReminderAlert | null;
  dismissReminderAlert: () => void;
  completeReminderAlert: (alert: ReminderAlert) => Promise<void>;
  requestNotificationPermission: () => Promise<NotificationPermission>;

  // Shared Modals & Editing
  isTaskModalOpen: boolean;
  editingTask: Task | null;
  openTaskModal: () => void;
  openEditTaskModal: (task: Task) => void;
  closeTaskModal: () => void;
  isHabitModalOpen: boolean;
  editingHabit: Habit | null;
  openHabitModal: () => void;
  openEditHabitModal: (habit: Habit) => void;
  closeHabitModal: () => void;
  isFinanceModalOpen: boolean;
  editingTransaction: Transaction | null;
  openFinanceModal: () => void;
  openEditFinanceModal: (tx: Transaction) => void;
  closeFinanceModal: () => void;
  isSearchModalOpen: boolean;
  openSearchModal: () => void;
  closeSearchModal: () => void;
  isStreaksOpen: boolean;
  openStreaks: () => void;
  closeStreaks: () => void;
  isPomodoroOpen: boolean;
  openPomodoro: () => void;
  closePomodoro: () => void;
  isFocusShieldOpen: boolean;
  openFocusShield: () => void;
  closeFocusShield: () => void;
  isInspectorOpen: boolean;
  openInspector: () => void;
  closeInspector: () => void;
  isExecutiveDashboardOpen: boolean;
  openExecutiveDashboard: () => void;
  closeExecutiveDashboard: () => void;
  isTourOpen: boolean;
  openTour: () => void;
  closeTour: () => void;
}

const AppContext = createContext<AppContextType | null>(null);

export type AppNavigationContextType = Pick<
  AppContextType,
  | 'isDbReady'
  | 'activeTab'
  | 'setActiveTab'
  | 'slideProgress'
  | 'isQuickCaptureOpen'
  | 'setIsQuickCaptureOpen'
  | 'isDeleteConfirmOpen'
  | 'deleteConfirmOptions'
  | 'requestDelete'
  | 'closeDeleteConfirm'
  | 'isTaskModalOpen'
  | 'editingTask'
  | 'openTaskModal'
  | 'openEditTaskModal'
  | 'closeTaskModal'
  | 'isHabitModalOpen'
  | 'editingHabit'
  | 'openHabitModal'
  | 'openEditHabitModal'
  | 'closeHabitModal'
  | 'isFinanceModalOpen'
  | 'editingTransaction'
  | 'openFinanceModal'
  | 'openEditFinanceModal'
  | 'closeFinanceModal'
  | 'isSearchModalOpen'
  | 'openSearchModal'
  | 'closeSearchModal'
  | 'isStreaksOpen'
  | 'openStreaks'
  | 'closeStreaks'
  | 'isPomodoroOpen'
  | 'openPomodoro'
  | 'closePomodoro'
  | 'isFocusShieldOpen'
  | 'openFocusShield'
  | 'closeFocusShield'
  | 'isInspectorOpen'
  | 'openInspector'
  | 'closeInspector'
  | 'isExecutiveDashboardOpen'
  | 'openExecutiveDashboard'
  | 'closeExecutiveDashboard'
  | 'isTourOpen'
  | 'openTour'
  | 'closeTour'
>;

export type AppSettingsContextType = Pick<
  AppContextType,
  'settings' | 'updateSettings' | 'exportDataAsJson' | 'importDataFromJson' | 'resetToDefaults' | 'clearAllData'
>;

export type AppDataContextType = Pick<
  AppContextType,
  | 'isDbReady'
  | 'tasks'
  | 'addTask'
  | 'toggleTask'
  | 'updateTask'
  | 'deleteTask'
  | 'bulkDeleteTasks'
  | 'duplicateTask'
  | 'createTaskFromTemplate'
  | 'updateTaskSubtasks'
  | 'habits'
  | 'habitLogs'
  | 'addHabit'
  | 'updateHabit'
  | 'incrementHabit'
  | 'decrementHabit'
  | 'toggleHabit'
  | 'deleteHabit'
  | 'bulkDeleteHabits'
  | 'getHabitTodayLog'
  | 'getHabitStreak'
  | 'freezeShields'
  | 'frozenDates'
  | 'activateFreezeShield'
  | 'focusSessions'
  | 'shieldBlockEvents'
  | 'recurringBills'
  | 'categoryBudgets'
  | 'savingsGoals'
  | 'addRecurringBill'
  | 'deleteRecurringBill'
  | 'setCategoryBudget'
  | 'addSavingsGoal'
  | 'contributeSavingsGoal'
  | 'deleteSavingsGoal'
  | 'transactions'
  | 'addTransaction'
  | 'updateTransaction'
  | 'deleteTransaction'
  | 'financeStats'
  | 'scratchCards'
  | 'addScratchCard'
  | 'updateScratchCard'
  | 'deleteScratchCard'
  | 'bulkDeleteScratchCards'
  | 'activeReminderAlert'
  | 'dismissReminderAlert'
  | 'completeReminderAlert'
  | 'requestNotificationPermission'
>;

const AppNavigationContext = createContext<AppNavigationContextType | null>(null);
const AppSettingsContext = createContext<AppSettingsContextType | null>(null);
const AppDataContext = createContext<AppDataContextType | null>(null);

const DEFAULT_SETTINGS: UserSettings = {
  monthlyBudget: 2400,
  currency: typeof window !== 'undefined' ? autodetectCurrency().symbol : '$',
  userName: 'Alex',
  darkMode: true,
  appAesthetic: 'text-caps',
  navbarHeight: 'default',
  navbarGlass: 'solid',
  hapticSound: 'precision',
  focusEdgeProgress: typeof window !== 'undefined' ? localStorage.getItem('taskify_pc_edge_progress') !== 'false' : true,
  focusAutoDim: typeof window !== 'undefined' ? localStorage.getItem('taskify_focus_auto_dim') !== 'false' : true,
  focusEdgeRadius: 'auto',
  focusEdgeInset: 4,
  focusLockEnabled: false,
  focusBlockedApps: [],
  focusLockStrictMode: false,
  focusTileAutoStartTimer: true,
  focusAutoStartBreaks: false,
  focusSoundscape: 'off',
  focusSoundscapeVolume: 40,
  dailyBriefingEnabled: true,
  smartNudgesEnabled: true,
  notificationStyle: 'executive',
  morningBriefingTime: DEFAULT_MORNING_BRIEFING_TIME,
  eveningBriefingTime: DEFAULT_EVENING_BRIEFING_TIME,
  userTimeZone: 'auto',
  hasSeenTour: false,
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const slideProgress = useMotionValue(0);
  const [isQuickCaptureOpen, setIsQuickCaptureOpen] = useState(false);
  const [isDbReady, setIsDbReady] = useState(false);

  // Gen-Z Delete Confirmation state
  const [deleteConfirmOptions, setDeleteConfirmOptions] = useState<DeleteConfirmOptions | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  // Reminders & Notifications state
  const [activeReminderAlert, setActiveReminderAlert] = useState<ReminderAlert | null>(null);
  const firedReminderKeysRef = useRef<Set<string>>(new Set());

  const dismissReminderAlert = useCallback(() => {
    setActiveReminderAlert(null);
  }, []);

  // Shared Modals & Editing state
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  const [isHabitModalOpen, setIsHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

  const [isFinanceModalOpen, setIsFinanceModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isStreaksOpen, setIsStreaksOpen] = useState(false);
  const [isPomodoroOpen, setIsPomodoroOpen] = useState(false);
  const [isFocusShieldOpen, setIsFocusShieldOpen] = useState(false);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [isExecutiveDashboardOpen, setIsExecutiveDashboardOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);

  const openTaskModal = useCallback(() => {
    setEditingTask(null);
    setIsTaskModalOpen(true);
  }, []);
  const openEditTaskModal = useCallback((task: Task) => {
    setEditingTask(task);
    setIsTaskModalOpen(true);
  }, []);
  const closeTaskModal = useCallback(() => {
    setIsTaskModalOpen(false);
    setEditingTask(null);
  }, []);

  const openHabitModal = useCallback(() => {
    setEditingHabit(null);
    setIsHabitModalOpen(true);
  }, []);
  const openEditHabitModal = useCallback((habit: Habit) => {
    setEditingHabit(habit);
    setIsHabitModalOpen(true);
  }, []);
  const closeHabitModal = useCallback(() => {
    setIsHabitModalOpen(false);
    setEditingHabit(null);
  }, []);

  const openFinanceModal = useCallback(() => {
    setEditingTransaction(null);
    setIsFinanceModalOpen(true);
  }, []);
  const openEditFinanceModal = useCallback((tx: Transaction) => {
    setEditingTransaction(tx);
    setIsFinanceModalOpen(true);
  }, []);
  const closeFinanceModal = useCallback(() => {
    setIsFinanceModalOpen(false);
    setEditingTransaction(null);
  }, []);

  const openSearchModal = useCallback(() => setIsSearchModalOpen(true), []);
  const closeSearchModal = useCallback(() => setIsSearchModalOpen(false), []);

  const openStreaks = useCallback(() => setIsStreaksOpen(true), []);
  const closeStreaks = useCallback(() => {
    setIsStreaksOpen(false);
    setActiveTab((prev) => (prev === 'streaks' ? 'today' : prev));
  }, []);

  const openPomodoro = useCallback(() => setIsPomodoroOpen(true), []);
  const closePomodoro = useCallback(() => setIsPomodoroOpen(false), []);

  const openFocusShield = useCallback(() => setIsFocusShieldOpen(true), []);
  const closeFocusShield = useCallback(() => setIsFocusShieldOpen(false), []);

  const openInspector = useCallback(() => setIsInspectorOpen(true), []);
  const closeInspector = useCallback(() => setIsInspectorOpen(false), []);

  const openExecutiveDashboard = useCallback(() => setIsExecutiveDashboardOpen(true), []);
  const closeExecutiveDashboard = useCallback(() => setIsExecutiveDashboardOpen(false), []);

  const openTour = useCallback(() => setIsTourOpen(true), []);
  const closeTour = useCallback(() => setIsTourOpen(false), []);

  const requestDelete = useCallback((options: DeleteConfirmOptions) => {
    setDeleteConfirmOptions(options);
    setIsDeleteConfirmOpen(true);
  }, []);

  const closeDeleteConfirm = useCallback(() => {
    setIsDeleteConfirmOpen(false);
    setDeleteConfirmOptions(null);
  }, []);

  // Initialize DB and sample data
  useEffect(() => {
    seedInitialDataIfNeeded()
      .then(() => {
        setIsDbReady(true);
      })
      .catch((err) => {
        console.error('Failed to seed DB:', err);
        setIsDbReady(true);
      });
  }, []);

  // Auto-adapt to user's device currency if not explicitly overridden
  useEffect(() => {
    if (!isDbReady) return;
    const checkCurrencyAdaptation = async () => {
      try {
        const explicitEntry = await db.settings.get('currencyExplicit');
        if (!explicitEntry || !explicitEntry.value) {
          const detected = autodetectCurrency();
          if (detected.symbol) {
            await db.settings.put({ key: 'currency', value: detected.symbol });
          }
        }
      } catch {}
    };
    checkCurrencyAdaptation();
  }, [isDbReady]);

  // Initialize local-only device sync engine (stays dormant when unpaired)
  useEffect(() => {
    if (!isDbReady) return;
    void deviceSyncEngine.init();
  }, [isDbReady]);

  // Reactive Live Queries via Dexie (hide tombstoned records from synced deletes)
  const tasks =
    useLiveQuery(
      () => db.tasks.orderBy('createdAt').reverse().filter((t) => !t.deletedAt).toArray(),
      [],
      []
    ) || [];
  const habits =
    useLiveQuery(
      () => db.habits.orderBy('createdAt').filter((h) => !h.deletedAt).toArray(),
      [],
      []
    ) || [];
  const habitLogs =
    useLiveQuery(() => db.habitLogs.filter((l) => !l.deletedAt).toArray(), [], []) || [];
  const transactions =
    useLiveQuery(
      () => db.transactions.orderBy('date').reverse().filter((tx) => !tx.deletedAt).toArray(),
      [],
      []
    ) || [];
  const scratchCards =
    useLiveQuery(
      () => db.scratchcards.orderBy('createdAt').reverse().filter((sc) => !sc.deletedAt).toArray(),
      [],
      []
    ) || [];
  const settingsEntries = useLiveQuery(() => db.settings.toArray(), [], []) || [];

  // Reconstruct user settings object
  const settings = useMemo<UserSettings>(() => {
    const map: Record<string, any> = {};
    settingsEntries.forEach((s) => {
      map[s.key] = s.value;
    });
    return {
      monthlyBudget: map.monthlyBudget ?? DEFAULT_SETTINGS.monthlyBudget,
      currency: map.currency ?? DEFAULT_SETTINGS.currency,
      userName: map.userName ?? DEFAULT_SETTINGS.userName,
      darkMode: map.darkMode ?? DEFAULT_SETTINGS.darkMode,
      appAesthetic: map.appAesthetic ?? DEFAULT_SETTINGS.appAesthetic,
      navbarHeight: map.navbarHeight ?? DEFAULT_SETTINGS.navbarHeight,
      navbarGlass: map.navbarGlass ?? DEFAULT_SETTINGS.navbarGlass,
      hapticSound: map.hapticSound ?? DEFAULT_SETTINGS.hapticSound,
      focusEdgeProgress: map.focusEdgeProgress ?? DEFAULT_SETTINGS.focusEdgeProgress,
      focusAutoDim: map.focusAutoDim ?? DEFAULT_SETTINGS.focusAutoDim,
      focusEdgeRadius: map.focusEdgeRadius ?? DEFAULT_SETTINGS.focusEdgeRadius,
      focusEdgeInset: map.focusEdgeInset ?? DEFAULT_SETTINGS.focusEdgeInset,
      focusLockEnabled: map.focusLockEnabled ?? DEFAULT_SETTINGS.focusLockEnabled,
      focusBlockedApps: Array.isArray(map.focusBlockedApps) ? map.focusBlockedApps : (DEFAULT_SETTINGS.focusBlockedApps ?? []),
      focusLockStrictMode: map.focusLockStrictMode ?? DEFAULT_SETTINGS.focusLockStrictMode,
      focusTileAutoStartTimer: map.focusTileAutoStartTimer ?? DEFAULT_SETTINGS.focusTileAutoStartTimer,
      focusAutoStartBreaks: map.focusAutoStartBreaks ?? DEFAULT_SETTINGS.focusAutoStartBreaks,
      focusSoundscape: map.focusSoundscape ?? DEFAULT_SETTINGS.focusSoundscape,
      focusSoundscapeVolume: map.focusSoundscapeVolume !== undefined ? Number(map.focusSoundscapeVolume) : (DEFAULT_SETTINGS.focusSoundscapeVolume ?? 40),
      dailyBriefingEnabled: map.dailyBriefingEnabled ?? DEFAULT_SETTINGS.dailyBriefingEnabled,
      smartNudgesEnabled: map.smartNudgesEnabled ?? DEFAULT_SETTINGS.smartNudgesEnabled,
      notificationStyle: map.notificationStyle ?? DEFAULT_SETTINGS.notificationStyle,
      morningBriefingTime: map.morningBriefingTime ?? DEFAULT_SETTINGS.morningBriefingTime,
      eveningBriefingTime: map.eveningBriefingTime ?? DEFAULT_SETTINGS.eveningBriefingTime,
      userTimeZone: map.userTimeZone ?? DEFAULT_SETTINGS.userTimeZone,
      hasSeenTour: map.hasSeenTour ?? DEFAULT_SETTINGS.hasSeenTour,
    };
  }, [settingsEntries]);

  // Synchronize click sound preference with the feedback engine
  useEffect(() => {
    feedback.setHapticSound(settings.hapticSound ?? 'precision');
  }, [settings.hapticSound]);

  // Tasks actions
  const addTask = useCallback(async (data: Omit<Task, 'id' | 'createdAt'>): Promise<string> => {
    const id = 't-' + Math.random().toString(36).substring(2, 9);
    const newTask: Task = {
      ...data,
      id,
      createdAt: Date.now(),
      ...syncStamp(),
    };
    await db.tasks.add(newTask);
    void deviceSyncEngine.recordLocalMutation('tasks', id);
    feedback.playClick();
    return id;
  }, []);

  const toggleTask = useCallback(
    async (id: string, event?: React.MouseEvent, options?: { silent?: boolean }) => {
      const task = await db.tasks.get(id);
      if (!task) return;

      const nextStatus: Task['status'] = task.status === 'completed' ? 'todo' : 'completed';
      const completedAt = nextStatus === 'completed' ? Date.now() : undefined;

      // Auto-mark all subtasks complete when parent task is completed
      let updatedSubtasks = task.subtasks;
      if (nextStatus === 'completed' && task.subtasks && task.subtasks.length > 0) {
        updatedSubtasks = task.subtasks.map((st) => ({ ...st, completed: true }));
      }

      const updates = {
        status: nextStatus,
        completedAt,
        ...(updatedSubtasks ? { subtasks: updatedSubtasks } : {}),
        ...syncStamp(),
      };

      await db.tasks.update(id, updates);
      void deviceSyncEngine.recordLocalMutation('tasks', id);

      let spawnedNextId: string | null = null;
      if (nextStatus === 'completed' && task.recurrence) {
        const nextPayload = buildNextRecurringTask(task, getTodayString());
        if (nextPayload) {
          const allTasks = await db.tasks.toArray();
          const alreadyExists = allTasks.some(
            (t) =>
              !t.deletedAt &&
              t.status !== 'completed' &&
              t.title === nextPayload.title &&
              t.dueDate === nextPayload.dueDate
          );
          if (!alreadyExists) {
            spawnedNextId = 't-' + Math.random().toString(36).substring(2, 9);
            await db.tasks.add({
              ...nextPayload,
              id: spawnedNextId,
              createdAt: Date.now(),
              ...syncStamp(),
            });
            void deviceSyncEngine.recordLocalMutation('tasks', spawnedNextId);
          }
        }
      }

      if (!options?.silent) {
        const undoSnapshot = {
          status: task.status,
          completedAt: task.completedAt,
          subtasks: task.subtasks,
        };
        undoToastStore.push({
          message:
            nextStatus === 'completed'
              ? spawnedNextId
                ? `Completed "${task.title}" · next added`
                : `Completed "${task.title}"`
              : `Reopened "${task.title}"`,
          onUndo: async () => {
            await db.tasks.update(id, undoSnapshot);
            if (spawnedNextId) {
              await db.tasks.delete(spawnedNextId);
            }
          },
        });
      }

      if (nextStatus === 'completed') {
        if (!options?.silent) {
          const x = event ? event.clientX / window.innerWidth : 0.5;
          const y = event ? event.clientY / window.innerHeight : 0.5;
          triggerCompletionConfetti(x, y);
        }
      } else {
        if (!options?.silent) {
          feedback.playClick();
        }
      }
    },
    []
  );

  const updateTask = useCallback(async (id: string, updates: Partial<Task>) => {
    await db.tasks.update(id, { ...updates, ...syncStamp() });
    void deviceSyncEngine.recordLocalMutation('tasks', id);
    feedback.playClick();
  }, []);

  const deleteTask = useCallback(async (id: string) => {
    const snapshot = await db.tasks.get(id);
    if (deviceSyncEngine.isPaired() && snapshot) {
      await db.tasks.update(id, { deletedAt: Date.now(), ...syncStamp() });
      void deviceSyncEngine.recordLocalMutation('tasks', id, true);
    } else {
      await db.tasks.delete(id);
    }
    feedback.playClick();
    if (snapshot) {
      undoToastStore.push({
        message: `Deleted "${snapshot.title}"`,
        onUndo: async () => {
          await db.tasks.put({ ...snapshot, deletedAt: undefined, ...syncStamp() });
          void deviceSyncEngine.recordLocalMutation('tasks', id);
        },
      });
    }
  }, []);

  const bulkDeleteTasks = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    if (deviceSyncEngine.isPaired()) {
      const ts = Date.now();
      const stamp = syncStamp();
      await db.transaction('rw', db.tasks, async () => {
        for (const id of ids) {
          await db.tasks.update(id, { deletedAt: ts, ...stamp });
        }
      });
      for (const id of ids) {
        void deviceSyncEngine.recordLocalMutation('tasks', id, true);
      }
    } else {
      await db.transaction('rw', db.tasks, async () => {
        await db.tasks.bulkDelete(ids);
      });
    }
    feedback.playClick();
  }, []);

  const duplicateTask = useCallback(async (id: string): Promise<string> => {
    const source = await db.tasks.get(id);
    if (!source) throw new Error(`Task with id ${id} not found`);

    const duplicated = { ...duplicateTaskData(source), ...syncStamp() };
    await db.tasks.add(duplicated);
    void deviceSyncEngine.recordLocalMutation('tasks', duplicated.id);
    feedback.playClick();
    return duplicated.id;
  }, []);

  const createTaskFromTemplate = useCallback(async (templateIdOrData: string | TaskTemplate): Promise<string> => {
    const template = typeof templateIdOrData === 'string'
      ? BUILTIN_TASK_TEMPLATES.find((t) => t.id === templateIdOrData)
      : templateIdOrData;

    if (!template) throw new Error(`Template not found: ${templateIdOrData}`);

    const todayStr = getTodayString();
    const newTask = { ...createTaskFromTemplateData(template, { today: todayStr }), ...syncStamp() };
    await db.tasks.add(newTask);
    void deviceSyncEngine.recordLocalMutation('tasks', newTask.id);
    feedback.playSuccessChime();
    return newTask.id;
  }, []);

  const updateTaskSubtasks = useCallback(async (taskId: string, subtasks: Subtask[]): Promise<void> => {
    await db.tasks.update(taskId, { subtasks, ...syncStamp() });
    void deviceSyncEngine.recordLocalMutation('tasks', taskId);
    feedback.playClick();
  }, []);


  // Habits actions
  const addHabit = useCallback(async (data: Omit<Habit, 'id' | 'createdAt'>): Promise<string> => {
    const id = 'h-' + Math.random().toString(36).substring(2, 9);
    const newHabit: Habit = {
      ...data,
      id,
      createdAt: Date.now(),
      ...syncStamp(),
    };
    await db.habits.add(newHabit);
    void deviceSyncEngine.recordLocalMutation('habits', id);
    feedback.playClick();
    return id;
  }, []);

  const getHabitTodayLog = useCallback((habitId: string): HabitLog | undefined => {
    const today = getTodayString();
    return habitLogs.find((l) => l.habitId === habitId && l.date === today);
  }, [habitLogs]);

  const incrementHabit = useCallback(
    async (habitId: string, event?: React.MouseEvent, options?: { silent?: boolean }) => {
      const today = getTodayString();
      const habit = await db.habits.get(habitId);
      if (!habit) return;

      const logId = `hl-${habitId}-${today}`;
      const existing = await db.habitLogs.get(logId);
      const current = existing ? existing.currentCount : 0;
      const nextCount = current + 1;
      const isCompleted = nextCount >= habit.targetCount;

      const logData = {
        id: logId,
        habitId,
        date: today,
        currentCount: nextCount,
        completed: isCompleted,
        timestamp: Date.now(),
        ...syncStamp(),
      };

      await db.habitLogs.put(logData);
      void deviceSyncEngine.recordLocalMutation('habitLogs', logId);

      if (isCompleted && (!existing || !existing.completed)) {
        setActiveReminderAlert((prev) => (prev?.type === 'habit' && prev.entityId === habitId ? null : prev));
        if (!options?.silent) {
          const x = event ? event.clientX / window.innerWidth : 0.5;
          const y = event ? event.clientY / window.innerHeight : 0.5;
          triggerCompletionConfetti(x, y);
        }
      } else {
        if (!options?.silent) {
          feedback.playClick();
        }
      }
    },
    []
  );

  const decrementHabit = useCallback(async (habitId: string) => {
    const today = getTodayString();
    const habit = await db.habits.get(habitId);
    if (!habit) return;

    const logId = `hl-${habitId}-${today}`;
    const existing = await db.habitLogs.get(logId);
    if (!existing || existing.currentCount <= 0) return;

    const nextCount = existing.currentCount - 1;
    const logData = {
      id: logId,
      habitId,
      date: today,
      currentCount: nextCount,
      completed: nextCount >= habit.targetCount,
      timestamp: Date.now(),
      ...syncStamp(),
    };

    await db.habitLogs.put(logData);
    void deviceSyncEngine.recordLocalMutation('habitLogs', logId);
    feedback.playClick();
  }, []);

  const toggleHabit = useCallback(
    async (habitId: string, event?: React.MouseEvent, options?: { silent?: boolean }) => {
      const today = getTodayString();
      const habit = await db.habits.get(habitId);
      if (!habit) return;

      const logId = `hl-${habitId}-${today}`;
      const existing = await db.habitLogs.get(logId);
      const isCurrentlyDone = existing?.completed ?? false;

      const logData = isCurrentlyDone
        ? {
            id: logId,
            habitId,
            date: today,
            currentCount: 0,
            completed: false,
            timestamp: Date.now(),
            ...syncStamp(),
          }
        : {
            id: logId,
            habitId,
            date: today,
            currentCount: habit.targetCount,
            completed: true,
            timestamp: Date.now(),
            ...syncStamp(),
          };

      await db.habitLogs.put(logData);
      void deviceSyncEngine.recordLocalMutation('habitLogs', logId);

      if (isCurrentlyDone) {
        if (!options?.silent) {
          feedback.playClick();
        }
      } else {
        setActiveReminderAlert((prev) => (prev?.type === 'habit' && prev.entityId === habitId ? null : prev));
        if (!options?.silent) {
          const x = event ? event.clientX / window.innerWidth : 0.5;
          const y = event ? event.clientY / window.innerHeight : 0.5;
          triggerCompletionConfetti(x, y);
        }
      }
    },
    []
  );

  const deleteHabit = useCallback(async (habitId: string) => {
    if (deviceSyncEngine.isPaired()) {
      const ts = Date.now();
      const stamp = syncStamp();
      await db.habits.update(habitId, { deletedAt: ts, ...stamp });
      void deviceSyncEngine.recordLocalMutation('habits', habitId, true);
      const logs = await db.habitLogs.where('habitId').equals(habitId).toArray();
      for (const l of logs) {
        await db.habitLogs.update(l.id, { deletedAt: ts, ...stamp });
        void deviceSyncEngine.recordLocalMutation('habitLogs', l.id, true);
      }
    } else {
      await db.habits.delete(habitId);
      await db.habitLogs.where('habitId').equals(habitId).delete();
    }
    feedback.playClick();
  }, []);

  const bulkDeleteHabits = useCallback(async (habitIds: string[]) => {
    if (!habitIds.length) return;
    if (deviceSyncEngine.isPaired()) {
      const ts = Date.now();
      const stamp = syncStamp();
      const deletedLogIds: string[] = [];
      await db.transaction('rw', db.habits, db.habitLogs, async () => {
        for (const habitId of habitIds) {
          await db.habits.update(habitId, { deletedAt: ts, ...stamp });
          const logs = await db.habitLogs.where('habitId').equals(habitId).toArray();
          for (const l of logs) {
            await db.habitLogs.update(l.id, { deletedAt: ts, ...stamp });
            deletedLogIds.push(l.id);
          }
        }
      });
      for (const habitId of habitIds) {
        void deviceSyncEngine.recordLocalMutation('habits', habitId, true);
      }
      for (const logId of deletedLogIds) {
        void deviceSyncEngine.recordLocalMutation('habitLogs', logId, true);
      }
    } else {
      await db.transaction('rw', db.habits, db.habitLogs, async () => {
        await db.habits.bulkDelete(habitIds);
        for (const habitId of habitIds) {
          await db.habitLogs.where('habitId').equals(habitId).delete();
        }
      });
    }
    feedback.playClick();
  }, []);

  const updateHabit = useCallback(async (id: string, updates: Partial<Habit>) => {
    await db.habits.update(id, { ...updates, ...syncStamp() });
    void deviceSyncEngine.recordLocalMutation('habits', id);
    feedback.playClick();
  }, []);

  // Pre-index completed habit dates once in O(L) for O(1) streak computation
  const habitCompletedDatesMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (let i = 0; i < habitLogs.length; i++) {
      const l = habitLogs[i];
      if (!l.completed) continue;
      let datesSet = map.get(l.habitId);
      if (!datesSet) {
        datesSet = new Set<string>();
        map.set(l.habitId, datesSet);
      }
      datesSet.add(l.date);
    }
    return map;
  }, [habitLogs]);

  const freezeShields = useMemo<number>(() => {
    const entry = settingsEntries.find((s) => s.key === 'freezeShields');
    return typeof entry?.value === 'number' && Number.isFinite(entry.value)
      ? Math.max(0, Math.floor(entry.value))
      : 2;
  }, [settingsEntries]);

  const frozenDates = useMemo<string[]>(() => {
    const entry = settingsEntries.find((s) => s.key === 'frozenDates');
    if (!Array.isArray(entry?.value)) return [];
    return entry.value.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d));
  }, [settingsEntries]);

  const frozenDatesSet = useMemo(() => new Set(frozenDates), [frozenDates]);

  const focusSessions = useMemo<FocusSessionRecord[]>(() => {
    const entry = settingsEntries.find((s) => s.key === 'focusSessionsHistory');
    if (!Array.isArray(entry?.value)) return [];
    return entry.value.filter(
      (item): item is FocusSessionRecord =>
        Boolean(item) && typeof item.id === 'string' && typeof item.durationSeconds === 'number'
    );
  }, [settingsEntries]);

  const shieldBlockEvents = useMemo<ShieldBlockEvent[]>(() => {
    const entry = settingsEntries.find((s) => s.key === 'focusShieldEvents');
    if (!Array.isArray(entry?.value)) return [];
    return entry.value.filter(
      (item): item is ShieldBlockEvent =>
        Boolean(item) && typeof item.id === 'string' && typeof item.appLabel === 'string'
    );
  }, [settingsEntries]);

  const recurringBills = useMemo<RecurringBill[]>(() => {
    const entry = settingsEntries.find((s) => s.key === 'recurringBills');
    if (!Array.isArray(entry?.value)) return [];
    return entry.value.filter((b): b is RecurringBill => Boolean(b) && typeof b.id === 'string');
  }, [settingsEntries]);

  const categoryBudgets = useMemo<Record<string, number>>(() => {
    const entry = settingsEntries.find((s) => s.key === 'categoryBudgets');
    if (!entry?.value || typeof entry.value !== 'object') return {};
    return entry.value as Record<string, number>;
  }, [settingsEntries]);

  const savingsGoals = useMemo<SavingsGoal[]>(() => {
    const entry = settingsEntries.find((s) => s.key === 'savingsGoals');
    if (!Array.isArray(entry?.value)) return [];
    return entry.value.filter((g): g is SavingsGoal => Boolean(g) && typeof g.id === 'string');
  }, [settingsEntries]);

  const addRecurringBill = useCallback(async (bill: Omit<RecurringBill, 'id' | 'active'>) => {
    const entry = await db.settings.get('recurringBills');
    const existing: RecurringBill[] = Array.isArray(entry?.value) ? entry.value : [];
    const next: RecurringBill[] = [
      ...existing,
      { ...bill, id: `bill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, active: true },
    ];
    await db.settings.put({ key: 'recurringBills', value: next });
  }, []);

  const deleteRecurringBill = useCallback(async (id: string) => {
    const entry = await db.settings.get('recurringBills');
    const existing: RecurringBill[] = Array.isArray(entry?.value) ? entry.value : [];
    await db.settings.put({ key: 'recurringBills', value: existing.filter((b) => b.id !== id) });
  }, []);

  const setCategoryBudget = useCallback(async (category: string, limit: number | null) => {
    const entry = await db.settings.get('categoryBudgets');
    const existing: Record<string, number> =
      entry?.value && typeof entry.value === 'object' ? { ...entry.value } : {};
    if (limit === null || limit <= 0) {
      delete existing[category];
    } else {
      existing[category] = limit;
    }
    await db.settings.put({ key: 'categoryBudgets', value: existing });
  }, []);

  const addSavingsGoal = useCallback(async (goal: Omit<SavingsGoal, 'id'>) => {
    const entry = await db.settings.get('savingsGoals');
    const existing: SavingsGoal[] = Array.isArray(entry?.value) ? entry.value : [];
    await db.settings.put({
      key: 'savingsGoals',
      value: [...existing, { ...goal, id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }],
    });
  }, []);

  const contributeSavingsGoal = useCallback(async (id: string, amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const entry = await db.settings.get('savingsGoals');
    const existing: SavingsGoal[] = Array.isArray(entry?.value) ? entry.value : [];
    const next = existing.map((g) =>
      g.id === id ? { ...g, savedAmount: Math.max(0, g.savedAmount + amount) } : g
    );
    await db.settings.put({ key: 'savingsGoals', value: next });
  }, []);

  const deleteSavingsGoal = useCallback(async (id: string) => {
    const entry = await db.settings.get('savingsGoals');
    const existing: SavingsGoal[] = Array.isArray(entry?.value) ? entry.value : [];
    await db.settings.put({ key: 'savingsGoals', value: existing.filter((g) => g.id !== id) });
  }, []);

  // Auto-post due recurring bills once per billing date on boot
  const billsAutoPostRanRef = useRef(false);
  useEffect(() => {
    if (!isDbReady || billsAutoPostRanRef.current) return;
    billsAutoPostRanRef.current = true;
    void (async () => {
      try {
        const entry = await db.settings.get('recurringBills');
        const bills: RecurringBill[] = Array.isArray(entry?.value) ? entry.value : [];
        if (bills.length === 0) return;
        const { toPost, updatedBills } = collectDueRecurringBills(bills, getTodayString());
        if (toPost.length === 0) return;
        await db.settings.put({ key: 'recurringBills', value: updatedBills });
        for (const { bill, postDate } of toPost) {
          const txId = `tx-bill-${bill.id}-${postDate}`;
          const existingTx = await db.transactions.get(txId);
          if (!existingTx) {
            await db.transactions.put({
              id: txId,
              type: 'expense',
              amount: bill.amount,
              category: bill.category,
              description: bill.name,
              date: postDate,
              paymentMethod: 'transfer',
              createdAt: Date.now(),
              ...syncStamp(),
            });
            void deviceSyncEngine.recordLocalMutation('transactions', txId);
          }
        }
      } catch {}
    })();
  }, [isDbReady]);

  const recordFocusSession = useCallback(async (payload: FocusSessionEventPayload) => {
    try {
      const { settings: curSettings, tasks: curTasks } = latestBackgroundStateRef.current;
      const sanitizedApps = sanitizeBlockedApps(curSettings.focusBlockedApps);
      const shieldActive = payload.mode === 'focus' && Boolean(curSettings.focusLockEnabled) && sanitizedApps.length > 0;
      const boundTask = payload.taskId ? curTasks.find((t) => t.id === payload.taskId) : null;
      const endedAt = payload.completedAt || Date.now();
      const startedAt = payload.startedAt || endedAt - payload.durationSeconds * 1000;
      const dateStr = formatDateKeyFromTimestamp(endedAt);

      const entry = await db.settings.get('focusSessionsHistory');
      const existing: FocusSessionRecord[] = Array.isArray(entry?.value) ? entry.value : [];
      if (
        existing.some(
          (r) =>
            r.status === payload.status &&
            r.mode === payload.mode &&
            Math.abs((r.endedAt || 0) - endedAt) < 5000
        )
      ) {
        return;
      }

      const record: FocusSessionRecord = {
        id: `fs-${endedAt}-${Math.random().toString(36).slice(2, 6)}`,
        mode: payload.mode,
        status: payload.status,
        durationSeconds: Math.max(1, Math.round(payload.durationSeconds)),
        targetDurationSeconds: Math.max(1, Math.round(payload.targetDurationSeconds || payload.durationSeconds)),
        startedAt,
        endedAt,
        date: dateStr,
        taskId: payload.taskId ?? null,
        taskTitle: boundTask?.title ?? null,
        tag: payload.tag ?? null,
        shieldActive,
        shieldedApps: shieldActive ? sanitizedApps : [],
      };
      const next = [...existing, record].slice(-500);
      await db.settings.put({ key: 'focusSessionsHistory', value: next });
    } catch {}
  }, []);

  const recordShieldBlockEvent = useCallback(async (params: {
    appId: string;
    appLabel: string;
    platform: 'android' | 'desktop' | 'web';
    timestamp?: number;
  }) => {
    try {
      const ts = params.timestamp && Number.isFinite(params.timestamp) ? params.timestamp : Date.now();
      const appId = (params.appId || params.appLabel || 'app').trim();
      const appLabel = (params.appLabel || appId).trim();
      const entry = await db.settings.get('focusShieldEvents');
      const existing: ShieldBlockEvent[] = Array.isArray(entry?.value) ? entry.value : [];
      if (
        existing.some(
          (e) =>
            e.appId.toLowerCase() === appId.toLowerCase() &&
            Math.abs((e.timestamp || 0) - ts) < 2000
        )
      ) {
        return;
      }
      const event: ShieldBlockEvent = {
        id: `sb-${ts}-${Math.random().toString(36).slice(2, 6)}`,
        appId,
        appLabel,
        platform: params.platform,
        timestamp: ts,
        date: formatDateKeyFromTimestamp(ts),
      };
      const next = [...existing, event].slice(-500);
      await db.settings.put({ key: 'focusShieldEvents', value: next });
    } catch {}
  }, []);

  const activateFreezeShield = useCallback(async (dateStr?: string): Promise<{ ok: boolean; reason?: 'none-left' | 'already-protected' }> => {
    const targetDate = dateStr || getTodayString();
    const shieldsEntry = await db.settings.get('freezeShields');
    const currentShields = typeof shieldsEntry?.value === 'number' && Number.isFinite(shieldsEntry.value)
      ? Math.max(0, Math.floor(shieldsEntry.value))
      : 2;
    const datesEntry = await db.settings.get('frozenDates');
    const currentDates: string[] = Array.isArray(datesEntry?.value)
      ? datesEntry.value.filter((d): d is string => typeof d === 'string')
      : [];

    if (currentDates.includes(targetDate)) {
      return { ok: false, reason: 'already-protected' };
    }
    if (currentShields <= 0) {
      return { ok: false, reason: 'none-left' };
    }

    const nextShields = Math.max(0, currentShields - 1);
    const nextDates = Array.from(new Set([...currentDates, targetDate])).sort();
    await db.settings.bulkPut([
      { key: 'freezeShields', value: nextShields },
      { key: 'frozenDates', value: nextDates },
    ]);
    return { ok: true };
  }, []);

  const getHabitStreak = useCallback((habitId: string): number => {
    const completedDates = habitCompletedDatesMap.get(habitId);
    if (!completedDates || completedDates.size === 0) return 0;
    return computeCurrentStreak(completedDates, getTodayString(), frozenDatesSet);
  }, [habitCompletedDatesMap, frozenDatesSet]);

  // Finance actions
  const addTransaction = useCallback(async (data: Omit<Transaction, 'id' | 'createdAt'> & { id?: string }): Promise<string> => {
    const id = data.id || 'tx-' + Math.random().toString(36).substring(2, 9);
    const { id: explicitId, ...rest } = data;
    const newTx: Transaction = {
      ...rest,
      id,
      createdAt: Date.now(),
      ...syncStamp(),
    };
    if (explicitId) {
      await db.transactions.put(newTx);
    } else {
      await db.transactions.add(newTx);
    }
    void deviceSyncEngine.recordLocalMutation('transactions', id);
    feedback.playClick();
    return id;
  }, []);

  const deleteTransaction = useCallback(async (id: string) => {
    const snapshot = await db.transactions.get(id);
    if (deviceSyncEngine.isPaired() && snapshot) {
      await db.transactions.update(id, { deletedAt: Date.now(), ...syncStamp() });
      void deviceSyncEngine.recordLocalMutation('transactions', id, true);
    } else {
      await db.transactions.delete(id);
    }
    feedback.playClick();
    if (snapshot) {
      undoToastStore.push({
        message: `Deleted "${snapshot.description || snapshot.category}"`,
        onUndo: async () => {
          await db.transactions.put({ ...snapshot, deletedAt: undefined, ...syncStamp() });
          void deviceSyncEngine.recordLocalMutation('transactions', id);
        },
      });
    }
  }, []);

  const updateTransaction = useCallback(async (id: string, updates: Partial<Transaction>) => {
    await db.transactions.update(id, { ...updates, ...syncStamp() });
    void deviceSyncEngine.recordLocalMutation('transactions', id);
    feedback.playClick();
  }, []);

  // Scratchpad actions
  const addScratchCard = useCallback(async (data: Omit<ScratchCard, 'id' | 'createdAt' | 'updatedAt'>, silent = false): Promise<string> => {
    const id = 'sc-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const newCard: ScratchCard = {
      ...data,
      id,
      createdAt: now,
      updatedAt: now,
      syncUpdatedAt: nowMs,
      updatedBy: deviceSyncEngine.getDeviceId(),
    };
    await db.scratchcards.add(newCard);
    void deviceSyncEngine.recordLocalMutation('scratchcards', id);
    if (!silent) {
      feedback.playClick();
    }
    return id;
  }, []);

  const updateScratchCard = useCallback(async (id: string, updates: Partial<ScratchCard>, silent = false): Promise<void> => {
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const fullUpdates = {
      ...updates,
      updatedAt: now,
      syncUpdatedAt: nowMs,
      updatedBy: deviceSyncEngine.getDeviceId(),
    };
    await db.scratchcards.update(id, fullUpdates);
    void deviceSyncEngine.recordLocalMutation('scratchcards', id);
    if (!silent) {
      feedback.playClick();
    }
  }, []);

  const deleteScratchCard = useCallback(async (id: string): Promise<void> => {
    if (deviceSyncEngine.isPaired()) {
      const nowMs = Date.now();
      await db.scratchcards.update(id, {
        deletedAt: nowMs,
        syncUpdatedAt: nowMs,
        updatedBy: deviceSyncEngine.getDeviceId(),
      });
      void deviceSyncEngine.recordLocalMutation('scratchcards', id, true);
    } else {
      await db.scratchcards.delete(id);
    }
    feedback.playClick();
  }, []);

  const bulkDeleteScratchCards = useCallback(async (ids: string[]): Promise<void> => {
    if (!ids.length) return;
    if (deviceSyncEngine.isPaired()) {
      const nowMs = Date.now();
      const updatedBy = deviceSyncEngine.getDeviceId();
      await db.transaction('rw', db.scratchcards, async () => {
        for (const id of ids) {
          await db.scratchcards.update(id, { deletedAt: nowMs, syncUpdatedAt: nowMs, updatedBy });
        }
      });
      for (const id of ids) {
        void deviceSyncEngine.recordLocalMutation('scratchcards', id, true);
      }
    } else {
      await db.transaction('rw', db.scratchcards, async () => {
        await db.scratchcards.bulkDelete(ids);
      });
    }
    feedback.playClick();
  }, []);

  // Finance statistics
  const financeStats = useMemo<FinanceStats>(() => {
    const today = getTodayString();
    const currentMonthPrefix = today.substring(0, 7); // YYYY-MM

    let monthlyIncome = 0;
    let monthlyExpenses = 0;
    let todaySpend = 0;

    transactions.forEach((tx) => {
      const isThisMonth = tx.date.startsWith(currentMonthPrefix);
      if (isThisMonth) {
        if (tx.type === 'income') {
          monthlyIncome += tx.amount;
        } else {
          monthlyExpenses += tx.amount;
        }
      }
      if (tx.date === today && tx.type === 'expense') {
        todaySpend += tx.amount;
      }
    });

    const netBalance = monthlyIncome - monthlyExpenses;
    const monthlyBudget = settings.monthlyBudget || 2400;

    // Remaining days in month
    const now = new Date();
    const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysRemaining = Math.max(1, lastDayOfMonth - now.getDate() + 1);

    const remainingBudget = Math.max(0, monthlyBudget - monthlyExpenses);
    const dailySafeToSpend = remainingBudget / daysRemaining;

    return {
      monthlyIncome,
      monthlyExpenses,
      netBalance,
      todaySpend,
      dailySafeToSpend,
      monthlyBudget,
    };
  }, [transactions, settings.monthlyBudget]);

  // Settings & Storage actions
  const updateSettings = useCallback(async (updates: Partial<UserSettings>) => {
    if (updates.focusEdgeProgress !== undefined && typeof window !== 'undefined') {
      localStorage.setItem('taskify_pc_edge_progress', String(updates.focusEdgeProgress));
    }
    if (updates.focusAutoDim !== undefined && typeof window !== 'undefined') {
      localStorage.setItem('taskify_focus_auto_dim', String(updates.focusAutoDim));
    }
    if (updates.focusEdgeRadius !== undefined && typeof window !== 'undefined') {
      localStorage.setItem('taskify_edge_radius', String(updates.focusEdgeRadius));
    }
    if (updates.focusEdgeInset !== undefined && typeof window !== 'undefined') {
      localStorage.setItem('taskify_edge_inset', String(updates.focusEdgeInset));
    }
    const stamp = syncStamp();
    const entries = Object.entries(updates).map(([key, value]) => ({ key, value, ...stamp }));
    if (entries.length > 0) {
      await db.settings.bulkPut(entries);
      for (const entry of entries) {
        void deviceSyncEngine.recordLocalMutation('settings', entry.key);
      }
    }
    feedback.playClick();
  }, []);

  const exportDataAsJson = useCallback(async (): Promise<string> => {
    const allTasks = await db.tasks.toArray();
    const allHabits = await db.habits.toArray();
    const allLogs = await db.habitLogs.toArray();
    const allTxs = await db.transactions.toArray();
    const allSettings = await db.settings.toArray();
    const allScratchcards = await db.scratchcards.toArray();

    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks: allTasks,
      habits: allHabits,
      habitLogs: allLogs,
      transactions: allTxs,
      settings: allSettings,
      scratchcards: allScratchcards,
    };

    return JSON.stringify(data, null, 2);
  }, []);

  const importDataFromJson = useCallback(async (jsonString: string): Promise<boolean> => {
    try {
      const data = JSON.parse(jsonString);
      if (
        !data ||
        !Array.isArray(data.tasks) ||
        !Array.isArray(data.habits) ||
        !Array.isArray(data.transactions)
      ) {
        throw new Error('Invalid backup schema');
      }

      const sanitizedScratchcards = Array.isArray(data.scratchcards)
        ? data.scratchcards.map((card: any) => ({
            ...card,
            content: typeof card?.content === 'string' ? sanitizeNoteHtml(card.content) : '',
            backContent: typeof card?.backContent === 'string' ? sanitizeNoteHtml(card.backContent) : '',
          }))
        : [];

      await db.transaction('rw', [db.tasks, db.habits, db.habitLogs, db.transactions, db.settings, db.scratchcards], async () => {
        await db.tasks.clear();
        await db.habits.clear();
        await db.habitLogs.clear();
        await db.transactions.clear();
        await db.settings.clear();
        await db.scratchcards.clear();

        if (data.tasks.length) await db.tasks.bulkAdd(data.tasks);
        if (data.habits.length) await db.habits.bulkAdd(data.habits);
        if (Array.isArray(data.habitLogs) && data.habitLogs.length) await db.habitLogs.bulkAdd(data.habitLogs);
        if (data.transactions.length) await db.transactions.bulkAdd(data.transactions);
        if (Array.isArray(data.settings) && data.settings.length) await db.settings.bulkAdd(data.settings);
        if (sanitizedScratchcards.length) await db.scratchcards.bulkAdd(sanitizedScratchcards);
      });

      feedback.playSuccessChime();
      return true;
    } catch (err) {
      console.error('Import failed', err);
      return false;
    }
  }, []);

  const resetToDefaults = useCallback(async () => {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem('taskify_started_fresh');
      } catch {}
    }
    await db.tasks.clear();
    await db.habits.clear();
    await db.habitLogs.clear();
    await db.transactions.clear();
    await db.settings.clear();
    await db.scratchcards.clear();
    await seedInitialDataIfNeeded();
    feedback.playClick();
  }, []);

  const clearAllData = useCallback(async () => {
    const currentSettings = latestBackgroundStateRef.current.settings;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('taskify_started_fresh', 'true');
      } catch {}
    }
    await db.transaction(
      'rw',
      [db.tasks, db.habits, db.habitLogs, db.transactions, db.scratchcards, db.syncOutbox, db.settings],
      async () => {
        await db.tasks.clear();
        await db.habits.clear();
        await db.habitLogs.clear();
        await db.transactions.clear();
        await db.scratchcards.clear();
        await db.syncOutbox.clear();
        await db.settings.bulkPut([
          { key: 'hasStartedFresh', value: true },
          { key: 'hasSeenTour', value: true },
          { key: 'userName', value: currentSettings.userName || 'Alex' },
          { key: 'currency', value: currentSettings.currency || autodetectCurrency().symbol || '$' },
          { key: 'currencyExplicit', value: Boolean(currentSettings.currencyExplicit) },
          { key: 'monthlyBudget', value: currentSettings.monthlyBudget || 2400 },
          { key: 'freezeShields', value: 2 },
          { key: 'frozenDates', value: [] },
          { key: 'focusSessionsHistory', value: [] },
          { key: 'focusShieldEvents', value: [] },
          { key: 'recurringBills', value: [] },
          { key: 'categoryBudgets', value: {} },
          { key: 'savingsGoals', value: [] },
        ]);
      }
    );
    firedReminderKeysRef.current.clear();
    setActiveReminderAlert(null);
    focusTimerStore.reset();
    void syncNativeScheduledReminders([], [], currentSettings.userName || 'Alex', []);
    void syncWidgetData({
      tasks: [],
      habits: [],
      habitLogs: [],
      transactions: [],
      currency: currentSettings.currency,
      monthlyBudget: currentSettings.monthlyBudget,
      userName: currentSettings.userName,
      timerRunning: false,
      timerDurationMs: 25 * 60 * 1000,
      timerRemainingMs: 25 * 60 * 1000,
    });
    feedback.playClick();
  }, []);

  const completeReminderAlert = useCallback(async (alert: ReminderAlert) => {
    if (alert.type === 'task') {
      await toggleTask(alert.entityId);
    } else if (alert.type === 'habit') {
      await incrementHabit(alert.entityId);
    } else if (alert.type === 'poke' || alert.type === 'daypart') {
      feedback.playSuccessChime();
    }
    setActiveReminderAlert(null);
  }, [toggleTask, incrementHabit]);

  // Keep latest state in a ref so long-running intervals don't tear down/re-register on every keystroke or toggle
  const latestBackgroundStateRef = useRef({
    tasks,
    habits,
    habitLogs,
    transactions,
    settings,
  });
  latestBackgroundStateRef.current = {
    tasks,
    habits,
    habitLogs,
    transactions,
    settings,
  };

  // Background / Foreground scheduled reminder checker
  useEffect(() => {
    if (!isDbReady) return;

    const checkReminders = () => {
      const {
        tasks: curTasks,
        habits: curHabits,
        habitLogs: curLogs,
        settings: curSettings,
      } = latestBackgroundStateRef.current;

      const zonedNow = getNowInTimeZone(curSettings.userTimeZone);
      const currentHHMM = zonedNow.hhmm;
      const todayStr = zonedNow.dateKey;

      // Check tasks due today with reminder enabled
      curTasks.forEach((t) => {
        if (t.status === 'completed' || !t.reminderEnabled) return;
        if (t.dueDate !== todayStr) return;

        const targetTimes = t.reminderTimes && t.reminderTimes.length > 0
          ? t.reminderTimes
          : (t.reminderTime || t.dueTime ? [t.reminderTime || t.dueTime!] : []);

        targetTimes.forEach((targetTime) => {
          const key = `task-${t.id}-${todayStr}-${targetTime}`;
          if (targetTime === currentHHMM && !firedReminderKeysRef.current.has(key)) {
            firedReminderKeysRef.current.add(key);

            if (typeof document !== 'undefined' && !document.hidden) {
              setActiveReminderAlert({
                id: key,
                type: 'task',
                entityId: t.id,
                title: t.title,
                subtitle: `Due today at ${formatTime12Hour(t.dueTime || targetTime)}`,
                time: targetTime,
              });
              feedback.playSuccessChime();
            } else {
              sendNativeNotification(`Task Reminder: ${t.title}`, {
                body: `Scheduled for today at ${formatTime12Hour(t.dueTime || targetTime)} • ${t.category}`,
                tag: key,
              });
            }
          }
        });
      });

      // Check daily/random/interval habits — recurring until checked off today
      curHabits.forEach((h) => {
        if (!h.reminderEnabled) return;
        const effectiveTimes = resolveHabitReminderTimes(h, todayStr);
        if (!effectiveTimes.length) return;

        const todayLog = curLogs.find((l) => l.habitId === h.id && l.date === todayStr);
        if (todayLog?.completed || (todayLog && todayLog.currentCount >= h.targetCount)) {
          setActiveReminderAlert((prev) => (prev?.type === 'habit' && prev.entityId === h.id ? null : prev));
          return;
        }

        effectiveTimes.forEach((time) => {
          const key = `habit-${h.id}-${todayStr}-${time}`;
          if (time === currentHHMM && !firedReminderKeysRef.current.has(key)) {
            firedReminderKeysRef.current.add(key);

            if (typeof document !== 'undefined' && !document.hidden) {
              setActiveReminderAlert({
                id: key,
                type: 'habit',
                entityId: h.id,
                title: h.name,
                subtitle: `Daily routine check-in (${todayLog?.currentCount || 0}/${h.targetCount} ${h.unit})`,
                time,
              });
              feedback.playSuccessChime();
            } else {
              sendNativeNotification(`Daily Routine: ${h.name}`, {
                body: `Time for your daily routine: ${h.targetCount} ${h.unit} • ${h.timeOfDay}`,
                tag: key,
              });
            }
          }
        });
      });

      // Calm, timezone-aware daily briefings (max 2/day: Morning Briefing & Evening Summary; zero 2-hour poke spam)
      if (curSettings.dailyBriefingEnabled !== false) {
        const briefingSchedule = buildBriefingSchedule({
          morningBriefingTime: curSettings.morningBriefingTime,
          eveningBriefingTime: curSettings.eveningBriefingTime,
        });
        const daypartMatch = briefingSchedule.find((s) => s.timeStr === currentHHMM);
        if (daypartMatch) {
          const daypartKey = `daypart-${daypartMatch.slotId}-${todayStr}`;
          if (!firedReminderKeysRef.current.has(daypartKey)) {
            firedReminderKeysRef.current.add(daypartKey);

            const pendingTasksCount = curTasks.filter(
              (t) => t.status !== 'completed' && t.dueDate === todayStr
            ).length;
            const completedTasksCount = curTasks.filter(
              (t) => t.status === 'completed' && t.dueDate === todayStr
            ).length;

            const pendingHabitsCount = curHabits.filter((h) => {
              const todayLog = curLogs.find((l) => l.habitId === h.id && l.date === todayStr);
              return !(todayLog?.completed || (todayLog && todayLog.currentCount >= h.targetCount));
            }).length;
            const completedHabitsCount = Math.max(0, curHabits.length - pendingHabitsCount);
            const completedTodayCount = completedTasksCount + completedHabitsCount;

            if (shouldSendDaypartBriefing(daypartMatch.slotId, pendingTasksCount, pendingHabitsCount, completedTodayCount)) {
              const greeting = generateDaypartGreeting(
                daypartMatch.slotId,
                curSettings.userName || 'Alex',
                pendingTasksCount,
                pendingHabitsCount,
                completedTodayCount
              );

              if (typeof document !== 'undefined' && !document.hidden) {
                setActiveReminderAlert({
                  id: daypartKey,
                  type: 'daypart',
                  entityId: daypartMatch.slotId,
                  title: greeting.title,
                  subtitle: greeting.body,
                  time: currentHHMM,
                });
                feedback.playSuccessChime();
              } else {
                sendNativeNotification(greeting.title, {
                  body: greeting.body,
                  tag: daypartKey,
                });
              }
            }
          }
        }
      }

      // Adaptive visit-frequency smart nudges (respects quiet hours 21:30-07:30)
      if (curSettings.smartNudgesEnabled !== false && !isQuietHour(zonedNow.hour, zonedNow.minute)) {
        const profile = loadVisitProfile();
        const peakTimes = getPeakVisitNudgeTimes(profile, [
          curSettings.morningBriefingTime || DEFAULT_MORNING_BRIEFING_TIME,
          curSettings.eveningBriefingTime || DEFAULT_EVENING_BRIEFING_TIME,
        ]);
        if (peakTimes.includes(currentHHMM)) {
          const smartKey = `smart-nudge-${todayStr}-${currentHHMM}`;
          if (!firedReminderKeysRef.current.has(smartKey)) {
            firedReminderKeysRef.current.add(smartKey);
            const completedDates = new Set(curLogs.filter((l) => l.completed).map((l) => l.date));
            const curStreak = computeCurrentStreak(completedDates, todayStr);
            const smartCopy = generateSmartNotification({
              userName: curSettings.userName || 'Alex',
              style: curSettings.notificationStyle || 'executive',
              tasks: curTasks,
              habits: curHabits,
              habitLogs: curLogs,
              todayStr,
              localHour: zonedNow.hour,
              streakCount: curStreak,
              lastVisitAt: profile.lastVisitAt,
            });
            if (smartCopy) {
              if (typeof document !== 'undefined' && !document.hidden) {
                setActiveReminderAlert({
                  id: smartKey,
                  type: 'poke',
                  entityId: smartCopy.kind,
                  title: smartCopy.title,
                  subtitle: smartCopy.body,
                  time: currentHHMM,
                });
                feedback.playSuccessChime();
              } else {
                sendNativeNotification(smartCopy.title, {
                  body: smartCopy.body,
                  tag: smartKey,
                });
              }
            }
          }
        }
      }
    };

    recordAppVisit(latestBackgroundStateRef.current.settings.userTimeZone);
    checkReminders();
    const timer = setInterval(checkReminders, 20000);

    const handleVisibility = () => {
      if (!document.hidden) {
        recordAppVisit(latestBackgroundStateRef.current.settings.userTimeZone);
        checkReminders();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isDbReady]);

  // Synchronize system-level native background alarms and Home-Screen WidgetKit
  // Ensures notifications fire on schedule and home-screen widgets remain fresh
  useEffect(() => {
    if (!isDbReady) return;
    const timer = setTimeout(() => {
      const todayStr = getNowInTimeZone(settings.userTimeZone).dateKey;
      const completedDates = new Set(habitLogs.filter((l) => l.completed).map((l) => l.date));
      syncNativeScheduledReminders(tasks, habits, settings.userName, habitLogs, {
        dailyBriefingEnabled: settings.dailyBriefingEnabled,
        smartNudgesEnabled: settings.smartNudgesEnabled,
        notificationStyle: settings.notificationStyle,
        morningBriefingTime: settings.morningBriefingTime,
        eveningBriefingTime: settings.eveningBriefingTime,
        userTimeZone: settings.userTimeZone,
        streakCount: computeCurrentStreak(completedDates, todayStr),
      });
      const timerSnap = focusTimerStore.getSnapshot();
      syncWidgetData({
        tasks,
        habits,
        habitLogs,
        transactions,
        currency: settings.currency,
        monthlyBudget: settings.monthlyBudget,
        userName: settings.userName,
        timerRunning: timerSnap.status === 'running',
        timerDurationMs: timerSnap.durationSeconds * 1000,
        timerRemainingMs: timerSnap.remainingMs,
      });
    }, 950);

    return () => {
      clearTimeout(timer);
    };
  }, [
    isDbReady,
    tasks,
    habits,
    habitLogs,
    transactions,
    settings.currency,
    settings.monthlyBudget,
    settings.userName,
    settings.dailyBriefingEnabled,
    settings.smartNudgesEnabled,
    settings.notificationStyle,
    settings.morningBriefingTime,
    settings.eveningBriefingTime,
    settings.userTimeZone,
  ]);

  // Midnight calendar rollover listener for widgets and UI
  // Ensures when the day turns at 00:00, habits and widget status reset automatically
  useEffect(() => {
    if (!isDbReady) return;
    let lastDate = getTodayString();

    const checkDateTransition = () => {
      const currentDate = getTodayString();
      if (currentDate !== lastDate) {
        lastDate = currentDate;
        firedReminderKeysRef.current.clear();
        const {
          tasks: curTasks,
          habits: curHabits,
          habitLogs: curLogs,
          transactions: curTxs,
          settings: curSettings,
        } = latestBackgroundStateRef.current;
        const timerSnap = focusTimerStore.getSnapshot();
        syncWidgetData({
          tasks: curTasks,
          habits: curHabits,
          habitLogs: curLogs,
          transactions: curTxs,
          currency: curSettings.currency,
          monthlyBudget: curSettings.monthlyBudget,
          userName: curSettings.userName,
          timerRunning: timerSnap.status === 'running',
          timerDurationMs: timerSnap.durationSeconds * 1000,
          timerRemainingMs: timerSnap.remainingMs,
        });
      }
    };

    const interval = setInterval(checkDateTransition, 30000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkDateTransition();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isDbReady]);

  // Synchronize incoming widget actions (native mobile builds only; avoid 2s polling on desktop/web)
  useEffect(() => {
    if (!isDbReady || !Capacitor.isNativePlatform()) return;

    const checkWidgetActions = () => {
      pollWidgetEvents({
        onToggleTask: async (taskId) => {
          await toggleTask(taskId, undefined, { silent: true });
        },
        onIncrementHabit: async (habitId) => {
          await incrementHabit(habitId, undefined, { silent: true });
        },
        onToggleHabit: async (habitId, done) => {
          const today = getTodayString();
          const habit = await db.habits.get(habitId);
          if (!habit) return;
          const logId = `hl-${habitId}-${today}`;

          if (done === false) {
            await db.habitLogs.put({
              id: logId,
              habitId,
              date: today,
              currentCount: 0,
              completed: false,
              timestamp: Date.now(),
            });
          } else if (done === true) {
            await db.habitLogs.put({
              id: logId,
              habitId,
              date: today,
              currentCount: habit.targetCount,
              completed: true,
              timestamp: Date.now(),
            });
          } else {
            await toggleHabit(habitId, undefined, { silent: true });
          }
        },
        onAddTask: async (title) => {
          await addTask({
            title,
            priority: 'medium',
            status: 'todo',
            category: 'General',
            dueDate: getTodayString(),
          });
        },
        onAddHabit: async (name) => {
          await addHabit({
            name,
            category: 'General',
            targetCount: 1,
            unit: 'times',
            frequency: 'daily',
            timeOfDay: 'anytime',
            color: '#F26A36',
            icon: 'target',
          });
        },
        onAddExpense: async (amount, note) => {
          await addTransaction({
            type: 'expense',
            amount,
            category: 'General',
            description: note || 'Quick expense',
            paymentMethod: 'card',
            date: getTodayString(),
          });
        },
        onTimerAction: async (action, minutes) => {
          const snap = focusTimerStore.getSnapshot();
          if (action === 'start') {
            if (snap.status !== 'running') {
              const nativeTimer = await getNativeTimerStateSafe();
              if (nativeTimer && nativeTimer.durationMs >= 10000) {
                focusTimerStore.syncFromExternalNative({
                  running: nativeTimer.running,
                  mode: nativeTimer.mode,
                  durationMs: nativeTimer.durationMs,
                  remainingMs: nativeTimer.remainingMs,
                });
                return;
              }
              focusTimerStore.start();
            }
          } else if (action === 'pause') {
            if (snap.status === 'running') {
              focusTimerStore.pause();
            }
          } else if (action === 'reset') {
            focusTimerStore.reset();
          } else if (action === 'preset' && typeof minutes === 'number' && minutes > 0) {
            focusTimerStore.setCustomDuration(minutes * 60);
          } else if (action === 'complete') {
            if (snap.status === 'running') {
              focusTimerStore.completeSession();
            }
          }
        },
        onShieldBlocked: async (evt) => {
          await recordShieldBlockEvent({
            appId: evt.appId,
            appLabel: evt.appLabel,
            platform: 'android',
            timestamp: evt.timestamp,
          });
        },
        onSharedContent: async (shared) => {
          setQuickCapturePrefill({
            title: shared.title || (shared.text.length <= 80 ? shared.text : ''),
            description: shared.title ? shared.text : (shared.text.length > 80 ? shared.text : ''),
            mimeType: shared.mimeType,
          });
          setIsQuickCaptureOpen(true);
        },
        onQuickAction: (action) => {
          if (action === 'task' || action === 'share_capture') {
            setIsQuickCaptureOpen(true);
            if (action === 'task') setActiveTab('tasks');
          } else if (action === 'habit' || action === 'routine') {
            setActiveTab('habits');
          } else if (action === 'expense') {
            setActiveTab('finance');
          } else if (action === 'focus') {
            setActiveTab('today');
            openPomodoro();
          } else if (action === 'focus_shield') {
            setActiveTab('today');
            openPomodoro();
            openFocusShield();
          } else if (action === 'finance') {
            setActiveTab('finance');
          }
        },
      });
    };

    checkWidgetActions();
    void (async () => {
      const nativeTimer = await getNativeTimerStateSafe();
      const jsSnap = focusTimerStore.getSnapshot();
      // If Android native timer is already running (e.g. started via Quick Tile / widget while closed),
      // sync native's exact 90m/custom duration into JS rather than letting JS default overwrite it.
      if (nativeTimer && nativeTimer.running && jsSnap.status !== 'running') {
        focusTimerStore.syncFromExternalNative({
          running: true,
          mode: nativeTimer.mode,
          durationMs: nativeTimer.durationMs,
          remainingMs: nativeTimer.remainingMs,
        });
      }
    })();
    const pollInterval = setInterval(checkWidgetActions, 2000);
    const handleVis = () => {
      if (!document.hidden) {
        checkWidgetActions();
      }
    };
    document.addEventListener('visibilitychange', handleVis);
    window.addEventListener('focus', handleVis);
    return () => {
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVis);
      window.removeEventListener('focus', handleVis);
    };
  }, [isDbReady, toggleTask, incrementHabit, toggleHabit, addTask, addHabit, addTransaction, recordShieldBlockEvent, setIsQuickCaptureOpen, setActiveTab, openPomodoro, openFocusShield]);

  // Focus Shield Unified Synchronization + Global Timer Completion Alerts & Telemetry
  useEffect(() => {
    if (!isDbReady) return;

    const expired = focusTimerStore.drainPendingExpiredCompletions();
    if (expired.length > 0) {
      expired.forEach((rec) => {
        void recordFocusSession(rec);
      });
    }

    const pushShieldState = (overrideActive?: boolean) => {
      const snap = focusTimerStore.getSnapshot();
      const { settings: curSettings, tasks: curTasks } = latestBackgroundStateRef.current;
      const sanitizedApps = sanitizeBlockedApps(curSettings.focusBlockedApps);
      const isEnabled = Boolean(curSettings.focusLockEnabled);
      const active =
        typeof overrideActive === 'boolean'
          ? overrideActive && isEnabled && sanitizedApps.length > 0
          : shouldFocusShieldBeLocked({
              status: snap.status,
              mode: snap.mode,
              enabled: isEnabled,
              blockedApps: sanitizedApps,
              remainingMs: snap.remainingMs,
            });
      const boundTask = snap.activeTaskId ? curTasks.find((t) => t.id === snap.activeTaskId) : null;

      syncFocusShieldState({
        active,
        enabled: isEnabled,
        strictMode: Boolean(curSettings.focusLockStrictMode),
        tileAutoStartTimer: curSettings.focusTileAutoStartTimer !== false,
        blockedApps: sanitizedApps,
        remainingMs: snap.remainingMs,
        durationMs: snap.durationSeconds * 1000,
        boundTaskTitle: boundTask?.title ?? null,
      });

      if (typeof window !== 'undefined' && window.electronAPI?.syncTimerAlert) {
        window.electronAPI
          .syncTimerAlert({
            running: snap.status === 'running' && snap.remainingMs > 0,
            remainingMs: snap.remainingMs,
            mode: snap.mode,
            boundTaskTitle: boundTask?.title ?? null,
          })
          .catch(() => {});
      }
    };

    pushShieldState();

    focusTimerStore.setFocusLockHooks({
      startFocusLock: () => pushShieldState(true),
      stopFocusLock: () => pushShieldState(false),
    });

    const syncSoundscape = () => {
      const snap = focusTimerStore.getSnapshot();
      const cur = latestBackgroundStateRef.current.settings;
      const shouldPlay = snap.status === 'running' && snap.mode === 'focus' && !snap.isMuted;
      focusSoundscapeEngine.sync(
        shouldPlay,
        cur.focusSoundscape ?? 'off',
        cur.focusSoundscapeVolume ?? 40
      );
    };
    syncSoundscape();

    const unsubTimer = focusTimerStore.subscribe((snap, event, payload) => {
      syncSoundscape();
      if (event === 'sessionCompleted') {
        pushShieldState(false);
        if (!snap.isMuted) {
          feedback.playFocusChime(snap.mode === 'focus' ? 'focusComplete' : 'breakComplete');
        }
        if (snap.mode === 'focus') {
          triggerCompletionConfetti();
        }
        if (payload) {
          void recordFocusSession(payload as FocusSessionEventPayload);
        }
        if (snap.mode === 'focus' && latestBackgroundStateRef.current.settings.focusAutoStartBreaks) {
          setTimeout(() => {
            if (focusTimerStore.getSnapshot().status === 'completed') {
              const nextBreak = focusTimerStore.getNextRecommendedMode();
              focusTimerStore.switchMode(nextBreak);
              focusTimerStore.start();
            }
          }, 1500);
        }
        return;
      }
      if (event === 'sessionStopped' && payload) {
        void recordFocusSession(payload as FocusSessionEventPayload);
      }
      if (snap.status !== 'running') {
        pushShieldState(false);
      }
    });

    const unsubDesktopTimerDone =
      typeof window !== 'undefined' && window.electronAPI?.onDesktopTimerCompleted
        ? window.electronAPI.onDesktopTimerCompleted(() => {
            const snap = focusTimerStore.getSnapshot();
            if (snap.status === 'running') {
              focusTimerStore.tick(Date.now());
            }
          })
        : undefined;

    const unsubTray =
      typeof window !== 'undefined' && window.electronAPI?.onTrayFocusToggle
        ? window.electronAPI.onTrayFocusToggle((payload) => {
            if (payload.action === 'open-shield') {
              openPomodoro();
              openFocusShield();
              return;
            }
            if (payload.action === 'end') {
              focusTimerStore.reset();
              return;
            }
            const snap = focusTimerStore.getSnapshot();
            if (snap.status === 'running') {
              if (!latestBackgroundStateRef.current.settings.focusLockStrictMode || snap.mode !== 'focus') {
                focusTimerStore.pause();
              } else {
                openPomodoro();
              }
            } else {
              focusTimerStore.start();
            }
          })
        : undefined;

    const unsubDesktopBlock =
      typeof window !== 'undefined' && window.electronAPI?.onDesktopShieldBlocked
        ? window.electronAPI.onDesktopShieldBlocked((payload) => {
            void recordShieldBlockEvent({
              appId: payload.appName,
              appLabel: payload.appName,
              platform: 'desktop',
              timestamp: payload.timestamp,
            });
            undoToastStore.push({
              id: `focus-shield-${Date.now()}`,
              message: `${payload.appName} paused during Focus Shield`,
              actionLabel: 'Focus',
              durationMs: 3600,
              onUndo: () => {
                openPomodoro();
              },
            });
          })
        : undefined;

    const unsubGlobalCapture =
      typeof window !== 'undefined' && window.electronAPI?.onGlobalQuickCapture
        ? window.electronAPI.onGlobalQuickCapture(() => {
            setIsQuickCaptureOpen(true);
          })
        : undefined;

    return () => {
      unsubTimer();
      unsubDesktopTimerDone?.();
      unsubTray?.();
      unsubDesktopBlock?.();
      unsubGlobalCapture?.();
      focusTimerStore.setFocusLockHooks({});
    };
  }, [
    isDbReady,
    settings.focusLockEnabled,
    settings.focusBlockedApps,
    settings.focusLockStrictMode,
    settings.focusTileAutoStartTimer,
    settings.focusAutoStartBreaks,
    settings.focusSoundscape,
    settings.focusSoundscapeVolume,
    recordFocusSession,
    recordShieldBlockEvent,
    openPomodoro,
    openFocusShield,
  ]);

  const navValue = useMemo<AppNavigationContextType>(
    () => ({
      isDbReady,
      activeTab,
      setActiveTab,
      slideProgress,
      isQuickCaptureOpen,
      setIsQuickCaptureOpen,
      isDeleteConfirmOpen,
      deleteConfirmOptions,
      requestDelete,
      closeDeleteConfirm,
      isTaskModalOpen,
      editingTask,
      openTaskModal,
      openEditTaskModal,
      closeTaskModal,
      isHabitModalOpen,
      editingHabit,
      openHabitModal,
      openEditHabitModal,
      closeHabitModal,
      isFinanceModalOpen,
      editingTransaction,
      openFinanceModal,
      openEditFinanceModal,
      closeFinanceModal,
      isSearchModalOpen,
      openSearchModal,
      closeSearchModal,
      isStreaksOpen,
      openStreaks,
      closeStreaks,
      isPomodoroOpen,
      openPomodoro,
      closePomodoro,
      isFocusShieldOpen,
      openFocusShield,
      closeFocusShield,
      isInspectorOpen,
      openInspector,
      closeInspector,
      isExecutiveDashboardOpen,
      openExecutiveDashboard,
      closeExecutiveDashboard,
      isTourOpen,
      openTour,
      closeTour,
    }),
    [
      isDbReady,
      activeTab,
      slideProgress,
      isQuickCaptureOpen,
      isDeleteConfirmOpen,
      deleteConfirmOptions,
      requestDelete,
      closeDeleteConfirm,
      isTaskModalOpen,
      editingTask,
      openTaskModal,
      openEditTaskModal,
      closeTaskModal,
      isHabitModalOpen,
      editingHabit,
      openHabitModal,
      openEditHabitModal,
      closeHabitModal,
      isFinanceModalOpen,
      editingTransaction,
      openFinanceModal,
      openEditFinanceModal,
      closeFinanceModal,
      isSearchModalOpen,
      openSearchModal,
      closeSearchModal,
      isStreaksOpen,
      openStreaks,
      closeStreaks,
      isPomodoroOpen,
      openPomodoro,
      closePomodoro,
      isFocusShieldOpen,
      openFocusShield,
      closeFocusShield,
      isInspectorOpen,
      openInspector,
      closeInspector,
      isExecutiveDashboardOpen,
      openExecutiveDashboard,
      closeExecutiveDashboard,
      isTourOpen,
      openTour,
      closeTour,
    ]
  );

  const settingsValue = useMemo<AppSettingsContextType>(
    () => ({
      settings,
      updateSettings,
      exportDataAsJson,
      importDataFromJson,
      resetToDefaults,
      clearAllData,
    }),
    [settings, updateSettings, exportDataAsJson, importDataFromJson, resetToDefaults, clearAllData]
  );

  const dataValue = useMemo<AppDataContextType>(
    () => ({
      isDbReady,
      tasks,
      addTask,
      toggleTask,
      updateTask,
      deleteTask,
      bulkDeleteTasks,
      duplicateTask,
      createTaskFromTemplate,
      updateTaskSubtasks,
      habits,
      habitLogs,
      addHabit,
      updateHabit,
      incrementHabit,
      decrementHabit,
      toggleHabit,
      deleteHabit,
      bulkDeleteHabits,
      getHabitTodayLog,
      getHabitStreak,
      freezeShields,
      frozenDates,
      activateFreezeShield,
      focusSessions,
      shieldBlockEvents,
      recurringBills,
      categoryBudgets,
      savingsGoals,
      addRecurringBill,
      deleteRecurringBill,
      setCategoryBudget,
      addSavingsGoal,
      contributeSavingsGoal,
      deleteSavingsGoal,
      transactions,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      financeStats,
      scratchCards,
      addScratchCard,
      updateScratchCard,
      deleteScratchCard,
      bulkDeleteScratchCards,
      activeReminderAlert,
      dismissReminderAlert,
      completeReminderAlert,
      requestNotificationPermission,
    }),
    [
      isDbReady,
      tasks,
      addTask,
      toggleTask,
      updateTask,
      deleteTask,
      bulkDeleteTasks,
      duplicateTask,
      createTaskFromTemplate,
      updateTaskSubtasks,
      habits,
      habitLogs,
      addHabit,
      updateHabit,
      incrementHabit,
      decrementHabit,
      toggleHabit,
      deleteHabit,
      bulkDeleteHabits,
      getHabitTodayLog,
      getHabitStreak,
      freezeShields,
      frozenDates,
      activateFreezeShield,
      focusSessions,
      shieldBlockEvents,
      recurringBills,
      categoryBudgets,
      savingsGoals,
      addRecurringBill,
      deleteRecurringBill,
      setCategoryBudget,
      addSavingsGoal,
      contributeSavingsGoal,
      deleteSavingsGoal,
      transactions,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      financeStats,
      scratchCards,
      addScratchCard,
      updateScratchCard,
      deleteScratchCard,
      bulkDeleteScratchCards,
      activeReminderAlert,
      dismissReminderAlert,
      completeReminderAlert,
    ]
  );

  const contextValue = useMemo<AppContextType>(
    () => ({
      ...navValue,
      ...settingsValue,
      ...dataValue,
    }),
    [navValue, settingsValue, dataValue]
  );

  return (
    <AppNavigationContext.Provider value={navValue}>
      <AppSettingsContext.Provider value={settingsValue}>
        <AppDataContext.Provider value={dataValue}>
          <AppContext.Provider value={contextValue}>
            {children}
          </AppContext.Provider>
        </AppDataContext.Provider>
      </AppSettingsContext.Provider>
    </AppNavigationContext.Provider>
  );
};

export const useAppNavigation = () => {
  const ctx = useContext(AppNavigationContext);
  if (!ctx) throw new Error('useAppNavigation must be used within AppProvider');
  return ctx;
};

export const useAppSettings = () => {
  const ctx = useContext(AppSettingsContext);
  if (!ctx) throw new Error('useAppSettings must be used within AppProvider');
  return ctx;
};

export const useAppData = () => {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppProvider');
  return ctx;
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
