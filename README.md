<h1 align="center">Taskify</h1>

<p align="center">
  Local-first task, habit, focus timer &amp; finance workspace for Android, desktop &amp; web.
</p>

<p align="center">
  <a href="https://github.com/Vanshdeveloper/Taskify/releases/latest">
    <img src="https://img.shields.io/badge/DOWNLOAD-FOR%20ANDROID-F26A36?style=for-the-badge&logo=android&logoColor=white&labelColor=18181B" alt="Download for Android" />
  </a>
  <a href="https://github.com/Vanshdeveloper/Taskify/releases/latest">
    <img src="https://img.shields.io/badge/DESKTOP-WIN%20%C2%B7%20MAC%20%C2%B7%20LINUX-3B82F6?style=for-the-badge&logo=electron&logoColor=white&labelColor=18181B" alt="Desktop Downloads" />
  </a>
  <img src="https://img.shields.io/badge/STORAGE-100%25%20OFFLINE-22C55E?style=for-the-badge&labelColor=18181B" alt="100% Offline" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/LICENSE-MIT-71717A?style=for-the-badge&labelColor=18181B" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/RELEASE-LATEST-A855F7?style=for-the-badge&logo=github&logoColor=white&labelColor=18181B" alt="Latest Release" />
</p>

<p align="center">
  <img src="taskify-pictures/shot%202x.jpeg" alt="Taskify: Plan clearly. Stay focused. Stay private." width="100%" />
</p>

<p align="center">
  <sub>Zero cloud servers. No mandatory accounts. No telemetry. Your data stays on your device.</sub>
</p>

---

## Features

- **Tasks & Focus Stack**: Prioritize daily work with subtasks, recurring schedules, keyboard shortcuts (`J`/`K`/`Space`/`E`/`D`), and a layered swipe card stack on the home screen.
- **Habits & Streaks**: Build daily routines with completion history, 7-day rhythm tracking, freeze shields, and a calm heatmap.
- **Focus Timer & Shield**: Drift-free Pomodoro timer with OLED auto screen-off, ambient soundscapes, Quick Settings tile, and optional app blocking while focusing.
- **Personal Finance**: Track income, expenses, recurring bills, category budgets, and savings goals privately on device.
- **Scratchpad & Notes**: Distraction-free notes and two-sided flashcards with undo/redo history and instant autosave.
- **Frosted-Glass Android Widgets**: Separate **Tasks**, **Habits**, and **Focus Timer** home-screen widgets with compact typography and direct tap-to-complete.
- **31 Themes & Synced Icons**: Curated dark, cozy, pastel, and minimalist palettes with matching web favicon, desktop tray icon, and Android launcher icons.
- **Private Device Sync & Backups**: Opt-in encrypted peer sync plus one-tap JSON backup export, restore, and start-fresh clearing.

---

## Downloads

| Platform | Format | Link |
|:---|:---|:---|
| Android | `.apk` | [Download APK](https://github.com/Vanshdeveloper/Taskify/releases/latest) |
| Windows | `.exe` | [Download for Windows](https://github.com/Vanshdeveloper/Taskify/releases/latest) |
| macOS | `.dmg` | [Download for macOS](https://github.com/Vanshdeveloper/Taskify/releases/latest) |
| Linux | `.AppImage` | [Download for Linux](https://github.com/Vanshdeveloper/Taskify/releases/latest) |

---

## Quick Start

Requires Node.js 20+ and npm 10+.

```bash
git clone https://github.com/Vanshdeveloper/Taskify.git
cd Taskify
npm install

npm run dev    # Start local dev server
npm test       # Run unit & contract tests
npm run build  # Type-check & production build
```

### Mobile (Capacitor)

```bash
npm run cap:sync     # Sync web build to Android & iOS
npm run cap:android  # Open Android Studio
npm run cap:ios      # Open Xcode
```

---

## Why I built this

I vibe-coded Taskify for people who want to track everything in one private place: daily tasks, habits, focus blocks, notes, and personal finance. Most tools force you into monthly subscriptions, mandatory accounts, and scattered apps. Taskify keeps all your data strictly on your device with zero tracking.

If you spot a bug or have ideas for the layout, navigation, or features, open an issue on GitHub or submit a pull request.

---

## License

Licensed under the [MIT License](LICENSE).
