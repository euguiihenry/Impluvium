import { cn } from '../lib/utils';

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
      className={cn('block shrink-0 object-contain rounded-[24%]', className)}
    />
  );
}
