import {
  SYNCED_SETTING_KEYS,
  TOMBSTONE_TTL_MS,
  type SyncDeltaBundle,
  type SyncEntityTable,
  type SyncRecordPayload,
} from './types';

export function isSyncableSettingKey(key: string): boolean {
  return SYNCED_SETTING_KEYS.has(key);
}

/**
 * Extracts a numeric epoch-ms timestamp for comparing any Taskify record.
 * Handles both numeric `updatedAt` (tasks/habits/transactions/habitLogs)
 * and ISO string `updatedAt` + `syncUpdatedAt` (scratchcards).
 */
export function getRecordUpdatedAt(table: SyncEntityTable, record: Record<string, any> | undefined): number {
  if (!record) return 0;

  if (typeof record.deletedAt === 'number' && Number.isFinite(record.deletedAt)) {
    const base =
      table === 'scratchcards'
        ? typeof record.syncUpdatedAt === 'number'
          ? record.syncUpdatedAt
          : Date.parse(record.updatedAt || record.createdAt || '') || 0
        : typeof record.updatedAt === 'number'
          ? record.updatedAt
          : 0;
    return Math.max(base, record.deletedAt);
  }

  if (table === 'scratchcards') {
    if (typeof record.syncUpdatedAt === 'number' && Number.isFinite(record.syncUpdatedAt)) {
      return record.syncUpdatedAt;
    }
    const parsed = Date.parse(record.updatedAt || record.createdAt || '');
    return Number.isFinite(parsed) ? parsed : 0;
  }

  if (typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)) {
    return record.updatedAt;
  }
  if (typeof record.completedAt === 'number' && Number.isFinite(record.completedAt)) {
    return record.completedAt;
  }
  if (typeof record.timestamp === 'number' && Number.isFinite(record.timestamp)) {
    return record.timestamp;
  }
  if (typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)) {
    return record.createdAt;
  }
  return 0;
}

export function getRecordId(table: SyncEntityTable, record: Record<string, any>): string {
  return table === 'settings' ? String(record.key) : String(record.id);
}

export function toSyncPayload(table: SyncEntityTable, record: Record<string, any>): SyncRecordPayload {
  return {
    id: getRecordId(table, record),
    data: { ...record },
    updatedAt: getRecordUpdatedAt(table, record),
    deletedAt: typeof record.deletedAt === 'number' ? record.deletedAt : undefined,
    updatedBy: typeof record.updatedBy === 'string' ? record.updatedBy : undefined,
  };
}

/**
 * Deterministic Last-Write-Wins comparison.
 * Returns `true` if `incoming` should replace `local`.
 */
export function shouldIncomingWin(
  local: { updatedAt: number; updatedBy?: string },
  incoming: { updatedAt: number; updatedBy?: string }
): boolean {
  if (incoming.updatedAt !== local.updatedAt) {
    return incoming.updatedAt > local.updatedAt;
  }
  const localBy = local.updatedBy ?? '';
  const incomingBy = incoming.updatedBy ?? '';
  return incomingBy > localBy;
}

/**
 * Merges a single incoming record against a local record.
 * Special rule for `habitLogs`: if neither side is a tombstone delete,
 * keep the higher `currentCount` and `completed === true` so daily streaks
 * never regress when both devices log the same habit offline.
 */
export function mergeRecord(
  table: SyncEntityTable,
  localRecord: Record<string, any> | undefined,
  incoming: SyncRecordPayload,
  sanitizeHtml?: (html: string) => string
): { winner: Record<string, any>; changed: boolean } {
  if (table === 'settings' && !isSyncableSettingKey(incoming.id)) {
    return { winner: localRecord ?? {}, changed: false };
  }

  const sanitizedIncomingData: Record<string, any> = { ...incoming.data };
  if (table === 'scratchcards' && sanitizeHtml) {
    if (typeof sanitizedIncomingData.content === 'string') {
      sanitizedIncomingData.content = sanitizeHtml(sanitizedIncomingData.content);
    }
    if (typeof sanitizedIncomingData.backContent === 'string') {
      sanitizedIncomingData.backContent = sanitizeHtml(sanitizedIncomingData.backContent);
    }
  }

  if (table === 'scratchcards') {
    sanitizedIncomingData.syncUpdatedAt = incoming.updatedAt;
  } else {
    sanitizedIncomingData.updatedAt = incoming.updatedAt;
  }
  if (typeof incoming.deletedAt === 'number') {
    sanitizedIncomingData.deletedAt = incoming.deletedAt;
  }
  if (incoming.updatedBy) {
    sanitizedIncomingData.updatedBy = incoming.updatedBy;
  }

  // No local record yet — accept incoming (even if tombstone, to prevent resurrection).
  if (!localRecord) {
    return { winner: sanitizedIncomingData, changed: true };
  }

  const localUpdatedAt = getRecordUpdatedAt(table, localRecord);
  const localDeletedAt = typeof localRecord.deletedAt === 'number' ? localRecord.deletedAt : undefined;
  const incomingDeletedAt = typeof incoming.deletedAt === 'number' ? incoming.deletedAt : undefined;

  // Tombstone resolution: compare delete/update times strictly via LWW.
  if (localDeletedAt !== undefined || incomingDeletedAt !== undefined) {
    const incomingWins = shouldIncomingWin(
      { updatedAt: localUpdatedAt, updatedBy: localRecord.updatedBy },
      { updatedAt: incoming.updatedAt, updatedBy: incoming.updatedBy }
    );
    return incomingWins
      ? { winner: sanitizedIncomingData, changed: true }
      : { winner: localRecord, changed: false };
  }

  // Streak-safe merge for habitLogs on the same habit+date.
  if (table === 'habitLogs') {
    const localCount = Number(localRecord.currentCount ?? 0);
    const incomingCount = Number(sanitizedIncomingData.currentCount ?? 0);
    const localDone = Boolean(localRecord.completed);
    const incomingDone = Boolean(sanitizedIncomingData.completed);

    const bestCount = Math.max(localCount, incomingCount);
    const bestDone = localDone || incomingDone;
    const latestTs = Math.max(localUpdatedAt, incoming.updatedAt);

    if (
      bestCount === localCount &&
      bestDone === localDone &&
      latestTs === localUpdatedAt
    ) {
      return { winner: localRecord, changed: false };
    }

    const base = shouldIncomingWin(
      { updatedAt: localUpdatedAt, updatedBy: localRecord.updatedBy },
      { updatedAt: incoming.updatedAt, updatedBy: incoming.updatedBy }
    )
      ? sanitizedIncomingData
      : localRecord;

    return {
      winner: {
        ...base,
        currentCount: bestCount,
        completed: bestDone,
        updatedAt: latestTs,
        timestamp: Math.max(Number(localRecord.timestamp ?? 0), Number(sanitizedIncomingData.timestamp ?? 0)),
      },
      changed: true,
    };
  }

  const incomingWins = shouldIncomingWin(
    { updatedAt: localUpdatedAt, updatedBy: localRecord.updatedBy },
    { updatedAt: incoming.updatedAt, updatedBy: incoming.updatedBy }
  );

  return incomingWins
    ? { winner: sanitizedIncomingData, changed: true }
    : { winner: localRecord, changed: false };
}

export function createEmptyDeltaBundle(): SyncDeltaBundle {
  return {
    tasks: [],
    habits: [],
    habitLogs: [],
    transactions: [],
    scratchcards: [],
    settings: [],
  };
}

export function countDeltaRecords(bundle: SyncDeltaBundle): number {
  return (
    bundle.tasks.length +
    bundle.habits.length +
    bundle.habitLogs.length +
    bundle.transactions.length +
    bundle.scratchcards.length +
    bundle.settings.length
  );
}

/**
 * Removes expired tombstones older than `ttlMs` (defaults to 30 days).
 */
export function isTombstoneExpired(record: Record<string, any>, now = Date.now(), ttlMs = TOMBSTONE_TTL_MS): boolean {
  return typeof record.deletedAt === 'number' && now - record.deletedAt > ttlMs;
}

/**
 * Filters a settings array down to portable, sync-safe setting entries.
 */
export function filterPortableSettings<T extends { key: string }>(items: T[]): T[] {
  return items.filter((item) => isSyncableSettingKey(item.key));
}
