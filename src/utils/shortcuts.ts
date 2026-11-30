export interface ShortcutEntry {
  keys: string[];
  description: string;
}

export interface ShortcutGroup {
  id: string;
  title: string;
  items: ShortcutEntry[];
}

export const KEYBOARD_SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    id: 'global',
    title: 'Global Navigation & Capture',
    items: [
      { keys: ['Cmd / Ctrl', 'K'], description: 'Open or close Universal Search' },
      { keys: ['/'], description: 'Quick-open Universal Search' },
      { keys: ['Cmd / Ctrl', 'Shift', 'K'], description: 'Toggle Quick Capture modal' },
      { keys: ['N'], description: 'Open Quick Capture (or press +)' },
      { keys: ['1', '–', '6'], description: 'Switch Today, Tasks, Habits, Streaks, Finance, Notes' },
      { keys: ['7'], description: 'Open Settings drawer / view' },
      { keys: ['Esc'], description: 'Close active dialog, timer, or drawer' },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks List & Today Focus Stack',
    items: [
      { keys: ['J', '↓'], description: 'Next task / Next focus card' },
      { keys: ['K', '↑'], description: 'Previous task / Previous focus card' },
      { keys: ['Space'], description: 'Toggle selected task completion' },
      { keys: ['E'], description: 'Edit selected task' },
      { keys: ['D'], description: 'Delete selected task' },
      { keys: ['Home / End'], description: 'Jump to first or last focus card' },
    ],
  },
  {
    id: 'focus',
    title: 'Focus Timer Overlay',
    items: [
      { keys: ['Space'], description: 'Start or pause timer' },
      { keys: ['R'], description: 'Reset timer session' },
      { keys: ['1', '–', '6'], description: 'Select duration preset (10s to 60m)' },
      { keys: ['Esc'], description: 'Minimize focus timer' },
    ],
  },
  {
    id: 'notes-search',
    title: 'Notes Editor & Search Modal',
    items: [
      { keys: ['Cmd / Ctrl', 'Z'], description: 'Undo note edit' },
      { keys: ['Cmd / Ctrl', 'Shift', 'Z'], description: 'Redo note edit (or Ctrl+Y)' },
      { keys: ['← / →'], description: 'Step cards in Note Presentation mode' },
      { keys: ['Space'], description: 'Flip card in Note Presentation mode' },
      { keys: ['↑ / ↓ / Enter'], description: 'Select and run search command' },
    ],
  },
];
