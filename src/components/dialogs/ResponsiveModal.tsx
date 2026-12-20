import type { ReactNode } from 'react';
import { Drawer, Modal } from '@heroui/react';
import { useIsMobile } from '../../hooks/useIsMobile';
import { cn } from '../../lib/utils';

export type ResponsiveModalSize = 'sm' | 'md' | 'lg' | 'xl';

interface ResponsiveModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  size?: ResponsiveModalSize;
  desktopPlacement?: 'center' | 'right';
  mobileVariant?: 'sheet' | 'full';
  isDismissable?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

const SIZE_CLASSES: Record<ResponsiveModalSize, string> = {
  sm: 'sm:max-w-[420px]',
  md: 'sm:max-w-[560px]',
  lg: 'sm:max-w-[720px]',
  xl: 'sm:max-w-[880px]',
};

export function ResponsiveModal({
  isOpen,
  onOpenChange,
  title,
  description,
  size = 'md',
  desktopPlacement = 'center',
  mobileVariant = 'sheet',
  isDismissable = true,
  children,
  footer,
  className,
}: ResponsiveModalProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Drawer isOpen={isOpen} onOpenChange={onOpenChange}>
        <Drawer.Backdrop isDismissable={isDismissable}>
          <Drawer.Content placement="bottom">
            <Drawer.Dialog
              className={cn(
                'rounded-t-2xl bg-overlay text-overlay-foreground pb-[env(safe-area-inset-bottom)]',
                mobileVariant === 'full' ? 'h-[94dvh]' : 'max-h-[90dvh]',
                className
              )}
            >
              <Drawer.Handle />
              <Drawer.CloseTrigger />
              <Drawer.Header className="border-b border-separator pb-3">
                <Drawer.Heading className="text-base font-semibold text-foreground">
                  {title}
                </Drawer.Heading>
                {description && (
                  <p className="mt-0.5 text-xs text-muted">{description}</p>
                )}
              </Drawer.Header>
              <Drawer.Body className="flex-1 overflow-y-auto py-4">
                {children}
              </Drawer.Body>
              {footer && (
                <Drawer.Footer className="border-t border-separator pt-3">
                  {footer}
                </Drawer.Footer>
              )}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    );
  }

  if (desktopPlacement === 'right') {
    return (
      <Drawer isOpen={isOpen} onOpenChange={onOpenChange}>
        <Drawer.Backdrop isDismissable={isDismissable}>
          <Drawer.Content placement="right">
            <Drawer.Dialog
              className={cn(
                'w-[520px] max-w-[92vw] bg-overlay text-overlay-foreground',
                className
              )}
            >
              <Drawer.CloseTrigger />
              <Drawer.Header className="border-b border-separator pb-3">
                <Drawer.Heading className="text-base font-semibold text-foreground">
                  {title}
                </Drawer.Heading>
                {description && (
                  <p className="mt-0.5 text-xs text-muted">{description}</p>
                )}
              </Drawer.Header>
              <Drawer.Body className="flex-1 overflow-y-auto py-4">
                {children}
              </Drawer.Body>
              {footer && (
                <Drawer.Footer className="border-t border-separator pt-3">
                  {footer}
                </Drawer.Footer>
              )}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    );
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Backdrop isDismissable={isDismissable}>
        <Modal.Container placement="center">
          <Modal.Dialog
            className={cn(
              'rounded-2xl bg-overlay text-overlay-foreground shadow-xl',
              SIZE_CLASSES[size],
              className
            )}
          >
            <Modal.CloseTrigger />
            <Modal.Header className="border-b border-separator pb-3">
              <Modal.Heading className="text-base font-semibold text-foreground">
                {title}
              </Modal.Heading>
              {description && (
                <p className="mt-0.5 text-xs text-muted">{description}</p>
              )}
            </Modal.Header>
            <Modal.Body className="max-h-[calc(100dvh-12rem)] overflow-y-auto py-4">
              {children}
            </Modal.Body>
            {footer && (
              <Modal.Footer className="border-t border-separator pt-3">
                {footer}
              </Modal.Footer>
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
