import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';

interface MediaImageProps {
  src: string;
  secondarySrc?: string;
  alt: string;
  className?: string;
  aspectClass?: string;
  imgClassName?: string;
  zoomOnHover?: boolean;
  surface?: 'ivory' | 'dark' | 'paper' | 'ink';
  priority?: boolean;
  sizes?: string;
  width?: number;
  height?: number;
}

export function MediaImage({
  src,
  secondarySrc,
  alt,
  className = '',
  aspectClass = 'aspect-[4/5]',
  imgClassName = '',
  zoomOnHover = false,
  surface = 'paper',
  priority = false,
  width = 800,
  height = 1000,
}: MediaImageProps) {
  const [failed, setFailed] = useState(false);
  const [secondaryFailed, setSecondaryFailed] = useState(false);
  const [hoverActivated, setHoverActivated] = useState(false);

  useEffect(() => {
    setFailed(false);
    setSecondaryFailed(false);
  }, [src, secondarySrc]);

  const isDark = surface === 'dark' || surface === 'ink';

  const fallbackBg = isDark
    ? 'bg-dp-ink border border-dp-on-dark/12 text-dp-on-dark/80'
    : 'bg-dp-paper-muted border border-dp-ink/10 text-dp-ink/80';

  const containerBg = isDark ? 'bg-dp-ink' : 'bg-dp-paper-muted';

  if (!src || failed) {
    return (
      <div
        className={`${aspectClass} w-full ${fallbackBg} flex flex-col items-center justify-center p-4 text-center ${className}`}
      >
        <Sparkles className="w-5 h-5 text-dp-accent mb-2" aria-hidden="true" />
        <span className="font-display text-sm tracking-wide">{alt}</span>
      </div>
    );
  }

  const hasValidSecondary = Boolean(secondarySrc && secondarySrc !== src && !secondaryFailed);

  return (
    <div
      onMouseEnter={hasValidSecondary && !hoverActivated ? () => setHoverActivated(true) : undefined}
      onFocus={hasValidSecondary && !hoverActivated ? () => setHoverActivated(true) : undefined}
      className={`${aspectClass} relative w-full overflow-hidden ${containerBg} ${className}`}
    >
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding={priority ? 'sync' : 'async'}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          zoomOnHover ? 'group-hover:scale-[1.04]' : ''
        } ${hasValidSecondary && hoverActivated ? 'group-hover:opacity-0' : ''} ${imgClassName}`}
      />
      {hasValidSecondary && hoverActivated && secondarySrc && (
        <img
          src={secondarySrc}
          alt=""
          aria-hidden="true"
          width={width}
          height={height}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setSecondaryFailed(true)}
          className="absolute inset-0 w-full h-full object-cover opacity-0 scale-[1.02] group-hover:opacity-100 group-hover:scale-100 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-none"
        />
      )}
    </div>
  );
}
