import type { RecurringBill, Transaction } from '../types';
import { formatLocalDate } from './date';

function parseDate(dateStr: string): Date {
  const [y, m, d] = (dateStr || '').slice(0, 10).split('-').map(Number);
  if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
}

export function computeNextBillDate(
  currentDate: string,
  frequency: RecurringBill['frequency'],
  dayOfMonth?: number
): string {
  const base = parseDate(currentDate);
  if (frequency === 'weekly') {
    const next = new Date(base);
    next.setDate(base.getDate() + 7);
    return formatLocalDate(next);
  }
  if (frequency === 'yearly') {
    const targetYear = base.getFullYear() + 1;
    const targetMonth = base.getMonth();
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    return formatLocalDate(new Date(targetYear, targetMonth, Math.min(base.getDate(), maxDay), 12));
  }
  // Monthly (clamps dayOfMonth 31 cleanly to Feb 28/29 or Apr 30)
  const targetDay = Math.max(1, Math.min(31, dayOfMonth || base.getDate()));
  const totalMonths = base.getFullYear() * 12 + base.getMonth() + 1;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  return formatLocalDate(new Date(targetYear, targetMonth, Math.min(targetDay, maxDay), 12));
}

export function collectDueRecurringBills(
  bills: RecurringBill[],
  todayStr: string
): {
  toPost: Array<{ bill: RecurringBill; postDate: string }>;
  updatedBills: RecurringBill[];
} {
  const toPost: Array<{ bill: RecurringBill; postDate: string }> = [];
  const updatedBills = bills.map((bill) => {
    if (!bill.active || !bill.nextDueDate || bill.nextDueDate > todayStr) {
      return bill;
    }
    if (bill.lastPostedDate === bill.nextDueDate) {
      return {
        ...bill,
        nextDueDate: computeNextBillDate(bill.nextDueDate, bill.frequency, bill.dayOfMonth),
      };
    }
    const postDate = bill.nextDueDate;
    toPost.push({ bill, postDate });
    let next = computeNextBillDate(postDate, bill.frequency, bill.dayOfMonth);
    // Catch up past dates cleanly without posting a flood of duplicates
    let guard = 0;
    while (next <= todayStr && guard < 24) {
      next = computeNextBillDate(next, bill.frequency, bill.dayOfMonth);
      guard++;
    }
    return {
      ...bill,
      lastPostedDate: postDate,
      nextDueDate: next,
    };
  });
  return { toPost, updatedBills };
}

export interface CategoryBudgetProgress {
  category: string;
  spent: number;
  limit: number;
  percent: number;
  overBudget: boolean;
}

export function computeCategoryBudgetProgress(
  transactions: Transaction[],
  categoryBudgets: Record<string, number>,
  monthPrefix: string
): CategoryBudgetProgress[] {
  const spentByCategory = new Map<string, number>();
  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (tx.type !== 'expense' || !tx.date?.startsWith(monthPrefix)) continue;
    spentByCategory.set(tx.category, (spentByCategory.get(tx.category) ?? 0) + tx.amount);
  }

  return Object.entries(categoryBudgets)
    .filter(([, limit]) => typeof limit === 'number' && Number.isFinite(limit) && limit > 0)
    .map(([category, limit]) => {
      const spent = spentByCategory.get(category) ?? 0;
      const percent = Math.round((spent / limit) * 100);
      return {
        category,
        spent,
        limit,
        percent,
        overBudget: spent > limit,
      };
    })
    .sort((a, b) => b.percent - a.percent || b.spent - a.spent);
}
