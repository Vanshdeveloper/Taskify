import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import { X, Download, Share2, Shield } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { GlassSheet } from '../glassyui/GlassSheet';
import { GlassButton } from '../glassyui/GlassButton';
import { feedback } from '../../utils/feedback';
import { useApp } from '../../context/AppContext';
import { computeWeeklyReviewSummary, renderWeeklyCardPngDataUrl } from '../../utils/weeklyReview';

interface WeeklyReviewSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WeeklyReviewSheet: React.FC<WeeklyReviewSheetProps> = ({ isOpen, onClose }) => {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <GlassSheet onClose={onClose} maxWidthClass="max-w-md" zIndexClass="z-[95]" className="px-5 pt-2 sm:p-6 gap-4">
          <WeeklyReviewContent onClose={onClose} />
        </GlassSheet>
      )}
    </AnimatePresence>,
    document.body
  );
};

const WeeklyReviewContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { tasks, habitLogs, transactions, settings, focusSessions, shieldBlockEvents } = useApp();
  const [notice, setNotice] = useState<string | null>(null);

  const summary = useMemo(
    () =>
      computeWeeklyReviewSummary({
        tasks,
        habitLogs,
        transactions,
        monthlyBudget: settings.monthlyBudget,
        focusSessions,
        shieldEvents: shieldBlockEvents,
      }),
    [tasks, habitLogs, transactions, settings.monthlyBudget, focusSessions, shieldBlockEvents]
  );

  const buildImage = () => {
    const cs = typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
    return renderWeeklyCardPngDataUrl({
      summary,
      userName: settings.userName,
      currency: settings.currency,
      bgCanvas: cs?.getPropertyValue('--bg-canvas').trim() || '#0c0c0f',
      bgCard: cs?.getPropertyValue('--bg-card').trim() || '#18181b',
      accent: cs?.getPropertyValue('--accent-primary').trim() || '#f26a36',
    });
  };

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3200);
  };

  const handleDownload = async () => {
    feedback.playClick();
    const dataUrl = buildImage();
    if (!dataUrl) {
      showNotice('Could not generate image.');
      return;
    }

    const fileName = `taskify-week-${summary.endDate}.png`;

    // Native Android/iOS: Chromium WebView ignores <a download>; write via Capacitor Filesystem
    if (Capacitor.isNativePlatform()) {
      const base64 = dataUrl.split(',')[1];
      try {
        await Filesystem.writeFile({
          path: `Taskify/${fileName}`,
          data: base64,
          directory: Directory.Documents,
          recursive: true,
        });
        feedback.playSuccessChime();
        showNotice(`Saved to Documents/Taskify/${fileName}`);
        return;
      } catch {
        // Scoped storage fallback: cache + system Share sheet ("Save to device")
        try {
          const cached = await Filesystem.writeFile({
            path: fileName,
            data: base64,
            directory: Directory.Cache,
            recursive: true,
          });
          await Share.share({
            title: 'Save Weekly Recap',
            text: fileName,
            url: cached.uri,
          });
          showNotice('Choose "Save" or "Files" in the sheet.');
          return;
        } catch {
          showNotice('Could not save image. Check storage access.');
          return;
        }
      }
    }

    // Desktop / Web: Blob URL download is reliable across Chrome, Safari, Edge, and Electron
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      feedback.playSuccessChime();
      showNotice('Image saved.');
    } catch {
      showNotice('Could not save image.');
    }
  };

  const handleShare = async () => {
    feedback.playClick();
    const dataUrl = buildImage();
    if (!dataUrl) return;

    if (Capacitor.isNativePlatform()) {
      try {
        const base64 = dataUrl.split(',')[1];
        const saved = await Filesystem.writeFile({
          path: `taskify-week-${summary.endDate}.png`,
          data: base64,
          directory: Directory.Cache,
        });
        await Share.share({
          title: 'My Week in Taskify',
          text: `${summary.tasksCompleted} tasks · ${summary.focusFormatted} focused`,
          url: saved.uri,
        });
        return;
      } catch {}
    }

    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `taskify-week-${summary.endDate}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'My Week in Taskify',
          files: [file],
        });
        return;
      }
    } catch {}

    handleDownload();
  };

  return (
    <>
      <div className="flex items-center justify-between pb-2.5 hairline-b">
        <div>
          <h3 className="font-display text-base font-bold text-white tracking-tight">Weekly Recap</h3>
          <p className="text-[11px] font-mono text-zinc-400">{summary.rangeLabel}</p>
        </div>
        <GlassButton size="icon" variant="subtle" onClick={onClose} className="w-8 h-8" aria-label="Close">
          <X className="w-4 h-4" />
        </GlassButton>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3.5 rounded-2xl glassy-ios-surface flex flex-col">
          <span className="text-[10px] font-mono uppercase text-zinc-400">Tasks Done</span>
          <span className="font-display text-2xl font-black text-white tabular-nums mt-1">{summary.tasksCompleted}</span>
          <span className="text-[10px] text-zinc-500 mt-0.5">{summary.carryOverTasks} open</span>
        </div>

        <div className="p-3.5 rounded-2xl glassy-ios-surface flex flex-col">
          <span className="text-[10px] font-mono uppercase text-zinc-400">Focus Time</span>
          <span className="font-display text-2xl font-black tabular-nums mt-1" style={{ color: 'var(--accent-primary)' }}>
            {summary.focusFormatted}
          </span>
          <span className="text-[10px] text-zinc-500 mt-0.5">{summary.completedFocusSessions} sessions</span>
        </div>

        <div className="p-3.5 rounded-2xl glassy-ios-surface flex flex-col">
          <span className="text-[10px] font-mono uppercase text-zinc-400">Habits</span>
          <span className="font-display text-2xl font-black text-emerald-400 tabular-nums mt-1">{summary.habitsCompleted}</span>
          <span className="text-[10px] text-zinc-500 mt-0.5">check-ins</span>
        </div>

        <div className="p-3.5 rounded-2xl glassy-ios-surface flex flex-col">
          <span className="text-[10px] font-mono uppercase text-zinc-400">Spent</span>
          <span className="font-display text-2xl font-black text-white tabular-nums mt-1 truncate">
            {settings.currency}{Math.round(summary.weeklySpent).toLocaleString()}
          </span>
          <span className="text-[10px] text-zinc-500 mt-0.5">{summary.budgetPaceLabel}</span>
        </div>
      </div>

      {summary.topDistractions.length > 0 && (
        <div className="p-3 rounded-2xl glassy-ios-surface flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs font-medium text-zinc-300 truncate">
              {summary.topDistractions.map((d) => `${d.label} (${d.count}x)`).join(' · ')}
            </span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500 shrink-0">Paused</span>
        </div>
      )}

      {notice && (
        <p className="text-xs text-emerald-300 text-center font-medium">{notice}</p>
      )}

      <div className="grid grid-cols-2 gap-2 pt-1 pb-2 sm:pb-0">
        <button
          type="button"
          onClick={handleDownload}
          className="h-10 rounded-xl solid-input text-xs font-semibold text-white flex items-center justify-center gap-1.5 pressable cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Save Image</span>
        </button>
        <button
          type="button"
          onClick={handleShare}
          className="h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 pressable cursor-pointer"
          style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share Card</span>
        </button>
      </div>
    </>
  );
};
