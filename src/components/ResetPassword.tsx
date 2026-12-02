import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldQuestion,
} from 'lucide-react';
import AuthLayout from './auth/AuthLayout';
import AuthField from './auth/AuthField';
import { isRemoteAuth, isValidEmail, passwordProblem } from '../lib/auth';
import type { ResetPasswordInput, ResetRequestResult } from '../lib/auth';
import { cn } from '../lib/utils';

interface ResetPasswordProps {
  onRequestReset: (email: string) => Promise<ResetRequestResult>;
  onResetPassword: (input: ResetPasswordInput) => Promise<void>;
  onBackToLogin: (options?: { email?: string; notice?: string }) => void;
}

interface FormErrors {
  email?: string;
  code?: string;
  password?: string;
  confirmPassword?: string;
}

export default function ResetPassword({ onRequestReset, onResetPassword, onBackToLogin }: ResetPasswordProps) {
  const [step, setStep] = useState<'request' | 'set' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [resetUserId, setResetUserId] = useState<string | undefined>(undefined);
  const remote = isRemoteAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const clearError = (field: keyof FormErrors) => {
    setFormError(null);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrors({ email: 'Indique o seu e-mail.' });
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setErrors({ email: 'Indique um e-mail válido.' });
      return;
    }

    setErrors({});
    setIsLoading(true);
    try {
      const result = await onRequestReset(trimmedEmail);
      setEmail(result.email);
      setDemoCode(result.code ?? null);
      setResetUserId(result.userId);
      setStep('set');
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Não foi possível pedir a recuperação. Tente novamente.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: FormErrors = {};
    if (!/^\d{6}$/.test(code.trim())) {
      nextErrors.code = 'Indique o código de 6 dígitos.';
    }
    const problem = passwordProblem(password);
    if (problem) {
      nextErrors.password = problem;
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'As palavras-passe não coincidem.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsLoading(true);
    try {
      await onResetPassword({ email, code: code.trim(), password, userId: resetUserId });
      setPassword('');
      setConfirmPassword('');
      setStep('done');
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Não foi possível atualizar a palavra-passe.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const backToLoginButton = (label: string) => (
    <button
      type="button"
      onClick={() =>
        onBackToLogin({
          email,
          notice: 'Palavra-passe atualizada. Inicie sessão com a nova palavra-passe.',
        })
      }
      className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-ds-sm border border-ds-line-strong bg-ds-surface text-ds-label font-semibold text-ds-body transition-colors hover:bg-ds-surface-muted focus-visible:ring-2 focus-visible:ring-ds-ring"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  );

  if (step === 'done') {
    return (
      <AuthLayout
        title="Palavra-passe atualizada"
        subtitle="Já pode entrar no Kima RH com a nova palavra-passe."
      >
        <div className="mt-8 flex items-start gap-3 rounded-ds border border-ds-success/30 bg-ds-success-soft px-4 py-3.5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ds-success-ink" aria-hidden="true" />
          <div>
            <p className="text-ds-label font-semibold text-ds-success-ink">Tudo certo</p>
            <p className="mt-0.5 text-ds-xs text-ds-success-ink">
              A palavra-passe da conta <span className="font-semibold">{email}</span> foi alterada.
            </p>
          </div>
        </div>
        {backToLoginButton('Voltar ao início de sessão')}
      </AuthLayout>
    );
  }

  if (step === 'set') {
    return (
      <AuthLayout
        title="Definir nova palavra-passe"
        subtitle={
          remote
            ? `Introduza o código de 6 dígitos enviado para ${email}.`
            : `Introduza o código de recuperação para ${email}.`
        }
      >
        <form onSubmit={handleReset} className="mt-8 space-y-5" noValidate>
          {remote ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-ds-sm border border-ds-info/30 bg-ds-info-soft px-3 py-2.5 text-ds-xs text-ds-info-ink"
            >
              <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Enviámos um código de 6 dígitos para <span className="font-semibold">{email}</span>.
                Verifique a caixa de entrada e o spam. O código é válido durante 15 minutos.
              </span>
            </div>
          ) : (
            demoCode && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-ds-sm border border-ds-info/30 bg-ds-info-soft px-3 py-2.5 text-ds-xs text-ds-info-ink"
              >
                <ShieldQuestion className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Ambiente local: não há envio de e-mail. Use o código{' '}
                  <span className="font-mono text-ds-label font-bold tracking-[0.2em]">{demoCode}</span>,
                  válido durante 15 minutos.
                </span>
              </div>
            )
          )}

          <AuthField
            id="reset-code"
            label="Código de recuperação"
            icon={KeyRound}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={6}
            value={code}
            onChange={(value) => {
              setCode(value.replace(/\D/g, ''));
              clearError('code');
            }}
            error={errors.code}
            disabled={isLoading}
          />

          <AuthField
            id="reset-password"
            label="Nova palavra-passe"
            icon={Lock}
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            value={password}
            onChange={(value) => {
              setPassword(value);
              clearError('password');
              if (errors.confirmPassword) clearError('confirmPassword');
            }}
            error={errors.password}
            hint="Mínimo de 8 caracteres, com letras e números."
            disabled={isLoading}
          />

          <AuthField
            id="reset-confirm-password"
            label="Confirmar nova palavra-passe"
            icon={Lock}
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(value) => {
              setConfirmPassword(value);
              clearError('confirmPassword');
            }}
            error={errors.confirmPassword}
            disabled={isLoading}
          />

          {formError && (
            <p
              role="alert"
              className="rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-xs text-ds-danger-ink"
            >
              {formError}
            </p>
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
              'A atualizar...'
            ) : (
              <>
                Atualizar palavra-passe
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setStep('request');
            setCode('');
            setDemoCode(null);
            setResetUserId(undefined);
            setErrors({});
            setFormError(null);
          }}
          className="mt-4 rounded text-ds-xs font-semibold text-ds-brand-ink transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
        >
          Usar outro e-mail
        </button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Recuperar palavra-passe"
      subtitle={
        remote
          ? 'Indique o e-mail da sua conta para receber um código de recuperação.'
          : 'Indique o e-mail da sua conta para gerar um código de recuperação.'
      }
      footer={
        <p className="mt-6 text-ds-sm text-ds-muted">
          Lembrou-se da palavra-passe?{' '}
          <button
            type="button"
            onClick={() => onBackToLogin()}
            className="rounded font-semibold text-ds-brand-ink transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
          >
            Iniciar sessão
          </button>
        </p>
      }
    >
      <form onSubmit={handleRequest} className="mt-8 space-y-5" noValidate>
        <AuthField
          id="reset-email"
          label="E-mail"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="nome@empresa.com"
          value={email}
          onChange={(value) => {
            setEmail(value);
            clearError('email');
          }}
          error={errors.email}
          disabled={isLoading}
        />

        {formError && (
          <p
            role="alert"
            className="rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-xs text-ds-danger-ink"
          >
            {formError}
          </p>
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
            remote ? 'A enviar código...' : 'A gerar código...'
          ) : (
            <>
              Continuar
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
