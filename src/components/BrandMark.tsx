import appIcon from '../assets/app-icon.png';
import wordmarkDark from '../assets/wordmark-dark.png';
import wordmarkLight from '../assets/wordmark-light.png';

type BrandSize = 'sm' | 'md';

interface BrandWordmarkProps {
  size?: BrandSize;
  className?: string;
}

export function BrandWordmark({ size = 'md', className = '' }: BrandWordmarkProps) {
  const heightClass = size === 'sm' ? 'h-[12px]' : 'h-[17px] sm:h-[19px]';

  return (
    <span className={`inline-flex items-center shrink-0 ${className}`}>
      <img
        src={wordmarkLight}
        alt=""
        aria-hidden="true"
        className={`${heightClass} w-auto object-contain select-none dark:hidden`}
      />
      <img
        src={wordmarkDark}
        alt=""
        aria-hidden="true"
        className={`${heightClass} w-auto object-contain select-none hidden dark:block`}
      />
      <span className="sr-only">ChopSteaks</span>
    </span>
  );
}

interface BrandLockupProps {
  size?: BrandSize;
  className?: string;
}

export function BrandLockup({ size = 'md', className = '' }: BrandLockupProps) {
  const isSmall = size === 'sm';
  const iconClass = isSmall
    ? 'w-5 h-5 rounded-md bg-[#F5F4F0] ring-1 ring-[#3F1C16]/10 dark:ring-white/15 object-cover'
    : 'w-8 h-8 rounded-xl bg-[#F5F4F0] ring-1 ring-[#3F1C16]/10 dark:ring-white/15 shadow-sm shadow-[#3F1C16]/10 object-cover transition-transform duration-300 group-hover:scale-105';
  const gapClass = isSmall ? 'gap-2' : 'gap-2.5';

  return (
    <span className={`inline-flex items-center ${gapClass} ${className}`}>
      <img src={appIcon} alt="" aria-hidden="true" className={iconClass} />
      <BrandWordmark size={size} />
    </span>
  );
}
