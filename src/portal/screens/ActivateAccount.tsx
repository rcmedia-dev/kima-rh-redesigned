import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, ArrowRight, KeyRound, Lock } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import AuthField from '../../components/auth/AuthField';
import { passwordProblem } from '../../lib/auth';
import { cn } from '../../lib/utils';
import {
  describeInviteError,
  extractInviteToken,
  inviteTokenFromLocation,
} from '../lib/supabase/invite';
import { supabaseConfigured } from '../lib/supabase/client';

interface ActivateAccountProps {
  onBack: () => void;
  onActivate: (input: { token: string; password: string }) => Promise<void>;
}

interface FormErrors {
  token?: string;
  password?: string;
  confirm?: string;
}

export function ActivateAccount({ onBack, onActivate }: ActivateAccountProps) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fromLink = inviteTokenFromLocation();
    if (fromLink) setToken(fromLink);
  }, []);

  const clearFieldError = (field: keyof FormErrors) => {
    setFormError(null);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: FormErrors = {};
    const code = extractInviteToken(token);

    if (!code) {
      nextErrors.token = 'Indique o código de convite recebido do RH.';
    }
    const problem = passwordProblem(password);
    if (problem) {
      nextErrors.password = problem;
    }
    if (password !== confirm) {
      nextErrors.confirm = 'As palavras-passe não coincidem.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      await onActivate({ token: code, password });
    } catch (submitError) {
      setFormError(describeInviteError(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Ative a sua conta"
      subtitle="Use o código ou o link que recebeu do RH e defina a sua palavra-passe para entrar no portal do colaborador."
      footer={
        <div className="mt-6 space-y-2">
          <p className="text-ds-sm text-ds-muted">
            Já ativou a conta?{' '}
            <button
              type="button"
              onClick={onBack}
              className="rounded font-semibold text-ds-brand-ink transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
            >
              Iniciar sessão
            </button>
          </p>
          <p className="text-ds-xs text-ds-subtle">
            O convite é válido por 7 dias e só pode ser usado uma vez.
          </p>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
        {!supabaseConfigured && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-ds-sm border border-ds-warning/30 bg-ds-warning-soft px-3 py-2 text-ds-xs text-ds-warning-ink"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Este build não tem o servidor configurado (NEXT_PUBLIC_SUPABASE_URL e
              NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).
            </span>
          </p>
        )}

        <AuthField
          id="invite-token"
          label="Código ou link"
          icon={KeyRound}
          autoComplete="off"
          placeholder="kima-rh://invite?token=…"
          value={token}
          onChange={(value) => {
            setToken(value);
            clearFieldError('token');
          }}
          error={errors.token}
          hint="Pode colar o link completo ou apenas o código."
          disabled={busy}
        />

        <AuthField
          id="invite-password"
          label="Palavra-passe"
          icon={Lock}
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          value={password}
          onChange={(value) => {
            setPassword(value);
            clearFieldError('password');
            if (errors.confirm) clearFieldError('confirm');
          }}
          error={errors.password}
          hint="Mínimo de 8 caracteres, com letras e números. O RH nunca vê a sua palavra-passe."
          disabled={busy}
        />

        <AuthField
          id="invite-confirm"
          label="Confirmar palavra-passe"
          icon={Lock}
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          value={confirm}
          onChange={(value) => {
            setConfirm(value);
            clearFieldError('confirm');
          }}
          error={errors.confirm}
          disabled={busy}
        />

        {formError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-xs text-ds-danger-ink"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className={cn(
            'group inline-flex h-11 w-full items-center justify-center gap-2 rounded-ds-sm bg-ds-brand-gradient text-ds-label font-semibold text-white',
            'transition-[filter] hover:brightness-110 active:brightness-95 focus-visible:ring-2 focus-visible:ring-ds-ring',
            'disabled:cursor-wait disabled:opacity-70'
          )}
        >
          {busy ? (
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
              A ativar...
            </>
          ) : (
            <>
              Ativar conta
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
