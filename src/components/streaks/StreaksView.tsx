import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Flame,
  Shield,
  ShieldCheck,
  Trophy,
  Award,
  Zap,
  Crown,
  Gem,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTodayString } from '../../hooks/useTodayString';
import { StreakHeatmap } from '../habits/StreakHeatmap';
import { feedback } from '../../utils/feedback';
import { NumberTicker } from '../ui/smooth/NumberTicker';
import { GlassButton } from '../glassyui/GlassButton';
import { detectGlassyHardwareTier } from '../glassyui/GlassSurface';
import { SPRING_PILL, SIGNATURE_TRANSITIONS } from '../../utils/motion';

interface StreaksViewProps {
  onClose?: () => void;
}

export const StreaksView: React.FC<StreaksViewProps> = ({ onClose }) => {
  const { habits, habitLogs, setActiveTab, getHabitStreak, freezeShields, frozenDates, activateFreezeShield } = useApp();
  const todayStr = useTodayString();
  const isTodayProtected = frozenDates.includes(todayStr);

  const [activeSection, setActiveSection] = useState<'pure' | 'lab'>('pure');
  const [shieldNotice, setShieldNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPerfTier = useMemo(() => detectGlassyHardwareTier() === 'performance', []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const habitStreaks = habits.map((h) => ({
    ...h,
    streak: getHabitStreak(h.id),
  }));

  const maxStreak = habitStreaks.reduce((max, h) => Math.max(max, h.streak), 0);
  const totalCheckIns = habitLogs.filter((l) => l.completed).length;

  const getRank = (streak: number) => {
    if (streak >= 60)
      return { tier: 'Diamond', color: '#38bdf8', Icon: Gem, nextThreshold: 100 };
    if (streak >= 21)
      return { tier: 'Gold', color: '#e5a42f', Icon: Trophy, nextThreshold: 60 };
    if (streak >= 7)
      return { tier: 'Silver', color: '#94a3b8', Icon: Award, nextThreshold: 21 };
    return { tier: 'Bronze', color: 'var(--accent-primary)', Icon: Flame, nextThreshold: 7 };
  };

  const currentRank = getRank(maxStreak);
  const RankIcon = currentRank.Icon;
  const rankProgress = Math.min(100, Math.round((maxStreak / currentRank.nextThreshold) * 100));

  const handleUseShield = async () => {
    const result = await activateFreezeShield(todayStr);
    if (!result.ok) {
      if (result.reason === 'already-protected') {
        setShieldNotice('Today is already protected.');
      } else {
        setShieldNotice('No Freeze Shields left.');
      }
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = setTimeout(() => setShieldNotice(null), 3000);
      return;
    }
    feedback.playSuccessChime();
    setShieldNotice('Freeze Shield active. Today is protected.');
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setShieldNotice(null), 3000);
  };

  const milestones = [
    { title: '7-Day Streak', days: 7, desc: 'One full week consistent', icon: Award, unlocked: maxStreak >= 7 },
    { title: '21-Day Streak', days: 21, desc: 'Three straight weeks', icon: Trophy, unlocked: maxStreak >= 21 },
    { title: '50-Day Streak', days: 50, desc: '50 days running', icon: Zap, unlocked: maxStreak >= 50 },
    { title: '100-Day Streak', days: 100, desc: '100 consecutive days', icon: Crown, unlocked: maxStreak >= 100 },
  ];

  const handleBack = () => {
    onClose?.();
    setActiveTab('today');
  };

  return (
    <div className="flex flex-col gap-5 max-w-5xl mx-auto w-full pb-28 sm:pb-20 md:pb-12 select-none relative z-10 min-h-[calc(100vh-100px)]">
      {/* Top Bar: Back Action & Section Tabs */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <GlassButton
          size="sm"
          variant="standard"
          onClick={handleBack}
          className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-full text-[11px] sm:text-xs whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Back</span>
        </GlassButton>

        {/* Horizontal Section Switcher */}
        <div data-no-swipe="true" className="segmented-track flex items-center gap-0.5 sm:gap-1 p-1 no-tab-swipe shrink-0">
          <button
            type="button"
            data-no-swipe="true"
            onClick={() => {
              feedback.playClick();
              setActiveSection('pure');
            }}
            className={`relative px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold rounded-lg glassy-pressable flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'pure' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {activeSection === 'pure' && (
              <motion.div
                layoutId={isPerfTier ? undefined : 'streaksTabPill'}
                transition={SPRING_PILL}
                className="absolute inset-0 rounded-lg segmented-thumb-active"
              />
            )}
            <Flame className="w-3.5 h-3.5 fill-current relative z-10 text-amber-400 shrink-0" />
            <span className="relative z-10">Streak</span>
          </button>

          <button
            type="button"
            onClick={() => {
              feedback.playClick();
              setActiveSection('lab');
            }}
            className={`relative px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold rounded-lg glassy-pressable flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'lab' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {activeSection === 'lab' && (
              <motion.div
                layoutId={isPerfTier ? undefined : 'streaksTabPill'}
                transition={SPRING_PILL}
                className="absolute inset-0 rounded-lg segmented-thumb-active"
              />
            )}
            <Zap className="w-3.5 h-3.5 relative z-10 text-sky-400 shrink-0" />
            <span className="relative z-10">Heatmap</span>
          </button>
        </div>
      </div>

      {/* Main Sections */}
      <div className="relative overflow-hidden w-full flex-1">
        {activeSection === 'pure' ? (
          <motion.div
            key="pure-section"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="solid-card p-6 sm:p-10 min-h-[440px] flex flex-col items-center justify-between text-center relative overflow-hidden border"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-card)',
            }}
          >
            {/* Top Tier Pill */}
            <div className="w-full flex items-center justify-center gap-2 flex-wrap">
              <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full border border-white/12 bg-white/[0.04] whitespace-nowrap">
                <RankIcon className="w-3.5 h-3.5 shrink-0" style={{ color: currentRank.color }} />
                <span className="text-[11px] font-mono font-semibold text-zinc-200">
                  {currentRank.tier} Tier
                </span>
              </div>
              <span className="inline-flex items-center justify-center px-3 py-1 rounded-full border border-white/8 bg-black/25 text-[11px] font-mono text-zinc-400 whitespace-nowrap tabular-nums">
                {currentRank.tier === 'Diamond' ? 'Top rank' : `Next: ${currentRank.nextThreshold}d`}
              </span>
            </div>

            {/* Clean Flat Editorial Streak Numeral */}
            <div className="flex flex-col items-center my-auto py-8 w-full max-w-sm">
              <span className="font-display text-8xl sm:text-9xl font-black tracking-tight select-none text-white tabular-nums leading-none">
                <NumberTicker value={maxStreak} />
              </span>

              <span className="font-display text-sm sm:text-base font-bold tracking-[0.18em] text-zinc-300 uppercase mt-3">
                Day Streak
              </span>

              <div className="w-full mt-6 flex flex-col gap-2">
                <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <motion.div
                    initial={false}
                    animate={{ scaleX: rankProgress / 100 }}
                    transition={{ duration: 0.36, ease: [0.32, 0.72, 0, 1] }}
                    className="h-full w-full rounded-full origin-left"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 tabular-nums">
                  <span>{maxStreak} / {currentRank.nextThreshold} days</span>
                  <span>{rankProgress}%</span>
                </div>
              </div>

              <div className="grid grid-cols-3 w-full mt-6 rounded-2xl border border-white/8 bg-black/25 divide-x divide-white/8">
                <div className="py-3 px-2 flex flex-col items-center">
                  <span className="font-mono text-sm font-bold text-white tabular-nums">{totalCheckIns}</span>
                  <span className="text-[10px] font-mono text-zinc-500 mt-0.5 uppercase">Logs</span>
                </div>
                <div className="py-3 px-2 flex flex-col items-center">
                  <span className="font-mono text-sm font-bold text-white tabular-nums">{habits.length}</span>
                  <span className="text-[10px] font-mono text-zinc-500 mt-0.5 uppercase">Habits</span>
                </div>
                <div className="py-3 px-2 flex flex-col items-center">
                  <span className="font-mono text-sm font-bold text-sky-400 tabular-nums">{freezeShields}</span>
                  <span className="text-[10px] font-mono text-zinc-500 mt-0.5 uppercase">Shields</span>
                </div>
              </div>
            </div>

            {/* Clean Bottom Actions */}
            <div className="w-full flex items-center justify-center sm:justify-between gap-2.5 pt-4 hairline-t flex-wrap">
              <button
                type="button"
                disabled={freezeShields <= 0 || isTodayProtected}
                onClick={handleUseShield}
                className="h-9 px-3.5 rounded-full text-xs font-semibold border inline-flex items-center justify-center gap-1.5 pressable cursor-pointer disabled:opacity-60 disabled:cursor-default whitespace-nowrap"
                style={{
                  backgroundColor: isTodayProtected ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                  borderColor: isTodayProtected ? 'rgba(16, 185, 129, 0.35)' : 'rgba(255, 255, 255, 0.12)',
                  color: isTodayProtected ? '#34d399' : '#e4e4e7',
                }}
              >
                {isTodayProtected ? <ShieldCheck className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5 text-sky-400" />}
                <span>{isTodayProtected ? 'Protected Today' : freezeShields > 0 ? 'Use Shield' : 'No Shields'}</span>
              </button>

              <GlassButton
                size="sm"
                variant="prominent"
                onClick={() => {
                  feedback.playClick();
                  setActiveSection('lab');
                }}
                className="h-9 px-4 rounded-full text-xs whitespace-nowrap shrink-0"
              >
                <span>View Heatmap</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </GlassButton>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="lab-section"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex flex-col gap-5 w-full"
          >
            {/* Notice Banner */}
            <AnimatePresence initial={false}>
              {shieldNotice && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={SIGNATURE_TRANSITIONS.micro}
                  className="p-3.5 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium flex items-center gap-2"
                >
                  <Shield className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>{shieldNotice}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Bento Grid: Rank Progress (7 cols) + Freeze Shield (5 cols) */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Tier Progression Card */}
              <div
                className="md:col-span-7 solid-card p-5 sm:p-6 flex flex-col justify-between"
                style={{ backgroundColor: 'var(--bg-card)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-amber-500" />
                    <span className="font-display text-sm font-bold text-white">
                      Rank Progress
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-amber-400 tabular-nums">
                    {maxStreak} / {currentRank.nextThreshold} days
                  </span>
                </div>

                <div className="my-5 flex items-baseline justify-between flex-wrap gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-5xl sm:text-6xl font-black text-white tracking-tight tabular-nums">
                      {maxStreak}
                    </span>
                    <span className="text-sm font-mono text-zinc-400">days</span>
                  </div>
                  <div className="px-3 py-1 rounded-full bg-white/[0.04] border border-white/8 text-xs font-mono text-zinc-300 tabular-nums">
                    {totalCheckIns} check-ins
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-zinc-400 mb-1.5 font-mono">
                    <span>{currentRank.tier === 'Diamond' ? 'Top tier' : 'Next tier'}</span>
                    <span className="font-bold text-white tabular-nums">{rankProgress}%</span>
                  </div>
                  <div className="w-full bg-black/40 rounded-full h-2 overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ scaleX: rankProgress / 100 }}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full w-full rounded-full origin-left"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    />
                  </div>
                </div>
              </div>

              {/* Freeze Shield Card */}
              <div
                className="md:col-span-5 solid-card p-5 sm:p-6 flex flex-col justify-between"
                style={{ backgroundColor: 'var(--bg-card)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-sky-400" />
                    <span className="font-display text-sm font-bold text-white">
                      Freeze Shield
                    </span>
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/25 tabular-nums">
                    {freezeShields} left
                  </span>
                </div>

                <div className="my-4">
                  <p className="text-xs text-zinc-400 leading-relaxed font-body">
                    Protect today if you miss a habit.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={freezeShields <= 0 || isTodayProtected}
                  onClick={handleUseShield}
                  className="w-full py-2.5 rounded-xl font-bold text-xs pressable transition-colors flex items-center justify-center gap-2 disabled:opacity-60 border cursor-pointer disabled:cursor-default"
                  style={{
                    backgroundColor: isTodayProtected ? 'rgba(16, 185, 129, 0.14)' : 'rgba(56, 189, 248, 0.15)',
                    borderColor: isTodayProtected ? 'rgba(16, 185, 129, 0.35)' : 'rgba(56, 189, 248, 0.35)',
                    color: isTodayProtected ? '#34d399' : '#38bdf8',
                  }}
                >
                  {isTodayProtected ? <ShieldCheck className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                  <span>
                    {isTodayProtected
                      ? 'Protected Today'
                      : freezeShields > 0
                      ? 'Use Shield Today'
                      : 'No Shields Left'}
                  </span>
                </button>
              </div>
            </div>

            {/* 14-Week Heatmap Grid */}
            <StreakHeatmap
              habitLogs={habitLogs}
              habitTitle="14-Week Consistency"
              accentColor="var(--accent-primary)"
            />

            {/* Milestones Grid */}
            <div className="solid-card p-5 sm:p-6 flex flex-col gap-4" style={{ backgroundColor: 'var(--bg-card)' }}>
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-sm text-white">
                  Milestones
                </span>
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  {milestones.filter((m) => m.unlocked).length} / {milestones.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {milestones.map((m) => {
                  const Icon = m.icon;
                  return (
                    <div
                      key={m.days}
                      className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-colors ${
                        m.unlocked
                          ? 'bg-white/[0.04] border-white/14'
                          : 'bg-black/25 border-white/8'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm border"
                          style={{
                            backgroundColor: m.unlocked
                              ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
                              : 'rgba(255, 255, 255, 0.04)',
                            color: m.unlocked ? 'var(--accent-primary)' : 'rgb(161, 161, 170)',
                            borderColor: m.unlocked
                              ? 'color-mix(in srgb, var(--accent-primary) 32%, transparent)'
                              : 'rgba(255, 255, 255, 0.1)',
                          }}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        {m.unlocked && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-label="Unlocked" />
                        )}
                      </div>

                      <div>
                        <span className={`font-display font-bold text-xs block ${m.unlocked ? 'text-white' : 'text-zinc-300'}`}>
                          {m.title}
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-tight font-body">
                          {m.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
};
