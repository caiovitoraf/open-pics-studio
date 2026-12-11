import { useId } from 'react';

export interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * OpenPics mark: a square (the photo) and a circle (the lens, the style) overlapping; where they
 * meet is the one amber area, a style applied over the photo. No letters.
 * Same geometry as public/icon.svg and the PWA PNGs. Strokes use currentColor; the overlap is the
 * fixed brand amber (#f2b53a), never a theme variable, so the mark never changes colour.
 */
export function BrandMark({ size = 24, className = '' }: BrandMarkProps) {
  const clipId = `brand-photo-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="80 80 352 352" fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <clipPath id={clipId}>
          <rect x="116" y="196" width="200" height="200" rx="32" />
        </clipPath>
      </defs>
      <circle cx="296" cy="216" r="100" fill="#f2b53a" clipPath={`url(#${clipId})`} />
      <rect x="116" y="196" width="200" height="200" rx="32" stroke="currentColor" strokeWidth="44" />
      <circle cx="296" cy="216" r="100" stroke="currentColor" strokeWidth="44" />
    </svg>
  );
}
