import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Building2, CheckCircle2, Hash, Lock, Mail } from 'lucide-react';
import AuthLayout from './auth/AuthLayout';
import AuthField from './auth/AuthField';
import { isRemoteAuth, isValidEmail, nifProblem, passwordProblem } from '../lib/auth';
import type { SignUpInput } from '../lib/auth';
import { cn } from '../lib/utils';

interface SignUpProps {
  onSignUp: (input: SignUpInput) => Promise<void>;
  onBackToLogin: () => void;
  initialEmail?: string;
}

interface FormErrors {
  companyName?: string;
  nif?: string;
  companyEmail?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
}

export default function SignUp({ onSignUp, onBackToLogin, initialEmail = '' }: SignUpProps) {
  const [companyName, setCompanyName] = useState('');
  const [nif, setNif] = useState('');
  const [companyEmail, setCompanyEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [remote] = useState(() => isRemoteAuth());

  const clearError = (field: keyof FormErrors) => {
    setFormError(null);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: FormErrors = {};
    const trimmedCompanyName = companyName.trim();
    const trimmedNif = nif.replace(/\s+/g, '');
    const trimmedEmail = companyEmail.trim();

    if (trimmedCompanyName.length < 2) {
      nextErrors.companyName = 'Indique o nome da empresa.';
    }
    const nifIssue = nifProblem(trimmedNif);
    if (nifIssue) {
      nextErrors.nif = nifIssue;
    }
    if (!trimmedEmail) {
      nextErrors.companyEmail = 'Indique o e-mail da empresa.';
    } else if (!isValidEmail(trimmedEmail)) {
      nextErrors.companyEmail = 'Indique um e-mail válido.';
    }
    const problem = passwordProblem(password);
    if (problem) {
      nextErrors.password = problem;
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'As palavras-passe não coincidem.';
    }
    if (!acceptedTerms) {
      nextErrors.terms = 'Aceite os termos para criar a conta.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsLoading(true);
    try {
      await onSignUp({
        companyName: trimmedCompanyName,
        nif: trimmedNif,
        companyEmail: trimmedEmail,
        password,
      });
      setSuccess(true);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Não foi possível criar a conta. Tente novamente.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <AuthLayout
        title="Conta da empresa criada"
        subtitle="A conta foi registada com sucesso e a sessão está iniciada."
      >
        <div className="mt-8 flex items-start gap-3 rounded-ds border border-ds-success/30 bg-ds-success-soft px-4 py-3.5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ds-success-ink" aria-hidden="true" />
          <div>
            <p className="text-ds-label font-semibold text-ds-success-ink">Tudo pronto</p>
            <p className="mt-0.5 text-ds-xs text-ds-success-ink">
              Está a entrar no painel de recursos humanos da sua empresa.
            </p>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Criar conta da empresa"
      subtitle="O Kima RH é usado por empresas. Indique os dados da sua empresa para começar."
      footer={
        <p className="mt-6 text-ds-sm text-ds-muted">
          Já tem conta?{' '}
          <button
            type="button"
            onClick={onBackToLogin}
            className="rounded font-semibold text-ds-brand-ink transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
          >
            Iniciar sessão
          </button>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
        <AuthField
          id="signup-company-name"
          label="Nome da empresa"
          icon={Building2}
          autoComplete="organization"
          placeholder="Kima Angola, Lda."
          value={companyName}
          onChange={(value) => {
            setCompanyName(value);
            clearError('companyName');
          }}
          error={errors.companyName}
          disabled={isLoading}
        />

        <AuthField
          id="signup-nif"
          label="NIF da empresa"
          icon={Hash}
          inputMode="numeric"
          autoComplete="off"
          placeholder="000000000"
          maxLength={9}
          value={nif}
          onChange={(value) => {
            setNif(value.replace(/\D/g, '').slice(0, 9));
            clearError('nif');
          }}
          error={errors.nif}
          hint="9 dígitos, sem espaços."
          disabled={isLoading}
        />

        <AuthField
          id="signup-email"
          label="E-mail da empresa"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="geral@empresa.ao"
          value={companyEmail}
          onChange={(value) => {
            setCompanyEmail(value);
            clearError('companyEmail');
          }}
          error={errors.companyEmail}
          hint="Use o e-mail institucional; as contas pessoais não são aceites."
          disabled={isLoading}
        />

        <AuthField
          id="signup-password"
          label="Palavra-passe"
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
          id="signup-confirm-password"
          label="Confirmar palavra-passe"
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

        <div className="space-y-1.5">
          <label className="flex cursor-pointer select-none items-start gap-2 text-ds-sm text-ds-muted">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(event) => {
                setAcceptedTerms(event.target.checked);
                clearError('terms');
              }}
              disabled={isLoading}
              aria-invalid={Boolean(errors.terms) || undefined}
              className="mt-0.5 h-4 w-4 rounded border-ds-line-strong accent-ds-brand focus-visible:ring-2 focus-visible:ring-ds-ring"
            />
            <span>
              Concordo com os termos de utilização e com a política de privacidade do Kima RH.
            </span>
          </label>
          {errors.terms && <p className="text-ds-xs text-ds-danger-ink">{errors.terms}</p>}
        </div>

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
            <>
              <svg className="h-4 w-4 animate-spin text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              A criar conta...
            </>
          ) : (
            <>
              Criar conta
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p className="mt-6 text-left text-ds-xs text-ds-subtle">
        {remote
          ? 'A conta fica associada à empresa e pode ser usada em qualquer dispositivo.'
          : 'A conta é guardada neste dispositivo, com a palavra-passe protegida por hash.'}{' '}
        Cada empresa tem os seus próprios dados: funcionários, folha e histórico não são partilhados
        com outras contas.
      </p>
    </AuthLayout>
  );
}
