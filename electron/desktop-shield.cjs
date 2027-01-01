/**
 * Pure matching helpers + cross-platform foreground app detection
 * for Taskify's Electron Desktop Focus Shield (Windows, macOS, Linux X11).
 */
const { spawn, execFile } = require('node:child_process');

const DESKTOP_PROTECTED_APPS = new Set([
  'taskify',
  'electron',
  'explorer',
  'taskmgr',
  'searchhost',
  'shellexperiencehost',
  'startmenuexperiencehost',
  'lockapp',
  'dwm',
  'finder',
  'systemsettings',
  'systempreferences',
  'loginwindow',
  'applicationframehost',
  'textinputhost',
]);

// Map common Start Menu / display names to real Windows/macOS/Linux process names.
const PROCESS_ALIASES = {
  microsoftedge: ['msedge'],
  edge: ['msedge'],
  googlechrome: ['chrome', 'googlechrome'],
  chrome: ['chrome'],
  mozillafirefox: ['firefox'],
  firefox: ['firefox'],
  bravebrowser: ['brave', 'bravebrowser'],
  brave: ['brave'],
  operagx: ['opera', 'operagx'],
  opera: ['opera'],
  visualstudiocode: ['code', 'vscode'],
  vscode: ['code'],
  code: ['code'],
  microsoftword: ['winword'],
  word: ['winword'],
  microsoftexcel: ['excel'],
  excel: ['excel'],
  microsoftpowerpoint: ['powerpnt'],
  powerpoint: ['powerpnt'],
  telegramdesktop: ['telegram', 'telegramdesktop'],
  whatsappdesktop: ['whatsapp', 'whatsappdesktop'],
  windowsterminal: ['windowsterminal', 'wt'],
  steam: ['steam', 'steamwebhelper'],
};

function normalizeDesktopAppToken(name) {
  if (!name || typeof name !== 'string') return '';
  return name.trim().toLowerCase().replace(/\.exe$/i, '').replace(/[^a-z0-9._-]+/g, '');
}

function compactToken(name) {
  return normalizeDesktopAppToken(name).replace(/[^a-z0-9]+/g, '');
}

function isProtectedDesktopApp(name) {
  const token = compactToken(name);
  return !token || DESKTOP_PROTECTED_APPS.has(token);
}

function expandTargetTokens(target) {
  const compact = compactToken(target);
  if (!compact) return [];
  const aliases = PROCESS_ALIASES[compact] || [];
  return Array.from(new Set([compact, ...aliases.map(compactToken)])).filter(Boolean);
}

/**
 * Matches the current foreground window against the user's blocked app list.
 * Supports Windows UWP/Store apps hosted inside ApplicationFrameHost.exe by
 * falling back to the window title when the process name is a host shell.
 */
function matchesBlockedDesktopApp(blockedApps, fgProcess, fgTitle) {
  if (!Array.isArray(blockedApps) || blockedApps.length === 0) return null;

  const procCompact = compactToken(fgProcess);
  const titleCompact = compactToken(fgTitle);
  const isUwpHost = procCompact === 'applicationframehost' || procCompact === 'wwahost';

  // Never block Taskify itself or core OS shells (except UWP host whose title names the actual app)
  if (!isUwpHost && procCompact && isProtectedDesktopApp(procCompact)) {
    return null;
  }

  for (const target of blockedApps) {
    if (typeof target !== 'string') continue;
    const candidates = expandTargetTokens(target);
    if (candidates.length === 0) continue;

    for (const cand of candidates) {
      if (cand.length < 2) continue;

      if (!isUwpHost && procCompact) {
        if (procCompact === cand) return target;
        if (cand.length >= 4 && procCompact.length >= 4 && (procCompact.includes(cand) || cand.includes(procCompact))) {
          return target;
        }
      }

      // Check window title for UWP/Store apps, browser PWAs, or title-named apps
      if (titleCompact && cand.length >= 3 && titleCompact.includes(cand)) {
        // Avoid self-matching Taskify's own window title if a blocked app name appears inside it
        if (procCompact === 'taskify' || procCompact === 'electron') continue;
        return target;
      }
    }
  }

  return null;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRemainingMmSs(ms) {
  const totalSec = Math.max(0, Math.ceil((ms || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildShieldOverlayHtml({ appName, remainingMs, strictMode, boundTaskTitle }) {
  const safeApp = escapeHtml(appName || 'Blocked app');
  const safeTask = boundTaskTitle ? escapeHtml(boundTaskTitle) : '';
  const safeTimer = escapeHtml(formatRemainingMmSs(remainingMs));

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%;
    background: rgba(12, 9, 8, 0.96);
    color: #fdf8f3;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
    display: flex; align-items: center; justify-content: center;
    user-select: none; overflow: hidden;
  }
  .card {
    width: min(440px, calc(100vw - 48px));
    padding: 36px 32px;
    border-radius: 28px;
    background: #171210;
    border: 1px solid rgba(255, 255, 255, 0.08);
    text-align: center;
    box-shadow: 0 32px 80px rgba(0, 0, 0, 0.65);
  }
  .badge {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 6px 12px; border-radius: 999px;
    background: rgba(242, 106, 54, 0.14);
    border: 1px solid rgba(242, 106, 54, 0.3);
    color: #ff9c73; font-size: 11px; font-weight: 700;
    letter-spacing: 0.08em; text-transform: uppercase;
  }
  .timer {
    margin: 22px 0 10px;
    font-size: 64px; font-weight: 700;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
  h1 {
    font-size: 20px; font-weight: 600;
    letter-spacing: -0.02em; margin-top: 10px;
  }
  .task {
    margin-top: 8px; font-size: 13px; color: rgba(253, 248, 243, 0.62);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .actions {
    display: flex; flex-direction: column; gap: 10px; margin-top: 28px;
  }
  button {
    width: 100%; height: 46px; border-radius: 14px;
    font-size: 14px; font-weight: 600; cursor: pointer;
    border: none; transition: transform 120ms ease, opacity 120ms ease;
  }
  button:active { transform: scale(0.97); }
  .primary { background: #f26a36; color: #160f0d; }
  .secondary {
    background: rgba(255, 255, 255, 0.06);
    color: rgba(253, 248, 243, 0.85);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }
  .strict {
    margin-top: 16px; font-size: 12px; color: rgba(253, 248, 243, 0.5);
  }
</style>
</head>
<body>
  <div class="card">
    <div class="badge">Focus Shield</div>
    <div class="timer" id="t">${safeTimer}</div>
    <h1 id="app">${safeApp} is paused</h1>
    ${safeTask ? `<div class="task" id="task">${safeTask}</div>` : '<div class="task" id="task"></div>'}
    <div class="actions">
      <button class="primary" onclick="window.shieldAPI?.returnToTaskify()">Back to Taskify</button>
      ${strictMode ? '' : '<button class="secondary" onclick="window.shieldAPI?.endSession()">End session</button>'}
    </div>
    ${strictMode ? '<div class="strict">Strict mode is on until the timer ends.</div>' : ''}
  </div>
  <script>
    window.shieldAPI?.onUpdate?.((s) => {
      if (s && s.timer) document.getElementById('t').textContent = s.timer;
      if (s && s.appName) document.getElementById('app').textContent = s.appName + ' is paused';
      const taskEl = document.getElementById('task');
      if (taskEl) taskEl.textContent = s && s.boundTaskTitle ? s.boundTaskTitle : '';
    });
  </script>
</body>
</html>`;
}

/**
 * Starts a single persistent hidden PowerShell watcher on Windows so Add-Type
 * compiles once instead of timing out every 1.5 seconds.
 */
function startWindowsForegroundWatcher(onForeground) {
  const psScript = [
    '$ErrorActionPreference = "SilentlyContinue"',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Text;',
    'using System.Runtime.InteropServices;',
    'public class TaskifyWinFG {',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);',
    '}',
    '"@',
    '$sb = New-Object System.Text.StringBuilder 256',
    'while ($true) {',
    '  $h = [TaskifyWinFG]::GetForegroundWindow()',
    '  if ($h -ne [IntPtr]::Zero) {',
    '    $pidOut = 0',
    '    [void][TaskifyWinFG]::GetWindowThreadProcessId($h, [ref]$pidOut)',
    '    [void]$sb.Clear()',
    '    [void][TaskifyWinFG]::GetWindowText($h, $sb, 256)',
    '    $pname = ""',
    '    if ($pidOut -gt 0) { $proc = Get-Process -Id $pidOut -ErrorAction SilentlyContinue; if ($proc) { $pname = $proc.ProcessName } }',
    '    if ($pname) {',
    '      [PSCustomObject]@{ p = $pname; t = $sb.ToString() } | ConvertTo-Json -Compress',
    '    }',
    '  }',
    '  Start-Sleep -Milliseconds 500',
    '}',
  ].join('\n');

  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', psScript],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
  );

  let buf = '';
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl = buf.indexOf('\n');
    while (nl !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line.startsWith('{')) {
        try {
          const parsed = JSON.parse(line);
          if (parsed && typeof parsed.p === 'string') {
            onForeground(parsed.p, typeof parsed.t === 'string' ? parsed.t : '');
          }
        } catch {}
      }
      nl = buf.indexOf('\n');
    }
  });

  child.on('error', () => {});

  return {
    stop() {
      try {
        if (!child.killed) child.kill();
      } catch {}
    },
  };
}

function queryMacForeground() {
  return new Promise((resolve) => {
    const script =
      'tell application "System Events"\n' +
      '  set p to first application process whose frontmost is true\n' +
      '  set pn to name of p\n' +
      '  set wt to ""\n' +
      '  try\n' +
      '    set wt to name of front window of p\n' +
      '  end try\n' +
      '  return pn & "\t" & wt\n' +
      'end tell';
    execFile('osascript', ['-e', script], { timeout: 1500 }, (err, stdout) => {
      if (err || !stdout) return resolve({ proc: '', title: '' });
      const parts = String(stdout).trim().split('\t');
      resolve({ proc: parts[0] || '', title: parts[1] || '' });
    });
  });
}

function queryLinuxForeground() {
  return new Promise((resolve) => {
    // X11 via xdotool (gracefully returns empty on Wayland without errors)
    execFile('xdotool', ['getactivewindow'], { timeout: 1000 }, (err, winIdRaw) => {
      if (err || !winIdRaw) return resolve({ proc: '', title: '' });
      const winId = String(winIdRaw).trim();
      if (!/^\d+$/.test(winId)) return resolve({ proc: '', title: '' });

      execFile('xdotool', ['getwindowpid', winId], { timeout: 1000 }, (pidErr, pidRaw) => {
        execFile('xdotool', ['getwindowname', winId], { timeout: 1000 }, (_tErr, titleRaw) => {
          const title = titleRaw ? String(titleRaw).trim() : '';
          const pid = !pidErr && pidRaw ? String(pidRaw).trim() : '';
          if (!pid || !/^\d+$/.test(pid)) return resolve({ proc: '', title });
          const fs = require('node:fs');
          fs.readFile(`/proc/${pid}/comm`, 'utf8', (commErr, comm) => {
            resolve({ proc: !commErr && comm ? comm.trim() : '', title });
          });
        });
      });
    });
  });
}

module.exports = {
  DESKTOP_PROTECTED_APPS,
  normalizeDesktopAppToken,
  compactToken,
  isProtectedDesktopApp,
  matchesBlockedDesktopApp,
  escapeHtml,
  formatRemainingMmSs,
  buildShieldOverlayHtml,
  startWindowsForegroundWatcher,
  queryMacForeground,
  queryLinuxForeground,
};
