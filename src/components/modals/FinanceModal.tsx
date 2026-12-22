import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, Check, DollarSign } from 'lucide-react';
import { useAppData, useAppNavigation, useAppSettings } from '../../context/AppContext';
import { getTodayString } from '../../db';
import type { TransactionType, PaymentMethod } from '../../types';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { feedback } from '../../utils/feedback';
import { getEmptyFieldError } from '../../utils/genz';
import { isDesktopPointerEnvironment } from '../../utils/platform';
import { GlassSheet } from '../glassyui/GlassSheet';
import { GlassButton } from '../glassyui/GlassButton';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';

interface FinanceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const dismissActiveKeyboard = () => {
  if (typeof document === 'undefined') return;
  const activeEl = document.activeElement as HTMLElement | null;
  if (activeEl && typeof activeEl.blur === 'function') {
    activeEl.blur();
  }
};

export const FinanceModal: React.FC<FinanceModalProps> = ({ isOpen, onClose }) => {
  const handleClose = useCallback(() => {
    dismissActiveKeyboard();
    onClose();
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <GlassSheet
          onClose={handleClose}
          maxWidthClass="max-w-lg"
          className="px-5 pt-2 sm:p-6 gap-4"
        >
          <FinanceModalContent onClose={handleClose} />
        </GlassSheet>
      )}
    </AnimatePresence>,
    document.body
  );
};

const FinanceModalContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { addTransaction, updateTransaction } = useAppData();
  const { editingTransaction } = useAppNavigation();
  const { settings } = useAppSettings();
  const amountInputRef = useRef<HTMLInputElement>(null);
  const today = getTodayString();

  const [txType, setTxType] = useState<TransactionType>(() => editingTransaction?.type ?? 'expense');
  const [amount, setAmount] = useState(() => (editingTransaction ? String(editingTransaction.amount) : ''));
  const [description, setDescription] = useState(() => editingTransaction?.description || '');
  const [category, setCategory] = useState(() => editingTransaction?.category ?? 'Food & Dining');
  const [date, setDate] = useState(() => editingTransaction?.date ?? today);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => editingTransaction?.paymentMethod || 'card');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync if editingTransaction updates while open (ignore clearing on close to prevent exit flicker)
  useEffect(() => {
    if (!editingTransaction) return;
    setTxType(editingTransaction.type);
    setAmount(String(editingTransaction.amount));
    setDescription(editingTransaction.description || '');
    setCategory(editingTransaction.category);
    setDate(editingTransaction.date);
    setPaymentMethod(editingTransaction.paymentMethod || 'card');
    setValidationError(null);
  }, [editingTransaction]);

  useEffect(() => {
    if (!isDesktopPointerEnvironment()) return;
    const timer = setTimeout(() => {
      amountInputRef.current?.focus();
    }, 70);
    return () => clearTimeout(timer);
  }, []);

  const expenseCategories = [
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

  const incomeCategories = ['Salary', 'Freelance', 'Investment', 'Gift', 'Other'];

  const paymentMethods = [
    { value: 'card', label: 'Credit/Debit Card' },
    { value: 'apple_pay', label: 'Mobile Wallet' },
    { value: 'cash', label: 'Cash' },
    { value: 'transfer', label: 'Bank Transfer' },
    { value: 'other', label: 'Other' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      feedback.playClick();
      setValidationError(getEmptyFieldError('finance_amount'));
      return;
    }

    dismissActiveKeyboard();

    if (editingTransaction) {
      await updateTransaction(editingTransaction.id, {
        type: txType,
        amount: numAmount,
        description: description.trim() || category,
        category,
        date: date || today,
        paymentMethod,
      });
    } else {
      await addTransaction({
        type: txType,
        amount: numAmount,
        description: description.trim() || category,
        category,
        date: date || today,
        paymentMethod,
      });
    }

    feedback.playSuccessChime();
    setAmount('');
    setValidationError(null);
    onClose();
  };

  return (
    <>
            {/* Header */}
            <div className="flex items-center justify-between pb-2.5 hairline-b shrink-0">
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-400" />
                <h3 className="font-display text-base font-bold text-white tracking-tight">
                  {editingTransaction ? 'Edit Entry' : 'New Entry'}
                </h3>
              </div>
              <GlassButton
                size="icon"
                variant="subtle"
                onClick={onClose}
                className="w-8 h-8"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </GlassButton>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-3.5 pb-4 sm:pb-0">
              {/* Type Switcher */}
              <div className="segmented-track flex items-center gap-1 self-start">
                <button
                  type="button"
                  onClick={() => {
                    setTxType('expense');
                    setCategory('Food & Dining');
                  }}
                  className={`px-3.5 py-1 text-xs font-semibold rounded-lg pressable transition-colors cursor-pointer ${
                    txType === 'expense'
                      ? 'segmented-thumb-active'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={{
                    backgroundColor: txType === 'expense' ? 'var(--accent-primary)' : undefined,
                    color: txType === 'expense' ? 'var(--accent-foreground, #ffffff)' : undefined,
                  }}
                >
                  Expense
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTxType('income');
                    setCategory('Salary');
                  }}
                  className={`px-3.5 py-1 text-xs font-semibold rounded-lg pressable transition-colors cursor-pointer ${
                    txType === 'income'
                      ? 'segmented-thumb-active text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={{
                    backgroundColor: txType === 'income' ? 'var(--accent-secondary)' : undefined,
                    color: txType === 'income' ? '#ffffff' : undefined,
                  }}
                >
                  Income
                </button>
              </div>

              {/* Amount & Description */}
              <div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div
                    className={`flex items-center h-10 px-3 rounded-xl solid-input gap-2 ${
                      validationError ? 'border-rose-500 ring-1 ring-rose-500/50' : ''
                    }`}
                  >
                    <span className="text-zinc-400 font-mono text-sm font-bold shrink-0">
                      {settings.currency}
                    </span>
                    <input
                      ref={amountInputRef}
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="flex-1 min-w-0 bg-transparent text-sm font-mono font-bold tabular-nums text-white placeholder-zinc-400 focus:outline-none"
                    />
                  </div>

                  <input
                    type="text"
                    placeholder="Note"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl solid-input text-xs text-white placeholder-zinc-400 focus:outline-none"
                  />
                </div>
                <AnimatePresence>
                  {validationError && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={SIGNATURE_TRANSITIONS.micro}
                      className="mt-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <span>{validationError}</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Category, Date & Payment Method */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] text-zinc-400 font-mono mb-1">
                    Category
                  </label>
                  <CustomSelect
                    options={txType === 'expense' ? expenseCategories : incomeCategories}
                    value={category}
                    onChange={(cat) => {
                      setCategory(cat);
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-zinc-400 font-mono mb-1">
                    Date
                  </label>
                  <CustomDatePicker value={date} onChange={setDate} />
                </div>

                <div>
                  <label className="block text-[10px] text-zinc-400 font-mono mb-1">
                    Method
                  </label>
                  <CustomSelect
                    options={paymentMethods}
                    value={paymentMethod}
                    onChange={(v) => setPaymentMethod(v as PaymentMethod)}
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 hairline-t mt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white pressable"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl font-semibold text-xs pressable shadow-md flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                >
                  {editingTransaction ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Save Changes</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Save</span>
                    </>
                  )}
                </button>
              </div>
            </form>
    </>
  );
};
