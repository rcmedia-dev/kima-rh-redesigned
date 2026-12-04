import { useState } from 'react';
import type { FormEvent } from 'react';
import { describeAuthError } from '../lib/appwrite/auth';
import { appwriteConfigured } from '../lib/appwrite/client';
import { MdIcon } from '../components/portalUi';

interface LoginProps {
  onLogin: (email: string, password: string) => Promise<void>;
  onActivate?: () => void;
}

const HERO_TAGS = [
  { icon: 'fa-clock', label: 'Ponto' },
  { icon: 'fa-calendar-days', label: 'Férias' },
  { icon: 'fa-wallet', label: 'Recibos' },
];

export function Login({ onLogin, onActivate }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!email.trim() || !password) {
      setError('Preencha o e-mail e a palavra-passe.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await onLogin(email.trim(), password);
    } catch (submitError) {
      setError(describeAuthError(submitError));
    } finally {
      setBusy(false);
    }
  };

  const scrollToHelp = () => {
    document.getElementById('loginHelp')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="min-h-[100dvh] bg-ds-canvas">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-[520px] flex-col">
        <main
          className="flex-1 overflow-y-auto px-[18px] pb-[calc(64px+env(safe-area-inset-bottom))] pt-[calc(32px+env(safe-area-inset-top))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{
            paddingBottom:
              'calc(64px + env(safe-area-inset-bottom) + var(--ds-kb-inset, 0px))',
          }}
        >
          <header className="flex items-center justify-between gap-3 pb-4 pt-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[12px] bg-ds-brand text-[13px] font-semibold tracking-[-0.01em] text-ds-on-brand">
                RH
              </div>
              <div className="min-w-0">
                <p className="text-[16px] font-semibold leading-tight text-ds-ink">Kima RH</p>
                <p className="mt-px text-[11px] text-ds-muted">App do colaborador</p>
              </div>
            </div>
            <button
              type="button"
              onClick={scrollToHelp}
              aria-label="Ajuda"
              className="grid h-10 w-10 place-items-center rounded-full bg-ds-surface-muted text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
            >
              <MdIcon name="fa-circle-question" className="text-[20px]" />
            </button>
          </header>

          <section className="relative overflow-hidden rounded-[24px] bg-ds-brand p-5 text-ds-on-brand">
            <div className="pointer-events-none absolute -right-[54px] -top-[74px] h-[184px] w-[184px] rounded-full bg-white/[0.08]" />
            <div className="pointer-events-none absolute -bottom-[58px] -left-[34px] h-[132px] w-[132px] rounded-full bg-white/[0.06]" />

            <span className="relative z-[1] block text-[11px] font-semibold uppercase tracking-[0.07em] text-ds-on-brand/80">
              Portal do colaborador
            </span>
            <h1 className="relative z-[1] mt-2 text-[27px] font-semibold leading-[1.12] tracking-[-0.4px]">
              O seu dia,
              <br />
              num só lugar.
            </h1>
            <p className="relative z-[1] mt-2 max-w-[290px] text-[13px] leading-[1.5] text-ds-on-brand/80">
              Registe o ponto, peça férias e consulte os recibos — os dados que o RH vê.
            </p>
            <div className="relative z-[1] mt-4 flex flex-wrap gap-1.5" aria-hidden="true">
              {HERO_TAGS.map((tag) => (
                <span
                  key={tag.label}
                  className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-ds-on-brand/[0.14] px-[11px] text-[11px] font-medium"
                >
                  <MdIcon name={tag.icon} className="text-[13px]" />
                  {tag.label}
                </span>
              ))}
            </div>
          </section>

          <div className="mx-0.5 mb-4 mt-6">
            <h2 className="text-[24px] font-semibold tracking-[-0.3px] text-ds-ink">Entrar</h2>
            <p className="mt-1 text-[13px] leading-snug text-ds-muted">
              Use as credenciais que o RH criou para si.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            {!appwriteConfigured && (
              <p className="mb-4 rounded-[12px] bg-ds-warning-soft px-3 py-2 text-[11.5px] leading-relaxed text-ds-warning-ink">
                Este build não tem o servidor configurado (VITE_APPWRITE_ENDPOINT e
                VITE_APPWRITE_PROJECT_ID).
              </p>
            )}

            <label htmlFor="loginEmail" className="mb-3.5 block">
              <span className="mx-0.5 mb-[7px] block text-[12px] font-semibold text-ds-body">
                E-mail
              </span>
              <span className="relative flex h-14 items-center rounded-[16px] border border-transparent bg-ds-surface-muted transition-colors focus-within:border-ds-brand focus-within:bg-ds-surface">
                <MdIcon
                  name="fa-envelope"
                  className="pointer-events-none absolute left-4 text-[18px] text-ds-subtle"
                />
                <input
                  id="loginEmail"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nome@empresa.com"
                  className="h-full w-full rounded-[16px] border-0 bg-transparent pl-[46px] pr-4 text-[15px] text-ds-ink outline-none placeholder:text-ds-faint"
                />
              </span>
            </label>

            <label htmlFor="loginPassword" className="mb-3.5 block">
              <span className="mx-0.5 mb-[7px] block text-[12px] font-semibold text-ds-body">
                Palavra-passe
              </span>
              <span className="relative flex h-14 items-center rounded-[16px] border border-transparent bg-ds-surface-muted transition-colors focus-within:border-ds-brand focus-within:bg-ds-surface">
                <MdIcon
                  name="fa-lock"
                  className="pointer-events-none absolute left-4 text-[18px] text-ds-subtle"
                />
                <input
                  id="loginPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  className="h-full w-full rounded-[16px] border-0 bg-transparent pl-[46px] pr-14 text-[15px] text-ds-ink outline-none placeholder:text-ds-faint"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 grid h-11 w-11 place-items-center rounded-full text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
                >
                  <MdIcon
                    name={showPassword ? 'fa-eye-slash' : 'fa-eye'}
                    className="text-[18px]"
                  />
                </button>
              </span>
            </label>

            <p className="mx-0.5 mb-[18px] mt-0.5 flex items-center gap-1.5 text-[11.5px] text-ds-muted">
              <MdIcon name="fa-shield-halved" className="text-[12px] text-ds-subtle" />
              O acesso é só seu. O RH nunca vê a sua palavra-passe.
            </p>

            {error && (
              <p
                role="alert"
                className="mb-4 rounded-[12px] bg-ds-danger-soft px-3 py-2 text-[12px] leading-relaxed text-ds-danger-ink"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex h-[52px] w-full items-center justify-center gap-[9px] rounded-full bg-ds-brand text-[15px] font-semibold text-ds-on-brand transition-[filter,transform] hover:brightness-105 active:scale-[0.995] disabled:pointer-events-none disabled:opacity-85"
            >
              {busy ? (
                <>
                  <MdIcon name="fa-spinner" className="animate-spin text-[17px]" />
                  A entrar…
                </>
              ) : (
                <>
                  Entrar
                  <MdIcon name="fa-arrow-right-to-bracket" className="text-[17px]" />
                </>
              )}
            </button>
          </form>

          <div
            id="loginHelp"
            className="mt-[18px] flex items-start gap-3 rounded-[20px] border border-ds-line bg-ds-surface p-3.5"
          >
            <MdIcon
              name="fa-user-shield"
              className="h-[38px] w-[38px] shrink-0 rounded-[13px] bg-ds-brand-soft text-center text-[17px] leading-[38px] text-ds-brand"
            />
            <div>
              <strong className="block text-[12.5px] font-semibold text-ds-ink">
                Ainda não tem acesso?
              </strong>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-ds-muted">
                Recebeu um convite do RH? Ative a conta com o código ou link.
              </p>
              {onActivate && (
                <button
                  type="button"
                  onClick={onActivate}
                  className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-ds-brand-ink transition-colors hover:text-ds-brand"
                >
                  <MdIcon name="fa-key" className="text-[12px]" />
                  Tenho um código de convite
                </button>
              )}
            </div>
          </div>

          <p className="mt-[18px] px-1.5 text-center text-[11px] leading-relaxed text-ds-subtle">
            Esqueceu-se da palavra-passe? O RH pode redefini-la por si.
          </p>
        </main>
      </div>
    </div>
  );
}
