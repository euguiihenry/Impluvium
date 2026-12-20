import { useEffect, useState, type CSSProperties } from 'react';

interface AvatarImgProps {
  src?: string | null;
  name: string;
  size?: number;
}

export function AvatarImg({ src, name, size }: AvatarImgProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeVar = size ? ({ '--sz': `${size}px` } as CSSProperties) : undefined;
  const sizeClass = size ? 'w-(--sz) h-(--sz)' : 'size-7';
  const initial = (name || '?')[0]?.toUpperCase() || '?';

  if (!src || failed) {
    return (
      <span
        style={sizeVar}
        aria-hidden="true"
        className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full bg-accent/20 text-xs font-semibold text-foreground`}
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      style={sizeVar}
      className={`${sizeClass} shrink-0 rounded-full object-cover`}
      referrerPolicy="no-referrer"
      loading="eager"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
