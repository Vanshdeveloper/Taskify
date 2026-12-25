import { useSyncExternalStore } from 'react';
import { focusTimerStore, type FocusTimerSnapshot } from '../utils/focusTimer';

/**
 * Feature F14: React Hook for Focus / Pomodoro Timer
 * Provides 1:1 synchronization across TodayView, TasksView, and FocusTimerModal
 * without causing unnecessary re-renders of the AppContext tree.
 * Completion chime, OS notification, and session persistence run once globally in AppContext.
 */
export function useFocusTimer() {
  const snapshot: FocusTimerSnapshot = useSyncExternalStore(
    focusTimerStore.subscribe,
    focusTimerStore.getSnapshot,
    focusTimerStore.getSnapshot
  );

  return {
    ...snapshot,
    start: focusTimerStore.start,
    pause: focusTimerStore.pause,
    resume: focusTimerStore.resume,
    reset: focusTimerStore.reset,
    skip: focusTimerStore.skip,
    switchMode: focusTimerStore.switchMode,
    setCustomDuration: focusTimerStore.setCustomDuration,
    bindTask: focusTimerStore.bindTask,
    unbindTask: focusTimerStore.unbindTask,
    setSessionTag: focusTimerStore.setSessionTag,
    toggleMute: focusTimerStore.toggleMute,
    setMuted: focusTimerStore.setMuted,
    nextRecommendedMode: focusTimerStore.getNextRecommendedMode(),
  };
}
