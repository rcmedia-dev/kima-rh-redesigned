import { useState } from 'react';
import { formatDateHuman } from '../lib/dates';
import type { PortalData } from './portalTypes';
import {
  IconTile,
  MdIcon,
  PortalBadge,
  PortalSheet,
  PortalSwitch,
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
  const [weeklySummary, setWeeklySummary] = useState(true);

  const kvRows = [
    { label: 'E-mail', value: employee.email },
    { label: 'Telefone', value: employee.phone || '—' },
    { label: 'NIF', value: employee.nif || '—' },
    { label: 'Admissão', value: employee.joinDate ? formatDateHuman(employee.joinDate) : '—' },
    { label: 'Nº funcionário', value: employee.employeeNumber || '—' },
  ];

  return (
    <div>
      <section
        aria-label="Identificação do colaborador"
        className="relative mb-3.5 overflow-hidden rounded-ds-lg bg-ds-brand-gradient px-4 py-5 text-center text-white"
      >
        <div className="pointer-events-none absolute -left-[50px] -top-[70px] h-[170px] w-[170px] rounded-full bg-white/[0.08]" />
        <div className="relative mx-auto grid h-[76px] w-[76px] place-items-center overflow-hidden rounded-full border-2 border-white/35 bg-white/[0.18] text-[24px] font-bold">
          {employee.photoUrl ? (
            <img src={employee.photoUrl} alt={employee.name} className="h-full w-full object-cover" />
          ) : (
            initials(employee.name)
          )}
        </div>
        <h2 className="relative mt-2.5 text-[18px] font-bold text-white">{employee.name}</h2>
        <p className="relative text-[12.5px] text-white/80">
          {employee.role} · {employee.department}
        </p>
        <div className="relative mt-3 flex flex-wrap justify-center gap-1.5">
          <PortalBadge tone="live" dot>
            {employee.status}
          </PortalBadge>
          <PortalBadge tone="live">{employee.contract}</PortalBadge>
          {employee.location && <PortalBadge tone="live">{employee.location}</PortalBadge>}
        </div>
      </section>

      <section
        aria-label="Dados pessoais"
        className="mb-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4"
      >
        <div className="mb-1">
          <h3 className="text-ds-heading text-ds-ink">Dados pessoais</h3>
          <p className="mt-0.5 text-ds-xs text-ds-muted">Só o RH pode alterar</p>
        </div>
        {kvRows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-3 border-b border-ds-line-soft py-2 last:border-b-0"
          >
            <span className="text-ds-label text-ds-muted">{row.label}</span>
            <span className="break-words text-right text-ds-label font-semibold text-ds-ink">
              {row.value}
            </span>
          </div>
        ))}
      </section>

      <section
        aria-label="Preferências"
        className="mb-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4"
      >
        <h3 className="mb-1 text-ds-heading text-ds-ink">Preferências</h3>
        <div className="flex items-center gap-3 border-b border-ds-line-soft py-3">
          <IconTile tone="brand">
            <MdIcon name="fa-moon" className="text-[17px]" />
          </IconTile>
          <div className="min-w-0 flex-1">
            <p className="text-ds-body font-semibold text-ds-ink">Tema escuro</p>
            <p className="mt-px text-ds-xs text-ds-muted">Aparência do aplicativo</p>
          </div>
          <PortalSwitch checked={dark} onChange={onToggleDark} label="Tema escuro" />
        </div>
        <div className="flex items-center gap-3 border-b border-ds-line-soft py-3">
          <IconTile tone="info">
            <MdIcon name="fa-bell" className="text-[17px]" />
          </IconTile>
          <div className="min-w-0 flex-1">
            <p className="text-ds-body font-semibold text-ds-ink">Notificações</p>
            <p className="mt-px text-ds-xs text-ds-muted">Comunicados, ponto e folha</p>
          </div>
          <PortalSwitch
            checked={notifications}
            onChange={onToggleNotifications}
            label="Notificações"
          />
        </div>
        <div className="flex items-center gap-3 py-3">
          <IconTile tone="success">
            <MdIcon name="fa-chart-line" className="text-[17px]" />
          </IconTile>
          <div className="min-w-0 flex-1">
            <p className="text-ds-body font-semibold text-ds-ink">Resumo semanal</p>
            <p className="mt-px text-ds-xs text-ds-muted">Horas e assiduidade às segundas</p>
          </div>
          <PortalSwitch
            checked={weeklySummary}
            onChange={setWeeklySummary}
            label="Resumo semanal"
          />
        </div>
      </section>

      <section aria-label="Sessão" className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <h3 className="mb-2 text-ds-heading text-ds-ink">Sessão</h3>
        <button
          type="button"
          onClick={() => setConfirmLogout(true)}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-ds text-[13px] font-semibold text-ds-danger-ink transition-colors hover:bg-ds-danger-soft"
        >
          <MdIcon name="fa-arrow-right-from-bracket" className="text-[14px]" />
          Terminar sessão
        </button>
      </section>

      <p className="mt-[18px] text-center text-[11px] text-ds-subtle">
        Kima RH · Portal do colaborador v2.0
      </p>

      <PortalSheet open={confirmLogout} onClose={() => setConfirmLogout(false)} labelledBy="logoutSheetTitle">
        <div className="flex items-center justify-between gap-2.5">
          <h2 id="logoutSheetTitle" className="text-ds-heading text-ds-ink">
            Terminar sessão?
          </h2>
          <button
            type="button"
            onClick={() => setConfirmLogout(false)}
            aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-ds-sm border border-ds-line bg-ds-surface text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
          >
            <MdIcon name="fa-xmark" className="text-[16px]" />
          </button>
        </div>
        <p className="mb-4 mt-1 text-ds-body text-ds-muted">
          Vai sair do portal do colaborador neste dispositivo. Os seus dados continuam guardados
          no Supabase.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setConfirmLogout(false)}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-ds border border-ds-line-strong bg-ds-surface text-ds-label font-semibold text-ds-body transition-colors hover:border-ds-brand/40 hover:bg-ds-brand-soft hover:text-ds-brand-ink"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex h-11 flex-[1.4] items-center justify-center rounded-ds bg-ds-danger text-[13px] font-semibold text-white transition-[filter] hover:brightness-105"
          >
            Terminar sessão
          </button>
        </div>
      </PortalSheet>
    </div>
  );
}
