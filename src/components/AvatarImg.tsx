import { useEffect, useState } from 'react';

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

  const sizeStyle = size ? { width: `${size}px`, height: `${size}px` } : undefined;
  const initial = (name || '?')[0]?.toUpperCase() || '?';

  if (!src || failed) {
    return (
      <span className="cal-avatar-fallback" style={sizeStyle} aria-hidden="true">
        {initial}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      className="cal-avatar"
      style={sizeStyle}
      referrerPolicy="no-referrer"
      loading="eager"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
