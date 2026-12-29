import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Clock, ChevronDown, Check, X } from 'lucide-react';
import { feedback } from '../../utils/feedback';
import { APPLE_SPRINGS } from '../../utils/motion';

interface CustomTimePickerProps {
  value?: string; // HH:MM e.g. "14:30"
  onChange: (timeStr: string) => void;
  className?: string;
  placeholder?: string;
  popoverClassName?: string;
  align?: 'left' | 'right' | 'auto';
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  placement: 'down' | 'up';
}

export const CustomTimePicker: React.FC<CustomTimePickerProps> = ({
  value = '',
  onChange,
  className = '',
  placeholder = 'Add deadline time',
  popoverClassName = '',
  align = 'auto',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Parse existing value or default to 09:00 AM (rounding minutes to nearest multiple of 5)
  const parseTime = (val: string) => {
    if (!val) return { hour12: 9, minute: 0, ampm: 'AM' as const };
    const [hStr, mStr] = val.split(':');
    let h = parseInt(hStr, 10) || 0;
    const rawM = parseInt(mStr, 10) || 0;
    const roundedM = Math.round(rawM / 5) * 5;
    if (roundedM >= 60) {
      h = (h + 1) % 24;
    }
    const m = roundedM % 60;
    const ampm = h >= 12 ? ('PM' as const) : ('AM' as const);
    const hour12 = h % 12 || 12;
    return { hour12, minute: m, ampm };
  };

  const parsed = parseTime(value);
  const [selectedHour, setSelectedHour] = useState(parsed.hour12);
  const [selectedMinute, setSelectedMinute] = useState(parsed.minute);
  const [selectedAmPm, setSelectedAmPm] = useState<'AM' | 'PM'>(parsed.ampm);

  // Calculate fixed viewport coordinates so popover opens freely outside overflow-hidden parents
  const updatePosition = useCallback(() => {
    const anchor = triggerRef.current || containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const margin = 10;

    const popoverWidth = Math.min(296, Math.max(240, viewportWidth - margin * 2));
    const estimatedHeight = 310;

    let left: number;
    if (align === 'right') {
      left = rect.right - popoverWidth;
    } else if (align === 'left') {
      left = rect.left;
    } else {
      const isRightSide = rect.left + rect.width / 2 > viewportWidth / 2;
      left = isRightSide || rect.left + popoverWidth > viewportWidth - margin
        ? rect.right - popoverWidth
        : rect.left;
    }
    left = Math.max(margin, Math.min(left, viewportWidth - popoverWidth - margin));

    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;

    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      const next: PopoverCoords = {
        bottom: Math.round(Math.max(margin, viewportHeight - rect.top + 6)),
        left: Math.round(left),
        width: Math.round(popoverWidth),
        placement: 'up',
      };
      setCoords((prev) =>
        prev &&
        prev.placement === next.placement &&
        prev.bottom === next.bottom &&
        prev.left === next.left &&
        prev.width === next.width
          ? prev
          : next
      );
    } else {
      const next: PopoverCoords = {
        top: Math.round(Math.max(margin, Math.min(rect.bottom + 6, viewportHeight - estimatedHeight - margin))),
        left: Math.round(left),
        width: Math.round(popoverWidth),
        placement: 'down',
      };
      setCoords((prev) =>
        prev &&
        prev.placement === next.placement &&
        prev.top === next.top &&
        prev.left === next.left &&
        prev.width === next.width
          ? prev
          : next
      );
    }
  }, [align]);

  // Sync internal state and calculate viewport position when opened, scrolled, or resized
  useEffect(() => {
    if (!isOpen) return;
    const p = parseTime(value);
    setSelectedHour(p.hour12);
    setSelectedMinute(p.minute);
    setSelectedAmPm(p.ampm);
    updatePosition();

    let rafId: number | null = null;
    const handleScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updatePosition();
      });
    };

    window.addEventListener('scroll', handleScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScrollOrResize, { capture: true });
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen, value, updatePosition]);

  // Click outside & Escape listener (checks both trigger container and portaled popover)
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent | PointerEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const formatDisplay = (t: string) => {
    if (!t) return placeholder;
    const [hStr, mStr] = t.split(':');
    const h = parseInt(hStr, 10);
    const m = mStr || '00';
    if (isNaN(h)) return t;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${h12}:${m.padStart(2, '0')} ${ampm}`;
  };

  const commitTime = (h12: number, min: number, ampm: 'AM' | 'PM') => {
    feedback.playClick();
    let h24 = h12 % 12;
    if (ampm === 'PM') h24 += 12;
    const timeStr = `${String(h24).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    onChange(timeStr);
  };

  const handleApply = () => {
    commitTime(selectedHour, selectedMinute, selectedAmPm);
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    feedback.playClick();
    onChange('');
    setIsOpen(false);
  };

  const presets = [
    { label: '09:00 AM', value: '09:00' },
    { label: '12:00 PM', value: '12:00' },
    { label: '03:00 PM', value: '15:00' },
    { label: '06:00 PM', value: '18:00' },
    { label: '09:00 PM', value: '21:00' },
  ];

  const hours = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const minutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  return (
    <div ref={containerRef} className={`relative select-none ${className}`}>
      {/* Trigger Button */}
      <div className="relative flex items-center w-full">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            if (!isOpen) updatePosition();
            setIsOpen((prev) => !prev);
          }}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          className={`w-full h-9 pl-3 ${value ? 'pr-12' : 'pr-3'} rounded-xl solid-input flex items-center justify-between text-xs font-medium text-white pressable gap-1.5 transition-colors cursor-pointer`}
        >
          <div className="flex items-center gap-2 truncate">
            <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span className={`font-mono tabular-nums ${value ? 'text-white font-semibold' : 'text-zinc-400'}`}>
              {formatDisplay(value)}
            </span>
          </div>
          {!value && (
            <ChevronDown
              className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-200 ${
                isOpen ? 'rotate-180 text-white' : ''
              }`}
            />
          )}
        </button>
        {value && (
          <div className="absolute right-2 flex items-center gap-0.5">
            <button
              type="button"
              onClick={handleClear}
              className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title="Clear time"
              aria-label="Clear time"
            >
              <X className="w-3 h-3" />
            </button>
            <ChevronDown
              className={`w-3.5 h-3.5 text-zinc-400 shrink-0 pointer-events-none transition-transform duration-200 ${
                isOpen ? 'rotate-180 text-white' : ''
              }`}
            />
          </div>
        )}
      </div>

      {/* Independent Floating Drum Dial Popover: Portaled to document.body (Zero parent clipping) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && coords && (
              <motion.div
                ref={popoverRef}
                role="dialog"
                aria-label="Select time"
                initial={{ opacity: 0, scale: 0.96, y: coords.placement === 'up' ? 6 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: coords.placement === 'up' ? 4 : -4 }}
                transition={APPLE_SPRINGS.snappy}
                className={`fixed z-[99999] rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.85)] p-3 flex flex-col gap-2.5 border max-h-[calc(100vh-20px)] overflow-y-auto no-scrollbar ${popoverClassName}`}
                style={{
                  top: coords.top !== undefined ? `${coords.top}px` : undefined,
                  bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
                  left: `${coords.left}px`,
                  width: `${coords.width}px`,
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-card)',
                }}
              >
                {/* Quick Presets Bar */}
                <div
                  className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 scroll-smooth"
                  style={{ touchAction: 'pan-x' }}
                  onWheel={(e) => {
                    if (e.deltaY !== 0) e.currentTarget.scrollLeft += e.deltaY;
                  }}
                >
                  {presets.map((p) => {
                    const isSelected = value === p.value;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => {
                          feedback.playClick();
                          onChange(p.value);
                          setIsOpen(false);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono shrink-0 pressable transition-colors border cursor-pointer ${
                          isSelected
                            ? 'font-bold'
                            : 'text-zinc-400 hover:text-white hover:bg-white/[0.06] border-white/5'
                        }`}
                        style={{
                          backgroundColor: isSelected ? 'var(--accent-primary)' : 'var(--bg-subtle)',
                          borderColor: isSelected ? 'var(--accent-primary)' : undefined,
                          color: isSelected ? 'var(--accent-foreground, #ffffff)' : undefined,
                        }}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {/* Time Preview Header & AM/PM Segmented Control */}
                <div
                  className="flex items-center justify-between p-2 rounded-xl border"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex items-baseline gap-1 font-mono text-lg font-black text-white pl-1 tabular-nums">
                    <span>{String(selectedHour).padStart(2, '0')}</span>
                    <span className="text-zinc-400">:</span>
                    <span>{String(selectedMinute).padStart(2, '0')}</span>
                  </div>

                  {/* AM / PM Segmented Switch */}
                  <div
                    className="flex items-center p-0.5 rounded-lg border"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-card)' }}
                  >
                    {(['AM', 'PM'] as const).map((period) => {
                      const active = selectedAmPm === period;
                      return (
                        <button
                          key={period}
                          type="button"
                          onClick={() => {
                            feedback.playClick();
                            setSelectedAmPm(period);
                          }}
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                            active ? 'shadow-sm' : 'text-zinc-400 hover:text-white'
                          }`}
                          style={{
                            backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                            color: active ? 'var(--accent-foreground, #ffffff)' : undefined,
                          }}
                        >
                          {period}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Dial Selectors: Hours & Minutes (Multiples of 5 only) */}
                <div className="grid grid-cols-2 gap-2 text-center">
                  {/* Hours Column */}
                  <div>
                    <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-zinc-500 block mb-1">
                      Hour
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {hours.map((h) => {
                        const isSelected = selectedHour === h;
                        return (
                          <button
                            key={h}
                            type="button"
                            onClick={() => {
                              feedback.playClick();
                              setSelectedHour(h);
                            }}
                            className={`h-7 rounded-lg text-[11px] font-mono font-medium transition-colors pressable flex items-center justify-center cursor-pointer ${
                              isSelected
                                ? 'font-bold'
                                : 'text-zinc-400 hover:text-white hover:bg-white/10'
                            }`}
                            style={{
                              backgroundColor: isSelected ? 'var(--accent-primary)' : 'var(--bg-subtle)',
                              color: isSelected ? 'var(--accent-foreground, #ffffff)' : undefined,
                            }}
                          >
                            {h}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Minutes Column (Strictly multiples of 5) */}
                  <div>
                    <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                      Minute
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {minutes.map((m) => {
                        const isSelected = selectedMinute === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              feedback.playClick();
                              setSelectedMinute(m);
                            }}
                            className={`h-7 rounded-lg text-[11px] font-mono font-medium transition-colors pressable flex items-center justify-center cursor-pointer ${
                              isSelected
                                ? 'font-bold'
                                : 'text-zinc-400 hover:text-white hover:bg-white/10'
                            }`}
                            style={{
                              backgroundColor: isSelected ? 'var(--accent-primary)' : 'var(--bg-subtle)',
                              color: isSelected ? 'var(--accent-foreground, #ffffff)' : undefined,
                            }}
                          >
                            {String(m).padStart(2, '0')}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="flex items-center justify-between pt-1.5 hairline-t">
                  <button
                    type="button"
                    onClick={handleClear}
                    className="text-[11px] font-medium text-zinc-400 hover:text-rose-400 pressable transition-colors cursor-pointer"
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    onClick={handleApply}
                    className="flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold shadow-md pressable transition-colors cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground, #ffffff)' }}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Set Time</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
