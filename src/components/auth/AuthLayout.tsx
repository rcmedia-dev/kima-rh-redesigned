import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/** Moldura comum dos ecrãs de autenticação (imagem à esquerda, formulário à direita). */
export default function AuthLayout({ title, subtitle, children, footer, className }: AuthLayoutProps) {
  return (
    <div
      className={cn(
        'grid min-h-screen w-full bg-ds-surface lg:h-screen lg:grid-cols-[1.02fr_1fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden',
        className
      )}
    >
      {/* Painel com a imagem */}
      <aside
        className="relative hidden min-h-0 overflow-hidden lg:flex lg:items-center lg:justify-center lg:p-8"
        style={{
          background:
            'radial-gradient(900px 620px at 18% -6%, #f7f4ff, transparent 62%), linear-gradient(160deg, #ece7fd 0%, #f3efff 100%)',
        }}
      >
        <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_120px_rgba(76,29,149,0.06)]" />
        <div className="flex h-full w-full items-center justify-center">
          <img
            src="/splash-and-sidepanel-image.png"
            alt="Ilustração de equipas e gestão de recursos humanos"
            className="block max-h-full max-w-full select-none object-contain"
          />
        </div>
      </aside>

      {/* Formulário */}
      <main className="relative flex min-h-0 justify-center overflow-hidden bg-ds-surface px-[22px] py-10 sm:px-8 lg:overflow-y-auto lg:px-14">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(640px 320px at 100% -8%, rgba(124,58,237,0.06), transparent 68%), radial-gradient(420px 280px at -10% 108%, rgba(99,102,241,0.05), transparent 66%)',
          }}
        />
        <div className="relative my-auto w-full max-w-[400px] text-left">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="grid h-10 w-10 place-items-center rounded-ds-sm bg-ds-brand-gradient text-sm font-bold text-white">
              RH
            </div>
            <div>
              <p className="text-ds-heading text-ds-ink">Kima RH</p>
              <p className="text-ds-xs text-ds-muted">Recursos Humanos</p>
            </div>
          </div>

          <h1 className="text-ds-display text-ds-ink">{title}</h1>
          <p className="mt-1.5 text-ds-body text-ds-muted">{subtitle}</p>

          {children}

          {footer}
        </div>
      </main>
    </div>
  );
}
