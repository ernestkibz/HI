import React from 'react';

interface HiLogoProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  showWordmark?: boolean;
}

export const HiLogo: React.FC<HiLogoProps> = ({
  size = 'md',
  inverted = false,
  showWordmark = false,
}) => {
  const markSize =
    size === 'sm' ? 'h-6 w-6 text-[12px]' : size === 'lg' ? 'h-9 w-9 text-[18px]' : 'h-7 w-7 text-[14px]';

  return (
    <span
      className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${
        inverted ? 'text-[#edf2fa]' : 'text-[#081224] dark:text-[#edf2fa]'
      }`}
    >
      <span
        className={`relative inline-flex items-center justify-center font-display leading-none tracking-tight ${markSize} ${
          inverted
            ? 'bg-[#edf2fa] text-[#05080f]'
            : 'bg-[#0a1426] text-[#edf2fa] dark:bg-[#1d4ed8] dark:text-[#ffffff]'
        }`}
        aria-hidden="true"
      >
        <span className="font-extrabold">H</span>
        <span className="font-semibold text-[0.72em] ml-[0.5px] translate-y-[0.75px]">i</span>
        <span
          className={`absolute bottom-0 right-0 h-[4px] w-[4px] ${
            inverted ? 'bg-[#38bdf8]' : 'bg-[#38bdf8]'
          }`}
        />
      </span>
      {showWordmark && (
        <span
          className={`font-display leading-none uppercase tracking-[0.14em] ${
            size === 'lg' ? 'text-[14px]' : size === 'sm' ? 'text-[10.5px]' : 'text-[12px]'
          }`}
        >
          <span className="font-extrabold">Human</span>
          <span
            className={
              inverted
                ? 'font-normal text-[#8ea4c6]'
                : 'font-normal text-[#465a78] dark:text-[#8ea4c6]'
            }
          >
            {' '}
            Intelligence
          </span>
        </span>
      )}
    </span>
  );
};

export const HiCenterEmblem: React.FC<{ className?: string; inverted?: boolean }> = ({
  className = '',
  inverted = false,
}) => (
  <span
    className={`inline-flex flex-col items-center justify-center select-none ${
      inverted ? 'text-[#edf2fa]' : 'text-[#081224] dark:text-[#edf2fa]'
    } ${className}`}
  >
    <span
      className={`relative inline-flex h-9 w-9 items-center justify-center font-display leading-none ${
        inverted
          ? 'bg-[#edf2fa] text-[#05080f]'
          : 'bg-[#0a1426] text-[#edf2fa] dark:bg-[#1d4ed8] dark:text-[#ffffff]'
      }`}
      aria-hidden="true"
    >
      <span className="text-[19px] font-extrabold">H</span>
      <span className="text-[13.5px] font-semibold ml-[0.5px] translate-y-[0.75px]">i</span>
      <span className="absolute bottom-0 right-0 h-[5px] w-[5px] bg-[#38bdf8]" />
    </span>
    <span
      className={`mt-1.5 font-display text-[8.5px] font-bold uppercase tracking-[0.26em] leading-none ${
        inverted ? 'text-[#8ea4c6]' : 'text-[#465a78] dark:text-[#8ea4c6]'
      }`}
    >
      Human Intelligence
    </span>
  </span>
);
