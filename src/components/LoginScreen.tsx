import { useState } from 'react';
import { ArrowRight, KeyRound, Mail } from 'lucide-react';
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
      style={{ display: 'block', flexShrink: 0 }}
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
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo-badge" style={{ background: 'transparent', padding: 0, boxShadow: 'none' }}>
            <ImpluviumLogo size={52} />
          </div>
          <h1 className="login-title">Impluvium</h1>
          <p className="login-subtitle">
            {!showFields
              ? 'Entre com sua conta Google para acessar o workspace.'
              : 'Acesso restrito ao Beta. Informe seu e-mail Google para continuar.'}
          </p>
        </div>

        <form className="login-form" onSubmit={handleContinueSubmit}>
          {configHint && (
            <div className="login-setup-box">
              <span className="hint-text">{configHint}</span>
            </div>
          )}

          {!showFields ? (
            <>
              {visibleError && (
                <div className="login-error" role="alert">
                  {visibleError}
                </div>
              )}

              <button
                type="button"
                className="google-gsi-btn"
                disabled={loading || !isSupabaseConfigured}
                onClick={handleStartGoogleClick}
              >
                <GoogleLogoSvg />
                <span>
                  {loading ? 'Redirecionando...' : 'Continuar com Google'}
                </span>
              </button>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="login-beta-email">E-mail Google</label>
                <div className="login-input-wrap">
                  <Mail size={15} className="login-input-icon" aria-hidden="true" />
                  <input
                    id="login-beta-email"
                    type="email"
                    className="text-input login-input"
                    placeholder="seu@email.com"
                    autoComplete="email"
                    autoFocus
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="login-beta-code">Código de acesso Beta</label>
                <div className="login-input-wrap">
                  <KeyRound size={15} className="login-input-icon" aria-hidden="true" />
                  <input
                    id="login-beta-code"
                    type="text"
                    className="text-input login-input"
                    placeholder="Digite seu código Beta"
                    autoComplete="one-time-code"
                    value={betaCode}
                    onChange={(e) => {
                      setBetaCode(e.target.value);
                      if (error) setError(null);
                    }}
                  />
                </div>
                <span className="hint-text">
                  Caso já tenha feito o primeiro login com o código, não precisa digitá-lo novamente.
                </span>
              </div>

              {visibleError && (
                <div className="login-error" role="alert">
                  {visibleError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary login-google-btn"
                disabled={loading}
              >
                <span>{loading ? 'Verificando...' : 'Continuar'}</span>
                <ArrowRight size={16} />
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ alignSelf: 'center' }}
                disabled={loading}
                onClick={() => {
                  setShowFields(false);
                  setBetaCode('');
                  setError(null);
                }}
              >
                Voltar
              </button>
            </>
          )}
        </form>

        <div className="login-legal-links">
          <p className="login-legal-summary">
            Organizador pessoal com tarefas, Google Calendar, finanças, notas e diário de humor.
          </p>
          <div className="login-legal-row">
            <a href="/privacidade">Política de Privacidade</a>
            <span aria-hidden="true">·</span>
            <a href="/termos">Termos de Serviço</a>
          </div>
        </div>
      </div>
    </div>
  );
}
