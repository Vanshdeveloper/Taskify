import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'subtle' | 'standard' | 'prominent';
  size?: 'sm' | 'md' | 'icon';
}

const BUTTON_VARIANTS: Record<'subtle' | 'standard' | 'prominent', string> = {
  subtle:
    'glass-expo-pill text-zinc-200 hover:text-white border-white/12',
  standard:
    'glass-expo-interactive text-white border-white/16',
  prominent:
    'glass-expo-accent text-white font-bold border-white/30',
};

const BUTTON_SIZES: Record<'sm' | 'md' | 'icon', string> = {
  sm: 'h-8 px-3 rounded-full text-xs gap-1.5',
  md: 'h-10 px-4 rounded-2xl text-xs font-semibold gap-2',
  icon: 'w-9 h-9 rounded-full justify-center',
};

export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  ({ variant = 'standard', size = 'md', type = 'button', className, children, ...rest }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'relative inline-flex items-center justify-center border select-none cursor-pointer touch-manipulation glassy-pressable',
          BUTTON_VARIANTS[variant],
          BUTTON_SIZES[size],
          className
        )}
        {...rest}
      >
        {children}
      </button>
    );
  }
);

GlassButton.displayName = 'GlassButton';
