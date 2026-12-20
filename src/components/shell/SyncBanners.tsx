import { Alert, Button } from '@heroui/react';

interface SyncBannersProps {
  googleReconnectRequired: boolean;
  googleReconnectReason?: 'expired' | 'scope';
  onReconnectGoogle: () => void;
  onDismissGoogleReconnect: () => void;
  cloudSetupNeeded: boolean;
  cloudBannerDismissed: boolean;
  cloudError?: string | null;
  onRetryCloudSync: () => void;
  onDismissCloudBanner: () => void;
}

export function SyncBanners({
  googleReconnectRequired,
  googleReconnectReason = 'expired',
  onReconnectGoogle,
  onDismissGoogleReconnect,
  cloudSetupNeeded,
  cloudBannerDismissed,
  cloudError,
  onRetryCloudSync,
  onDismissCloudBanner,
}: SyncBannersProps) {
  const showCloud = cloudSetupNeeded && !cloudBannerDismissed;
  if (!googleReconnectRequired && !showCloud) return null;

  return (
    <div className="flex flex-col gap-2 px-4 pt-3 sm:px-5 lg:px-6 xl:px-8" role="region" aria-label="Avisos de sincronização">
      {googleReconnectRequired && (
        <Alert status="warning" role="alert" className="items-center rounded-xl">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {googleReconnectReason === 'scope'
                ? 'Permissão adicional necessária'
                : 'Sessão Google expirada'}
            </Alert.Title>
            <Alert.Description>
              {googleReconnectReason === 'scope'
                ? 'Precisamos de uma nova permissão para salvar seus dados na sua conta Google.'
                : 'Clique para reconectar sua conta do Google.'}
            </Alert.Description>
          </Alert.Content>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onPress={onReconnectGoogle}>
              Reconectar Google
            </Button>
            <Button size="sm" variant="ghost" onPress={onDismissGoogleReconnect}>
              Dispensar
            </Button>
          </div>
        </Alert>
      )}

      {showCloud && (
        <Alert status="warning" role="alert" className="items-center rounded-xl">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Sync Supabase pendente</Alert.Title>
            <Alert.Description>
              Execute <code className="rounded bg-surface-tertiary px-1.5 py-0.5 text-xs">supabase/schema.sql</code> no SQL Editor do Supabase para salvar seus dados online.
              {cloudError ? ` (${cloudError})` : ''}
            </Alert.Description>
          </Alert.Content>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onPress={onRetryCloudSync}>
              Tentar novamente
            </Button>
            <Button size="sm" variant="ghost" onPress={onDismissCloudBanner}>
              Dispensar
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}
