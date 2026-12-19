import { useSyncExternalStore } from 'react';

export interface UndoToastPayload {
  id: string;
  message: string;
  actionLabel?: string;
  onUndo: () => Promise<void> | void;
  durationMs?: number;
}

class UndoToastStore {
  private current: UndoToastPayload | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  private consumedIds = new Set<string>();

  private clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private emit() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // Ignore subscriber error
      }
    });
  }

  public getSnapshot = (): UndoToastPayload | null => {
    return this.current;
  };

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public push = (payload: Omit<UndoToastPayload, 'id'> & { id?: string }): string => {
    this.clearTimer();
    const id = payload.id ?? `undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const durationMs = payload.durationMs ?? 4800;

    this.current = {
      id,
      message: payload.message,
      actionLabel: payload.actionLabel ?? 'Undo',
      onUndo: payload.onUndo,
      durationMs,
    };

    if (typeof window !== 'undefined' && durationMs > 0) {
      this.timer = setTimeout(() => {
        if (this.current?.id === id) {
          this.dismiss(id);
        }
      }, durationMs);
    }

    this.emit();
    return id;
  };

  public triggerUndo = async (id?: string): Promise<boolean> => {
    const active = this.current;
    if (!active) return false;
    if (id && active.id !== id) return false;
    if (this.consumedIds.has(active.id)) return false;

    this.consumedIds.add(active.id);
    this.clearTimer();
    const undoFn = active.onUndo;
    this.current = null;
    this.emit();

    await undoFn();
    return true;
  };

  public dismiss = (id?: string) => {
    if (!this.current) return;
    if (id && this.current.id !== id) return;
    this.clearTimer();
    this.current = null;
    this.emit();
  };
}

export const undoToastStore = new UndoToastStore();

export function useUndoToast(): UndoToastPayload | null {
  return useSyncExternalStore(
    undoToastStore.subscribe,
    undoToastStore.getSnapshot,
    () => null
  );
}
