import { useEffect, useState } from 'react';
import { formatDateHuman } from '../lib/dates';
import { cn } from '../lib/utils';
import type { PortalData } from './portalTypes';
import {
  IconTile,
  MdIcon,
  PageHead,
  PortalBadge,
  PortalButton,
  PortalSwitch,
  SectionHead,
} from './portalUi';
import { initials } from './portalUtils';

interface PortalProfileProps {
  data: PortalData;
  dark: boolean;
  notifications: boolean;
  onToggleDark: (value: boolean) => void;
  onToggleNotifications: (value: boolean) => void;
  onLogout: () => void;
}

interface InfoItemProps {
  icon: string;
  label: string;
  value: string;
  className?: string;
}

function InfoItem({ icon, label, value, className }: InfoItemProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 items-start gap-[9px] rounded-ds bg-ds-surface-muted p-2.5',
        className
      )}
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-ds-sm bg-ds-surface text-[16px] text-ds-brand">
        <MdIcon name={icon} className="text-[16px]" />
      </span>
      <div className="min-w-0">
        <small className="block text-[10.5px] text-ds-muted">{label}</small>
        <strong className="mt-0.5 block break-words text-[12.5px] font-semibold leading-[1.35] text-ds-ink">
          {value}
        </strong>
      </div>
    </div>
  );
}

export function PortalProfile({
  data,
  dark,
  notifications,
  onToggleDark,
  onToggleNotifications,
  onLogout,
}: PortalProfileProps) {
  const employee = data.employee;
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (!confirmLogout) return;

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmLogout(false);
    };

    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [confirmLogout]);

  return (
    <div>
      <PageHead
        title="Meu perfil"
        description="Os seus dados e preferências no Kima RH."
      />

      <section
        aria-label="Identificação do colaborador"
        className="overflow-hidden rounded-ds-lg border border-ds-line bg-ds-surface"
      >
        <div className="relative h-[92px] overflow-hidden bg-ds-brand-gradient">
          <span className="pointer-events-none absolute -right-[30px] -top-[64px] h-[168px] w-[168px] rounded-full bg-white/[0.08]" />
          <span className="pointer-events-none absolute -bottom-[74px] -left-[46px] h-[150px] w-[150px] rounded-full bg-white/[0.06]" />
          <span className="absolute left-4 top-3.5 z-[1] text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ds-on-brand-soft">
            Colaborador
          </span>
          {employee.employeeNumber && (
            <span className="absolute right-4 top-2.5 z-[1] inline-flex h-7 items-center gap-1.5 rounded-full bg-ds-on-brand-chip px-2.5 text-[11px] font-semibold text-ds-on-brand">
              <MdIcon name="fa-id-badge" className="text-[12px]" />
              {employee.employeeNumber}
            </span>
          )}
        </div>

        <div className="relative flex flex-col items-center px-4 pb-[18px] text-center">
          <div className="relative -mt-[42px] rounded-full bg-ds-surface p-1">
            <div className="grid h-[84px] w-[84px] place-items-center overflow-hidden rounded-full bg-ds-brand-gradient text-[27px] font-semibold tracking-[-0.02em] text-ds-on-brand">
              {employee.photoUrl ? (
                <img
                  src={employee.photoUrl}
                  alt={employee.name}
                  className="h-[84px] w-[84px] object-cover"
                />
              ) : (
                initials(employee.name)
              )}
            </div>
            {employee.status === 'Ativo' && (
              <span
                title="Ativo"
                className="absolute bottom-2 right-1 h-[18px] w-[18px] rounded-full border-[3px] border-ds-surface bg-ds-success"
              />
            )}
          </div>

          <h2 className="mt-2.5 text-[22px] font-semibold tracking-[-0.3px] text-ds-ink">
            {employee.name}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ds-muted">
            {employee.role} · {employee.department}
          </p>

          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            <PortalBadge tone={employee.status === 'Ativo' ? 'success' : 'warning'} dot>
              {employee.status}
            </PortalBadge>
            <PortalBadge tone="neutral">{employee.contract}</PortalBadge>
            {employee.location && (
              <PortalBadge tone="brand">{employee.location}</PortalBadge>
            )}
          </div>
        </div>
      </section>

      <SectionHead title="Dados pessoais" hint="Geridos pelo RH" />

      <section
        aria-label="Dados pessoais"
        className="grid grid-cols-2 gap-2 rounded-ds-lg border border-ds-line bg-ds-surface p-3"
      >
        <InfoItem
          icon="fa-envelope"
          label="E-mail"
          value={employee.email}
          className="col-span-2"
        />
        <InfoItem icon="fa-phone" label="Telefone" value={employee.phone || '—'} />
        <InfoItem
          icon="fa-location-dot"
          label="Localização"
          value={employee.location || '—'}
        />
        <InfoItem
          icon="fa-briefcase"
          label="Contrato"
          value={`${employee.contract} · desde ${formatDateHuman(employee.joinDate)}`}
        />
        <InfoItem icon="fa-file-lines" label="NIF" value={employee.nif || '—'} />
      </section>

      <SectionHead title="Preferências" />

      <section
        aria-label="Preferências"
        className="rounded-ds-lg border border-ds-line bg-ds-surface px-3.5 py-0.5"
      >
        <div className="flex items-center gap-3 border-b border-ds-line-soft py-3.5">
          <IconTile tone="neutral" className="h-9 w-9 rounded-ds-sm">
            <MdIcon name="fa-moon" className="text-[17px]" />
          </IconTile>
          <div className="min-w-0 flex-1">
            <strong className="block text-[13px] font-semibold text-ds-ink">Tema escuro</strong>
            <small className="mt-px block text-[11.5px] text-ds-muted">
              Aparência do aplicativo
            </small>
          </div>
          <PortalSwitch checked={dark} onChange={onToggleDark} label="Tema escuro" />
        </div>

        <div className="flex items-center gap-3 py-3.5">
          <IconTile tone="neutral" className="h-9 w-9 rounded-ds-sm">
            <MdIcon name="fa-bell" className="text-[17px]" />
          </IconTile>
          <div className="min-w-0 flex-1">
            <strong className="block text-[13px] font-semibold text-ds-ink">
              Notificações
            </strong>
            <small className="mt-px block text-[11.5px] text-ds-muted">
              Alertas de ponto, férias e eventos
            </small>
          </div>
          <PortalSwitch
            checked={notifications}
            onChange={onToggleNotifications}
            label="Notificações"
          />
        </div>
      </section>

      <SectionHead title="Sessão" hint="Neste dispositivo" />

      <section
        aria-label="Sessão"
        className="rounded-ds-lg border border-ds-line bg-ds-surface p-4"
      >
        <div className="flex items-start gap-2.5">
          <MdIcon name="fa-shield-halved" className="mt-0.5 text-[15px] text-ds-subtle" />
          <div>
            <strong className="block text-[12.5px] font-semibold text-ds-ink">
              Conta protegida pelo RH
            </strong>
            <small className="mt-0.5 block text-[11.5px] leading-relaxed text-ds-muted">
              Os seus dados são geridos pelo Kima RH. Termine a sessão se não estiver a usar
              este telemóvel.
            </small>
          </div>
        </div>

        <PortalButton
          variant="danger"
          size="lg"
          block
          className="mt-3"
          onClick={() => setConfirmLogout(true)}
        >
          <MdIcon name="fa-arrow-right-from-bracket" className="text-[17px]" />
          Terminar sessão
        </PortalButton>
      </section>

      <p className="mt-[18px] text-center text-[11px] text-ds-subtle">
        Kima RH · Portal do colaborador
      </p>

      {confirmLogout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="logoutDialogTitle"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirmLogout(false);
          }}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(15,23,42,0.45)] p-6"
        >
          <div className="w-full max-w-[320px] rounded-ds-lg bg-ds-surface p-[22px]">
            <span className="grid h-11 w-11 place-items-center rounded-ds bg-ds-danger-soft text-[20px] text-ds-danger-ink">
              <MdIcon name="fa-arrow-right-from-bracket" className="text-[20px]" />
            </span>
            <h2
              id="logoutDialogTitle"
              className="mt-3.5 text-[20px] font-semibold text-ds-ink"
            >
              Terminar sessão?
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ds-muted">
              Vai precisar de entrar outra vez com o e-mail e a palavra-passe fornecidos
              pelo RH.
            </p>
            <div className="mt-[18px] flex justify-end gap-1">
              <button
                type="button"
                onClick={() => setConfirmLogout(false)}
                className="h-11 rounded-ds px-4 text-[13px] font-semibold text-ds-brand-ink transition-colors hover:bg-ds-brand-soft"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="h-11 rounded-ds bg-ds-danger px-4 text-[13px] font-semibold text-white transition-[filter] hover:brightness-105"
              >
                Terminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
