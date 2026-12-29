import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AppProvider, useAppData, useAppNavigation, useAppSettings } from './context/AppContext';
import { ThemeProvider } from './context/ThemeContext';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { MobileTabBar } from './components/layout/MobileTabBar';
import { LiquidTabViewport } from './components/layout/LiquidTabViewport';
import { ReminderBanner } from './components/ui/ReminderBanner';
import { UpdateNotificationBanner } from './components/ui/UpdateNotificationBanner';
import { UndoToastBanner } from './components/ui/UndoToastBanner';
import { SplashScreen } from './components/ui/SplashScreen';
import { SIGNATURE_TRANSITIONS } from './utils/motion';

import { QuickCaptureModal } from './components/modals/QuickCaptureModal';
import { UniversalSearchModal } from './components/modals/UniversalSearchModal';
import { TaskModal } from './components/modals/TaskModal';
import { HabitModal } from './components/modals/HabitModal';
import { FinanceModal } from './components/modals/FinanceModal';
import { ConfirmDeleteModal } from './components/modals/ConfirmDeleteModal';
import { WelcomeNameModal } from './components/onboarding/WelcomeNameModal';
import { syncAppFavicon } from './utils/favicon';
import { useTheme } from './context/ThemeContext';
import { initGlassyThemeAttributes } from './components/glassyui/GlassSurface';

// Lazy-loaded secondary screens & overlays for fast cold boot
const ExecutiveDashboardView = React.lazy(() =>
  import('./components/analytics/ExecutiveDashboardView').then((m) => ({ default: m.ExecutiveDashboardView }))
);
const StreaksView = React.lazy(() =>
  import('./components/streaks/StreaksView').then((m) => ({ default: m.StreaksView }))
);
const SettingsView = React.lazy(() =>
  import('./components/settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const SlideOverInspector = React.lazy(() =>
  import('./components/layout/SlideOverInspector').then((m) => ({ default: m.SlideOverInspector }))
);
const PomodoroFullscreenModal = React.lazy(() =>
  import('./components/focus/PomodoroFullscreenModal').then((m) => ({ default: m.PomodoroFullscreenModal }))
);
const FocusShieldSheet = React.lazy(() =>
  import('./components/focus/FocusShieldSheet').then((m) => ({ default: m.FocusShieldSheet }))
);
const InteractiveTour = React.lazy(() =>
  import('./components/onboarding/InteractiveTour').then((m) => ({ default: m.InteractiveTour }))
);

// Standalone Favicon Manager: isolates theme & settings changes so MainLayout doesn't re-render on theme switch
const FaviconManager: React.FC = () => {
  const { theme, themes } = useTheme();
  const { settings } = useAppSettings();
  const currentThemeObj = useMemo(() => themes.find((t) => t.id === theme), [themes, theme]);
  const currentCanvas = currentThemeObj ? currentThemeObj.colors[0] : '#160f0d';
  const currentAccent = currentThemeObj ? currentThemeObj.colors[1] : '#f26a36';

  useEffect(() => {
    syncAppFavicon(settings.appAesthetic || 'text-caps', currentAccent, currentCanvas);
  }, [settings.appAesthetic, currentAccent, currentCanvas]);

  return null;
};

interface NavbarWithStreakProps {
  onOpenStreaks: () => void;
  onOpenInspector: () => void;
  hideBrand: boolean;
  hideChrome?: boolean;
}

// Isolated data subscriber so task/finance writes never re-render the MainLayout tree
const NavbarWithStreak: React.FC<NavbarWithStreakProps> = React.memo(({
  onOpenStreaks,
  onOpenInspector,
  hideBrand,
  hideChrome = false,
}) => {
  const { habits, getHabitStreak } = useAppData();

  // Maximum active streak for live navbar flame counter
  const streakCount = useMemo(() => {
    if (!habits.length) return 0;
    return habits.reduce((max, h) => Math.max(max, getHabitStreak(h.id)), 0);
  }, [habits, getHabitStreak]);

  return (
    <Navbar
      streakCount={streakCount}
      onOpenStreaks={onOpenStreaks}
      onOpenInspector={onOpenInspector}
      hideBrand={hideBrand}
      hideChrome={hideChrome}
    />
  );
});
NavbarWithStreak.displayName = 'NavbarWithStreak';

const MainLayout: React.FC = () => {
  const {
    isDbReady,
    activeTab,
    setActiveTab,
    isDeleteConfirmOpen,
    deleteConfirmOptions,
    closeDeleteConfirm,
    isTaskModalOpen,
    openTaskModal,
    closeTaskModal,
    isHabitModalOpen,
    openHabitModal,
    closeHabitModal,
    isFinanceModalOpen,
    openFinanceModal,
    closeFinanceModal,
    isQuickCaptureOpen,
    setIsQuickCaptureOpen,
    isSearchModalOpen,
    openSearchModal,
    closeSearchModal,
    isStreaksOpen,
    openStreaks,
    closeStreaks,
    isPomodoroOpen,
    closePomodoro,
    isFocusShieldOpen,
    closeFocusShield,
    isInspectorOpen,
    openInspector,
    closeInspector,
    isExecutiveDashboardOpen,
    closeExecutiveDashboard,
    isTourOpen,
    openTour,
    closeTour,
  } = useAppNavigation();
  const { settings, updateSettings } = useAppSettings();

  // Brand Choreographed Splash Screen visibility state
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashFinished = useCallback(() => setShowSplash(false), []);
  const [isNameModalOpen, setIsNameModalOpen] = useState(false);
  const [hasLoadedInspector, setHasLoadedInspector] = useState(false);
  const [hasLoadedTour, setHasLoadedTour] = useState(false);

  useEffect(() => {
    if (isInspectorOpen) setHasLoadedInspector(true);
  }, [isInspectorOpen]);

  useEffect(() => {
    if (showSplash && (isInspectorOpen || isPomodoroOpen || isStreaksOpen || isExecutiveDashboardOpen)) {
      setShowSplash(false);
    }
  }, [showSplash, isInspectorOpen, isPomodoroOpen, isStreaksOpen, isExecutiveDashboardOpen]);

  useEffect(() => {
    if (isTourOpen) setHasLoadedTour(true);
  }, [isTourOpen]);

  // Auto-prefetch SlideOverInspector after initial boot settles so opening Settings has zero chunk lag
  useEffect(() => {
    const timer = setTimeout(() => {
      import('./components/layout/SlideOverInspector').catch(() => {});
    }, 1400);
    return () => clearTimeout(timer);
  }, []);

  // Auto-launch interactive tour for first-time users after splash screen
  useEffect(() => {
    if (!showSplash && settings.hasSeenTour === false) {
      const timer = setTimeout(() => {
        openTour();
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [showSplash, settings.hasSeenTour, openTour]);

  // Native mobile status bar setup
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
      StatusBar.setBackgroundColor({ color: '#00000000' }).catch(() => {});
    }
  }, []);

  // Native notification action listener (Deep linking directly into Tasks, Habits, or Today)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let isMounted = true;
    let handle: any = null;
    const registerListener = async () => {
      try {
        const h = await LocalNotifications.addListener(
          'localNotificationActionPerformed',
          (action) => {
            const extra = action.notification.extra;
            if (extra?.type === 'task') {
              closeStreaks();
              closeInspector();
              closeExecutiveDashboard();
              setActiveTab('tasks');
            } else if (extra?.type === 'habit') {
              closeStreaks();
              closeInspector();
              closeExecutiveDashboard();
              setActiveTab('habits');
            } else if (extra?.type === 'daypart') {
              closeStreaks();
              closeInspector();
              closeExecutiveDashboard();
              setActiveTab('today');
            }
          }
        );
        if (!isMounted) {
          h.remove();
        } else {
          handle = h;
        }
      } catch (err) {
        console.warn('[Notification] Error registering action listener:', err);
      }
    };

    registerListener();

    return () => {
      isMounted = false;
      if (handle?.remove) {
        handle.remove();
      }
    };
  }, [setActiveTab, closeStreaks, closeInspector, closeExecutiveDashboard]);

  // Initialize adaptive GlassyUI hardware tier (performance vs rich) on boot
  useEffect(() => {
    initGlassyThemeAttributes();
  }, []);

  // Global Keyboard Shortcuts (Cmd+K / Ctrl+K Search, Cmd+Shift+K / N / + Quick Capture, /, 1-7, Esc)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (e.shiftKey) {
          closeSearchModal();
          setIsQuickCaptureOpen(!isQuickCaptureOpen);
        } else {
          setIsQuickCaptureOpen(false);
          if (isSearchModalOpen) {
            closeSearchModal();
          } else {
            openSearchModal();
          }
        }
        return;
      }

      const activeEl = document.activeElement;
      const isInput =
        activeEl?.tagName === 'INPUT' ||
        activeEl?.tagName === 'TEXTAREA' ||
        activeEl?.tagName === 'SELECT' ||
        (activeEl as HTMLElement)?.isContentEditable;

      if (e.key === 'Escape') {
        if (isFocusShieldOpen) {
          e.preventDefault();
          closeFocusShield();
          return;
        }
        if (isQuickCaptureOpen) {
          e.preventDefault();
          setIsQuickCaptureOpen(false);
          return;
        }
        if (isPomodoroOpen) closePomodoro();
        if (isStreaksOpen) closeStreaks();
        if (isInspectorOpen) closeInspector();
        if (isExecutiveDashboardOpen) closeExecutiveDashboard();
        return;
      }

      if (isInput || e.metaKey || e.ctrlKey || e.altKey) return;

      const anyDialogBlocking =
        isPomodoroOpen ||
        isTaskModalOpen ||
        isHabitModalOpen ||
        isFinanceModalOpen ||
        isQuickCaptureOpen ||
        isSearchModalOpen ||
        isDeleteConfirmOpen ||
        isTourOpen;

      if (anyDialogBlocking) return;

      if (e.key === '1') {
        closeStreaks();
        setActiveTab('today');
      } else if (e.key === '2') {
        closeStreaks();
        setActiveTab('tasks');
      } else if (e.key === '3') {
        closeStreaks();
        setActiveTab('habits');
      } else if (e.key === '4') {
        openStreaks();
      } else if (e.key === '5') {
        closeStreaks();
        setActiveTab('finance');
      } else if (e.key === '6') {
        closeStreaks();
        setActiveTab('scratchpad');
      } else if (e.key === '7') {
        closeStreaks();
        if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
          openInspector();
        } else {
          setActiveTab('settings');
        }
      } else if (e.key === '/') {
        e.preventDefault();
        openSearchModal();
      } else if (e.key === '+' || e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setIsQuickCaptureOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    setActiveTab,
    openSearchModal,
    closeSearchModal,
    isSearchModalOpen,
    isQuickCaptureOpen,
    setIsQuickCaptureOpen,
    openStreaks,
    closeStreaks,
    isStreaksOpen,
    isPomodoroOpen,
    closePomodoro,
    openInspector,
    closeInspector,
    isInspectorOpen,
    isExecutiveDashboardOpen,
    closeExecutiveDashboard,
    isTaskModalOpen,
    isHabitModalOpen,
    isFinanceModalOpen,
    isDeleteConfirmOpen,
    isTourOpen,
  ]);

  return (
    <div
      className="flex flex-col h-screen w-screen overflow-hidden text-[var(--text-primary)] relative select-none"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Floating In-App Reminder Alert & Update Notification Banners */}
      <ReminderBanner />
      <UpdateNotificationBanner />

      {/* Top Navbar with Live Flame Streak Trigger & Inspector */}
      <NavbarWithStreak
        onOpenStreaks={openStreaks}
        onOpenInspector={openInspector}
        hideBrand={showSplash}
        hideChrome={isStreaksOpen || isExecutiveDashboardOpen || isInspectorOpen || isPomodoroOpen}
      />

      <div className="flex flex-1 overflow-hidden relative z-10">
        <Sidebar />

        {/* Liquid Horizontal Sliding Viewport: Strictly MAIN_SLIDE_TABS ('today', 'tasks', 'habits', 'finance') */}
        <main
          className="flex-1 overflow-hidden relative z-10 w-full h-full"
          style={{ touchAction: 'pan-y' }}
        >
          {activeTab === 'settings' ? (
            <div className="w-full h-full overflow-y-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 no-scrollbar" style={{ touchAction: 'pan-y' }}>
              <Suspense fallback={null}>
                <SettingsView />
              </Suspense>
            </div>
          ) : (
            <LiquidTabViewport openSearchModal={openSearchModal} />
          )}
        </main>
      </div>

      {/* Dedicated Streaks Presentation: Opened ONLY by clicking the flame icon */}
      <AnimatePresence>
        {(isStreaksOpen || activeTab === 'streaks') && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SIGNATURE_TRANSITIONS.sheet}
            className="fixed inset-0 z-[70] overflow-y-auto px-4 sm:px-6 lg:px-8 pb-5 sm:pb-6"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              paddingTop: 'calc(max(var(--sat, 0px), 0.75rem) + 0.5rem)',
              contain: 'layout paint style',
              willChange: 'transform',
            }}
          >
            <Suspense fallback={null}>
              <StreaksView onClose={closeStreaks} />
            </Suspense>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dedicated Full-Screen Analytics Dashboard */}
      <AnimatePresence>
        {isExecutiveDashboardOpen && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SIGNATURE_TRANSITIONS.sheet}
            className="fixed inset-0 z-[70] overflow-y-auto px-3.5 sm:px-6 lg:px-8 pb-20 sm:pb-12 no-scrollbar"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              paddingTop: 'calc(max(var(--sat, 0px), 0.75rem) + 0.5rem)',
              contain: 'layout paint style',
              willChange: 'transform',
            }}
          >
            <Suspense fallback={null}>
              <ExecutiveDashboardView onClose={closeExecutiveDashboard} />
            </Suspense>
          </motion.div>
        )}
      </AnimatePresence>

      <MobileTabBar />
      <UndoToastBanner />
      <QuickCaptureModal />
      <UniversalSearchModal
        isOpen={isSearchModalOpen}
        onClose={closeSearchModal}
        onOpenTaskModal={openTaskModal}
        onOpenHabitModal={openHabitModal}
        onOpenFinanceModal={openFinanceModal}
        onOpenInspector={openInspector}
      />
      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={closeTaskModal}
      />
      <HabitModal
        isOpen={isHabitModalOpen}
        onClose={closeHabitModal}
      />
      <FinanceModal
        isOpen={isFinanceModalOpen}
        onClose={closeFinanceModal}
      />
      <ConfirmDeleteModal
        isOpen={isDeleteConfirmOpen}
        options={deleteConfirmOptions}
        onClose={closeDeleteConfirm}
      />
      {hasLoadedInspector && (
        <Suspense fallback={null}>
          <SlideOverInspector
            isOpen={isInspectorOpen}
            onClose={closeInspector}
          />
        </Suspense>
      )}
      {hasLoadedTour && (
        <Suspense fallback={null}>
          <InteractiveTour
            isOpen={isTourOpen}
            onClose={() => {
              closeTour();
              if (settings.hasSeenTour === false) {
                setIsNameModalOpen(true);
              }
            }}
            onComplete={() => {
              closeTour();
              setIsNameModalOpen(true);
            }}
          />
        </Suspense>
      )}
      <WelcomeNameModal
        isOpen={isNameModalOpen}
        initialName={settings.userName}
        onSave={(name) => {
          setIsNameModalOpen(false);
          updateSettings({ userName: name, hasSeenTour: true });
        }}
        onSkip={() => {
          setIsNameModalOpen(false);
          updateSettings({ hasSeenTour: true });
        }}
      />

      {/* Fullscreen OLED Edge Pomodoro Timer Modal */}
      {isPomodoroOpen && (
        <Suspense fallback={null}>
          <PomodoroFullscreenModal
            isOpen={isPomodoroOpen}
            onClose={closePomodoro}
          />
        </Suspense>
      )}

      {/* Focus Shield App Blocker & Control Center Setup Sheet */}
      {isFocusShieldOpen && (
        <Suspense fallback={null}>
          <FocusShieldSheet
            isOpen={isFocusShieldOpen}
            onClose={closeFocusShield}
          />
        </Suspense>
      )}

      {/* Brand Splash Screen with fluid hardware-accelerated choreography */}
      <AnimatePresence>
        {showSplash && (
          <SplashScreen
            key="taskify-splash-screen"
            isReady={isDbReady}
            onFinished={handleSplashFinished}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AppProvider>
          <FaviconManager />
          <MainLayout />
        </AppProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

export default App;
