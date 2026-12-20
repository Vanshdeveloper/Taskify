import Dexie, { type Table } from 'dexie';
import type { Task, Habit, HabitLog, Transaction, ScratchCard } from '../types';
import { addDaysToLocalDate, formatLocalDate, getLocalTodayString } from '../utils/date';

export { addDaysToLocalDate, formatLocalDate };

export interface SettingItem {
  key: string;
  value: any;
  updatedAt?: number;
  updatedBy?: string;
}

export interface SyncMetaItem {
  key: string;
  value: any;
}

export type SyncPeerPlatform = 'ios' | 'android' | 'web' | 'desktop';

export interface SyncPeerRecord {
  id: string;
  name: string;
  platform: SyncPeerPlatform;
  roomId: string;
  endpoint?: string;
  pairedAt: number;
  lastSeenAt: number;
  lastSyncedAt?: number;
  trusted: boolean;
}

export type SyncTableName =
  | 'tasks'
  | 'habits'
  | 'habitLogs'
  | 'transactions'
  | 'scratchcards'
  | 'settings';

export interface SyncOutboxItem {
  seq?: number;
  table: SyncTableName;
  recordId: string;
  updatedAt: number;
  deleted?: boolean;
}

export class TaskifyDB extends Dexie {
  tasks!: Table<Task, string>;
  habits!: Table<Habit, string>;
  habitLogs!: Table<HabitLog, string>;
  transactions!: Table<Transaction, string>;
  settings!: Table<SettingItem, string>;
  scratchcards!: Table<ScratchCard, string>;
  syncMeta!: Table<SyncMetaItem, string>;
  syncPeers!: Table<SyncPeerRecord, string>;
  syncOutbox!: Table<SyncOutboxItem, number>;

  constructor() {
    super('TaskifyDB');
    this.version(1).stores({
      tasks: 'id, status, priority, dueDate, category, createdAt',
      habits: 'id, frequency, timeOfDay, category, createdAt',
      habitLogs: 'id, [habitId+date], habitId, date, completed',
      transactions: 'id, type, category, date, createdAt',
      settings: 'key',
    });
    this.version(2).stores({
      scratchcards: 'id, category, createdAt, updatedAt',
    });
    this.version(3)
      .stores({
        tasks: 'id, status, priority, dueDate, category, createdAt, updatedAt, deletedAt',
        habits: 'id, frequency, timeOfDay, category, createdAt, updatedAt, deletedAt',
        habitLogs: 'id, [habitId+date], habitId, date, completed, updatedAt, deletedAt',
        transactions: 'id, type, category, date, createdAt, updatedAt, deletedAt',
        settings: 'key, updatedAt',
        scratchcards: 'id, category, createdAt, updatedAt, syncUpdatedAt, deletedAt',
        syncMeta: 'key',
        syncPeers: 'id, roomId, lastSeenAt, trusted',
        syncOutbox: '++seq, table, recordId, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('tasks')
          .toCollection()
          .modify((row: any) => {
            if (typeof row.updatedAt !== 'number') row.updatedAt = row.completedAt ?? row.createdAt ?? Date.now();
          });
        await tx
          .table('habits')
          .toCollection()
          .modify((row: any) => {
            if (typeof row.updatedAt !== 'number') row.updatedAt = row.createdAt ?? Date.now();
          });
        await tx
          .table('habitLogs')
          .toCollection()
          .modify((row: any) => {
            if (typeof row.updatedAt !== 'number') row.updatedAt = row.timestamp ?? Date.now();
          });
        await tx
          .table('transactions')
          .toCollection()
          .modify((row: any) => {
            if (typeof row.updatedAt !== 'number') row.updatedAt = row.createdAt ?? Date.now();
          });
        await tx
          .table('scratchcards')
          .toCollection()
          .modify((row: any) => {
            if (typeof row.syncUpdatedAt !== 'number') {
              const parsed = Date.parse(row.updatedAt || row.createdAt || '');
              row.syncUpdatedAt = Number.isFinite(parsed) ? parsed : Date.now();
            }
          });
      });
  }
}

export const db = new TaskifyDB();

// Helper to format date string YYYY-MM-DD in local timezone
export function getTodayString(): string {
  return getLocalTodayString();
}

export function formatDateRelative(dateStr: string): string {
  const today = getTodayString();
  const cleanStr = dateStr?.includes('T') ? dateStr.split('T')[0] : dateStr;
  if (cleanStr === today) return 'Today';

  const d = new Date(cleanStr + 'T00:00:00');
  const t = new Date(today + 'T00:00:00');
  const diffDays = Math.round((d.getTime() - t.getTime()) / (1000 * 3600 * 24));

  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';
  if (diffDays < -1) return `${Math.abs(diffDays)}d overdue`;
  if (diffDays > 1 && diffDays < 7) {
    return d.toLocaleDateString(undefined, { weekday: 'short' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
