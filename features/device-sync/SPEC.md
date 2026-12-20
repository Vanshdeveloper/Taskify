# Device Sync (`device-sync`) — Local-Only Specification

## Overview
Opt-in, zero-hosting, end-to-end encrypted **local** cross-device sync for Taskify (phone, tablet, and desktop).

## Core Principles
1. **Local-only (no hosting)**: Zero cloud servers, zero external relay endpoints, zero mandatory accounts.
2. **One-time 6-digit pairing**: Two or more devices pair once using a short-lived 6-digit code.
3. **Automatic reconnection**: After initial pairing, devices persist their shared AES-256-GCM key, room fingerprint, and last known local endpoint in IndexedDB (`syncMeta` / `syncPeers`). When separated and brought back together (app launch, foreground resume, `online` event, or periodic backoff probe), they reconnect and sync automatically without re-entering a code.
4. **Dormant when unused**: If no device is paired, zero timers, listeners, or network/channel activity run.

## Synced Data
- `tasks` (LWW by `(updatedAt, updatedBy)` + `deletedAt` tombstones)
- `habits` (LWW + tombstones)
- `habitLogs` (streak-safe same-day merge: higher `currentCount` / `completed: true` wins unless explicit tombstone)
- `transactions` (LWW + tombstones)
- `scratchcards` (LWW + tombstones, sanitized with `sanitizeNoteHtml` on ingest)
- Portable `settings` only (`userName`, `monthlyBudget`, `currency`, `currencyExplicit`, `darkMode`, `theme`, `appAesthetic`, `navbarHeight`, `navbarGlass`, `surfaceMaterial`)

## Device-Local Settings (Excluded from Sync)
`hapticFeedback`, `hapticSound`, `hapticIntensity`, `focusBlockedApps`, `focusLockEnabled`, `focusLockStrictMode`, `focusEdgeProgress`, `focusAutoDim`, `focusEdgeRadius`, `focusEdgeInset`, `focusTileAutoStartTimer`, `hasSeenTour`.

## Transports
1. **BroadcastChannel (`taskify-local-sync`)**: Automatic zero-config local discovery and auto-reconnect between tabs/windows on the same origin.
2. **Direct LAN WebSocket (`ws://<local-ip>:<port>`)**: Connects paired devices on the same Wi-Fi directly with zero cloud hosting. Remembers `lastEndpoint` for silent auto-reconnect when devices return to the same network.
3. **Encrypted `.taskify-sync` Snapshot**: Optional offline file transfer fallback encrypted with the paired AES-256-GCM key.

## Security
- Web Crypto API (`AES-256-GCM` + `PBKDF2` for one-time 6-digit pairing handshake + `SHA-256` room routing hash).
- One-time 6-digit code expires immediately after pairing completes.
- Incoming `scratchcards` HTML is sanitized before writing to Dexie.
- Removing a peer deletes its trust record locally; rotating the sync key revokes lost devices.
