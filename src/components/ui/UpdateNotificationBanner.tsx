import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Download, X, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  checkForAppUpdates,
  getPlatformLabel,
  useAppUpdater,
  formatDownloadSize,
} from '../../utils/updater';
import { feedback } from '../../utils/feedback';
import { AppLogoMark } from './BrandLogo';
import { SPRING_PILL } from '../../utils/motion';

export const UpdateNotificationBanner: React.FC = () => {
  const { activeReminderAlert } = useApp();
  const {
    status: updaterStatus,
    progress: updateProgress,
    bytesDownloaded: updateBytesDownloaded,
    totalBytes: updateTotalBytes,
    error: updaterError,
    updateResult,
    startDownloadAndInstall,
    relaunchInstaller,
  } = useAppUpdater();

  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    let isMounted = true;

    // Small delay after startup so it doesn't collide with splash screen
    const timer = setTimeout(async () => {
      const res = await checkForAppUpdates();
      if (!isMounted) return;

      if (res.hasUpdate && res.release?.downloadUrl) {
        let previouslyDismissed = false;
        try {
          if (typeof sessionStorage !== 'undefined') {
            const dismissKey = `taskify_dismissed_update_${res.latestVersion}`;
            previouslyDismissed = sessionStorage.getItem(dismissKey) === 'true';
          }
        } catch {
          // Ignore storage restrictions
        }

        if (previouslyDismissed) {
          setIsDismissed(true);
        }
      }
    }, 2800);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  const handleDismiss = () => {
    feedback.playClick();
    if (updateResult?.latestVersion) {
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(`taskify_dismissed_update_${updateResult.latestVersion}`, 'true');
        }
      } catch {
        // Ignore storage restrictions
      }
    }
    setIsDismissed(true);
  };

  const handleDownload = async () => {
    feedback.playClick();
    await startDownloadAndInstall();
  };

  if (typeof document === 'undefined') return null;

  const showBanner = !!(
    updateResult &&
    updateResult.hasUpdate &&
    !isDismissed &&
    updateResult.release?.downloadUrl &&
    !activeReminderAlert
  );

  const release = updateResult?.release;
  const platformLabel = release ? getPlatformLabel(release.platform) : '';

  return createPortal(
    <AnimatePresence>
      {showBanner && release && (
        <div
          className="fixed left-0 right-0 z-50 flex justify-center px-3.5 sm:px-4 pointer-events-none select-none"
          style={{
            top: 'calc(max(var(--sat, 0px), 14px) + 8px)',
          }}
        >
          <motion.div
            drag="y"
            dragConstraints={{ top: -120, bottom: 0 }}
            dragElastic={0.2}
            onDragEnd={(_, info) => {
              if (info.offset.y < -40) {
                handleDismiss();
              }
            }}
            initial={{ y: -90, opacity: 0, scale: 0.94 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -90, opacity: 0, scale: 0.94 }}
            transition={SPRING_PILL}
            className="pointer-events-auto w-full max-w-md rounded-[22px] p-3.5 sm:p-4 shadow-2xl border flex flex-col gap-2.5 relative overflow-hidden glass-expo"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-card) 96%, black 4%)',
              borderColor: 'color-mix(in srgb, var(--accent-primary) 32%, rgba(255, 255, 255, 0.14))',
            }}
          >
            {/* Top Row: App Logo + Tag + Close */}
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <div className="flex items-center gap-2">
                <AppLogoMark size={14} />
                <span className="font-semibold text-zinc-200">Taskify</span>
                <span className="text-[10px] text-zinc-500">•</span>
                <span
                  className="font-mono text-[10px] px-1.5 py-0.5 rounded-md font-semibold flex items-center gap-1"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 20%, transparent)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  <span>v{updateResult.latestVersion} Available</span>
                </span>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                className="w-7 h-7 -mr-1 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 pressable transition-colors cursor-pointer"
                title="Dismiss"
                aria-label="Dismiss update notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Middle Row: State dependent content */}
            {updaterStatus === 'downloading' || updaterStatus === 'verifying' || updaterStatus === 'restarting' ? (
              <div className="flex flex-col gap-2 pt-0.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
                    <span>
                      {updaterStatus === 'verifying'
                        ? 'Verifying package integrity...'
                        : updaterStatus === 'restarting'
                        ? 'Installing & restarting app...'
                        : 'Downloading update in background...'}
                    </span>
                  </span>
                  <span className="font-mono text-xs font-bold text-[var(--accent-primary)]">
                    {updaterStatus === 'verifying' || updaterStatus === 'restarting'
                      ? '100%'
                      : updateProgress > 0
                      ? `${updateProgress}%`
                      : 'Connecting...'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden relative">
                  <div
                    className="h-full w-full rounded-full origin-left transition-transform duration-200 ease-out"
                    style={{
                      transform: `scaleX(${(updaterStatus === 'downloading' ? Math.max(5, updateProgress) : 100) / 100})`,
                      backgroundColor: 'var(--accent-primary)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                  <span>
                    {updateBytesDownloaded > 0 ? formatDownloadSize(updateBytesDownloaded) : '0 MB'} /{' '}
                    {updateTotalBytes > 0 ? formatDownloadSize(updateTotalBytes) : 'Calculating...'}
                  </span>
                  <span>
                    {updaterStatus === 'restarting' ? 'Reopening automatically' : 'One-click install'}
                  </span>
                </div>
              </div>
            ) : updaterStatus === 'installing' || updaterStatus === 'completed' ? (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-semibold text-white">
                      {updaterStatus === 'installing' ? 'Applying Update...' : 'Ready to Install'}
                    </span>
                    <span className="text-[10px] text-zinc-400 font-mono truncate">
                      {updaterError || `v${updateResult.latestVersion} verified package`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={relaunchInstaller}
                  className="flex items-center gap-1.5 py-1.5 px-3.5 rounded-xl font-bold text-xs pressable shadow-md shrink-0 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install Now</span>
                </button>
              </div>
            ) : (
              <>
                <div>
                  <h4 className="text-sm font-display font-bold text-white tracking-tight">
                    {updaterStatus === 'error' ? 'Update Paused' : 'Update Available'}
                  </h4>
                  <p className="text-xs text-zinc-300 mt-0.5 line-clamp-1">
                    {updaterStatus === 'error' && updaterError
                      ? updaterError
                      : `Version ${updateResult.latestVersion} for ${platformLabel}.`}
                  </p>
                </div>

                {/* Bottom Row: Direct Update Action Button */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="flex-1 flex items-center justify-center gap-2 py-2 px-3.5 rounded-xl font-bold text-xs pressable transition-colors cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{updaterStatus === 'error' ? 'Retry' : 'Update Now'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="py-2 px-3 rounded-xl bg-white/6 hover:bg-white/10 text-xs font-semibold text-zinc-300 pressable transition-colors cursor-pointer"
                  >
                    Later
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
