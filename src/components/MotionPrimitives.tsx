import type { ReactNode } from 'react';
import { LogoSlot } from './LogoSlot';

export const ATELIER_EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Compatibility adapter mapping legacy BrandLogoMark props onto the single-file DP Fashion LogoSlot.
 */
export function BrandLogoMark({
  logoImageUrl,
  brandName,
  size = 'md',
  surface = 'paper',
}: {
  logoImageUrl?: string;
  brandName: string;
  logoText?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'crest';
  surface?: 'paper' | 'ink';
}) {
  return (
    <LogoSlot
      logoImageUrl={logoImageUrl}
      brandName={brandName || 'DP FASHION'}
      surface={surface}
      size={size}
      showSubline={size === 'lg' || size === 'xl'}
    />
  );
}

/**
 * Pure CSS reveal wrapper (zero heavy JS animation library dependency).
 */
export function SectionReveal({
  children,
  className = '',
}: {
  children: ReactNode;
  variant?: 'rise' | 'editorial' | 'scale';
  delay?: number;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

export function StaggerGroup({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

export function ParallaxAtelierFrame({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`relative ${className}`}>{children}</div>;
}

/**
 * CSS-only 3D hover tilt showcase card wrapper (disabled automatically under prefers-reduced-motion).
 */
export function TiltShowcaseCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`dp-showcase-card ${className}`}>{children}</div>;
}
