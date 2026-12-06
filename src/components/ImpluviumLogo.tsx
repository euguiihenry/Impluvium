interface ImpluviumLogoProps {
  size?: number;
  className?: string;
}

/**
 * Impluvium brand mark: a house (home) outline enclosing a heart at its center.
 */
export function ImpluviumLogo({ size = 20, className }: ImpluviumLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M3 10.5L12 3L21 10.5V19.5C21 20.3284 20.3284 21 19.5 21H4.5C3.67157 21 3 20.3284 3 19.5V10.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 17.6C12 17.6 8.2 15.2 8.2 12.6C8.2 11.4 9.1 10.5 10.2 10.5C11 10.5 11.6 10.9 12 11.5C12.4 10.9 13 10.5 13.8 10.5C14.9 10.5 15.8 11.4 15.8 12.6C15.8 15.2 12 17.6 12 17.6Z"
        fill="currentColor"
      />
    </svg>
  );
}
