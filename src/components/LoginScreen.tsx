import { useState } from 'react';
import { ArrowRight, LogIn } from 'lucide-react';
import { ImpluviumLogo } from './ImpluviumLogo';

interface LoginScreenProps {
  hasGoogleClientId: boolean;
  onGoogleSignIn: () => Promise<void>;
  onContinueLocal: () => void;
}

export function LoginScreen({
  hasGoogleClientId,
  onGoogleSignIn,
  onContinueLocal,
}: LoginScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasGoogleClientId) {
      setError('Defina VITE_GOOGLE_CLIENT_ID no arquivo .env e reinicie o servidor.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar com o Google.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo-badge">
            <ImpluviumLogo size={28} />
          </div>
          <h1 className="login-title">Impluvium</h1>
          <p className="login-subtitle">
            Entre com sua conta Google para acessar seus calendários e começar a usar o workspace.
          </p>
        </div>

        <form className="login-form" onSubmit={handleSignIn}>
          {!hasGoogleClientId && (
            <div className="login-setup-box">
              <span className="hint-text">
                Adicione <code>VITE_GOOGLE_CLIENT_ID=...</code> no arquivo <code>.env</code> na raiz do projeto e reinicie o <code>npm run dev</code>.
              </span>
            </div>
          )}

          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary login-google-btn"
            disabled={loading}
          >
            <LogIn size={17} />
            {loading ? 'Conectando ao Google...' : 'Entrar com Google'}
          </button>
        </form>

        <div className="login-divider">
          <span>ou</span>
        </div>

        <button
          type="button"
          className="btn login-local-btn"
          onClick={onContinueLocal}
        >
          Continuar localmente sem conta Google <ArrowRight size={15} />
        </button>
      </div>
    </div>
  );
}
