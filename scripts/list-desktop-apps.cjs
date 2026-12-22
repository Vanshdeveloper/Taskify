const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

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
  'system settings',
  'system preferences',
  'loginwindow',
  'applicationframehost',
  'textinputhost',
]);

const MAX_APPS = 500;
const CACHE_TTL_MS = 30_000;

let cachedResult = null;
let cachedAt = 0;

function normalizeDesktopAppToken(name) {
  if (!name || typeof name !== 'string') return '';
  return name.trim().toLowerCase().replace(/\.exe$/i, '');
}

function isProtectedDesktopApp(name) {
  const token = normalizeDesktopAppToken(name);
  return !token || DESKTOP_PROTECTED_APPS.has(token);
}

function runWindowsAppInventory() {
  return new Promise((resolve) => {
    // Combine installed Start Apps (Win32 + Store/UWP) and currently running windowed apps
    const psScript = [
      '$ErrorActionPreference = "SilentlyContinue"',
      '$items = @()',
      '$items += Get-StartApps | ForEach-Object { [PSCustomObject]@{ label = $_.Name; id = $_.Name; category = "Installed" } }',
      '$items += Get-Process | Where-Object { $_.MainWindowTitle -and $_.ProcessName } | ForEach-Object { [PSCustomObject]@{ label = $_.ProcessName; id = $_.ProcessName; category = "Running" } }',
      '$items | ConvertTo-Json -Compress -Depth 2',
    ].join('; ');

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      { windowsHide: true, timeout: 6000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return resolve([]);
        try {
          const parsed = JSON.parse(String(stdout).trim());
          resolve(Array.isArray(parsed) ? parsed : parsed ? [parsed] : []);
        } catch {
          resolve([]);
        }
      }
    );
  });
}

async function scanStartMenuShortcuts(addEntry) {
  const startRoots = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ].filter(Boolean);

  const walk = async (dir, depth = 0) => {
    if (depth > 4) return;
    try {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const lower = entry.name.toLowerCase();
        if (entry.isDirectory()) {
          await walk(path.join(dir, entry.name), depth + 1);
        } else if (
          entry.isFile() &&
          lower.endsWith('.lnk') &&
          !lower.includes('uninstall') &&
          !lower.includes('readme') &&
          !lower.includes('help')
        ) {
          const cleanLabel = entry.name.replace(/\.lnk$/i, '').trim();
          const idToken = cleanLabel.toLowerCase().replace(/[^a-z0-9._-]+/g, '');
          if (cleanLabel) {
            addEntry(idToken || cleanLabel, cleanLabel, 'Installed');
          }
        }
      }
    } catch {
      // Ignore unreadable system folders
    }
  };

  for (const root of startRoots) {
    await walk(root, 0);
  }
}

async function scanInstalledDesktopApps(options = {}) {
  const force = Boolean(options.force);
  if (!force && cachedResult && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedResult;
  }

  const appMap = new Map();
  const addEntry = (id, label, category) => {
    if (appMap.size >= MAX_APPS) return;
    const cleanLabel = typeof label === 'string' ? label.trim() : '';
    const token = normalizeDesktopAppToken(id || cleanLabel);
    if (!cleanLabel || !token || isProtectedDesktopApp(token)) return;
    const existing = appMap.get(token);
    if (!existing) {
      appMap.set(token, { id: token, label: cleanLabel, category: category || 'Installed' });
    } else if (existing.category !== 'Running' && category === 'Running') {
      existing.category = 'Running';
    }
  };

  if (process.platform === 'win32') {
    const [psApps] = await Promise.all([
      runWindowsAppInventory(),
      scanStartMenuShortcuts(addEntry),
    ]);
    for (const item of psApps) {
      if (!item || typeof item !== 'object') continue;
      const rawLabel = typeof item.label === 'string' ? item.label.trim() : '';
      if (!rawLabel) continue;
      const lowerLabel = rawLabel.toLowerCase();
      if (lowerLabel.includes('uninstall') || lowerLabel.includes('readme')) continue;
      const rawId =
        item.category === 'Running'
          ? normalizeDesktopAppToken(item.id || rawLabel)
          : rawLabel.toLowerCase().replace(/[^a-z0-9._-]+/g, '');
      addEntry(rawId || rawLabel, rawLabel, item.category || 'Installed');
    }
  } else if (process.platform === 'darwin') {
    for (const root of ['/Applications', '/System/Applications']) {
      try {
        const entries = await fs.promises.readdir(root);
        for (const name of entries) {
          if (name.endsWith('.app')) {
            const clean = name.replace(/\.app$/i, '');
            addEntry(clean, clean, 'Applications');
          }
        }
      } catch {}
    }
  } else {
    const dirs = [
      '/usr/share/applications',
      path.join(process.env.HOME || '', '.local', 'share', 'applications'),
    ].filter(Boolean);
    for (const dir of dirs) {
      try {
        const entries = await fs.promises.readdir(dir);
        for (const name of entries) {
          if (!name.endsWith('.desktop')) continue;
          const content = await fs.promises.readFile(path.join(dir, name), 'utf8').catch(() => '');
          if (/NoDisplay\s*=\s*true/i.test(content)) continue;
          const nameMatch = content.match(/^Name=(.+)$/m);
          const label = nameMatch ? nameMatch[1].trim() : name.replace(/\.desktop$/i, '');
          const token = label.toLowerCase().replace(/[^a-z0-9._-]+/g, '');
          addEntry(token || label, label, 'Installed');
        }
      } catch {}
    }
  }

  const sorted = Array.from(appMap.values()).sort((a, b) => a.label.localeCompare(b.label));
  cachedResult = sorted;
  cachedAt = Date.now();
  return sorted;
}

module.exports = {
  scanInstalledDesktopApps,
};
