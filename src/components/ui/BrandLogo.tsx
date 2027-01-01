import React from 'react';
import type { AppAesthetic } from '../../types';
import { useApp } from '../../context/AppContext';

export interface AppLogoMarkProps {
  aesthetic?: AppAesthetic;
  className?: string;
  size?: number;
}

export const AppLogoMark: React.FC<AppLogoMarkProps> = ({
  aesthetic: propAesthetic,
  className = '',
  size = 20,
}) => {
  const { settings } = useApp();
  const aesthetic = propAesthetic || settings.appAesthetic || 'text-caps';

  const getOuterCircleColor = () => {
    switch (aesthetic) {
      case 'espresso-terracotta':
        return '#f26a36';
      case 'kyoto-matcha':
        return '#84cc16';
      case 'lavender-mist':
        return '#c084fc';
      case 'nordic-sky':
        return '#38bdf8';
      case 'molten-amber':
        return '#f59e0b';
      case 'minimal-obsidian':
        return '#ffffff';
      case 'dynamic-theme':
      default:
        return 'var(--accent-primary)';
    }
  };

  const getInnerCircleColor = () => {
    if (aesthetic === 'minimal-obsidian') {
      return 'var(--bg-canvas)';
    }
    return '#ffffff';
  };

  if (aesthetic === 'text-brackets') {
    return (
      <div
        style={{
          width: size,
          height: size,
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'color-mix(in srgb, var(--accent-primary) 42%, transparent)',
          color: 'var(--accent-primary)',
        }}
        className={`rounded-[6px] border flex items-center justify-center font-mono font-black shrink-0 select-none shadow-sm ${className}`}
      >
        <span style={{ fontSize: Math.max(9, Math.round(size * 0.52)) }}>[T]</span>
      </div>
    );
  }

  if (aesthetic === 'text-terminal') {
    return (
      <div
        style={{
          width: size,
          height: size,
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'color-mix(in srgb, var(--accent-primary) 42%, transparent)',
        }}
        className={`rounded-[6px] border flex items-center justify-center font-mono font-black shrink-0 select-none shadow-sm ${className}`}
      >
        <span style={{ fontSize: Math.max(9, Math.round(size * 0.48)), color: 'var(--accent-primary)' }}>///</span>
      </div>
    );
  }

  if (aesthetic === 'text-spark') {
    return (
      <div
        style={{
          width: size,
          height: size,
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'color-mix(in srgb, var(--accent-primary) 42%, transparent)',
        }}
        className={`rounded-[6px] border flex items-center justify-center font-black shrink-0 select-none shadow-sm ${className}`}
      >
        <span style={{ fontSize: Math.max(10, Math.round(size * 0.6)), color: 'var(--accent-primary)' }}>✦</span>
      </div>
    );
  }

  if (aesthetic === 'text-dot') {
    return (
      <div
        style={{
          width: size,
          height: size,
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'color-mix(in srgb, var(--accent-primary) 42%, transparent)',
        }}
        className={`rounded-[6px] border flex items-center justify-center font-display font-black text-white shrink-0 select-none shadow-sm gap-0.5 ${className}`}
      >
        <span style={{ fontSize: Math.max(10, Math.round(size * 0.6)) }}>T</span>
        <span
          className="w-1 h-1 rounded-full shrink-0"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        />
      </div>
    );
  }

  if (aesthetic === 'text-caps') {
    return (
      <div
        style={{
          width: size,
          height: size,
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'color-mix(in srgb, var(--accent-primary) 42%, transparent)',
          color: 'var(--accent-primary)',
        }}
        className={`rounded-[6px] border flex items-center justify-center font-display font-black shrink-0 select-none shadow-sm ${className}`}
      >
        <span style={{ fontSize: Math.max(8, Math.round(size * 0.45)) }}>TK</span>
      </div>
    );
  }

  if (aesthetic === 'letter-t') {
    return (
      <svg style={{ width: size, height: size }} className={`shrink-0 select-none ${className}`} viewBox="0 0 100 100" fill="none">
        <rect x="4" y="4" width="92" height="92" rx="22" fill="var(--bg-canvas)" stroke="var(--accent-primary)" strokeWidth="4" strokeOpacity="0.45" />
        <path d="M26 28H74V40H56V74H44V40H26V28Z" fill="#ffffff" />
        <rect x="28" y="80" width="44" height="6" rx="3" fill="var(--accent-primary)" />
      </svg>
    );
  }

  if (aesthetic === 'letter-serif') {
    return (
      <svg style={{ width: size, height: size }} className={`shrink-0 select-none ${className}`} viewBox="0 0 100 100" fill="none">
        <rect x="4" y="4" width="92" height="92" rx="14" fill="var(--bg-canvas)" stroke="var(--accent-primary)" strokeWidth="4" />
        <rect x="12" y="12" width="76" height="76" rx="9" fill="none" stroke="var(--accent-primary)" strokeWidth="1.5" strokeOpacity="0.55" />
        <text x="50" y="72" textAnchor="middle" fill="#ffffff" fontFamily="Georgia, 'Instrument Serif', serif" fontWeight="700" fontSize="64">T</text>
      </svg>
    );
  }

  if (aesthetic === 'retro-stamp') {
    return (
      <svg style={{ width: size, height: size }} className={`shrink-0 select-none ${className}`} viewBox="0 0 100 100" fill="none">
        <rect x="12" y="12" width="80" height="80" rx="18" fill="var(--accent-primary)" />
        <rect x="6" y="6" width="80" height="80" rx="18" fill="var(--bg-canvas)" stroke="#ffffff" strokeWidth="4" />
        <path d="M24 27H68V39H52V68H40V39H24V27Z" fill="var(--accent-primary)" />
      </svg>
    );
  }

  if (aesthetic === 'retro-pixel') {
    return (
      <svg style={{ width: size, height: size }} className={`shrink-0 select-none ${className}`} viewBox="0 0 100 100" fill="none">
        <rect x="4" y="4" width="92" height="92" rx="16" fill="var(--bg-canvas)" stroke="var(--accent-primary)" strokeWidth="4" strokeOpacity="0.5" />
        <rect x="20" y="22" width="60" height="12" fill="var(--accent-primary)" />
        <rect x="20" y="34" width="12" height="6" fill="#ffffff" />
        <rect x="68" y="34" width="12" height="6" fill="#ffffff" />
        <rect x="44" y="34" width="12" height="44" fill="#ffffff" />
        <rect x="38" y="72" width="24" height="6" fill="var(--accent-primary)" />
      </svg>
    );
  }

  if (aesthetic === 'retro-crt') {
    return (
      <svg style={{ width: size, height: size }} className={`shrink-0 select-none ${className}`} viewBox="0 0 100 100" fill="none">
        <rect width="100" height="100" rx="22" fill="var(--bg-canvas)" />
        <circle cx="50" cy="50" r="38" fill="var(--accent-primary)" />
        <rect x="10" y="44" width="80" height="4" fill="var(--bg-canvas)" />
        <rect x="10" y="54" width="80" height="5" fill="var(--bg-canvas)" />
        <rect x="12" y="65" width="76" height="6" fill="var(--bg-canvas)" />
        <path d="M29 29H71V40H56V70H44V40H29V29Z" fill="#ffffff" />
      </svg>
    );
  }

  if (aesthetic === 'retro-keycap') {
    return (
      <svg style={{ width: size, height: size }} className={`shrink-0 select-none ${className}`} viewBox="0 0 100 100" fill="none">
        <rect x="6" y="6" width="88" height="88" rx="20" fill="var(--accent-primary)" fillOpacity="0.28" stroke="var(--accent-primary)" strokeWidth="3.5" />
        <rect x="14" y="10" width="72" height="68" rx="14" fill="var(--bg-canvas)" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="2.5" />
        <text x="50" y="57" textAnchor="middle" fill="#ffffff" fontFamily="ui-monospace, 'JetBrains Mono', monospace" fontWeight="800" fontSize="46">T</text>
        <rect x="34" y="64" width="32" height="4" rx="2" fill="var(--accent-primary)" />
      </svg>
    );
  }

  // Default: Concentric circular logo standard
  const outerColor = getOuterCircleColor();
  const innerColor = getInnerCircleColor();

  return (
    <svg
      style={{ width: size, height: size }}
      className={`shrink-0 select-none ${className}`}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="50" cy="50" r="44" fill={outerColor} />
      <circle cx="50" cy="50" r="20" fill={innerColor} />
    </svg>
  );
};

export interface BrandLogoProps {
  aesthetic?: AppAesthetic;
  className?: string;
  hideTextOnMobile?: boolean;
  showOnlyMark?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  aesthetic: propAesthetic,
  className = '',
  showOnlyMark = false,
}) => {
  const { settings } = useApp();
  const aesthetic = propAesthetic || settings.appAesthetic || 'text-caps';

  if (showOnlyMark) {
    return <AppLogoMark aesthetic={aesthetic} className={className} size={22} />;
  }

  // Text-based minimalist aesthetics
  if (aesthetic === 'text-dot') {
    return (
      <div className={`flex items-center gap-1.5 select-none ${className}`}>
        <span className="font-display font-black text-lg sm:text-xl text-white tracking-[-0.04em] leading-none">
          Taskify
        </span>
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        />
      </div>
    );
  }

  if (aesthetic === 'text-brackets') {
    return (
      <div className={`flex items-center gap-2 select-none ${className}`}>
        <div className="flex items-center font-mono text-zinc-400 font-bold text-sm sm:text-base">
          <span>[</span>
          <span style={{ color: 'var(--accent-primary)' }} className="font-black">T</span>
          <span>]</span>
        </div>
        <span className="font-display font-black text-lg sm:text-xl text-white tracking-[-0.04em] leading-none">
          Taskify
        </span>
      </div>
    );
  }

  if (aesthetic === 'text-caps') {
    return (
      <div className={`flex items-center gap-1.5 select-none ${className}`}>
        <span className="font-display font-black text-xs sm:text-sm text-white tracking-[0.22em] uppercase leading-none">
          TASKIFY
        </span>
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        />
      </div>
    );
  }

  if (aesthetic === 'text-terminal') {
    return (
      <div className={`flex items-center gap-2 select-none font-mono ${className}`}>
        <span
          className="text-xs sm:text-sm font-bold tracking-tighter"
          style={{ color: 'var(--accent-primary)' }}
        >
          ///
        </span>
        <span className="font-display font-black text-lg sm:text-xl text-white tracking-[-0.04em] leading-none">
          Taskify
        </span>
      </div>
    );
  }

  if (aesthetic === 'text-spark') {
    return (
      <div className={`flex items-center gap-2 select-none ${className}`}>
        <span
          className="text-sm sm:text-base leading-none"
          style={{ color: 'var(--accent-primary)' }}
        >
          ✦
        </span>
        <span className="font-display font-black text-lg sm:text-xl text-white tracking-[-0.04em] leading-none">
          Taskify
        </span>
      </div>
    );
  }

  // Concentric circle aesthetics
  return (
    <div className={`flex items-center gap-2 select-none ${className}`}>
      <AppLogoMark aesthetic={aesthetic} size={20} />
      <span className="font-display font-black text-lg sm:text-xl text-white tracking-[-0.04em] leading-none">
        Taskify
      </span>
    </div>
  );
};
