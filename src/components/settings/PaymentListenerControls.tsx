import React, { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { motion } from 'framer-motion';
import { BellRing, CheckCircle2, ExternalLink } from 'lucide-react';
import { useAppSettings } from '../../context/AppContext';
import { feedback } from '../../utils/feedback';
import { SIGNATURE_TRANSITIONS } from '../../utils/motion';
import {
  getPaymentListenerStatusSafe,
  openAppInfoSettingsSafe,
  openAppNotificationSettingsSafe,
  openNotificationAccessSettingsSafe,
  sendTestPaymentNotificationSafe,
  syncPaymentListenerConfigSafe,
  type PaymentListenerStatus,
} from '../../utils/widgetSync';

interface PaymentListenerControlsProps {
  variant: 'card' | 'row';
}

export const PaymentListenerControls: React.FC<PaymentListenerControlsProps> = ({ variant }) => {
  const { settings, updateSettings } = useAppSettings();
  const isAndroid = Capacitor.getPlatform() === 'android';

  const [status, setStatus] = useState<PaymentListenerStatus>({
    accessGranted: false,
    notificationsAllowed: true,
    serviceConnected: false,
    enabled: Boolean(settings.paymentListenerEnabled),
    autoLog: Boolean(settings.paymentListenerAutoLog),
  });
  const [testNotice, setTestNotice] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!isAndroid) return;
    const res = await getPaymentListenerStatusSafe();
    setStatus(res);
  }, [isAndroid]);

  useEffect(() => {
    if (!isAndroid) return;
    void refreshStatus();
    const handleFocus = () => {
      if (!document.hidden) void refreshStatus();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [isAndroid, refreshStatus]);

  if (!isAndroid) return null;

  const isEnabled = Boolean(settings.paymentListenerEnabled);
  const isAutoLog = Boolean(settings.paymentListenerAutoLog);
  const notificationsAllowed = status.notificationsAllowed !== false;

  const handleToggleEnabled = async () => {
    const next = !isEnabled;
    feedback.playClick();
    await updateSettings({ paymentListenerEnabled: next });
    await syncPaymentListenerConfigSafe(next, isAutoLog);
    await refreshStatus();
  };

  const handleModeChange = async (autoLog: boolean) => {
    if (autoLog === isAutoLog) return;
    feedback.playClick();
    await updateSettings({ paymentListenerAutoLog: autoLog });
    await syncPaymentListenerConfigSafe(isEnabled, autoLog);
    await refreshStatus();
  };

  const handleSendTest = async () => {
    feedback.playClick();
    const posted = await sendTestPaymentNotificationSafe();
    setTestNotice(
      posted
        ? 'Test alert sent to notification shade.'
        : 'Enable notifications for Taskify to show alerts.'
    );
    setTimeout(() => setTestNotice(null), 3500);
  };

  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`${variant === 'row' ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl'} bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0`}
          >
            <BellRing className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white">Auto-Log Payments</span>
              {isEnabled && status.accessGranted && notificationsAllowed && (
                <span className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold ${status.serviceConnected ? 'text-emerald-400' : 'text-amber-400'}`}>
                  <CheckCircle2 className="w-3 h-3" />
                  {status.serviceConnected ? 'Listening' : 'Pending'}
                </span>
              )}
            </div>
            <p className="text-[10px] text-zinc-400 truncate">
              {isEnabled
                ? !status.accessGranted
                  ? 'Notification access needed'
                  : !notificationsAllowed
                    ? 'Allow Taskify notifications'
                    : isAutoLog
                      ? 'Logs detected payments with Undo'
                      : 'Asks 1-tap confirm on payment alerts'
                : 'Off · Zero background battery use'}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-label="Auto-Log Payments"
          aria-checked={isEnabled}
          onClick={handleToggleEnabled}
          className={`w-11 h-6 rounded-full transition-colors relative pressable cursor-pointer p-0.5 flex items-center justify-start shrink-0 ${
            isEnabled ? '' : 'bg-zinc-700'
          }`}
          style={{
            backgroundColor: isEnabled ? 'var(--accent-primary)' : undefined,
          }}
        >
          <motion.div
            initial={false}
            animate={{ x: isEnabled ? 20 : 0 }}
            transition={SIGNATURE_TRANSITIONS.micro}
            className="w-5 h-5 rounded-full bg-white shadow-sm"
          />
        </button>
      </div>

      {isEnabled && (
        <div className="flex flex-col gap-2.5 pt-2.5 hairline-t">
          <div className="grid grid-cols-2 gap-1 segmented-track">
            <button
              type="button"
              onClick={() => handleModeChange(false)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer pressable ${
                !isAutoLog ? 'segmented-thumb-active text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              1-Tap Confirm
            </button>
            <button
              type="button"
              onClick={() => handleModeChange(true)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer pressable ${
                isAutoLog ? 'segmented-thumb-active text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Auto-Log
            </button>
          </div>

          {!notificationsAllowed && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 p-2.5">
              <span className="text-[11px] text-amber-200 leading-snug">
                Turn on Taskify notifications so payment confirmations appear.
              </span>
              <button
                type="button"
                onClick={() => {
                  feedback.playClick();
                  void openAppNotificationSettingsSafe();
                }}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 pressable cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-foreground, #ffffff)',
                }}
              >
                Allow Alerts
              </button>
            </div>
          )}

          {!status.accessGranted && (
            <div className="flex flex-col gap-2 rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300 leading-snug">
                  Allow Notification Access to detect UPI & bank alerts.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    void openNotificationAccessSettingsSafe();
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 pressable cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-foreground, #ffffff)',
                  }}
                >
                  Grant Access
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/6">
                <span className="text-[10px] text-zinc-400 leading-snug">
                  If greyed out on Android 13+, allow restricted settings in App Info.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    feedback.playClick();
                    void openAppInfoSettingsSafe();
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-[10px] font-semibold text-zinc-200 whitespace-nowrap shrink-0 pressable cursor-pointer"
                >
                  <span>App Info</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
          )}

          {status.accessGranted && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
              <div className="min-w-0">
                <p className="text-[10px] text-zinc-300 truncate">
                  {status.lastDetectedSummary
                    ? `Last: ${status.lastDetectedSummary}`
                    : status.serviceConnected
                      ? 'Ready for UPI, card & bank SMS alerts.'
                      : 'If idle on Vivo/MIUI, toggle Notification Access off & on.'}
                </p>
                {testNotice && (
                  <p className="text-[10px] text-emerald-400 mt-0.5">{testNotice}</p>
                )}
              </div>
              <button
                type="button"
                onClick={handleSendTest}
                className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-[10px] font-semibold text-white whitespace-nowrap shrink-0 pressable cursor-pointer"
              >
                Test Alert
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );

  if (variant === 'row') {
    return <div className="p-3.5 flex flex-col gap-2">{body}</div>;
  }

  return (
    <div
      className="solid-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl flex flex-col gap-3 border"
      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
    >
      {body}
    </div>
  );
};
