import React from 'react';
import { APP_NAME } from '@/lib/brand';

export type BrandLogoSize = 'sm' | 'md' | 'lg' | 'xl';

interface BrandLogoProps {
  logoUrl?: string | null;
  businessName?: string | null;
  size?: BrandLogoSize;
  className?: string;
}

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  sm: 'w-11 h-11 rounded-xl',
  md: 'w-12 h-12 rounded-2xl',
  lg: 'w-16 h-16 rounded-2xl',
  xl: 'w-20 h-20 rounded-2xl',
};

const ICON_SIZES: Record<BrandLogoSize, string> = {
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
  lg: 'w-8 h-8',
  xl: 'w-10 h-10',
};

export default function BrandLogo({
  logoUrl,
  businessName,
  size = 'md',
  className = '',
}: BrandLogoProps) {
  const altText = businessName?.trim() || APP_NAME;
  const hasCustomLogo = Boolean(logoUrl && logoUrl.trim().length > 0);

  return (
    <div
      className={`${SIZE_CLASSES[size]} ${
        hasCustomLogo
          ? 'p-0 bg-neutral-900 border border-amber-500/35'
          : 'bg-amber-500/10 border border-amber-500/30 text-amber-400'
      } flex items-center justify-center overflow-hidden shrink-0 shadow-lg shadow-amber-500/10 ${className}`}
    >
      {hasCustomLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl!}
          alt={altText}
          className="w-full h-full object-cover block"
        />
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={ICON_SIZES[size]}
          aria-hidden="true"
        >
          <circle cx="6" cy="6" r="3" />
          <path d="M8.12 8.12 12 12" />
          <path d="M20 4 8.12 15.88" />
          <circle cx="6" cy="18" r="3" />
          <path d="M14.8 14.8 20 20" />
        </svg>
      )}
    </div>
  );
}
