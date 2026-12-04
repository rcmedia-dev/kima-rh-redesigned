import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { MdIcon } from '../components/portalUi';
import {
  describeInviteError,
  extractInviteToken,
  inviteTokenFromLocation,
} from '../lib/appwrite/invite';
import { appwriteConfigured } from '../lib/appwrite/client';

interface ActivateAccountProps {
  onBack: () => void;
  onActivate: (input: { token: string; password: string }) => Promise<void>;
}

export function ActivateAccount({ onBack, onActivate }: ActivateAccountProps) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fromLink = inviteTokenFromLocation();
    if (fromLink) setToken(fromLink);
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const code = extractInviteToken(token);
    if (!code) {
      setError('Indique o código de convite recebido do RH.');
      return;
    }
    if (password.length < 8) {
      setError('A palavra-passe deve ter pelo menos 8 caracteres.');
      return;
    }
    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      setError('A palavra-passe deve incluir letras e números.');
      return;
    }
    if (password !== confirm) {
      setError('As palavras-passe não coincidem.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await onActivate({ token: code, password });
    } catch (submitError) {
      setError(describeInviteError(submitError));
    } finally {
      setBusy(false);
    }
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
          <header className="flex items-center gap-3 pb-4 pt-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Voltar ao início de sessão"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ds-surface-muted text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
            >
              <MdIcon name="fa-arrow-left" className="text-[18px]" />
            </button>
            <div className="min-w-0">
              <p className="text-[16px] font-semibold leading-tight text-ds-ink">Kima RH</p>
              <p className="mt-px text-[11px] text-ds-muted">Ativar conta</p>
            </div>
          </header>

          <section className="relative overflow-hidden rounded-[24px] bg-ds-brand p-5 text-ds-on-brand">
            <div className="pointer-events-none absolute -right-[54px] -top-[74px] h-[184px] w-[184px] rounded-full bg-white/[0.08]" />
            <span className="relative z-[1] block text-[11px] font-semibold uppercase tracking-[0.07em] text-ds-on-brand/80">
              Convite do RH
            </span>
            <h1 className="relative z-[1] mt-2 text-[25px] font-semibold leading-[1.15] tracking-[-0.3px]">
              Ative a sua conta
              <br />
              do portal.
            </h1>
            <p className="relative z-[1] mt-2 max-w-[300px] text-[13px] leading-[1.5] text-ds-on-brand/80">
              Use o código ou o link que recebeu do RH e defina a sua palavra-passe.
            </p>
          </section>

          <div className="mx-0.5 mb-4 mt-6">
            <h2 className="text-[22px] font-semibold tracking-[-0.3px] text-ds-ink">
              Código de convite
            </h2>
            <p className="mt-1 text-[13px] leading-snug text-ds-muted">
              Pode colar o link completo ou apenas o código.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            {!appwriteConfigured && (
              <p className="mb-4 rounded-[12px] bg-ds-warning-soft px-3 py-2 text-[11.5px] leading-relaxed text-ds-warning-ink">
                Este build não tem o servidor configurado (VITE_APPWRITE_ENDPOINT e
                VITE_APPWRITE_PROJECT_ID).
              </p>
            )}

            <label htmlFor="inviteToken" className="mb-3.5 block">
              <span className="mx-0.5 mb-[7px] block text-[12px] font-semibold text-ds-body">
                Código ou link
              </span>
              <span className="relative flex min-h-14 items-center rounded-[16px] border border-transparent bg-ds-surface-muted transition-colors focus-within:border-ds-brand focus-within:bg-ds-surface">
                <MdIcon
                  name="fa-key"
                  className="pointer-events-none absolute left-4 text-[18px] text-ds-subtle"
                />
                <textarea
                  id="inviteToken"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder="kima-rh://invite?token=…"
                  rows={2}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="min-h-14 w-full resize-none rounded-[16px] border-0 bg-transparent py-4 pl-[46px] pr-4 text-[14px] leading-snug text-ds-ink outline-none placeholder:text-ds-faint"
                />
              </span>
            </label>

            <label htmlFor="invitePassword" className="mb-3.5 block">
              <span className="mx-0.5 mb-[7px] block text-[12px] font-semibold text-ds-body">
                Palavra-passe
              </span>
              <span className="relative flex h-14 items-center rounded-[16px] border border-transparent bg-ds-surface-muted transition-colors focus-within:border-ds-brand focus-within:bg-ds-surface">
                <MdIcon
                  name="fa-lock"
                  className="pointer-events-none absolute left-4 text-[18px] text-ds-subtle"
                />
                <input
                  id="invitePassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo 8 caracteres"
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

            <label htmlFor="inviteConfirm" className="mb-3.5 block">
              <span className="mx-0.5 mb-[7px] block text-[12px] font-semibold text-ds-body">
                Confirmar palavra-passe
              </span>
              <span className="relative flex h-14 items-center rounded-[16px] border border-transparent bg-ds-surface-muted transition-colors focus-within:border-ds-brand focus-within:bg-ds-surface">
                <MdIcon
                  name="fa-lock"
                  className="pointer-events-none absolute left-4 text-[18px] text-ds-subtle"
                />
                <input
                  id="inviteConfirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  placeholder="Repita a palavra-passe"
                  className="h-full w-full rounded-[16px] border-0 bg-transparent pl-[46px] pr-4 text-[15px] text-ds-ink outline-none placeholder:text-ds-faint"
                />
              </span>
            </label>

            <p className="mx-0.5 mb-[18px] mt-0.5 flex items-center gap-1.5 text-[11.5px] text-ds-muted">
              <MdIcon name="fa-shield-halved" className="text-[12px] text-ds-subtle" />
              Use pelo menos 8 caracteres, com letras e números. O RH nunca vê a sua palavra-passe.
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
                  A ativar…
                </>
              ) : (
                <>
                  Ativar conta
                  <MdIcon name="fa-circle-check" className="text-[17px]" />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 px-1.5 text-center text-[11px] leading-relaxed text-ds-subtle">
            O convite é válido por 7 dias e só pode ser usado uma vez.
          </p>
        </main>
      </div>
    </div>
  );
}
