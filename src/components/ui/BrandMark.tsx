export interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * 01 · Flux Iris — OpenPics Studio brand mark.
 * Uses currentColor for the opposing optical shutter arcs and var(--accent) for the luminous core,
 * staying in sync with the dynamic Kino Flux chameleon atmosphere and manual accent presets.
 */
export function BrandMark({ size = 24, className = '' }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M11.5 28.5C9.4 22.1 12.6 15 18.8 12.4C24.5 10 31.1 11.9 34.7 16.8"
        stroke="currentColor"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M36.5 19.5C38.6 25.9 35.4 33 29.2 35.6C23.5 38 16.9 36.1 13.3 31.2"
        stroke="currentColor"
        strokeWidth="4.2"
        strokeLinecap="round"
        opacity="0.52"
      />
      <circle
        cx="24"
        cy="24"
        r="9.5"
        stroke="var(--accent)"
        strokeWidth="1.5"
        opacity="0.48"
      />
      <circle cx="24" cy="24" r="5.2" fill="var(--accent)" />
    </svg>
  );
}
