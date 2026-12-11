export interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * OpenPics mark: one stroke that is an open ring (the lens, "open") and a lowercase p
 * ("pics"), with one amber dot in the opening (the light coming in).
 * Same geometry as public/icon.svg and the PWA PNGs. The stroke uses currentColor; the dot is the
 * fixed brand amber (#f2b53a), never a theme variable, so the mark never changes colour.
 */
export function BrandMark({ size = 24, className = '' }: BrandMarkProps) {
  return (
    <svg width={size} height={size} viewBox="70 66 384 384" fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M146 420V212A116 116 0 0 1 278.1 97.1M377.7 203.9A116 116 0 0 1 146 212" stroke="currentColor" strokeWidth="48" strokeLinecap="round" />
      <circle cx="346.8" cy="132.9" r="40" fill="#f2b53a" />
    </svg>
  );
}
