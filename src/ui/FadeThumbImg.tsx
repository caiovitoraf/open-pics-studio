import { useState } from 'react';

/** Look/catalog thumbnail that fades in once decoded (no flash of a half-drawn image). */
export function FadeThumbImg({ src, lazy = true }: { src: string; lazy?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={src}
      alt=""
      loading={lazy ? 'lazy' : undefined}
      draggable={false}
      ref={(el) => {
        if (el?.complete && !loaded) setLoaded(true);
      }}
      onLoad={() => setLoaded(true)}
      className={`h-full w-full object-cover transition-opacity duration-150 motion-reduce:transition-none ${
        loaded ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
}
