import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  LayoutGrid,
  List,
  Check,
  Calendar,
  Target,
  Copy,
  ArrowUp,
  ListChecks,
  Bell,
  Repeat,
  CalendarDays,
} from 'lucide-react';
import { useAppData, useAppNavigation } from '../../context/AppContext';
import { getTodayString, formatDateRelative } from '../../db';
import { calculateSubtaskProgress } from '../../utils/subtaskUtils';
import { formatRecurrenceLabel } from '../../utils/taskRecurrence';
import { TaskScheduleView } from './TaskScheduleView';
import { CustomSelect } from '../ui/CustomSelect';
import { SPRING_PILL } from '../../utils/motion';
import { getCategoryTheme } from '../../utils/category';
import { getRandomDeletePrompt } from '../../utils/genz';
import { SectionHeader } from '../ui/SectionHeader';
import { BulkSelectBar } from '../ui/BulkSelectBar';
import { NumberTicker } from '../ui/smooth/NumberTicker';
import { FloatInput } from '../ui/smooth/FloatInput';
import { GlassButton } from '../glassyui/GlassButton';
import { detectGlassyHardwareTier } from '../glassyui/GlassSurface';
import { feedback } from '../../utils/feedback';
import {
  sortTasks,
  SORT_OPTIONS,
  loadSavedSortPreferences,
  saveSortPreferences,
  type TaskSortBy,
  type TaskSortOrder,
} from '../../utils/taskSortUtils';
import { useTaskKeyboardNavigation } from '../../hooks/useTaskKeyboardNavigation';

export const TasksView: React.FC = () => {
  const {
    tasks,
    addTask,
    toggleTask,
    deleteTask,
    bulkDeleteTasks,
    duplicateTask,
  } = useAppData();
  const {
    requestDelete,
    openTaskModal,
    openEditTaskModal,
    activeTab,
    isTaskModalOpen,
    isHabitModalOpen,
    isFinanceModalOpen,
    isSearchModalOpen,
    isStreaksOpen,
    isInspectorOpen,
    isExecutiveDashboardOpen,
    isDeleteConfirmOpen,
    isQuickCaptureOpen,
  } = useAppNavigation();

  const today = getTodayString();
  const isPerfTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);

  // View state: Cards Grid, Compact List, or Schedule Timeline
  const [viewMode, setViewMode] = useState<'cards' | 'compact' | 'schedule'>('cards');
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelectId = (id: string) => {
    feedback.playClick();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Filters
  const [filterTab, setFilterTab] = useState<'all' | 'today' | 'upcoming' | 'priority' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Multi-Criteria Sort State (Feature F12 with localStorage persistence)
  const [sortBy, setSortBy] = useState<TaskSortBy>(() => loadSavedSortPreferences().sortBy);
  const [sortOrder, setSortOrder] = useState<TaskSortOrder>(() => loadSavedSortPreferences().sortOrder);

  const handleSortByChange = (val: string) => {
    const next = val as TaskSortBy;
    setSortBy(next);
    saveSortPreferences(next, sortOrder);
  };

  const handleToggleSortOrder = () => {
    const nextOrder = sortOrder === 'asc' ? 'desc' : 'asc';
    setSortOrder(nextOrder);
    saveSortPreferences(sortBy, nextOrder);
  };

  // Statistics calculation for the creative HUD bar
  const totalCount = tasks.length;
  const completedCount = useMemo(() => tasks.filter((t) => t.status === 'completed').length, [tasks]);
  const pendingCount = totalCount - completedCount;
  const progressRatio = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const categoryOptions = useMemo(() => {
    const rawCategories = Array.from(new Set(tasks.map((t) => t.category).filter(Boolean)));
    return [
      { value: 'all', label: 'All Tags' },
      ...rawCategories.map((c) => ({ value: c, label: c })),
    ];
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = task.title.toLowerCase().includes(q);
        const matchDesc = task.description?.toLowerCase().includes(q) ?? false;
        const matchCat = task.category.toLowerCase().includes(q);
        if (!matchTitle && !matchDesc && !matchCat) return false;
      }

      if (selectedCategory !== 'all' && task.category !== selectedCategory) {
        return false;
      }

      if (filterTab === 'today') return task.dueDate === today;
      if (filterTab === 'upcoming') return task.dueDate > today && task.status !== 'completed';
      if (filterTab === 'priority') return (task.priority === 'high' || task.priority === 'urgent') && task.status !== 'completed';
      if (filterTab === 'completed') return task.status === 'completed';
      return true;
    });
  }, [tasks, searchQuery, selectedCategory, filterTab, today]);

  // Apply Multi-Criteria Sorting (Feature F12)
  const sortedTasks = useMemo(() => {
    return sortTasks(filteredTasks, sortBy, sortOrder);
  }, [filteredTasks, sortBy, sortOrder]);

  const handleDeleteTask = (taskId: string, title: string) => {
    const prompt = getRandomDeletePrompt('task', title);
    requestDelete({
      title: prompt.title,
      message: prompt.message,
      confirmText: prompt.confirmText,
      cancelText: prompt.cancelText,
      onConfirm: () => deleteTask(taskId),
    });
  };

  // Modal active check for keyboard focus isolation (Feature F16)
  const isAnyModalActive =
    Boolean(isTaskModalOpen) ||
    Boolean(isHabitModalOpen) ||
    Boolean(isFinanceModalOpen) ||
    Boolean(isSearchModalOpen) ||
    Boolean(isStreaksOpen) ||
    Boolean(isInspectorOpen) ||
    Boolean(isExecutiveDashboardOpen) ||
    Boolean(isDeleteConfirmOpen) ||
    Boolean(isQuickCaptureOpen) ||
    (typeof document !== 'undefined' && Boolean(document.querySelector('[role="dialog"], .backdrop-blur-md')));

  // In-List Keyboard Navigation (Feature F16: J / K / Space / E / D / Esc)
  const { focusedTaskId } = useTaskKeyboardNavigation({
    tasks: sortedTasks,
    activeTab,
    isModalOpen: isAnyModalActive,
    onToggleTask: (id) => toggleTask(id),
    onEditTask: (task) => openEditTaskModal(task),
    onDeleteTask: (id, title) => handleDeleteTask(id, title),
  });

  const handleQuickAdd = async (title: string) => {
    await addTask({
      title,
      priority: 'medium',
      category: 'Work',
      dueDate: today,
      status: 'todo',
    });
  };

  const handleBatchDeleteTasks = () => {
    const count = selectedIds.size;
    if (count === 0) return;
    requestDelete({
      title: `Delete ${count} Task${count > 1 ? 's' : ''}?`,
      message: `Permanently delete ${count} task${count > 1 ? 's' : ''}? This cannot be undone.`,
      confirmText: `Delete ${count}`,
      cancelText: 'Cancel',
      onConfirm: async () => {
        await bulkDeleteTasks(Array.from(selectedIds));
        setSelectedIds(new Set());
        setIsSelectMode(false);
      },
    });
  };

  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto w-full pb-28 sm:pb-20 md:pb-12 select-none relative z-10">
      {/* 1. Standardized Section Header */}
      <SectionHeader
        title="Tasks"
        subtitle="Tasks and due dates."
        actions={
          <div className="flex items-center gap-2">
            {viewMode !== 'schedule' && sortedTasks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  feedback.playClick();
                  setIsSelectMode((prev) => {
                    if (prev) setSelectedIds(new Set());
                    return !prev;
                  });
                }}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors pressable cursor-pointer ${
                  isSelectMode
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:text-white'
                }`}
              >
                {isSelectMode ? 'Done' : 'Select'}
              </button>
            )}
            <GlassButton
              size="sm"
              variant="prominent"
              onClick={openTaskModal}
              className="h-9 px-4 rounded-full"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New Task</span>
            </GlassButton>
          </div>
        }
      />

      {/* 2. Metrics HUD Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          className="solid-card p-3.5 sm:p-4 flex items-center justify-between shadow-md"
          style={{ backgroundColor: 'var(--bg-card)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                color: 'var(--accent-primary)',
                borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
              }}
            >
              <Target className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-400 block">
                Open
              </span>
              <span className="font-display font-black text-lg sm:text-xl text-white whitespace-nowrap tabular-nums">
                <NumberTicker value={pendingCount} /> Tasks
              </span>
            </div>
          </div>
        </div>

        <div
          className="solid-card p-3.5 sm:p-4 flex items-center justify-between shadow-md"
          style={{ backgroundColor: 'var(--bg-card)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border"
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.15)',
                color: '#34d399',
                borderColor: 'rgba(16, 185, 129, 0.3)',
              }}
            >
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-400 block">
                Completed
              </span>
              <span className="font-display font-black text-lg sm:text-xl text-white whitespace-nowrap tabular-nums">
                <NumberTicker value={completedCount} /> Done
              </span>
            </div>
          </div>
        </div>

        <div
          className="solid-card p-3.5 sm:p-4 flex flex-col justify-between shadow-md"
          style={{ backgroundColor: 'var(--bg-card)' }}
        >
          <div className="flex items-center justify-between text-xs mb-1.5 font-mono">
            <span className="text-zinc-400 text-[10px] uppercase tracking-wider">Progress</span>
            <span className="font-bold text-white tabular-nums"><NumberTicker value={progressRatio} suffix="%" /></span>
          </div>
          <div className="w-full bg-black/40 rounded-full h-2 overflow-hidden">
            <motion.div
              initial={false}
              animate={{ scaleX: progressRatio / 100 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="h-full w-full rounded-full origin-left"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            />
          </div>
        </div>
      </div>

      {/* 3. Filter Pills Bar, Search, Category, Multi-Criteria Sort & Export Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Filter Pills */}
          <div
            className="segmented-track flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar scroll-smooth"
            style={{ touchAction: 'pan-x' }}
            onWheel={(e) => {
              if (e.deltaY !== 0) e.currentTarget.scrollLeft += e.deltaY;
            }}
          >
            {(
              [
                { id: 'all', label: `All ${tasks.length}` },
                { id: 'today', label: `Today ${tasks.filter((t) => t.dueDate === today).length}` },
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'priority', label: 'Priority' },
                { id: 'completed', label: 'Done' },
              ] as const
            ).map((tab) => {
              const isActive = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id as any)}
                  className={`relative px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold rounded-xl pressable whitespace-nowrap shrink-0 transition-colors ${
                    isActive ? '' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={{
                    color: isActive ? 'var(--accent-foreground, #ffffff)' : undefined,
                  }}
                >
                  {isActive && (
                    <motion.div
                      layoutId={isPerfTier ? undefined : 'taskFilterActiveChip'}
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-xl"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search, Category, Sorting (F12) & View Switcher - Harmonized H-9 Standard */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-44 h-9 min-w-[140px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-xl solid-input text-xs text-white placeholder-zinc-400 focus:outline-none"
              />
            </div>

            {/* Category Select */}
            <div className="w-28 sm:w-32 shrink-0 h-9">
              <CustomSelect
                options={categoryOptions}
                value={selectedCategory}
                onChange={setSelectedCategory}
              />
            </div>

            {/* Feature F12: Multi-Criteria Sort Selector */}
            <div className="w-32 sm:w-36 shrink-0 h-9">
              <CustomSelect
                options={SORT_OPTIONS}
                value={sortBy}
                onChange={handleSortByChange}
                placeholder="Sort by"
              />
            </div>

            {/* Feature F12: Asc/Desc Direction Spring Toggle */}
            <button
              type="button"
              onClick={handleToggleSortOrder}
              className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center solid-input text-zinc-300 hover:text-white pressable transition-colors border cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              title={`Sort: ${sortOrder === 'asc' ? 'Ascending' : 'Descending'}`}
              aria-label={`Toggle sort order, current: ${sortOrder}`}
            >
              <motion.div
                animate={{ rotate: sortOrder === 'desc' ? 180 : 0 }}
                transition={{ type: 'spring', damping: 20, stiffness: 320 }}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </motion.div>
            </button>

            {/* View Mode Switcher (Cards vs Compact) */}
            <div
              className="h-9 px-1 rounded-xl flex items-center gap-1 shrink-0 border"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`relative w-7 h-7 rounded-lg flex items-center justify-center pressable transition-colors ${
                  viewMode === 'cards' ? '' : 'text-zinc-400 hover:text-zinc-200'
                }`}
                style={{ color: viewMode === 'cards' ? 'var(--accent-foreground, #ffffff)' : undefined }}
                title="Card View"
              >
                {viewMode === 'cards' && (
                  <motion.div
                    layoutId={isPerfTier ? undefined : 'taskViewModePill'}
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-lg"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
                )}
                <LayoutGrid className="w-3.5 h-3.5 relative z-10" />
              </button>

              <button
                type="button"
                onClick={() => setViewMode('compact')}
                className={`relative w-7 h-7 rounded-lg flex items-center justify-center pressable transition-colors ${
                  viewMode === 'compact' ? '' : 'text-zinc-400 hover:text-zinc-200'
                }`}
                style={{ color: viewMode === 'compact' ? 'var(--accent-foreground, #ffffff)' : undefined }}
                title="Minimalist Compact List View"
              >
                {viewMode === 'compact' && (
                  <motion.div
                    layoutId={isPerfTier ? undefined : 'taskViewModePill'}
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-lg"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
                )}
                <List className="w-3.5 h-3.5 relative z-10" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setViewMode('schedule');
                  setIsSelectMode(false);
                  setSelectedIds(new Set());
                }}
                className={`relative w-7 h-7 rounded-lg flex items-center justify-center pressable transition-colors ${
                  viewMode === 'schedule' ? '' : 'text-zinc-400 hover:text-zinc-200'
                }`}
                style={{ color: viewMode === 'schedule' ? 'var(--accent-foreground, #ffffff)' : undefined }}
                title="Schedule & Calendar View"
              >
                {viewMode === 'schedule' && (
                  <motion.div
                    layoutId={isPerfTier ? undefined : 'taskViewModePill'}
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-lg"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
                )}
                <CalendarDays className="w-3.5 h-3.5 relative z-10" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Add Floating Input */}
      {!isSelectMode && (
        <FloatInput
          placeholder="Add a task..."
          onSubmit={handleQuickAdd}
        />
      )}

      <BulkSelectBar
        visible={isSelectMode && viewMode !== 'schedule'}
        selectedCount={selectedIds.size}
        totalCount={sortedTasks.length}
        onToggleSelectAll={() => {
          if (selectedIds.size === sortedTasks.length) {
            setSelectedIds(new Set());
          } else {
            setSelectedIds(new Set(sortedTasks.map((t) => t.id)));
          }
        }}
        onDeleteSelected={handleBatchDeleteTasks}
      />

      {/* 5. Tasks Rendering */}
      {viewMode === 'schedule' ? (
        <TaskScheduleView
          tasks={tasks}
          today={today}
          onToggleTask={toggleTask}
          onEditTask={openEditTaskModal}
          onCreateTask={openTaskModal}
          onImportTasks={async (items) => {
            for (const item of items) {
              await addTask(item);
            }
          }}
        />
      ) : sortedTasks.length === 0 ? (
        <div
          className="solid-card py-16 px-4 text-center flex flex-col items-center justify-center border shadow-xl"
          style={{ backgroundColor: 'var(--bg-card)' }}
        >
          <CheckCircle2 className="w-10 h-10 stroke-[1.5] mb-2" style={{ color: 'var(--accent-primary)' }} />
          <span className="font-display text-sm font-semibold text-zinc-200">
            No tasks in this view
          </span>
          <p className="text-xs text-zinc-400 mt-1">Tap "New Task" to add one.</p>
        </div>
      ) : viewMode === 'cards' ? (
        <motion.div
          key="cards"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {sortedTasks.map((task) => {
            const isDone = task.status === 'completed';
            const isFocused = focusedTaskId === task.id;
            const isChecked = selectedIds.has(task.id);
            const catTheme = getCategoryTheme(task.category);

            return (
              <div
                key={task.id}
                id={`task-item-${task.id}`}
                tabIndex={0}
                onClick={() => (isSelectMode ? toggleSelectId(task.id) : openEditTaskModal(task))}
                className={`solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col justify-between shadow-xl border relative transition-colors group cursor-pointer ${
                  isDone && !isSelectMode ? 'opacity-70' : ''
                } ${
                  isSelectMode && isChecked
                    ? 'border-rose-500/45 ring-1 ring-rose-500/30'
                    : isFocused
                    ? 'ring-2 ring-white/30 border-white/35 bg-white/[0.04] z-20'
                    : 'hover:border-white/20'
                }`}
                style={{ backgroundColor: 'var(--bg-card)' }}
              >
                  {/* Top Row: Category Tag, Priority Pip & Actions */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {isSelectMode && (
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-rose-500 border-rose-400 text-white'
                              : 'border-white/25 bg-black/30 text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                      <span
                        className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg border shrink-0"
                        style={{
                          backgroundColor: catTheme.bg,
                          color: catTheme.text,
                          borderColor: catTheme.border,
                        }}
                      >
                        {task.category}
                      </span>

                      {/* Priority Pip */}
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border font-mono capitalize shrink-0 priority-badge ${
                          task.priority === 'urgent'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/30 priority-urgent'
                            : task.priority === 'high'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 priority-high'
                            : 'bg-black/30 text-zinc-400 border-white/6 priority-medium'
                        }`}
                      >
                        {task.priority}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {/* 1-click Duplicate Action */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateTask(task.id);
                        }}
                        className="opacity-65 hover:opacity-100 w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[var(--accent-primary)] hover:bg-white/[0.06] pressable transition-colors cursor-pointer"
                        title="Duplicate task"
                        aria-label="Duplicate task"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      {/* Delete Action */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteTask(task.id, task.title);
                        }}
                        className="opacity-65 hover:opacity-100 w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-400 pressable transition-colors cursor-pointer"
                        title="Delete task"
                        aria-label="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Scheduled Date Pill */}
                  <div className="flex items-center mb-2.5">
                    <div
                      className="flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-lg bg-black/30 border border-white/6 text-zinc-400 shrink-0 whitespace-nowrap task-date-pill"
                      title="Due Date"
                    >
                      <Calendar className="w-2.5 h-2.5 shrink-0" />
                      <span className="whitespace-nowrap">{formatDateRelative(task.dueDate)}</span>
                      {task.dueTime && <span className="whitespace-nowrap"> • {task.dueTime}</span>}
                    </div>
                    {task.recurrence && (
                      <div className="ml-1.5 flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-lg bg-white/[0.06] border border-white/10 text-zinc-300 shrink-0 whitespace-nowrap">
                        <Repeat className="w-2.5 h-2.5 shrink-0" />
                        <span>{formatRecurrenceLabel(task.recurrence)}</span>
                      </div>
                    )}
                  </div>

                  {/* Middle: Title & Description */}
                  <div className="my-1.5 flex-1">
                    <h4
                      className={`font-display text-sm sm:text-base font-bold tracking-tight leading-snug ${
                        isDone ? 'line-through text-zinc-400' : 'text-white'
                      }`}
                    >
                      {task.title}
                    </h4>
                    {task.description && (
                      <p className="text-xs text-zinc-400 mt-1 line-clamp-2 font-body leading-relaxed">
                        {task.description}
                      </p>
                    )}

                    {/* Checklist Progress Strip */}
                    {task.subtasks && task.subtasks.length > 0 && (() => {
                      const metrics = calculateSubtaskProgress(task.subtasks);
                      const isFinished = isDone || metrics.isAllDone;
                      return (
                        <div className="mt-2.5 pt-2 hairline-t flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <ListChecks className={`w-3.5 h-3.5 shrink-0 ${isFinished ? 'text-emerald-400' : 'text-zinc-400'}`} />
                            <span className={`text-[11px] font-mono font-medium truncate tabular-nums ${isFinished ? 'text-emerald-400 font-bold' : 'text-zinc-400'}`}>
                              {isFinished ? `${metrics.total}/${metrics.total} steps` : `${metrics.completed}/${metrics.total} steps`}
                            </span>
                          </div>
                          <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden shrink-0">
                            <div
                              className="h-full w-full rounded-full origin-left transition-transform duration-300 ease-out"
                              style={{
                                transform: `scaleX(${isFinished ? 1 : metrics.percent / 100})`,
                                backgroundColor: isFinished ? '#34d399' : 'var(--accent-primary)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Bottom: Tactile Interactive Completion Button */}
                  <div className="pt-3 mt-2.5 hairline-t flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {task.reminderEnabled && (
                        <span
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 inline-flex items-center gap-1"
                          title={task.reminderTime ? `Reminder: ${task.reminderTime}` : 'Reminder set'}
                        >
                          <Bell className="w-2.5 h-2.5" />
                          <span>{task.reminderTime && task.reminderTime !== task.dueTime ? task.reminderTime : 'Reminder'}</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTask(task.id, e);
                      }}
                      className={`flex items-center gap-1.5 h-8 px-3 rounded-lg font-semibold text-xs pressable transition-colors border cursor-pointer shrink-0 ${
                        isDone
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : 'hover:border-white/25 text-white'
                      }`}
                      style={{
                        backgroundColor: isDone ? undefined : 'var(--bg-subtle)',
                        borderColor: isDone ? undefined : 'var(--border-card)',
                      }}
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" />
                      <span>{isDone ? 'Done' : 'Mark Done'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
        </motion.div>
      ) : (
        <motion.div
          key="compact"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="solid-card divide-y divide-white/[0.06] shadow-xl overflow-hidden border"
          style={{ backgroundColor: 'var(--bg-card)' }}
        >
          {sortedTasks.map((task) => {
            const isDone = task.status === 'completed';
            const isFocused = focusedTaskId === task.id;
            const isChecked = selectedIds.has(task.id);

            return (
              <div
                key={task.id}
                id={`task-item-${task.id}`}
                tabIndex={0}
                onClick={() => (isSelectMode ? toggleSelectId(task.id) : openEditTaskModal(task))}
                className={`p-3.5 sm:p-4 flex items-center justify-between gap-3.5 transition-colors cursor-pointer ${
                  isSelectMode && isChecked
                    ? 'bg-rose-500/10'
                    : isFocused
                    ? 'bg-white/[0.06] ring-1 ring-white/25 rounded-xl relative z-10'
                    : 'hover:bg-white/[0.04]'
                }`}
              >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {isSelectMode ? (
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'bg-rose-500 border-rose-400 text-white'
                            : 'border-white/25 bg-black/30 text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    ) : (
                    /* Quick Check Trigger */
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTask(task.id, e);
                      }}
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border pressable transition-colors cursor-pointer ${
                        isDone
                          ? ''
                          : 'border-white/20 text-transparent hover:border-white/40'
                      }`}
                      style={{
                        backgroundColor: isDone ? 'var(--accent-primary)' : 'transparent',
                        borderColor: isDone ? 'var(--accent-primary)' : undefined,
                        color: isDone ? 'var(--accent-foreground, #ffffff)' : undefined,
                      }}
                      aria-label={isDone ? 'Mark task incomplete' : 'Mark task complete'}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </button>
                    )}

                    <div className="flex flex-col min-w-0 pr-2">
                      <span
                        className={`text-xs sm:text-sm font-semibold tracking-tight truncate ${
                          isDone ? 'line-through text-zinc-400' : 'text-white'
                        }`}
                      >
                        {task.title}
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 font-mono mt-0.5 truncate">
                        <span className="shrink-0">{task.category}</span>
                        <span className="text-zinc-600 shrink-0">•</span>
                        <span className="shrink-0">{formatDateRelative(task.dueDate)}</span>
                        {task.dueTime && (
                          <>
                            <span className="text-zinc-600 shrink-0">•</span>
                            <span className="shrink-0">{task.dueTime}</span>
                          </>
                        )}
                        {task.recurrence && (
                          <>
                            <span className="text-zinc-600 shrink-0">•</span>
                            <span className="text-zinc-300 shrink-0 inline-flex items-center gap-0.5">
                              <Repeat className="w-2.5 h-2.5" />
                              <span>{formatRecurrenceLabel(task.recurrence)}</span>
                            </span>
                          </>
                        )}
                        {task.reminderEnabled && (
                          <>
                            <span className="text-zinc-600 shrink-0">•</span>
                            <span
                              className="text-amber-400 shrink-0 inline-flex items-center gap-1"
                              title={task.reminderTime ? `Reminder: ${task.reminderTime}` : 'Reminder set'}
                            >
                              <Bell className="w-2.5 h-2.5" />
                              {task.reminderTime && task.reminderTime !== task.dueTime ? <span>{task.reminderTime}</span> : null}
                            </span>
                          </>
                        )}
                        {task.subtasks && task.subtasks.length > 0 && (() => {
                          const metrics = calculateSubtaskProgress(task.subtasks);
                          const isFinished = isDone || metrics.isAllDone;
                          return (
                            <>
                              <span className="text-zinc-600 shrink-0">•</span>
                              <span
                                className={`shrink-0 inline-flex items-center gap-1 font-mono text-[10px] tabular-nums ${
                                  isFinished ? 'text-emerald-400 font-bold' : 'text-zinc-400'
                                }`}
                              >
                                <ListChecks className="w-3 h-3" />
                                <span>{isFinished ? `${metrics.total}/${metrics.total}` : `${metrics.completed}/${metrics.total}`}</span>
                              </span>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md capitalize priority-badge ${
                        task.priority === 'urgent'
                          ? 'bg-rose-500/20 text-rose-300 priority-urgent'
                          : task.priority === 'high'
                          ? 'bg-amber-500/20 text-amber-300 priority-high'
                          : 'bg-black/20 text-zinc-400 priority-medium'
                      }`}
                    >
                      {task.priority}
                    </span>

                    {/* 1-click Duplicate Action */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        duplicateTask(task.id);
                      }}
                      className="opacity-65 hover:opacity-100 w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[var(--accent-primary)] hover:bg-white/[0.06] pressable transition-colors cursor-pointer"
                      title="Duplicate task"
                      aria-label="Duplicate task"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>

                    {/* Delete Action */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteTask(task.id, task.title);
                      }}
                      className="opacity-65 hover:opacity-100 w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-400 pressable transition-colors cursor-pointer"
                      title="Delete task"
                      aria-label="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
        </motion.div>
      )}
    </div>
  );
};
