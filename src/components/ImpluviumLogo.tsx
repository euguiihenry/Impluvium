interface ImpluviumLogoProps {
  size?: number;
  className?: string;
}

/**
 * Impluvium brand mark: exact Monument Valley / Material You squircle icon.
 */
export function ImpluviumLogo({ size = 24, className }: ImpluviumLogoProps) {
  return (
    <img
      src="/impluvium-icon.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      className={className}
      style={{
        display: 'block',
        width: size,
        height: size,
        objectFit: 'contain',
        borderRadius: '24%',
      }}
    />
  );
}
