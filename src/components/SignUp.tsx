import { Fragment, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Hash,
  Loader2,
  Lock,
  Mail,
  Search,
  ShieldCheck,
  User,
} from 'lucide-react';
import AuthLayout from './auth/AuthLayout';
import AuthField from './auth/AuthField';
import { isValidEmail, nifProblem, passwordProblem } from '../lib/auth';
import type { SignUpInput } from '../lib/auth';
import { lookupAgtCompany } from '../lib/agt';
import type { AgtCompany } from '../lib/agt';
import { cn } from '../lib/utils';

interface SignUpProps {
  onSignUp: (input: SignUpInput) => Promise<void>;
  onBackToLogin: () => void;
  initialEmail?: string;
}

type Step = 'nif' | 'verifying' | 'confirm' | 'account';

interface FormErrors {
  responsibleName?: string;
  companyEmail?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
}

const STEP_LABELS = ['NIF', 'Confirmação', 'Acesso'];

const VERIFY_STEPS = [
  'A ligar à Agência Geral de Tributação',
  'A validar o NIF da empresa',
  'A obter os dados da empresa',
];

const HEADER: Record<Step, { title: string; subtitle: string }> = {
  nif: {
    title: 'Criar conta da empresa',
    subtitle: 'Comece por indicar o NIF da sua empresa. Vamos validá-lo junto da AGT.',
  },
  verifying: {
    title: 'A validar junto da AGT',
    subtitle: 'Estamos a confirmar o NIF e a obter os dados da empresa.',
  },
  confirm: {
    title: 'Confirme os dados da empresa',
    subtitle: 'Dados obtidos junto da AGT. Verifique se estão corretos antes de continuar.',
  },
  account: {
    title: 'Configure o seu acesso',
    subtitle: 'Indique o responsável, o e-mail e a palavra-passe da conta.',
  },
};

const formatNif = (value: string) => value.replace(/\D/g, '');

export default function SignUp({ onSignUp, onBackToLogin, initialEmail = '' }: SignUpProps) {
  const [step, setStep] = useState<Step>('nif');
  const [nif, setNif] = useState('');
  const [nifError, setNifError] = useState<string | null>(null);
  const [company, setCompany] = useState<AgtCompany | null>(null);
  const [verifyStage, setVerifyStage] = useState(0);
  const lookupRequest = useRef(0);

  const [responsibleName, setResponsibleName] = useState('');
  const [companyEmail, setCompanyEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const stepIndex = step === 'nif' || step === 'verifying' ? 1 : step === 'confirm' ? 2 : 3;

  useEffect(() => {
    if (step !== 'verifying') return;
    setVerifyStage(0);
    const first = setTimeout(() => setVerifyStage(1), 700);
    const second = setTimeout(() => setVerifyStage(2), 1600);
    return () => {
      clearTimeout(first);
      clearTimeout(second);
    };
  }, [step]);

  const clearError = (field: keyof FormErrors) => {
    setFormError(null);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleNifSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const digits = nif.replace(/\D/g, '');
    const issue = nifProblem(digits);
    if (issue) {
      setNifError(issue);
      return;
    }

    setNifError(null);
    setNif(digits);
    setCompany(null);
    setStep('verifying');
    const requestId = (lookupRequest.current += 1);

    try {
      const [result] = await Promise.all([
        lookupAgtCompany(digits),
        new Promise((resolve) => setTimeout(resolve, 900)),
      ]);
      if (lookupRequest.current !== requestId) return;
      setCompany(result);
      setStep('confirm');
    } catch (error) {
      if (lookupRequest.current !== requestId) return;
      setFormError(
        error instanceof Error
          ? error.message
          : 'Não foi possível consultar o NIF junto da AGT. Tente novamente.'
      );
      setStep('nif');
    }
  };

  const cancelVerification = () => {
    lookupRequest.current += 1;
    setFormError(null);
    setStep('nif');
  };

  const cancelConfirmation = () => {
    setCompany(null);
    setFormError(null);
    setStep('nif');
  };

  const acceptConfirmation = () => {
    if (!company) return;
    setFormError(null);
    setStep('account');
  };

  const backToConfirmation = () => {
    setFormError(null);
    setStep('confirm');
  };

  const handleAccountSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!company) return;
    setFormError(null);

    const nextErrors: FormErrors = {};
    const trimmedResponsible = responsibleName.trim();
    const trimmedEmail = companyEmail.trim();

    if (trimmedResponsible.length < 2) {
      nextErrors.responsibleName = 'Indique o nome do responsável pela conta.';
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
        companyName: company.name,
        nif,
        responsibleName: trimmedResponsible,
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
              {company?.name ?? 'A sua empresa'} está a entrar no painel de recursos humanos.
            </p>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={HEADER[step].title}
      subtitle={HEADER[step].subtitle}
      footer={
        step === 'nif' ? (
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
        ) : undefined
      }
    >
      {/* Progresso */}
      <div className="mt-7 flex items-center gap-2" aria-label="Progresso do registo">
        {STEP_LABELS.map((label, index) => {
          const number = index + 1;
          const isActive = number === stepIndex;
          const isDone = number < stepIndex;
          return (
            <Fragment key={label}>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'grid h-6 w-6 place-items-center rounded-full text-ds-micro transition-colors',
                    isActive && 'bg-ds-brand-gradient text-white shadow-sm',
                    isDone && 'bg-ds-success-soft text-ds-success-ink',
                    !isActive && !isDone && 'border border-ds-line-strong bg-ds-surface text-ds-subtle'
                  )}
                >
                  {isDone ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : number}
                </span>
                <span
                  className={cn(
                    'text-ds-xs font-semibold transition-colors',
                    isActive && 'text-ds-brand-ink',
                    isDone && 'text-ds-success-ink',
                    !isActive && !isDone && 'text-ds-subtle'
                  )}
                >
                  {label}
                </span>
              </div>
              {index < STEP_LABELS.length - 1 && (
                <span
                  className={cn(
                    'h-0.5 flex-1 rounded-full transition-colors',
                    number < stepIndex ? 'bg-ds-success/40' : 'bg-ds-line'
                  )}
                />
              )}
            </Fragment>
          );
        })}
      </div>

      {step === 'nif' && (
        <form onSubmit={handleNifSubmit} className="mt-6 space-y-5" noValidate>
          <AuthField
            id="signup-nif"
            label="NIF da empresa"
            icon={Hash}
            inputMode="numeric"
            autoComplete="off"
            placeholder="5000000000"
            maxLength={10}
            value={nif}
            onChange={(value) => {
              setNif(value.replace(/\D/g, '').slice(0, 10));
              setNifError(null);
              setFormError(null);
            }}
            error={nifError ?? undefined}
            hint="Empresas têm um NIF com 10 dígitos, começado por 5. Sem espaços nem pontos."
            disabled={isLoading}
            action={
              <span
                className={cn(
                  'text-ds-micro tabular-nums',
                  /^5\d{9}$/.test(nif.replace(/\D/g, '')) ? 'text-ds-success-ink' : 'text-ds-subtle'
                )}
              >
                {nif.replace(/\D/g, '').length}/10
              </span>
            }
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
            disabled={isLoading}
            className={cn(
              'group inline-flex h-11 w-full items-center justify-center gap-2 rounded-ds-sm bg-ds-brand-gradient text-ds-label font-semibold text-white',
              'transition-[filter] hover:brightness-110 active:brightness-95 focus-visible:ring-2 focus-visible:ring-ds-ring',
              'disabled:cursor-wait disabled:opacity-70'
            )}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Validar NIF
          </button>

        </form>
      )}

      {step === 'verifying' && (
        <div className="mt-6 rounded-ds-lg border border-ds-line bg-ds-surface p-7 text-center shadow-sm">
          <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-ds-lg border border-ds-brand/20 bg-ds-brand-soft text-ds-brand">
            <span className="absolute -inset-1.5 animate-pulse rounded-ds-xl border-2 border-ds-brand/20" />
            <Building2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-ds-heading text-ds-ink">Verificação em curso</h2>
          <p className="mt-1 text-ds-xs text-ds-muted">
            A consultar o NIF <span className="font-semibold text-ds-body">{formatNif(nif)}</span> no
            Portal do Contribuinte.
          </p>

          <ul className="mt-5 space-y-1 text-left">
            {VERIFY_STEPS.map((label, index) => {
              const isDone = index < verifyStage;
              const isActive = index === verifyStage;
              return (
                <li
                  key={label}
                  className={cn(
                    'flex items-center gap-3 rounded-ds-sm px-3.5 py-2.5 text-ds-xs transition-colors',
                    isActive && 'bg-ds-brand-soft font-semibold text-ds-brand-ink',
                    isDone && 'text-ds-body',
                    !isActive && !isDone && 'text-ds-subtle'
                  )}
                >
                  <span
                    className={cn(
                      'grid h-5 w-5 shrink-0 place-items-center rounded-full border',
                      isDone && 'border-transparent bg-ds-success-soft text-ds-success-ink',
                      isActive && 'border-transparent bg-ds-brand text-white',
                      !isActive && !isDone && 'border-ds-line-strong text-ds-subtle'
                    )}
                  >
                    {isDone && <Check className="h-3 w-3" aria-hidden="true" />}
                    {isActive && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                  </span>
                  {label}
                </li>
              );
            })}
          </ul>

          <div className="mt-5 flex items-center justify-center gap-1.5 border-t border-dashed border-ds-line pt-4 text-ds-micro text-ds-subtle">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Ligação segura · Portal do Contribuinte (AGT)
          </div>

          <button
            type="button"
            onClick={cancelVerification}
            className="mt-4 rounded text-ds-xs font-semibold text-ds-muted transition-colors hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
          >
            Cancelar consulta
          </button>
        </div>
      )}

      {step === 'confirm' && company && (
        <div className="mt-6">
          <div className="flex items-start gap-2.5 rounded-ds border border-ds-info/25 bg-ds-info-soft px-3.5 py-3 text-ds-info-ink">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="text-ds-xs">
              <strong className="block text-ds-xs">Dados obtidos junto da AGT</strong>
              Se algo não corresponder à sua empresa, cancele e confirme o NIF.
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-ds-lg border border-ds-line bg-ds-surface shadow-sm">
            <div className="flex items-center gap-3.5 border-b border-ds-line-soft bg-gradient-to-br from-ds-brand-soft to-ds-surface px-5 py-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-ds-sm border border-ds-brand/20 bg-ds-surface text-lg font-bold text-ds-brand">
                {(company.name.trim().charAt(0) || 'E').toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-ds-label font-bold text-ds-ink">{company.name}</h2>
                <p className="mt-0.5 text-ds-xs tabular-nums text-ds-muted">
                  NIF {formatNif(company.nif || nif)}
                </p>
              </div>
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-ds-micro',
                  /activ/i.test(company.estado)
                    ? 'border-ds-success/25 bg-ds-success-soft text-ds-success-ink'
                    : 'border-ds-warning/25 bg-ds-warning-soft text-ds-warning-ink'
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    /activ/i.test(company.estado) ? 'bg-ds-success' : 'bg-ds-warning'
                  )}
                />
                {company.estado || '—'}
              </span>
            </div>

            <dl className="grid grid-cols-1 gap-x-5 px-5 py-1 sm:grid-cols-2">
              {[
                { label: 'Tipo', value: company.tipo || '—' },
                { label: 'Estado', value: company.estado || '—' },
                { label: 'Inadimplente', value: company.inadimplente || '—' },
                { label: 'Regime de IVA', value: company.regimeIva || '—' },
                { label: 'Residente fiscal', value: company.residenteFiscal ? 'Sim' : 'Não' },
              ].map((row) => (
                <div key={row.label} className="border-b border-ds-line-soft py-3 last:border-b-0">
                  <dt className="text-ds-micro uppercase tracking-wide text-ds-subtle">{row.label}</dt>
                  <dd
                    className={cn(
                      'mt-0.5 text-ds-label text-ds-body',
                      row.label === 'Inadimplente' && /sim/i.test(row.value) && 'text-ds-danger-ink'
                    )}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="flex items-center gap-2 border-t border-ds-line-soft bg-ds-surface-muted px-5 py-2.5 text-ds-micro text-ds-subtle">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Fonte: Agência Geral de Tributação (AGT) · Consulta em tempo real
            </div>
          </div>

          <div className="mt-5 flex gap-2.5">
            <button
              type="button"
              onClick={cancelConfirmation}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-ds-sm border border-ds-line-strong bg-ds-surface text-ds-label font-semibold text-ds-body transition-colors hover:border-ds-brand/40 hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={acceptConfirmation}
              className="group inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-ds-sm bg-ds-brand-gradient text-ds-label font-semibold text-white transition-[filter] hover:brightness-110 active:brightness-95 focus-visible:ring-2 focus-visible:ring-ds-ring"
            >
              Confirmar dados
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      )}

      {step === 'account' && company && (
        <form onSubmit={handleAccountSubmit} className="mt-6 space-y-5" noValidate>
          <div className="flex items-start gap-2.5 rounded-ds border border-ds-brand/15 bg-ds-brand-soft px-3.5 py-3 text-ds-brand-ink">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="text-ds-xs">
              <strong className="block text-ds-xs">Empresa confirmada pela AGT</strong>
              O nome da empresa está preenchido. Indique o responsável pela conta.
            </div>
          </div>

          <AuthField
            id="signup-company-name"
            label="Nome da empresa"
            icon={Building2}
            autoComplete="organization"
            value={company.name}
            onChange={() => {}}
            disabled
            action={
              <span className="inline-flex items-center gap-1 rounded-full border border-ds-brand/20 bg-ds-brand-soft px-2 py-0.5 text-ds-micro uppercase tracking-wide text-ds-brand-ink">
                AGT
              </span>
            }
          />

          <AuthField
            id="signup-responsible"
            label="Nome do responsável"
            icon={User}
            autoComplete="name"
            placeholder="Nome de quem gere a conta"
            value={responsibleName}
            onChange={(value) => {
              setResponsibleName(value);
              clearError('responsibleName');
            }}
            error={errors.responsibleName}
            hint="Será o contacto principal da conta."
            disabled={isLoading}
          />

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-ds-line" />
            <span className="text-ds-micro uppercase tracking-wide text-ds-subtle">Acesso à conta</span>
            <span className="h-px flex-1 bg-ds-line" />
          </div>

          <AuthField
            id="signup-email"
            label="E-mail do responsável"
            icon={Mail}
            type="email"
            autoComplete="email"
            placeholder="responsavel@empresa.ao"
            value={companyEmail}
            onChange={(value) => {
              setCompanyEmail(value);
              clearError('companyEmail');
            }}
            error={errors.companyEmail}
            hint="Será usado para iniciar sessão e recuperar o acesso."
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
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />A criar conta...
              </>
            ) : (
              <>
                Criar conta
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={backToConfirmation}
            disabled={isLoading}
            className="w-full rounded text-center text-ds-xs font-semibold text-ds-muted transition-colors hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring disabled:opacity-60"
          >
            Voltar aos dados da empresa
          </button>
        </form>
      )}

    </AuthLayout>
  );
}
