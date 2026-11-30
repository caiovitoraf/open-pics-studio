export interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * OpenPics mark: an open ring (the lens, "open") and one amber dot (the light).
 * Same geometry as public/icon.svg and the PWA PNGs. Ring uses currentColor; the dot is the
 * fixed brand amber (#f2b53a), never a theme variable, so the mark never changes colour.
 */
export function BrandMark({ size = 24, className = '' }: BrandMarkProps) {
  return (
    <svg width={size} height={size} viewBox="70 102 344 344" fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M380 272A140 140 0 1 1 310 150.8" stroke="currentColor" strokeWidth="44" strokeLinecap="round" />
      <circle cx="361.2" cy="202" r="40" fill="#f2b53a" />
    </svg>
  );
}
