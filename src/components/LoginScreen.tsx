import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Description,
  Input,
  Label,
  Link,
  Separator,
  Spinner,
  TextField,
} from '@heroui/react';
import {
  ArrowRight,
  Calendar,
  KeyRound,
  Landmark,
  ListChecks,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import {
  checkBetaEmailAccess,
  isSupabaseConfigured,
  redeemBetaInvite,
} from '../lib/supabase';
import { ImpluviumLogo } from './ImpluviumLogo';

interface LoginScreenProps {
  configHint?: string;
  externalError?: string | null;
  onGoogleSignIn: (loginHint?: string) => Promise<void>;
}

function GoogleLogoSvg() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      aria-hidden="true"
      className="block shrink-0"
    >
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.71-1.57 2.68-3.89 2.68-6.62z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.95v2.33A9 9 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.96 10.71A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.17.28-1.71V4.96H.95A9 9 0 0 0 0 9c0 1.45.35 2.82.95 4.04l3.01-2.33z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.51.45 3.44 1.34l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .95 4.96l3.01 2.33C4.67 5.16 6.66 3.58 9 3.58z"
      />
    </svg>
  );
}

const BENEFITS = [
  {
    icon: ListChecks,
    title: 'Prioridades no Ratio',
    description: 'Fila inteligente com cálculo 1–10, filtros e espelho no calendário RA - Ratio.',
  },
  {
    icon: Calendar,
    title: 'Agenda e E-mail integrados',
    description: 'Múltiplas contas Google Calendar, bloqueio automático e caixa de entrada.',
  },
  {
    icon: Landmark,
    title: 'Finanças e Bem-estar',
    description: 'Open Finance, notas rápidas, foco Pomodoro e diário de humor em um só lugar.',
  },
];

export function LoginScreen({
  configHint,
  externalError,
  onGoogleSignIn,
}: LoginScreenProps) {
  const [showFields, setShowFields] = useState(false);
  const [email, setEmail] = useState('');
  const [betaCode, setBetaCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleError = error || externalError || null;

  const handleStartGoogleClick = () => {
    setError(null);
    if (!isSupabaseConfigured) {
      setError('Supabase não configurado. Defina as variáveis de ambiente para entrar.');
      return;
    }
    setShowFields(true);
  };

  const handleContinueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Informe um e-mail Google válido.');
      return;
    }

    setLoading(true);
    try {
      if (isSupabaseConfigured) {
        const allowed = await checkBetaEmailAccess(cleanEmail);
        if (!allowed) {
          const cleanCode = betaCode.trim();
          if (!cleanCode) {
            setError(
              'Primeiro acesso detectado. Informe o código de acesso Beta para liberar este e-mail.'
            );
            setLoading(false);
            return;
          }
          const redeemed = await redeemBetaInvite(cleanEmail, cleanCode);
          if (!redeemed.ok) {
            setError(redeemed.error || 'Código Beta inválido.');
            setLoading(false);
            return;
          }
        }
      }

      await onGoogleSignIn(cleanEmail);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível verificar ou entrar com o Google.'
      );
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-background text-foreground px-4 py-6 sm:px-6 lg:px-10 flex items-center justify-center">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-6 lg:grid-cols-[55fr_45fr] lg:gap-12">
        {/* Left: Brand & Value Proposition */}
        <section className="flex flex-col items-center text-center lg:items-start lg:text-left space-y-5">
          <div className="flex items-center gap-3">
            <ImpluviumLogo size={36} className="rounded-xl" />
            <span className="text-xl font-bold tracking-tight text-foreground">
              Impluvium
            </span>
          </div>

          <div className="space-y-2.5 max-w-md">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Seu workspace pessoal, unificado e sem ruído.
            </h1>
            <p className="text-sm text-muted">
              Organize tarefas, agenda, e-mails, finanças, notas e humor em um ambiente único pensado para foco diário.
            </p>
          </div>

          <ul className="hidden lg:flex flex-col gap-3 pt-1 max-w-md">
            {BENEFITS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-accent">
                    <Icon size={16} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="text-xs text-muted">{item.description}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="w-full max-w-md rounded-xl bg-surface-secondary p-4 text-left space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <ShieldCheck size={15} className="shrink-0 text-accent" />
              <span>Seus dados ficam na sua conta Google</span>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              O Impluvium guarda notas, preferências, humor, finanças e tarefas numa pasta oculta (<code>appDataFolder</code>) do seu Google Drive. Só este app acessa essa pasta; ela não aparece nos seus arquivos. Tarefas agendadas aparecem no calendário &apos;RA - Ratio&apos; do seu Google Calendar. Usamos um servidor apenas para autenticação e para renovar o acesso à sua conta Google.{' '}
              <Link href="/privacidade" className="text-accent underline">
                Saiba mais
              </Link>
            </p>
          </div>
        </section>

        {/* Right: Login Card */}
        <Card className="w-full max-w-md mx-auto rounded-xl bg-surface p-5 sm:p-6 shadow-xs">
          <Card.Header className="space-y-1.5 pb-4">
            <Card.Title className="text-xl font-semibold text-foreground">
              {!showFields ? 'Entrar no Impluvium' : 'Acesso Beta'}
            </Card.Title>
            <Card.Description className="text-sm text-muted">
              {!showFields
                ? 'Entre com sua conta Google para acessar o workspace.'
                : 'Informe seu e-mail Google e, se for o primeiro acesso, o código Beta.'}
            </Card.Description>
          </Card.Header>

          <Card.Content className="space-y-4">
            <form className="space-y-4" onSubmit={handleContinueSubmit}>
              {configHint && (
                <Alert status="default" className="rounded-lg">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description className="text-xs">{configHint}</Alert.Description>
                  </Alert.Content>
                </Alert>
              )}

              {!showFields ? (
                <>
                  {visibleError && (
                    <Alert status="danger" role="alert" className="rounded-lg">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Description>{visibleError}</Alert.Description>
                      </Alert.Content>
                    </Alert>
                  )}

                  <Button
                    type="button"
                    variant="secondary"
                    isDisabled={loading || !isSupabaseConfigured}
                    onPress={handleStartGoogleClick}
                    className="w-full h-10 justify-center gap-2.5 rounded-lg border border-border bg-surface font-medium text-foreground hover:bg-surface-secondary"
                  >
                    <GoogleLogoSvg />
                    <span>{loading ? 'Redirecionando…' : 'Continuar com Google'}</span>
                  </Button>
                </>
              ) : (
                <>
                  <TextField
                    isRequired
                    type="email"
                    value={email}
                    onChange={(val) => {
                      setEmail(val);
                      if (error) setError(null);
                    }}
                  >
                    <Label htmlFor="login-beta-email">E-mail Google</Label>
                    <div className="relative flex items-center">
                      <Mail
                        size={16}
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 text-muted"
                      />
                      <Input
                        id="login-beta-email"
                        autoFocus
                        autoComplete="email"
                        placeholder="seu@email.com"
                        className="w-full pl-9"
                      />
                    </div>
                  </TextField>

                  <TextField
                    type="text"
                    value={betaCode}
                    onChange={(val) => {
                      setBetaCode(val);
                      if (error) setError(null);
                    }}
                  >
                    <Label htmlFor="login-beta-code">Código de acesso Beta</Label>
                    <div className="relative flex items-center">
                      <KeyRound
                        size={16}
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 text-muted"
                      />
                      <Input
                        id="login-beta-code"
                        autoComplete="one-time-code"
                        placeholder="Digite seu código Beta"
                        className="w-full pl-9"
                      />
                    </div>
                    <Description>
                      Caso já tenha feito o primeiro login com o código, não precisa digitá-lo novamente.
                    </Description>
                  </TextField>

                  {visibleError && (
                    <Alert status="danger" role="alert" className="rounded-lg">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Description>{visibleError}</Alert.Description>
                      </Alert.Content>
                    </Alert>
                  )}

                  <div className="flex flex-col gap-2 pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      isPending={loading}
                      isDisabled={loading}
                      className="w-full h-10 justify-center gap-2 rounded-lg font-semibold"
                    >
                      {loading ? (
                        <>
                          <Spinner size="sm" />
                          <span>Verificando…</span>
                        </>
                      ) : (
                        <>
                          <span>Continuar</span>
                          <ArrowRight size={16} />
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      isDisabled={loading}
                      onPress={() => {
                        setShowFields(false);
                        setBetaCode('');
                        setError(null);
                      }}
                      className="self-center rounded-lg text-muted"
                    >
                      Voltar
                    </Button>
                  </div>
                </>
              )}
            </form>
          </Card.Content>

          <Separator className="my-5" />

          <Card.Footer className="flex flex-col items-center gap-2 text-center">
            <p className="text-xs text-muted">
              Organizador pessoal com tarefas, Google Calendar, finanças, notas e diário de humor.
            </p>
            <div className="flex items-center gap-2 text-xs">
              <Link href="/privacidade" className="text-muted hover:text-foreground">
                Política de Privacidade
              </Link>
              <span aria-hidden="true" className="text-muted">·</span>
              <Link href="/termos" className="text-muted hover:text-foreground">
                Termos de Serviço
              </Link>
            </div>
          </Card.Footer>
        </Card>
      </div>
    </div>
  );
}
