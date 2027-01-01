import { Capacitor } from '@capacitor/core';
import type { AppAesthetic } from '../types';

export const AESTHETIC_DEFINITIONS: {
  id: AppAesthetic;
  label: string;
  shortLabel?: string;
  category: 'circle' | 'text' | 'retro';
  outerColor?: string;
  previewText?: string;
}[] = [
  { id: 'text-caps', label: 'TASKIFY (Micro Bauhaus)', shortLabel: 'TK', category: 'text', previewText: 'TK' },
  { id: 'letter-t', label: 'T (Editorial Initial)', shortLabel: 'T', category: 'text', previewText: 'T' },
  { id: 'letter-serif', label: 'T (Serif Bookplate)', shortLabel: 'Serif', category: 'retro', previewText: 'T' },
  { id: 'retro-stamp', label: 'T (Retro Stamp)', shortLabel: 'Stamp', category: 'retro', previewText: 'T' },
  { id: 'retro-pixel', label: 'T (8-Bit Pixel)', shortLabel: 'Pixel', category: 'retro', previewText: 'T' },
  { id: 'retro-crt', label: 'T (Retro Scan)', shortLabel: 'Scan', category: 'retro', previewText: 'T' },
  { id: 'retro-keycap', label: 'T (Keycap)', shortLabel: 'Keycap', category: 'retro', previewText: 'T' },
  { id: 'dynamic-theme', label: 'Dynamic Theme Ring (Auto-Sync)', shortLabel: 'Ring', category: 'circle' },
  { id: 'text-dot', label: 'T • (Minimalist Initial)', shortLabel: 'T•', category: 'text', previewText: 'T •' },
  { id: 'text-brackets', label: '[T] (Brutalist Architectural)', shortLabel: '[T]', category: 'text', previewText: '[T]' },
  { id: 'text-terminal', label: '/// Taskify (Developer CLI)', shortLabel: '///', category: 'text', previewText: '///' },
  { id: 'text-spark', label: '✦ Taskify (Cosmic Monogram)', shortLabel: '✦', category: 'text', previewText: '✦' },
  { id: 'espresso-terracotta', label: 'Espresso Terracotta Ring', shortLabel: 'Terra', category: 'circle', outerColor: '#f26a36' },
  { id: 'kyoto-matcha', label: 'Kyoto Matcha Ring', shortLabel: 'Matcha', category: 'circle', outerColor: '#84cc16' },
  { id: 'lavender-mist', label: 'Lavender Mist Ring', shortLabel: 'Lilac', category: 'circle', outerColor: '#c084fc' },
  { id: 'nordic-sky', label: 'Nordic Frost Sky Ring', shortLabel: 'Sky', category: 'circle', outerColor: '#38bdf8' },
  { id: 'molten-amber', label: 'Molten Sahara Amber Ring', shortLabel: 'Amber', category: 'circle', outerColor: '#f59e0b' },
  { id: 'minimal-obsidian', label: 'Monochrome Obsidian Ring', shortLabel: 'Mono', category: 'circle', outerColor: '#ffffff' },
];

/**
 * Dynamically updates the browser tab favicon (Chrome, Safari, Firefox, Edge)
 * to mirror the user's chosen aesthetic and active theme color.
 */
export function syncAppFavicon(
  aesthetic: AppAesthetic,
  activeThemePrimaryColor = '#f26a36',
  activeThemeCanvasColor = '#160f0d'
) {
  if (typeof document === 'undefined') return;

  // Always keep mobile browser/PWA theme-color synced with the active theme canvas
  try {
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = activeThemeCanvasColor;
  } catch {
    // Ignore DOM meta update failures
  }

  if (Capacitor.isNativePlatform()) return;

  let outerColor = activeThemePrimaryColor;

  if (aesthetic === 'espresso-terracotta') outerColor = '#f26a36';
  else if (aesthetic === 'kyoto-matcha') outerColor = '#84cc16';
  else if (aesthetic === 'lavender-mist') outerColor = '#c084fc';
  else if (aesthetic === 'nordic-sky') outerColor = '#38bdf8';
  else if (aesthetic === 'molten-amber') outerColor = '#f59e0b';
  else if (aesthetic === 'minimal-obsidian') outerColor = '#ffffff';

  let svgContent: string;

  if (aesthetic === 'text-dot') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="24" fill="${activeThemeCanvasColor}"/>
      <rect x="4" y="4" width="92" height="92" rx="20" fill="none" stroke="${activeThemePrimaryColor}" stroke-opacity="0.35" stroke-width="3"/>
      <text x="44" y="68" font-family="-apple-system, system-ui, sans-serif" font-weight="900" font-size="54" text-anchor="middle" fill="#ffffff">T</text>
      <circle cx="68" cy="62" r="7" fill="${activeThemePrimaryColor}"/>
    </svg>`;
  } else if (aesthetic === 'text-caps') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="24" fill="${activeThemeCanvasColor}"/>
      <rect x="4" y="4" width="92" height="92" rx="20" fill="none" stroke="${activeThemePrimaryColor}" stroke-opacity="0.42" stroke-width="4"/>
      <text x="50" y="65" font-family="-apple-system, system-ui, sans-serif" font-weight="900" font-size="44" text-anchor="middle" fill="${activeThemePrimaryColor}">TK</text>
    </svg>`;
  } else if (aesthetic === 'letter-t') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect x="4" y="4" width="92" height="92" rx="22" fill="${activeThemeCanvasColor}" stroke="${activeThemePrimaryColor}" stroke-width="4" stroke-opacity="0.45"/>
      <path d="M26 28H74V40H56V74H44V40H26V28Z" fill="#ffffff"/>
      <rect x="28" y="80" width="44" height="6" rx="3" fill="${activeThemePrimaryColor}"/>
    </svg>`;
  } else if (aesthetic === 'letter-serif') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect x="4" y="4" width="92" height="92" rx="14" fill="${activeThemeCanvasColor}" stroke="${activeThemePrimaryColor}" stroke-width="4"/>
      <rect x="12" y="12" width="76" height="76" rx="9" fill="none" stroke="${activeThemePrimaryColor}" stroke-width="1.5" stroke-opacity="0.55"/>
      <text x="50" y="72" text-anchor="middle" fill="#ffffff" font-family="Georgia, serif" font-weight="700" font-size="64">T</text>
    </svg>`;
  } else if (aesthetic === 'retro-stamp') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect x="12" y="12" width="80" height="80" rx="18" fill="${activeThemePrimaryColor}"/>
      <rect x="6" y="6" width="80" height="80" rx="18" fill="${activeThemeCanvasColor}" stroke="#ffffff" stroke-width="4"/>
      <path d="M24 27H68V39H52V68H40V39H24V27Z" fill="${activeThemePrimaryColor}"/>
    </svg>`;
  } else if (aesthetic === 'retro-pixel') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect x="4" y="4" width="92" height="92" rx="16" fill="${activeThemeCanvasColor}" stroke="${activeThemePrimaryColor}" stroke-width="4" stroke-opacity="0.5"/>
      <rect x="20" y="22" width="60" height="12" fill="${activeThemePrimaryColor}"/>
      <rect x="20" y="34" width="12" height="6" fill="#ffffff"/>
      <rect x="68" y="34" width="12" height="6" fill="#ffffff"/>
      <rect x="44" y="34" width="12" height="44" fill="#ffffff"/>
      <rect x="38" y="72" width="24" height="6" fill="${activeThemePrimaryColor}"/>
    </svg>`;
  } else if (aesthetic === 'retro-crt') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="22" fill="${activeThemeCanvasColor}"/>
      <circle cx="50" cy="50" r="38" fill="${activeThemePrimaryColor}"/>
      <rect x="10" y="44" width="80" height="4" fill="${activeThemeCanvasColor}"/>
      <rect x="10" y="54" width="80" height="5" fill="${activeThemeCanvasColor}"/>
      <rect x="12" y="65" width="76" height="6" fill="${activeThemeCanvasColor}"/>
      <path d="M29 29H71V40H56V70H44V40H29V29Z" fill="#ffffff"/>
    </svg>`;
  } else if (aesthetic === 'retro-keycap') {
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect x="6" y="6" width="88" height="88" rx="20" fill="${activeThemePrimaryColor}" fill-opacity="0.28" stroke="${activeThemePrimaryColor}" stroke-width="3.5"/>
      <rect x="14" y="10" width="72" height="68" rx="14" fill="${activeThemeCanvasColor}" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2.5"/>
      <text x="50" y="57" text-anchor="middle" fill="#ffffff" font-family="ui-monospace, monospace" font-weight="800" font-size="46">T</text>
      <rect x="34" y="64" width="32" height="4" rx="2" fill="${activeThemePrimaryColor}"/>
    </svg>`;
  } else if (aesthetic.startsWith('text-')) {
    let glyph = 'T';
    if (aesthetic === 'text-brackets') glyph = '[T]';
    else if (aesthetic === 'text-terminal') glyph = '///';
    else if (aesthetic === 'text-spark') glyph = '✦';

    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="24" fill="${activeThemeCanvasColor}"/>
      <text x="50" y="${glyph.length > 2 ? '60' : '68'}" font-family="-apple-system, system-ui, sans-serif" font-weight="900" font-size="${glyph.length > 2 ? '42' : '56'}" text-anchor="middle" fill="${activeThemePrimaryColor}">${glyph}</text>
    </svg>`;
  } else {
    // Concentric circular squircle app icon standard
    svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="24" fill="${activeThemeCanvasColor}"/>
      <circle cx="50" cy="50" r="38" fill="${outerColor}"/>
      <circle cx="50" cy="50" r="17" fill="${aesthetic === 'minimal-obsidian' ? activeThemeCanvasColor : '#ffffff'}"/>
    </svg>`;
  }

  const encoded = `data:image/svg+xml,${encodeURIComponent(svgContent.trim())}`;
  
  // 1. Update all favicon and touch icon links in document head by removing old elements and appending fresh ones
  const replaceFaviconLinks = (href: string, isSvg = true) => {
    try {
      const existing = document.querySelectorAll<HTMLLinkElement>("link[rel*='icon'], link[rel='apple-touch-icon']");
      existing.forEach((el) => el.parentNode?.removeChild(el));

      const linkIcon = document.createElement('link');
      linkIcon.rel = 'icon';
      linkIcon.type = isSvg ? 'image/svg+xml' : 'image/png';
      linkIcon.href = href;
      document.head.appendChild(linkIcon);

      const linkShortcut = document.createElement('link');
      linkShortcut.rel = 'shortcut icon';
      linkShortcut.type = isSvg ? 'image/svg+xml' : 'image/png';
      linkShortcut.href = href;
      document.head.appendChild(linkShortcut);

      const linkApple = document.createElement('link');
      linkApple.rel = 'apple-touch-icon';
      linkApple.href = href;
      document.head.appendChild(linkApple);
    } catch {
      // Ignore DOM link replacement failures
    }
  };

  replaceFaviconLinks(encoded, true);

  // 2. Render to PNG for maximum cross-browser favicon compatibility and dispatch to Electron
  if (typeof window !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.onload = () => {
        if (ctx) {
          ctx.clearRect(0, 0, 128, 128);
          ctx.drawImage(img, 0, 0, 128, 128);
          const pngUrl = canvas.toDataURL('image/png');
          replaceFaviconLinks(pngUrl, false);
          if (window.electronAPI?.setAppIcon) {
            window.electronAPI.setAppIcon(pngUrl);
          }
        }
      };
      img.src = encoded;
    } catch {
      // Ignore rasterization errors in unsupported environments
    }
  }
}
