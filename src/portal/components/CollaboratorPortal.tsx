import { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { formatMoney } from '../lib/money';
import { payrollNet } from '../lib/types';
import type { Circular } from '../lib/types';
import type { AuthSession } from '../lib/session';
import { cn } from '../lib/utils';
import { usePortal } from '../lib/usePortal';
import { getCompanyBranding, type CompanyBranding } from '../lib/supabase/repository';
import { PortalAttendance } from './PortalAttendance';
import { PortalHome } from './PortalHome';
import { PortalLeave } from './PortalLeave';
import { PortalPayslips } from './PortalPayslips';
import { PortalProfile } from './PortalProfile';
import { CircularReader } from './PortalCirculars';
import { PortalShifts } from './PortalShifts';
import { PortalNotifications } from './PortalNotifications';
import { AgendaSheet, LeaveSheet, PayslipSheet } from './PortalSheets';
import { usePortalNotifications } from '../lib/usePortalNotifications';
import { MdIcon, PortalButton } from './portalUi';
import type { ActionResultLike, LeaveInput, PortalData, PortalTab } from './portalTypes';
import { initials, localIsoDate, periodLabel, workedMinutesFor } from './portalUtils';

type PortalSheetName = 'leave' | 'payslip' | 'agenda' | 'notifications';

const TABS: { id: PortalTab; label: string; icon: string }[] = [
  { id: 'inicio', label: 'Início', icon: 'fa-house' },
  { id: 'ponto', label: 'Ponto', icon: 'fa-clock' },
  { id: 'escalas', label: 'Escalas', icon: 'fa-calendar-check' },
  { id: 'ferias', label: 'Férias', icon: 'fa-calendar-days' },
  { id: 'recibos', label: 'Recibos', icon: 'fa-wallet' },
];

interface CollaboratorPortalProps {
  session: AuthSession;
  onLogout: () => void;
  onActivate: () => void;
}

export function CollaboratorPortal({ session, onLogout, onActivate }: CollaboratorPortalProps) {
  const { snapshot, loading, error, notLinked, reload, punch, requestLeave, loadCircular } =
    usePortal(session);
  const portalNotifications = usePortalNotifications(snapshot);
  const [branding, setBranding] = useState<CompanyBranding>({ name: 'Kima RH', logoUrl: '' });

  const [tab, setTab] = useState<PortalTab>('inicio');
  const [now, setNow] = useState(() => new Date());
  const [dark, setDark] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [sheet, setSheet] = useState<PortalSheetName | null>(null);
  const [agendaTab, setAgendaTab] = useState<'agenda' | 'circulars'>('agenda');
  const [selectedCircular, setSelectedCircular] = useState<Circular | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getCompanyBranding().then((next) => {
      if (!cancelled) setBranding(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const contentRef = useRef<HTMLElement>(null);
  const phoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [tab]);

  // O foco/drag das sheets pode deslocar o contentor principal; ao fechar, volta a zero.
  useEffect(() => {
    if (sheet !== null) return;

    if (phoneRef.current) phoneRef.current.scrollTop = 0;
    window.scrollTo({ top: 0 });
    document.scrollingElement?.scrollTo({ top: 0 });
  }, [sheet]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const today = localIsoDate(now);

  const todayRecord = useMemo(
    () => snapshot?.attendance.find((record) => record.date === today),
    [snapshot, today]
  );

  const data: PortalData | null = snapshot
    ? {
        employee: snapshot.employee,
        today,
        todayRecord,
        attendance: snapshot.attendance,
        leaveRequests: snapshot.leaveRequests,
        payroll: snapshot.payroll,
        events: snapshot.events,
        circulars: snapshot.circulars,
        shifts: snapshot.shifts,
        shiftAssignments: snapshot.shiftAssignments,
        balance: snapshot.balance,
        pointSettings: snapshot.pointSettings,
        workedMinutes: workedMinutesFor(todayRecord, now),
      }
    : null;

  const pointEnabled = snapshot?.pointSettings.enabled !== false;
  const isBiometric = snapshot?.pointSettings.method === 'Biométrico';
  const hidePonto = !pointEnabled || isBiometric;
  const visibleTabs = TABS.filter((item) => !(hidePonto && item.id === 'ponto'));

  useEffect(() => {
    if (hidePonto && tab === 'ponto') setTab('inicio');
  }, [hidePonto, tab]);

  const showToast = (message: string) => setToast(message);

  const openAgenda = (tab: 'agenda' | 'circulars' = 'agenda') => {
    setAgendaTab(tab);
    setSheet('agenda');
  };

  const openCircular = (circular: Circular) => {
    setSheet(null);
    setSelectedCircular(circular);
  };

  const handlePunch = async () => {
    const result = await punch();
    showToast(result.message);
  };

  const handleRequestLeave = async (input: LeaveInput): Promise<ActionResultLike> => {
    const result = await requestLeave(input);

    if (result.ok) {
      setSheet(null);
      setTab('ferias');
      showToast(`Pedido de ${input.type.toLowerCase()} enviado para aprovação.`);
    }

    return result;
  };

  const handleDownload = (period: string) => {
    if (!snapshot) return;

    const entry = snapshot.payroll.find((item) => item.period === period);
    if (!entry) return;

    const lines = [
      'Kima RH — Recibo de vencimento',
      `Colaborador: ${snapshot.employee.name}`,
      `Período: ${periodLabel(entry.period)}`,
      '',
      `Salário base: ${formatMoney(entry.salary)} AOA`,
      `Subsídios: ${formatMoney(entry.allowances)} AOA`,
      `Horas extra: ${formatMoney(entry.overtime)} AOA`,
      `Descontos: - ${formatMoney(entry.deductions)} AOA`,
      `Faltas: - ${formatMoney(entry.absenceDeductions)} AOA`,
      '',
      `Valor líquido: ${formatMoney(payrollNet(entry))} AOA`,
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `recibo-${entry.period}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('Download do recibo iniciado.');
  };

  const openNotification = (notification: (typeof portalNotifications.items)[number]) => {
    portalNotifications.markRead(notification.id);
    setSheet(null);

    if (notification.circularId) {
      const circular = snapshot?.circulars.find((item) => item.id === notification.circularId);
      if (circular) {
        setSelectedCircular(circular);
        return;
      }
    }

    if (notification.kind === 'event') {
      setAgendaTab('agenda');
      setSheet('agenda');
      return;
    }

    if (notification.tab) {
      setTab(notification.tab === 'ponto' && hidePonto ? 'inicio' : notification.tab);
    }
  };

  const openPayslip = (period: string) => {
    setSelectedPeriod(period);
    setSheet('payslip');
  };

  const handleToggleDark = (value: boolean) => {
    setDark(value);
    showToast(value ? 'Tema escuro ativado.' : 'Tema claro ativado.');
  };

  const handleToggleNotifications = (value: boolean) => {
    setNotifications(value);
    showToast(value ? 'Notificações ativadas.' : 'Notificações desativadas.');
  };

  const selectedPayslip = selectedPeriod
    ? snapshot?.payroll.find((entry) => entry.period === selectedPeriod)
    : undefined;

  if (loading) {
    return (
      <div className={cn(dark && 'dark')}>
        <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-ds-canvas">
          <div className="grid h-12 w-12 place-items-center rounded-ds bg-ds-brand-gradient text-[14px] font-semibold text-white">
            RH
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 animate-bounce rounded-full bg-ds-brand" />
            <span
              className="h-2 w-2 animate-bounce rounded-full bg-ds-brand"
              style={{ animationDelay: '150ms' }}
            />
            <span
              className="h-2 w-2 animate-bounce rounded-full bg-ds-brand"
              style={{ animationDelay: '300ms' }}
            />
          </div>
          <p className="text-[12.5px] text-ds-muted">A carregar os seus dados…</p>
        </div>
      </div>
    );
  }

  if (error || notLinked || !data) {
    return (
      <div className={cn(dark && 'dark')}>
        <div className="flex min-h-[100dvh] items-center justify-center bg-ds-canvas p-6">
          <div className="w-full max-w-sm rounded-ds-lg border border-ds-line bg-ds-surface p-6 text-center">
            <h1 className="text-[20px] font-semibold text-ds-ink">
              {error ? 'Sem ligação aos dados' : 'Conta sem colaborador associado'}
            </h1>
            <p className="mt-1.5 text-[12.5px] text-ds-muted">
              {error ??
                'Peça ao RH para ligar esta conta a um colaborador da empresa e tente novamente.'}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {!error && notLinked && (
                <PortalButton onClick={onActivate}>
                  <MdIcon name="fa-key" className="text-[18px]" />
                  Tenho um código de convite
                </PortalButton>
              )}
              <PortalButton variant={error ? 'primary' : 'secondary'} onClick={() => void reload()}>
                <MdIcon name="fa-rotate-right" className="text-[18px]" />
                Tentar novamente
              </PortalButton>
              <PortalButton variant="ghost" onClick={onLogout}>
                Terminar sessão
              </PortalButton>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const sectionTitle =
    tab === 'perfil' ? 'Perfil' : TABS.find((item) => item.id === tab)?.label ?? 'Início';
  const desktopNav = [...visibleTabs, { id: 'perfil' as PortalTab, label: 'Perfil', icon: 'fa-user' }];

  return (
    <MotionConfig reducedMotion="user">
    <div className={cn(dark && 'dark')}>
      <a
        href="#portal-content"
        className="sr-only z-[100] rounded-full bg-ds-surface px-4 py-2 text-[13px] font-semibold text-ds-brand-ink shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Saltar para o conteúdo principal
      </a>
      <div className="flex min-h-[100dvh] justify-center bg-ds-canvas text-ds-body lg:h-[100dvh] lg:justify-start lg:overflow-hidden">
        {/* Navegação fixa no desktop: a mesma informação, sem a barra inferior. */}
        <aside className="hidden w-[268px] shrink-0 flex-col border-r border-ds-line bg-ds-surface lg:flex">
          <div className="flex items-center gap-2.5 px-5 pb-5 pt-6">
            {branding.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={branding.name}
                className="h-10 w-10 shrink-0 rounded-ds-sm bg-ds-surface-muted object-contain p-1"
              />
            ) : (
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-ds-sm bg-ds-brand-gradient text-[12px] font-semibold tracking-[-0.01em] text-white">
                RH
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold leading-tight text-ds-ink">{branding.name}</p>
              <p className="mt-px text-[11.5px] text-ds-muted">Portal do colaborador</p>
            </div>
          </div>

          <div className="mx-4 mb-4 flex items-center gap-3 rounded-ds border border-ds-line bg-ds-surface-muted p-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-ds-brand-soft text-[12px] font-semibold text-ds-brand-ink">
              {data.employee.photoUrl ? (
                <img src={data.employee.photoUrl} alt={data.employee.name} className="h-10 w-10 object-cover" />
              ) : (
                initials(data.employee.name)
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-ds-ink">{data.employee.name}</p>
              <p className="truncate text-[11.5px] text-ds-muted">{data.employee.role}</p>
            </div>
          </div>

          <nav aria-label="Navegação do portal" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
            {desktopNav.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-ds px-3.5 text-left text-[13.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-brand',
                    active
                      ? 'bg-ds-brand-soft text-ds-brand-ink'
                      : 'text-ds-muted hover:bg-ds-surface-muted hover:text-ds-ink'
                  )}
                >
                  <MdIcon name={item.icon} className="text-[17px]" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-ds-line px-5 py-3.5 text-[11.5px] text-ds-muted">
            Sessão de {data.employee.name}
          </div>
        </aside>

        <div
          ref={phoneRef}
          className="relative flex h-[100dvh] w-full max-w-[520px] flex-col overflow-hidden bg-ds-canvas lg:h-[100dvh] lg:max-w-none lg:flex-1"
          style={{ overflow: 'clip' }}
        >
          <header className="relative z-[5] flex shrink-0 items-center justify-between gap-2.5 border-b border-ds-line bg-ds-surface px-4 pb-3 pt-[calc(10px+env(safe-area-inset-top))] lg:px-8 lg:pb-4 lg:pt-7">
            <div className="hidden min-w-0 lg:block">
              <h1 className="text-[22px] font-semibold tracking-[-0.3px] text-ds-ink">{sectionTitle}</h1>
              <p className="mt-0.5 text-[12px] text-ds-muted">Portal do colaborador</p>
            </div>
            <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
              {branding.logoUrl ? (
                <img
                  src={branding.logoUrl}
                  alt={branding.name}
                  className="h-[34px] w-[34px] shrink-0 rounded-ds-sm bg-ds-surface-muted object-contain p-1"
                />
              ) : (
                <div className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-ds-sm bg-ds-brand-gradient text-[11px] font-semibold tracking-[-0.01em] text-white">
                  RH
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold leading-tight text-ds-ink">Kima RH</p>
                <p className="mt-px truncate text-[11.5px] text-ds-muted">{branding.name}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Notificações"
                onClick={() => setSheet('notifications')}
                className="relative grid h-9 w-9 place-items-center rounded-ds-sm border border-ds-line bg-ds-surface text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-brand"
              >
                <MdIcon name="fa-bell" className="text-[19px]" />
                {portalNotifications.unreadCount > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border-[1.5px] border-ds-surface bg-ds-danger px-1 text-[9.5px] font-bold text-white">
                    {portalNotifications.unreadCount > 9 ? '9+' : portalNotifications.unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label="Abrir perfil"
                onClick={() => setTab('perfil')}
                className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-ds-brand-soft text-[12px] font-semibold text-ds-brand-ink"
              >
                {data.employee.photoUrl ? (
                  <img
                    src={data.employee.photoUrl}
                    alt={data.employee.name}
                    className="h-9 w-9 object-cover"
                  />
                ) : (
                  initials(data.employee.name)
                )}
              </button>
            </div>
          </header>

          <main
            id="portal-content"
            ref={contentRef}
            tabIndex={-1}
            className="flex-1 overflow-y-auto overflow-x-hidden px-4 pb-5 pt-[18px] focus:outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:px-8 lg:py-6"
            style={{ overscrollBehavior: 'contain' }}
          >
            <motion.div
              key={tab}
              className="mx-auto w-full max-w-[520px] lg:max-w-[860px]"
              initial={{ opacity: 0, y: 7 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24 }}
            >
              {tab === 'inicio' && (
                <PortalHome
                  data={data}
                  now={now}
                  onNavigate={setTab}
                  onOpenAgenda={() => openAgenda('agenda')}
                  onOpenLeave={() => {
                    setTab('ferias');
                    setSheet('leave');
                  }}
                  onOpenCirculars={() => openAgenda('circulars')}
                  onOpenCircular={openCircular}
                  onPunch={() => setTab('ponto')}
                />
              )}
              {tab === 'ponto' && (
                <PortalAttendance data={data} now={now} onPunch={() => void handlePunch()} />
              )}
              {tab === 'escalas' && <PortalShifts data={data} />}
              {tab === 'ferias' && (
                <PortalLeave data={data} onNewRequest={() => setSheet('leave')} />
              )}
              {tab === 'recibos' && (
                <PortalPayslips
                  data={data}
                  onOpenPayslip={openPayslip}
                  onDownload={handleDownload}
                />
              )}
              {tab === 'perfil' && (
                <PortalProfile
                  data={data}
                  dark={dark}
                  notifications={notifications}
                  onToggleDark={handleToggleDark}
                  onToggleNotifications={handleToggleNotifications}
                  onLogout={onLogout}
                />
              )}
            </motion.div>
          </main>

          <nav
            aria-label="Navegação principal"
            className="relative z-10 flex shrink-0 items-stretch gap-0.5 border-t border-ds-line bg-ds-surface px-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2 lg:hidden"
          >
            {visibleTabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex flex-1 flex-col items-center gap-[3px] rounded-ds px-0.5 pb-[5px] pt-[7px] text-ds-muted transition-colors',
                    active ? 'text-ds-brand-ink' : 'hover:text-ds-body'
                  )}
                >
                  <span
                    className={cn(
                      'grid h-[34px] w-full max-w-[58px] place-items-center rounded-full transition-all',
                      active && 'bg-ds-brand-gradient text-white shadow-[0_6px_16px_-6px_rgba(124,58,237,0.65)]'
                    )}
                  >
                    <MdIcon name={item.icon} className="text-[22px]" />
                  </span>
                  <span
                    className={cn(
                      'text-[10.5px] font-medium tracking-[0.01em]',
                      active && 'font-semibold'
                    )}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>

          <div
            role="status"
            aria-live="polite"
            className={cn(
              'absolute bottom-[92px] left-1/2 z-[80] flex max-w-[calc(100%_-_32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-ds-ink px-[18px] py-[13px] text-[13px] font-medium text-white shadow-lg transition-all duration-200 lg:bottom-7',
              toast ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
            )}
          >
            <MdIcon name="fa-circle-check" className="text-[17px] text-[#6ee7b7]" />
            <span>{toast ?? 'Ação concluída.'}</span>
          </div>

          <LeaveSheet
            open={sheet === 'leave'}
            onClose={() => setSheet(null)}
            onSubmit={handleRequestLeave}
          />
          <PayslipSheet
            open={sheet === 'payslip'}
            onClose={() => setSheet(null)}
            entry={selectedPayslip}
            onDownload={handleDownload}
          />
          <PortalNotifications
            open={sheet === 'notifications'}
            onClose={() => setSheet(null)}
            items={portalNotifications.items}
            unreadCount={portalNotifications.unreadCount}
            isUnread={portalNotifications.isUnread}
            onMarkAllRead={portalNotifications.markAllRead}
            onDismiss={portalNotifications.dismiss}
            onOpen={openNotification}
          />
          <AgendaSheet
            open={sheet === 'agenda'}
            onClose={() => setSheet(null)}
            events={data.events}
            circulars={data.circulars}
            initialTab={agendaTab}
            onOpenCircular={openCircular}
          />
          <CircularReader
            circular={selectedCircular}
            onClose={() => setSelectedCircular(null)}
            loadBody={loadCircular}
          />
        </div>
      </div>
    </div>
    </MotionConfig>
  );
}
