import { useEffect, useState } from 'react';

export interface LogoSlotProps {
  logoImageUrl?: string;
  brandName?: string;
  subline?: string;
  surface?: 'paper' | 'ink';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showSubline?: boolean;
  className?: string;
}

/**
 * Single-file modular Logo Slot for DP Fashion (New Digital Point).
 * Faithful vector rendering of the faceted "dp" mark with floating pixel accents,
 * paired with "DP FASHION" editorial serif typography.
 * Keeping the logo in one dedicated file allows effortless swapping later.
 */
export function LogoSlot({
  logoImageUrl,
  brandName = 'DP FASHION',
  subline = 'New Digital Point',
  surface = 'paper',
  size = 'md',
  showSubline = true,
  className = '',
}: LogoSlotProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const hasCustomUpload = Boolean(
    logoImageUrl &&
      !logoImageUrl.includes('fuglu_crest_logo') &&
      (logoImageUrl.startsWith('http') ||
        logoImageUrl.startsWith('data:image/') ||
        logoImageUrl.startsWith('/uploads/') ||
        logoImageUrl.startsWith('/src/assets/images/'))
  );

  useEffect(() => {
    setImgFailed(false);
  }, [logoImageUrl]);

  const markDims =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'xl'
        ? 'w-14 h-14'
        : size === 'lg'
          ? 'w-11 h-11'
          : 'w-9 h-9';

  const titleClass =
    size === 'sm'
      ? 'text-sm'
      : size === 'xl'
        ? 'text-xl sm:text-2xl'
        : size === 'lg'
          ? 'text-lg sm:text-xl'
          : 'text-base';

  const isInk = surface === 'ink';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      {hasCustomUpload && logoImageUrl && !imgFailed ? (
        <span
          className={`${markDims} rounded-lg overflow-hidden shrink-0 inline-flex items-center justify-center border ${
            isInk ? 'border-dp-on-dark/20 bg-dp-on-dark' : 'border-dp-ink/12 bg-dp-paper-elevated'
          }`}
        >
          <img
            src={logoImageUrl}
            alt={brandName}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain"
          />
        </span>
      ) : (
        <span
          className={`${markDims} shrink-0 inline-flex items-center justify-center`}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 120 96"
            className="w-full h-full"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="dpFacetLeft" x1="16" y1="8" x2="62" y2="80" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#EF5B35" />
                <stop offset="35%" stopColor="#0E88B8" />
                <stop offset="70%" stopColor="#3B9B54" />
                <stop offset="100%" stopColor="#F5B82E" />
              </linearGradient>
              <linearGradient id="dpFacetRight" x1="60" y1="14" x2="104" y2="86" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F5B82E" />
                <stop offset="38%" stopColor="#0E88B8" />
                <stop offset="72%" stopColor="#269A64" />
                <stop offset="100%" stopColor="#E64B35" />
              </linearGradient>
            </defs>

            {/* Top-left floating pixel squares */}
            <rect x="11" y="21" width="6" height="6" rx="1" fill="#F5B82E" />
            <rect x="19" y="14" width="4.5" height="4.5" rx="0.8" fill="#E64B35" />
            <rect x="9" y="10" width="3.5" height="3.5" rx="0.6" fill="#269A64" />

            {/* Stylized 'd' with ascender & inner cutout */}
            <path
              d="M52 10C56.4 10 60 13.6 60 18V51C60 64.25 49.25 75 36 75C22.75 75 12 64.25 12 51C12 37.75 22.75 27 36 27C41.8 27 47.1 29.05 51.25 32.45V18C51.25 13.6 52 10 52 10Z"
              fill="url(#dpFacetLeft)"
            />
            <polygon points="35,28 58,34 45,45" fill="#E64B35" opacity="0.88" />
            <polygon points="13,52 29,68 18,69" fill="#269A64" opacity="0.9" />
            <polygon points="48,48 60,52 50,71" fill="#F5B82E" opacity="0.86" />
            <circle cx="36" cy="51" r="10.5" fill={isInk ? 'var(--dp-ink)' : 'var(--dp-paper)'} />

            {/* Stylized 'p' with descender & inner cutout */}
            <path
              d="M60 45C60 31.75 70.75 21 84 21C97.25 21 108 31.75 108 45C108 58.25 97.25 69 84 69C78.2 69 72.9 66.95 68.75 63.55V78C68.75 82.4 65.15 86 60.75 86H60V45Z"
              fill="url(#dpFacetRight)"
            />
            <polygon points="62,45 78,24 91,34" fill="#0E88B8" opacity="0.88" />
            <polygon points="84,21 106,36 93,43" fill="#F5B82E" opacity="0.88" />
            <polygon points="71,62 96,56 87,69" fill="#E64B35" opacity="0.9" />
            <circle cx="84" cy="45" r="10.5" fill={isInk ? 'var(--dp-ink)' : 'var(--dp-paper)'} />
            <circle cx="84" cy="45" r="5.5" fill="#269A64" />

            {/* Bottom-right floating pixel squares */}
            <rect x="97" y="69" width="6" height="6" rx="1" fill="#0E88B8" />
            <rect x="105" y="63" width="4.5" height="4.5" rx="0.8" fill="#F5B82E" />
            <rect x="105" y="75" width="4" height="4" rx="0.8" fill="#E64B35" />
          </svg>
        </span>
      )}

      <span className="flex flex-col leading-none text-left min-w-0">
        <span
          className={`font-display font-semibold tracking-[0.06em] whitespace-nowrap ${titleClass} ${
            isInk ? 'text-dp-on-dark' : 'text-dp-ink'
          }`}
        >
          {brandName}
        </span>
        {showSubline && subline && (
          <span
            className={`font-sans-ui text-[10px] tracking-[0.18em] uppercase mt-0.5 whitespace-nowrap ${
              isInk ? 'text-dp-accent-dark' : 'text-dp-accent-deep'
            }`}
          >
            {subline}
          </span>
        )}
      </span>
    </span>
  );
}
