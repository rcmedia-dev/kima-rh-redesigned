import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { formatMoney } from '../lib/money';
import { payrollNet } from '../lib/types';
import type { Circular } from '../lib/types';
import type { AuthSession } from '../lib/session';
import { cn } from '../lib/utils';
import { usePortal } from '../lib/usePortal';
import { PortalAttendance } from './PortalAttendance';
import { PortalHome } from './PortalHome';
import { PortalLeave } from './PortalLeave';
import { PortalPayslips } from './PortalPayslips';
import { PortalProfile } from './PortalProfile';
import { CircularReader } from './PortalCirculars';
import { PortalShifts } from './PortalShifts';
import { AgendaSheet, LeaveSheet, PayslipSheet } from './PortalSheets';
import { PortalButton } from './portalUi';
import type { ActionResultLike, LeaveInput, PortalData, PortalTab } from './portalTypes';
import { localIsoDate, periodLabel, workedMinutesFor } from './portalUtils';

type PortalSheetName = 'leave' | 'payslip' | 'agenda';

interface PersonalAreaPageProps {
  session: AuthSession;
  tab: PortalTab;
  onNavigate: (tab: PortalTab) => void;
  onLogout: () => void;
  onActivate?: () => void;
}

/**
 * Área pessoal dentro do shell desktop do Kima RH (mesmo menu e cores do RH).
 * Reutiliza os ecrãs do portal do colaborador. No telemóvel o portal mantém o
 * layout próprio.
 */
export function PersonalAreaPage({
  session,
  tab,
  onNavigate,
  onLogout,
  onActivate,
}: PersonalAreaPageProps) {
  const { snapshot, loading, error, notLinked, reload, punch, requestLeave, loadCircular } =
    usePortal(session);
  const [now, setNow] = useState(() => new Date());
  const [dark, setDark] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [sheet, setSheet] = useState<PortalSheetName | null>(null);
  const [agendaTab, setAgendaTab] = useState<'agenda' | 'circulars'>('agenda');
  const [selectedCircular, setSelectedCircular] = useState<Circular | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [tab]);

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

  useEffect(() => {
    if (snapshot && hidePonto && tab === 'ponto') onNavigate('inicio');
  }, [snapshot, hidePonto, tab, onNavigate]);

  const openAgenda = (nextTab: 'agenda' | 'circulars' = 'agenda') => {
    setAgendaTab(nextTab);
    setSheet('agenda');
  };

  const openCircular = (circular: Circular) => {
    setSheet(null);
    setSelectedCircular(circular);
  };

  const handlePunch = async () => {
    const result = await punch();
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
  };

  const handleRequestLeave = async (input: LeaveInput): Promise<ActionResultLike> => {
    const result = await requestLeave(input);
    if (result.ok) {
      setSheet(null);
      onNavigate('ferias');
      toast.success(`Pedido de ${input.type.toLowerCase()} enviado para aprovação.`);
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
    toast.success('Download do recibo iniciado.');
  };

  const selectedPayslip = selectedPeriod
    ? snapshot?.payroll.find((entry) => entry.period === selectedPeriod)
    : undefined;

  if (loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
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
        <p className="text-ds-sm text-ds-muted">A carregar os seus dados…</p>
      </div>
    );
  }

  if (error || notLinked || !data) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="w-full max-w-md rounded-ds-lg border border-ds-line bg-ds-surface p-6 text-center">
          <h1 className="text-ds-title text-ds-ink">
            {error ? 'Sem ligação aos dados' : 'Conta sem colaborador associado'}
          </h1>
          <p className="mt-1.5 text-ds-sm text-ds-muted">
            {error ??
              'Peça ao RH para ligar esta conta a um colaborador da empresa e tente novamente.'}
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            {!error && notLinked && onActivate && (
              <PortalButton onClick={onActivate}>Tenho um código de convite</PortalButton>
            )}
            <PortalButton variant={error ? 'primary' : 'secondary'} onClick={() => void reload()}>
              Tentar novamente
            </PortalButton>
            <PortalButton variant="ghost" onClick={onLogout}>
              Terminar sessão
            </PortalButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={contentRef}
      className={cn('mx-auto w-full max-w-[860px]', dark && 'dark')}
    >
      <div key={tab}>
        {tab === 'inicio' && (
          <PortalHome
            data={data}
            now={now}
            onNavigate={onNavigate}
            onOpenAgenda={() => openAgenda('agenda')}
            onOpenLeave={() => {
              onNavigate('ferias');
              setSheet('leave');
            }}
            onOpenCirculars={() => openAgenda('circulars')}
            onOpenCircular={openCircular}
            onPunch={() => onNavigate('ponto')}
          />
        )}
        {tab === 'ponto' && !hidePonto && (
          <PortalAttendance data={data} now={now} onPunch={() => void handlePunch()} />
        )}
        {tab === 'escalas' && <PortalShifts data={data} />}
        {tab === 'ferias' && (
          <PortalLeave data={data} onNewRequest={() => setSheet('leave')} />
        )}
        {tab === 'recibos' && (
          <PortalPayslips
            data={data}
            onOpenPayslip={(period) => {
              setSelectedPeriod(period);
              setSheet('payslip');
            }}
            onDownload={handleDownload}
          />
        )}
        {tab === 'perfil' && (
          <PortalProfile
            data={data}
            dark={dark}
            notifications={notifications}
            onToggleDark={(value) => {
              setDark(value);
              toast(value ? 'Tema escuro ativado.' : 'Tema claro ativado.');
            }}
            onToggleNotifications={(value) => {
              setNotifications(value);
              toast(value ? 'Notificações ativadas.' : 'Notificações desativadas.');
            }}
            onLogout={onLogout}
          />
        )}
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
  );
}
