import type { ReactNode } from 'react';
import { CalendarClock, ShieldCheck, Users } from 'lucide-react';
import { cn } from '../../lib/utils';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

const FEATURES = [
  {
    icon: Users,
    title: 'Gestão de pessoas',
    description: 'Colaboradores, cargos e departamentos num só lugar.',
  },
  {
    icon: CalendarClock,
    title: 'Jornada e frequência',
    description: 'Escalas, presenças e férias sempre atualizadas.',
  },
  {
    icon: ShieldCheck,
    title: 'Acesso seguro',
    description: 'Permissões ajustadas ao perfil de cada utilizador.',
  },
];

/** Moldura comum dos ecrãs de autenticação (marca à esquerda, formulário à direita). */
export default function AuthLayout({ title, subtitle, children, footer, className }: AuthLayoutProps) {
  return (
    <div className={cn('grid min-h-screen w-full bg-ds-canvas lg:grid-cols-2', className)}>
      {/* Painel de marca */}
      <aside className="relative hidden overflow-hidden bg-ds-brand-gradient p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute right-12 top-1/3 h-24 w-24 rounded-full border border-white/20" />
        <div className="pointer-events-none absolute bottom-24 right-20 h-3 w-3 rounded-full bg-white/40" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-ds-sm bg-white/15 text-base font-bold backdrop-blur">
            RH
          </div>
          <div>
            <p className="text-ds-heading text-white">Kima RH</p>
            <p className="text-ds-xs text-white/70">Recursos Humanos</p>
          </div>
        </div>

        <div className="relative z-10 max-w-md">
          <h2 className="text-[32px] font-bold leading-[1.15] tracking-tight">
            Pessoas no centro da sua organização.
          </h2>
          <p className="mt-3 text-ds-body text-white/80">
            Centralize colaboradores, jornada e folha de pagamento numa plataforma simples e segura.
          </p>

          <ul className="mt-9 space-y-5">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <li key={feature.title} className="flex gap-3.5">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-ds-sm bg-white/15 backdrop-blur">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-ds-label font-semibold text-white">{feature.title}</p>
                    <p className="text-ds-xs text-white/70">{feature.description}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative z-10 text-ds-xs text-white/60">
          © {new Date().getFullYear()} Kima RH. Todos os direitos reservados.
        </p>
      </aside>

      {/* Formulário */}
      <main className="flex items-center justify-center px-4 py-10 sm:px-6 lg:px-10">
        <div className="w-full max-w-[400px] text-left">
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

          <p className="mt-8 text-left text-ds-xs text-ds-subtle lg:hidden">
            © {new Date().getFullYear()} Kima RH. Todos os direitos reservados.
          </p>
        </div>
      </main>
    </div>
  );
}
