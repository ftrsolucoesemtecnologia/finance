import React from 'react';

interface BrandLogoProps {
  variant?: 'icon' | 'compact' | 'full';
  size?: 'sm' | 'md' | 'lg';
  forceLight?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'compact',
  size = 'md',
  forceLight = false,
  className = '',
}) => {
  if (variant === 'full') {
    const heightClass = size === 'sm' ? 'h-7' : size === 'lg' ? 'h-12' : 'h-9';
    return (
      <div className={`inline-flex items-center shrink-0 ${className}`}>
        <img
          src="/assets/ftr-logo-full.png"
          alt="FTR Soluções em Tecnologia"
          referrerPolicy="no-referrer"
          className={`${heightClass} w-auto object-contain ${forceLight ? 'block' : 'block dark:hidden'}`}
        />
        {!forceLight && (
          <img
            src="/assets/ftr-logo-full-dark.png"
            alt="FTR Soluções em Tecnologia"
            referrerPolicy="no-referrer"
            className={`${heightClass} w-auto object-contain hidden dark:block`}
          />
        )}
      </div>
    );
  }

  const iconBoxClass =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg p-1'
      : size === 'lg'
      ? 'w-16 h-16 rounded-2xl p-2'
      : 'w-10 h-10 rounded-xl p-1.5';

  const iconEl = (
    <div
      className={`${iconBoxClass} bg-white dark:bg-[#0c1f36] border border-slate-200/90 dark:border-cyan-400/20 flex items-center justify-center shadow-xs shrink-0`}
    >
      <img
        src="/assets/ftr-icon.png"
        alt="FTR Finance"
        referrerPolicy="no-referrer"
        className={`w-full h-full object-contain ${forceLight ? 'block' : 'block dark:hidden'}`}
      />
      {!forceLight && (
        <img
          src="/assets/ftr-icon-dark.png"
          alt="FTR Finance"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain hidden dark:block"
        />
      )}
    </div>
  );

  if (variant === 'icon') {
    return <div className={`inline-flex items-center justify-center shrink-0 ${className}`}>{iconEl}</div>;
  }

  return (
    <div className={`flex items-center gap-3 min-w-0 shrink-0 ${className}`}>
      {iconEl}
      <div className="leading-tight">
        <span className="font-extrabold text-base tracking-tight text-[#081830] dark:text-white block whitespace-nowrap">
          FTR
        </span>
        <span className="block text-[10px] uppercase tracking-[0.22em] text-brand-600 dark:text-brand-400 font-bold -mt-0.5 whitespace-nowrap">
          FINANCE
        </span>
      </div>
    </div>
  );
};
