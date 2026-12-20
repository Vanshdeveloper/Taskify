const { app, BrowserWindow, ipcMain, nativeImage, shell, Tray, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const https = require('https');
const http = require('http');
const { createLocalSyncHub } = require(path.join(__dirname, '..', 'scripts', 'local-sync-hub.cjs'));

let localSyncHub = null;

let mainWindow = null;
let tray = null;
let desktopShieldInterval = null;
let shieldCheckInFlight = false;
let lastShieldAlertAt = 0;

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
]);

let focusShieldState = {
  active: false,
  enabled: false,
  strictMode: false,
  blockedApps: [],
  remainingMs: 0,
  endsAt: 0,
  boundTaskTitle: null,
  lastBlockedApp: null,
};

function normalizeDesktopAppToken(name) {
  if (!name || typeof name !== 'string') return '';
  return name.trim().toLowerCase().replace(/\.exe$/i, '');
}

function isProtectedDesktopApp(name) {
  const token = normalizeDesktopAppToken(name);
  return !token || DESKTOP_PROTECTED_APPS.has(token);
}

function showAndFocusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function refreshTrayMenu() {
  if (!tray) return;
  const blockedCount = Array.isArray(focusShieldState.blockedApps) ? focusShieldState.blockedApps.length : 0;
  const isLocked = Boolean(
    focusShieldState.active &&
      focusShieldState.enabled &&
      blockedCount > 0 &&
      (!focusShieldState.endsAt || Date.now() < focusShieldState.endsAt)
  );
  const minsLeft = focusShieldState.endsAt > Date.now()
    ? Math.max(1, Math.ceil((focusShieldState.endsAt - Date.now()) / 60000))
    : 0;

  const statusLabel = isLocked
    ? `Focus Shield: ACTIVE (${minsLeft}m • ${blockedCount} locked)`
    : blockedCount > 0
    ? `Focus Shield: Ready (${blockedCount} app${blockedCount === 1 ? '' : 's'} queued)`
    : 'Focus Shield: Off';

  tray.setToolTip(`Taskify — ${statusLabel}`);
  const contextMenu = Menu.buildFromTemplate([
    { label: statusLabel, enabled: false },
    { type: 'separator' },
    {
      label: isLocked ? 'Pause / End Focus Timer' : 'Start Focus Session',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray-focus-action', { action: 'toggle' });
        }
      },
    },
    {
      label: 'Configure App Shield',
      click: () => {
        showAndFocusMainWindow();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray-focus-action', { action: 'open-shield' });
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Show Taskify',
      click: () => showAndFocusMainWindow(),
    },
    {
      label: 'Quit Taskify',
      click: () => app.quit(),
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function createSystemTray() {
  if (tray) return;
  try {
    const rawIcon = nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
    const trayIcon = rawIcon.isEmpty()
      ? rawIcon
      : rawIcon.resize({ width: 16, height: 16 });
    tray = new Tray(trayIcon);
    tray.on('click', () => {
      showAndFocusMainWindow();
    });
    refreshTrayMenu();
  } catch (err) {
    console.warn('[Electron Tray] Failed to initialize system tray:', err);
  }
}

function queryForegroundProcessName() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const psScript =
        'Add-Type -TypeDefinition \'using System; using System.Runtime.InteropServices; public class WinFG { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId); }\' -ErrorAction SilentlyContinue; ' +
        '$h = [WinFG]::GetForegroundWindow(); $pidOut = 0; [void][WinFG]::GetWindowThreadProcessId($h, [ref]$pidOut); ' +
        'if ($pidOut -gt 0) { (Get-Process -Id $pidOut -ErrorAction SilentlyContinue).ProcessName }';
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
        { windowsHide: true, timeout: 1200 },
        (err, stdout) => {
          if (err || !stdout) return resolve('');
          resolve(String(stdout).trim());
        }
      );
      return;
    }

    if (process.platform === 'darwin') {
      execFile(
        'osascript',
        ['-e', 'tell application "System Events" to get name of first application process whose frontmost is true'],
        { timeout: 1000 },
        (err, stdout) => {
          if (err || !stdout) return resolve('');
          resolve(String(stdout).trim());
        }
      );
      return;
    }

    resolve('');
  });
}

function stopDesktopShieldWatcher() {
  if (desktopShieldInterval) {
    clearInterval(desktopShieldInterval);
    desktopShieldInterval = null;
  }
  shieldCheckInFlight = false;
}

function reconcileDesktopShieldWatcher() {
  const hasBlocked = Array.isArray(focusShieldState.blockedApps) && focusShieldState.blockedApps.length > 0;
  const isWithinTimer = !focusShieldState.endsAt || Date.now() < focusShieldState.endsAt;

  if (!focusShieldState.active || !focusShieldState.enabled || !hasBlocked || !isWithinTimer) {
    stopDesktopShieldWatcher();
    refreshTrayMenu();
    return;
  }

  refreshTrayMenu();
  if (desktopShieldInterval) return;

  desktopShieldInterval = setInterval(async () => {
    if (focusShieldState.endsAt && Date.now() >= focusShieldState.endsAt) {
      focusShieldState.active = false;
      stopDesktopShieldWatcher();
      refreshTrayMenu();
      return;
    }
    if (shieldCheckInFlight) return;
    shieldCheckInFlight = true;
    try {
      const fgRaw = await queryForegroundProcessName();
      const fgToken = normalizeDesktopAppToken(fgRaw);
      if (fgToken && !isProtectedDesktopApp(fgToken)) {
        const matched = focusShieldState.blockedApps.find((target) => {
          const targetToken = normalizeDesktopAppToken(target);
          return targetToken && (fgToken === targetToken || fgToken.includes(targetToken) || targetToken.includes(fgToken));
        });
        if (matched && Date.now() - lastShieldAlertAt > 2500) {
          lastShieldAlertAt = Date.now();
          focusShieldState.lastBlockedApp = fgRaw;
          showAndFocusMainWindow();
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('desktop-shield-blocked', {
              appName: fgRaw || matched,
              timestamp: Date.now(),
            });
          }
        }
      }
    } catch {
      // Non-fatal guard poll error
    } finally {
      shieldCheckInFlight = false;
    }
  }, 1500);
}

async function scanInstalledDesktopApps() {
  const appMap = new Map();
  const addEntry = (id, label, category) => {
    const token = normalizeDesktopAppToken(id);
    if (!token || isProtectedDesktopApp(token)) return;
    if (!appMap.has(token)) {
      appMap.set(token, { id: token, label: label.trim(), category });
    }
  };

  if (process.platform === 'win32') {
    const startRoots = [
      path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    ].filter(Boolean);

    const walkShortcuts = async (dir, depth = 0) => {
      if (depth > 2) return;
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (appMap.size >= 80) return;
          const lower = entry.name.toLowerCase();
          if (entry.isDirectory()) {
            await walkShortcuts(path.join(dir, entry.name), depth + 1);
          } else if (
            entry.isFile() &&
            lower.endsWith('.lnk') &&
            !lower.includes('uninstall') &&
            !lower.includes('readme') &&
            !lower.includes('help')
          ) {
            const cleanLabel = entry.name.replace(/\.lnk$/i, '');
            const idToken = cleanLabel.toLowerCase().replace(/[^a-z0-9._-]+/g, '');
            addEntry(idToken || cleanLabel, cleanLabel, 'Installed');
          }
        }
      } catch {
        // Ignore unreadable system folders
      }
    };

    for (const root of startRoots) {
      await walkShortcuts(root, 0);
    }
  } else if (process.platform === 'darwin') {
    try {
      const entries = await fs.promises.readdir('/Applications');
      for (const name of entries) {
        if (name.endsWith('.app')) {
          const clean = name.replace(/\.app$/i, '');
          addEntry(clean, clean, 'Applications');
        }
      }
    } catch {}
  }

  return Array.from(appMap.values()).sort((a, b) => a.label.localeCompare(b.label));
}

function getUpdatesDirectory() {
  const dir = path.join(app.getPath('userData'), 'updates');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function cleanupStaleUpdates(keepFilePath = null) {
  try {
    const dir = getUpdatesDirectory();
    for (const name of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, name);
      if (keepFilePath && fullPath === keepFilePath) continue;
      if (fs.statSync(fullPath).isFile()) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch {
    // Ignore cleanup failures
  }
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function verifyDownloadedPackage(destPath, expectedSha256, expectedSize) {
  if (!fs.existsSync(destPath)) {
    throw new Error('Downloaded package file is missing');
  }
  const stat = fs.statSync(destPath);
  if (stat.size <= 0) {
    throw new Error('Downloaded update file is empty');
  }
  if (typeof expectedSize === 'number' && expectedSize > 0 && stat.size !== expectedSize) {
    throw new Error(`Downloaded size mismatch (${stat.size} vs expected ${expectedSize} bytes)`);
  }
  if (typeof expectedSha256 === 'string' && expectedSha256.trim()) {
    const actualHash = await computeFileSha256(destPath);
    if (actualHash.toLowerCase() !== expectedSha256.trim().toLowerCase()) {
      throw new Error('Checksum verification failed; please retry update');
    }
  }
}

function execFileAsync(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve(stdout);
    });
  });
}

async function applyDesktopUpdateAndRestart(destPath) {
  // In unpacked development runs, open installer manually rather than replacing node/electron.exe
  if (!app.isPackaged) {
    await shell.openPath(destPath);
    return { mode: 'dev-fallback', restarting: false };
  }

  // 1. Windows: silent NSIS install (/S) + automatic relaunch after current process exits cleanly
  if (process.platform === 'win32' && destPath.toLowerCase().endsWith('.exe')) {
    const psCommand =
      'Wait-Process -Id ([int]$env:TASKIFY_PID) -ErrorAction SilentlyContinue; ' +
      'Start-Sleep -Milliseconds 600; ' +
      '$proc = Start-Process -FilePath $env:TASKIFY_INSTALLER -ArgumentList "/S" -Wait -PassThru; ' +
      'if (Test-Path -LiteralPath $env:TASKIFY_EXEC) { Start-Process -FilePath $env:TASKIFY_EXEC }';

    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', psCommand],
      {
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          TASKIFY_PID: String(process.pid),
          TASKIFY_INSTALLER: destPath,
          TASKIFY_EXEC: process.execPath,
        },
      }
    );
    child.unref();
    setTimeout(() => app.exit(0), 250);
    return { mode: 'windows-silent-nsis', restarting: true };
  }

  // 2. Linux AppImage: atomic replacement in-place + relaunch
  if (process.platform === 'linux' && process.env.APPIMAGE && destPath.toLowerCase().endsWith('.appimage')) {
    const targetAppImage = process.env.APPIMAGE;
    const stagedTmp = `${targetAppImage}.update`;
    fs.chmodSync(destPath, 0o755);
    fs.copyFileSync(destPath, stagedTmp);
    fs.chmodSync(stagedTmp, 0o755);
    fs.renameSync(stagedTmp, targetAppImage);
    try {
      fs.unlinkSync(destPath);
    } catch {}
    app.relaunch({ execPath: targetAppImage });
    setTimeout(() => app.exit(0), 200);
    return { mode: 'linux-appimage-atomic', restarting: true };
  }

  // 3. macOS .dmg: mount silently, swap .app bundle via ditto, unmount, and relaunch
  if (process.platform === 'darwin' && destPath.toLowerCase().endsWith('.dmg')) {
    const runningAppBundle = path.resolve(process.execPath, '..', '..', '..');
    if (runningAppBundle.endsWith('.app') && fs.existsSync(runningAppBundle)) {
      const mountPoint = path.join(getUpdatesDirectory(), `mnt-${Date.now()}`);
      fs.mkdirSync(mountPoint, { recursive: true });
      await execFileAsync('hdiutil', ['attach', destPath, '-nobrowse', '-quiet', '-mountpoint', mountPoint]);
      const mountedAppName = fs.readdirSync(mountPoint).find((n) => n.endsWith('.app'));
      if (mountedAppName) {
        const sourceApp = path.join(mountPoint, mountedAppName);
        const script =
          'while kill -0 "$TASKIFY_PID" 2>/dev/null; do sleep 0.2; done; ' +
          'ditto "$TASKIFY_SRC_APP" "$TASKIFY_DST_APP"; ' +
          'hdiutil detach "$TASKIFY_MNT" -quiet || true; ' +
          'rmdir "$TASKIFY_MNT" 2>/dev/null || true; ' +
          'open -n "$TASKIFY_DST_APP"';
        const child = spawn('/bin/sh', ['-c', script], {
          detached: true,
          stdio: 'ignore',
          env: {
            ...process.env,
            TASKIFY_PID: String(process.pid),
            TASKIFY_SRC_APP: sourceApp,
            TASKIFY_DST_APP: runningAppBundle,
            TASKIFY_MNT: mountPoint,
          },
        });
        child.unref();
        setTimeout(() => app.exit(0), 250);
        return { mode: 'macos-dmg-atomic', restarting: true };
      }
      await execFileAsync('hdiutil', ['detach', mountPoint, '-quiet']).catch(() => {});
    }
  }

  // Generic OS installer fallback (e.g. .deb or non-bundle launches)
  await shell.openPath(destPath);
  return { mode: 'shell-open-fallback', restarting: false };
}

function createWindow() {
  const iconPath = process.platform === 'win32'
    ? path.join(__dirname, 'icon.ico')
    : path.join(__dirname, 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 600,
    title: 'Taskify',
    icon: iconPath,
    backgroundColor: '#160f0d',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
}

ipcMain.on('set-window-icon', (event, dataUrl) => {
  if (mainWindow && !mainWindow.isDestroyed() && dataUrl) {
    try {
      const img = nativeImage.createFromDataURL(dataUrl);
      if (!img.isEmpty()) {
        mainWindow.setIcon(img);
        if (process.platform === 'darwin' && app.dock) {
          app.dock.setIcon(img);
        }
      }
    } catch (err) {
      console.error('Failed to set dynamic window icon:', err);
    }
  }
});

function downloadFileWithRedirects(fileUrl, destPath, onProgress, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    if (redirectsLeft < 0) {
      return reject(new Error('Too many HTTP redirects while downloading update'));
    }

    const parsedUrl = new URL(fileUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return reject(new Error(`Unsupported URL protocol: ${parsedUrl.protocol}`));
    }
    const client = parsedUrl.protocol === 'https:' ? https : http;

    const req = client.get(
      fileUrl,
      {
        headers: {
          'User-Agent': 'Taskify-Desktop-App',
          Accept: 'application/octet-stream',
        },
      },
      (res) => {
        // Handle 301/302/307/308 redirects (GitHub Releases redirect to AWS S3)
        if (
          res.statusCode === 301 ||
          res.statusCode === 302 ||
          res.statusCode === 307 ||
          res.statusCode === 308
        ) {
          if (res.headers.location) {
            const nextUrl = new URL(res.headers.location, fileUrl).toString();
            res.resume();
            return downloadFileWithRedirects(nextUrl, destPath, onProgress, redirectsLeft - 1)
              .then(resolve)
              .catch(reject);
          }
        }

        if (res.statusCode !== 200) {
          return reject(new Error(`Server returned HTTP ${res.statusCode}`));
        }

        const totalBytes = parseInt(res.headers['content-length'] || '0', 10);
        let bytesDownloaded = 0;
        let lastNotifyTime = 0;

        const fileStream = fs.createWriteStream(destPath);

        res.on('data', (chunk) => {
          bytesDownloaded += chunk.length;
          const now = Date.now();
          if (now - lastNotifyTime > 150) {
            lastNotifyTime = now;
            const progress = totalBytes > 0 ? Math.round((bytesDownloaded * 100) / totalBytes) : -1;
            onProgress({
              status: 'downloading',
              progress,
              bytesDownloaded,
              totalBytes,
            });
          }
        });

        res.pipe(fileStream);

        fileStream.on('finish', () => {
          fileStream.close(() => {
            onProgress({
              status: 'completed',
              progress: 100,
              bytesDownloaded,
              totalBytes,
              filePath: destPath,
            });
            resolve(destPath);
          });
        });

        fileStream.on('error', (err) => {
          fs.unlink(destPath, () => {});
          reject(err);
        });
      }
    );

    req.setTimeout(30000, () => {
      req.destroy(new Error('Update download request timed out'));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

ipcMain.handle('download-and-install-update', async (event, payload) => {
  const { url, fileName, expectedSha256, expectedSize } = payload || {};
  let destPath = null;

  try {
    if (!url || typeof url !== 'string') {
      throw new Error('Download URL is required');
    }

    const updatesDir = path.resolve(getUpdatesDirectory());
    const fallbackName = process.platform === 'win32' ? 'Taskify-Setup.exe' : 'Taskify-Update';
    const rawName = typeof fileName === 'string' && fileName.trim() ? path.basename(fileName.trim()) : fallbackName;
    const safeName = !rawName || rawName === '.' || rawName === '..' ? fallbackName : rawName;
    destPath = path.resolve(updatesDir, safeName);
    if (!destPath.startsWith(updatesDir + path.sep)) {
      throw new Error('Invalid destination filename');
    }

    cleanupStaleUpdates();

    await downloadFileWithRedirects(url, destPath, (progressData) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update-progress', progressData);
      }
    });

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-progress', {
        status: 'verifying',
        progress: 100,
        filePath: destPath,
      });
    }

    await verifyDownloadedPackage(destPath, expectedSha256, expectedSize);

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-progress', {
        status: 'restarting',
        progress: 100,
        filePath: destPath,
      });
    }

    const applyResult = await applyDesktopUpdateAndRestart(destPath);

    return {
      success: true,
      filePath: destPath,
      restarting: Boolean(applyResult?.restarting),
      mode: applyResult?.mode,
    };
  } catch (err) {
    if (destPath && fs.existsSync(destPath)) {
      try {
        fs.unlinkSync(destPath);
      } catch {}
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-progress', {
        status: 'error',
        error: err.message || 'Download failed',
      });
    }
    throw err;
  }
});

ipcMain.handle('install-downloaded-update', async (event, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    const applyResult = await applyDesktopUpdateAndRestart(filePath);
    return { success: true, restarting: Boolean(applyResult?.restarting) };
  }
  return { success: false, error: 'File does not exist' };
});

ipcMain.handle('sync-focus-shield', async (event, payload) => {
  const safePayload = payload && typeof payload === 'object' ? payload : {};
  const incomingApps = Array.isArray(safePayload.blockedApps)
    ? safePayload.blockedApps.filter((a) => typeof a === 'string' && !isProtectedDesktopApp(a))
    : [];
  const remainingMs = typeof safePayload.remainingMs === 'number' && safePayload.remainingMs > 0
    ? safePayload.remainingMs
    : 0;

  focusShieldState = {
    active: Boolean(safePayload.active),
    enabled: Boolean(safePayload.enabled),
    strictMode: Boolean(safePayload.strictMode),
    blockedApps: incomingApps,
    remainingMs,
    endsAt: safePayload.active && remainingMs > 0 ? Date.now() + remainingMs : 0,
    boundTaskTitle: safePayload.boundTaskTitle || null,
    lastBlockedApp: focusShieldState.lastBlockedApp,
  };

  reconcileDesktopShieldWatcher();
  return { success: true };
});

ipcMain.handle('get-installed-desktop-apps', async () => {
  const apps = await scanInstalledDesktopApps();
  return { apps };
});

ipcMain.handle('get-desktop-focus-status', async () => {
  return {
    active: Boolean(focusShieldState.active && focusShieldState.enabled),
    lastBlockedApp: focusShieldState.lastBlockedApp || null,
  };
});

ipcMain.handle('get-local-sync-hub-info', async () => {
  if (!localSyncHub) {
    localSyncHub = createLocalSyncHub({ port: 8765 });
    return localSyncHub.start();
  }
  return localSyncHub.getInfo();
});

app.whenReady().then(() => {
  cleanupStaleUpdates();
  localSyncHub = createLocalSyncHub({ port: 8765 });
  localSyncHub.start().catch(() => {});
  createWindow();
  createSystemTray();
});

app.on('before-quit', () => {
  stopDesktopShieldWatcher();
  if (localSyncHub) {
    localSyncHub.stop();
    localSyncHub = null;
  }
  if (tray) {
    try {
      tray.destroy();
    } catch {}
    tray = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
