import React, { useMemo, useState } from 'react';
import { Repeat, PieChart, Target, Plus, Trash2, ChevronDown } from 'lucide-react';
import type { RecurringBill, SavingsGoal, Transaction } from '../../types';
import { computeCategoryBudgetProgress } from '../../utils/financeAutomation';
import { feedback } from '../../utils/feedback';

const BUDGET_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Housing',
  'Utilities',
  'Entertainment',
  'Health',
  'Shopping',
  'Other',
];

interface FinanceAutomationPanelProps {
  currency: string;
  today: string;
  transactions: Transaction[];
  recurringBills: RecurringBill[];
  categoryBudgets: Record<string, number>;
  savingsGoals: SavingsGoal[];
  onAddBill: (bill: Omit<RecurringBill, 'id' | 'active'>) => Promise<void>;
  onDeleteBill: (id: string) => Promise<void>;
  onSetCategoryBudget: (category: string, limit: number | null) => Promise<void>;
  onAddGoal: (goal: Omit<SavingsGoal, 'id'>) => Promise<void>;
  onContributeGoal: (id: string, amount: number) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
}

export const FinanceAutomationPanel: React.FC<FinanceAutomationPanelProps> = ({
  currency,
  today,
  transactions,
  recurringBills,
  categoryBudgets,
  savingsGoals,
  onAddBill,
  onDeleteBill,
  onSetCategoryBudget,
  onAddGoal,
  onContributeGoal,
  onDeleteGoal,
}) => {
  const [activeTab, setActiveTab] = useState<'none' | 'bills' | 'budgets' | 'goals'>('none');

  // Bill form
  const [billName, setBillName] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billCategory, setBillCategory] = useState('Utilities');
  const [billFreq, setBillFreq] = useState<RecurringBill['frequency']>('monthly');
  const [billDate, setBillDate] = useState(today);

  // Category budget form
  const [budgetCat, setBudgetCat] = useState('Food & Dining');
  const [budgetAmt, setBudgetAmt] = useState('');

  // Savings goal form
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [depositMap, setDepositMap] = useState<Record<string, string>>({});

  const monthPrefix = today.slice(0, 7);
  const budgetRows = useMemo(
    () => computeCategoryBudgetProgress(transactions, categoryBudgets, monthPrefix),
    [transactions, categoryBudgets, monthPrefix]
  );

  const toggleTab = (tab: 'bills' | 'budgets' | 'goals') => {
    feedback.playClick();
    setActiveTab((prev) => (prev === tab ? 'none' : tab));
  };

  return (
    <div
      className="solid-card p-3.5 sm:p-4 flex flex-col gap-3 min-w-0"
      style={{ backgroundColor: 'var(--bg-card)' }}
    >
      {/* Compact 3-Button Switcher */}
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            { id: 'bills', label: 'Bills', count: recurringBills.length, icon: Repeat },
            { id: 'budgets', label: 'Budgets', count: budgetRows.length, icon: PieChart },
            { id: 'goals', label: 'Goals', count: savingsGoals.length, icon: Target },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isOpen = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => toggleTab(item.id)}
              className={`h-9 px-2 sm:px-2.5 rounded-xl border text-[11px] sm:text-xs font-semibold flex items-center justify-between gap-1 pressable cursor-pointer transition-colors ${
                isOpen ? 'border-white/25 text-white bg-white/10' : 'border-white/8 text-zinc-400 hover:text-white bg-white/[0.02]'
              }`}
            >
              <span className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                <Icon className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="whitespace-nowrap">{item.label}</span>
              </span>
              <span className="flex items-center gap-0.5 shrink-0 font-mono text-[10px] opacity-80">
                {item.count > 0 && <span>{item.count}</span>}
                <ChevronDown className={`hidden sm:block w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>
          );
        })}
      </div>

      {/* 1. Recurring Bills & Subscriptions */}
      {activeTab === 'bills' && (
        <div className="flex flex-col gap-2.5 pt-2 hairline-t">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const amount = parseFloat(billAmount);
              if (!billName.trim() || isNaN(amount) || amount <= 0) return;
              const dom = Number((billDate || today).split('-')[2]) || 1;
              await onAddBill({
                name: billName.trim(),
                amount,
                category: billCategory,
                frequency: billFreq,
                dayOfMonth: billFreq === 'monthly' ? dom : undefined,
                nextDueDate: billDate || today,
              });
              setBillName('');
              setBillAmount('');
              feedback.playSuccessChime();
            }}
            className="grid grid-cols-2 sm:grid-cols-6 gap-2"
          >
            <input
              type="text"
              placeholder="Rent, Netflix..."
              value={billName}
              onChange={(e) => setBillName(e.target.value)}
              className="col-span-2 sm:col-span-1 h-9 px-2.5 rounded-xl solid-input text-xs text-white placeholder-zinc-500 focus:outline-none"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder={`Amount (${currency})`}
              value={billAmount}
              onChange={(e) => setBillAmount(e.target.value)}
              className="h-9 px-2.5 rounded-xl solid-input text-xs font-mono text-white placeholder-zinc-500 focus:outline-none"
            />
            <select
              value={billCategory}
              onChange={(e) => setBillCategory(e.target.value)}
              className="h-9 px-2 rounded-xl solid-input text-xs text-white focus:outline-none"
            >
              {BUDGET_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={billFreq}
              onChange={(e) => setBillFreq(e.target.value as RecurringBill['frequency'])}
              className="h-9 px-2 rounded-xl solid-input text-xs text-white focus:outline-none"
            >
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
              <option value="yearly">Yearly</option>
            </select>
            <input
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              className="h-9 px-2 rounded-xl solid-input text-xs font-mono text-white focus:outline-none"
            />
            <button
              type="submit"
              className="col-span-2 sm:col-span-1 h-9 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 pressable cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>

          {recurringBills.length === 0 ? (
            <p className="text-xs text-zinc-500 px-1 py-1">
              Add bills that post automatically when due.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-xl bg-white/[0.02] border border-white/[0.06]">
              {recurringBills.map((bill) => (
                <div key={bill.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-white truncate block">{bill.name}</span>
                    <span className="text-[10px] font-mono text-zinc-400 capitalize">
                      {bill.frequency} · next {bill.nextDueDate}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono font-bold text-white tabular-nums">
                      {currency}{bill.amount.toFixed(0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteBill(bill.id)}
                      className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer"
                      aria-label={`Delete ${bill.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. Per-Category Monthly Budgets */}
      {activeTab === 'budgets' && (
        <div className="flex flex-col gap-2.5 pt-2 hairline-t">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = parseFloat(budgetAmt);
              if (isNaN(val) || val <= 0) return;
              await onSetCategoryBudget(budgetCat, val);
              setBudgetAmt('');
              feedback.playClick();
            }}
            className="grid grid-cols-3 gap-2"
          >
            <select
              value={budgetCat}
              onChange={(e) => setBudgetCat(e.target.value)}
              className="h-9 px-2 rounded-xl solid-input text-xs text-white focus:outline-none"
            >
              {BUDGET_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              placeholder={`Monthly cap (${currency})`}
              value={budgetAmt}
              onChange={(e) => setBudgetAmt(e.target.value)}
              className="h-9 px-2.5 rounded-xl solid-input text-xs font-mono text-white placeholder-zinc-500 focus:outline-none"
            />
            <button
              type="submit"
              className="h-9 rounded-xl text-xs font-semibold pressable cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
            >
              Set Cap
            </button>
          </form>

          {budgetRows.length === 0 ? (
            <p className="text-xs text-zinc-500 px-1 py-1">
              Set monthly limits per spending category.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {budgetRows.map((row) => (
                <div key={row.category} className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white truncate">{row.category}</span>
                    <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                      <span className={row.overBudget ? 'text-rose-400 font-bold' : 'text-zinc-300'}>
                        {currency}{Math.round(row.spent)} / {currency}{Math.round(row.limit)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSetCategoryBudget(row.category, null)}
                        className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        aria-label={`Remove ${row.category} cap`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
                    <div
                      className="h-full w-full rounded-full origin-left transition-transform duration-300 ease-out"
                      style={{
                        transform: `scaleX(${Math.min(100, row.percent) / 100})`,
                        backgroundColor: row.overBudget ? '#f43f5e' : row.percent >= 85 ? '#f59e0b' : 'var(--accent-primary)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Visual Savings Goals */}
      {activeTab === 'goals' && (
        <div className="flex flex-col gap-2.5 pt-2 hairline-t">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const target = parseFloat(goalTarget);
              if (!goalName.trim() || isNaN(target) || target <= 0) return;
              await onAddGoal({
                name: goalName.trim(),
                targetAmount: target,
                savedAmount: 0,
              });
              setGoalName('');
              setGoalTarget('');
              feedback.playSuccessChime();
            }}
            className="grid grid-cols-3 gap-2"
          >
            <input
              type="text"
              placeholder="Emergency fund..."
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              className="h-9 px-2.5 rounded-xl solid-input text-xs text-white placeholder-zinc-500 focus:outline-none"
            />
            <input
              type="number"
              min="1"
              placeholder={`Target (${currency})`}
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              className="h-9 px-2.5 rounded-xl solid-input text-xs font-mono text-white placeholder-zinc-500 focus:outline-none"
            />
            <button
              type="submit"
              className="h-9 rounded-xl text-xs font-semibold pressable cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
            >
              Add Goal
            </button>
          </form>

          {savingsGoals.length === 0 ? (
            <p className="text-xs text-zinc-500 px-1 py-1">
              Track progress toward a savings target.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {savingsGoals.map((goal) => {
                const pct = Math.min(100, Math.round((goal.savedAmount / Math.max(1, goal.targetAmount)) * 100));
                const draft = depositMap[goal.id] ?? '';
                return (
                  <div key={goal.id} className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white truncate">{goal.name}</span>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                        <span className="text-emerald-400 font-bold">
                          {currency}{Math.round(goal.savedAmount)} / {currency}{Math.round(goal.targetAmount)} ({pct}%)
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteGoal(goal.id)}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                          aria-label={`Delete ${goal.name}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
                      <div
                        className="h-full w-full rounded-full origin-left bg-emerald-400 transition-transform duration-300 ease-out"
                        style={{ transform: `scaleX(${pct / 100})` }}
                      />
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const amt = parseFloat(draft);
                        if (isNaN(amt) || amt <= 0) return;
                        await onContributeGoal(goal.id, amt);
                        setDepositMap((prev) => ({ ...prev, [goal.id]: '' }));
                        feedback.playSuccessChime();
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="number"
                        min="1"
                        placeholder={`Add ${currency}`}
                        value={draft}
                        onChange={(e) => setDepositMap((prev) => ({ ...prev, [goal.id]: e.target.value }))}
                        className="w-24 h-7 px-2 rounded-lg solid-input text-[11px] font-mono text-white placeholder-zinc-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-7 px-2.5 rounded-lg bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold pressable cursor-pointer"
                      >
                        Deposit
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
