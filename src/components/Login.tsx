import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Lock, Mail } from 'lucide-react';
import AuthLayout from './auth/AuthLayout';
import AuthField from './auth/AuthField';
import { isDemoMode, isValidEmail } from '../lib/auth';
import { cn } from '../lib/utils';

interface LoginProps {
  onLogin: (email: string, password: string) => Promise<void>;
  onForgotPassword: () => void;
  onCreateAccount: () => void;
  onActivate?: () => void;
  initialEmail?: string;
  initialNotice?: string;
  className?: string;
}

interface FormErrors {
  email?: string;
  password?: string;
}

export default function Login({
  onLogin,
  onForgotPassword,
  onCreateAccount,
  onActivate,
  initialEmail = '',
  initialNotice,
  className,
}: LoginProps) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [demoMode] = useState(() => isDemoMode());

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    setFormError(null);

    const nextErrors: FormErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = 'Indique o seu e-mail.';
    } else if (!isValidEmail(trimmedEmail)) {
      nextErrors.email = 'Indique um e-mail válido.';
    }

    if (!password) {
      nextErrors.password = 'Indique a sua palavra-passe.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsLoading(true);
    try {
      await onLogin(trimmedEmail, password);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Não foi possível iniciar sessão. Tente novamente.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Bem-vindo de volta"
      subtitle="Inicie sessão para acessar o painel de recursos humanos ou o portal do colaborador."
      className={className}
      footer={
        <div className="mt-6 space-y-2">
          <p className="text-ds-sm text-ds-muted">
            Ainda não tem conta?{' '}
            <button
              type="button"
              onClick={onCreateAccount}
              className="rounded font-semibold text-ds-brand-ink transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
            >
              Criar conta
            </button>
          </p>
          {onActivate && (
            <p className="text-ds-sm text-ds-muted">
              Recebeu um convite?{' '}
              <button
                type="button"
                onClick={onActivate}
                className="rounded font-semibold text-ds-brand-ink transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
              >
                Ativar conta
              </button>
            </p>
          )}
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
        <AuthField
          id="login-email"
          label="E-mail da empresa"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="geral@empresa.ao"
          value={email}
          onChange={(value) => {
            setEmail(value);
            if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
            setFormError(null);
          }}
          error={errors.email}
          disabled={isLoading}
        />

        <AuthField
          id="login-password"
          label="Palavra-passe"
          icon={Lock}
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
            setFormError(null);
          }}
          error={errors.password}
          disabled={isLoading}
          action={
            <button
              type="button"
              onClick={onForgotPassword}
              className="rounded text-ds-xs font-semibold text-ds-brand-ink transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
            >
              Esqueceu-se?
            </button>
          }
        />

        {formError && (
          <p role="alert" className="rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-xs text-ds-danger-ink">
            {formError}
          </p>
        )}

        {notice && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-ds-sm border border-ds-info/30 bg-ds-info-soft px-3 py-2 text-ds-xs text-ds-info-ink"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className={cn(
            'group inline-flex h-11 w-full items-center justify-center gap-2 rounded-ds-sm bg-ds-brand-gradient text-ds-label font-semibold text-white',
            'transition-[filter] hover:brightness-110 active:brightness-95 focus-visible:ring-2 focus-visible:ring-ds-ring',
            'disabled:cursor-wait disabled:opacity-70'
          )}
        >
          {isLoading ? (
            <>
              <svg
                className="h-4 w-4 animate-spin text-white"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              A entrar...
            </>
          ) : (
            <>
              Entrar
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      {demoMode && (
        <p className="mt-6 text-left text-ds-xs text-ds-subtle">
          Ambiente de demonstração — ainda não existem contas, por isso qualquer e-mail e palavra-passe
          permitem entrar. Crie uma conta para ativar a autenticação.
        </p>
      )}
    </AuthLayout>
  );
}
