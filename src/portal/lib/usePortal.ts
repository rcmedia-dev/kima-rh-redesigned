import { useCallback, useEffect, useRef, useState } from 'react';
import {
  closeAttendance,
  createAttendance,
  createLeave,
  describeDbError,
  findEmployee,
  getAttendancePointSettings,
  getCircular,
  listAttendance,
  listCirculars,
  listEvents,
  listLeave,
  listPayroll,
  listShiftAssignments,
  listShifts,
  logPortalActivity,
} from './supabase/repository';
import type { ActionResultLike, LeaveInput } from '../components/portalTypes';
import {
  formatClock,
  localIsoDate,
  resolveShiftForDate,
  toMinutes,
} from '../components/portalUtils';
import { countDays, workingDaysBetween } from './dates';
import type { AuthSession } from './session';
import {
  DEFAULT_ATTENDANCE_POINT_SETTINGS,
  VACATION_DAYS_PER_YEAR,
  type AttendancePointSettings,
  type AttendanceRecord,
  type CalendarEvent,
  type Circular,
  type Employee,
  type LeaveBalance,
  type LeaveRequest,
  type PayrollEntry,
  type Shift,
  type ShiftAssignment,
} from './types';

export interface PortalSnapshot {
  employee: Employee;
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  payroll: PayrollEntry[];
  events: CalendarEvent[];
  circulars: Circular[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  balance: LeaveBalance;
  /** Método de ponto e descontos configurados pelo RH. */
  pointSettings: AttendancePointSettings;
}

export interface PortalState {
  snapshot: PortalSnapshot | null;
  loading: boolean;
  error: string | null;
  /** A conta existe mas não está ligada a nenhum colaborador da empresa. */
  notLinked: boolean;
}

export interface PunchResult {
  ok: boolean;
  message: string;
}

const rangesOverlap = (startA: string, endA: string, startB: string, endB: string) =>
  startA <= endB && startB <= endA;

/** Saldo de férias do ano: direito anual − aprovadas − pendentes. */
const balanceFor = (requests: LeaveRequest[], year: number): LeaveBalance => {
  let approved = 0;
  let pending = 0;

  for (const request of requests) {
    if (request.type !== 'Férias') continue;
    if (!request.startDate.startsWith(String(year))) continue;
    if (request.status === 'Aprovada') approved += request.workingDays;
    else if (request.status === 'Pendente') pending += request.workingDays;
  }

  return {
    entitlement: VACATION_DAYS_PER_YEAR,
    approved,
    pending,
    available: Math.max(0, VACATION_DAYS_PER_YEAR - approved - pending),
  };
};

const circularMatchesEmployee = (circular: Circular, employee: Employee) => {
  if (circular.audienceType === 'Todos') return true;
  if (circular.audienceType === 'Departamentos') {
    return circular.audienceDepartments.includes(employee.department);
  }
  return (
    circular.audienceEmployeeIds.includes(employee.id) ||
    circular.audienceEmployeeIds.includes(employee.email)
  );
};

/**
 * Dados e ações do portal do colaborador, lidos da BD Supabase partilhada
 * com o desktop do RH (nada é guardado localmente no telemóvel).
 */
export function usePortal(session: AuthSession) {
  const [state, setState] = useState<PortalState>({
    snapshot: null,
    loading: true,
    error: null,
    notLinked: false,
  });
  const snapshotRef = useRef<PortalSnapshot | null>(null);
  snapshotRef.current = state.snapshot;
  const loadingRef = useRef(false);
  const circularCacheRef = useRef<Map<string, string>>(new Map());

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      if (loadingRef.current) return;
      loadingRef.current = true;

      if (!options?.silent) {
        setState((prev) => ({ ...prev, loading: true, error: null }));
      }

      try {
        const employee = await findEmployee(session);

        if (!employee) {
          setState({ snapshot: null, loading: false, error: null, notLinked: true });
          return;
        }

        const [
          attendance,
          leaveRequests,
          payroll,
          events,
          allCirculars,
          shifts,
          shiftAssignments,
          pointSettings,
        ] = await Promise.all([
          listAttendance(employee.id),
          listLeave(employee.id),
          listPayroll(employee.id),
          listEvents(),
          listCirculars(),
          listShifts(),
          listShiftAssignments(employee.id),
          getAttendancePointSettings().catch(() => null),
        ]);

        const nowTime = Date.now();
        const circulars = allCirculars
          .filter(
            (circular) =>
              (!circular.expiresAt || Date.parse(circular.expiresAt) >= nowTime) &&
              circularMatchesEmployee(circular, employee)
          )
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '');
          });

        setState({
          snapshot: {
            employee,
            attendance,
            leaveRequests,
            payroll,
            events,
            circulars,
            shifts,
            shiftAssignments,
            balance: balanceFor(leaveRequests, new Date().getFullYear()),
            pointSettings: pointSettings ?? DEFAULT_ATTENDANCE_POINT_SETTINGS,
          },
          loading: false,
          error: null,
          notLinked: false,
        });
      } catch (error) {
        setState((prev) => ({
          ...prev,
          loading: false,
          error: describeDbError(error),
        }));
      } finally {
        loadingRef.current = false;
      }
    },
    [session]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Ao voltar à app, recarrega os dados (o RH pode ter aprovado pedidos).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load({ silent: true });
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load({ silent: true });
    }, 15000);

    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const punch = useCallback(async (): Promise<PunchResult> => {
    const snapshot = snapshotRef.current;
    if (!snapshot) return { ok: false, message: 'Sem colaborador associado.' };

    const now = new Date();
    const today = localIsoDate(now);
    const clock = formatClock(now);
    const record = snapshot.attendance.find((item) => item.date === today);

    try {
      if (!record) {
        // A mesma escala/tolerância usada pelo desktop na folha: sem regras
        // duplicadas, o atraso só existe depois da tolerância da escala.
        const shift = resolveShiftForDate(
          snapshot.shifts,
          snapshot.shiftAssignments,
          snapshot.employee.id,
          today
        );
        const expectedStart = shift?.startTime ?? '08:00';
        const tolerance = shift?.toleranceMinutes ?? 10;
        const expected = toMinutes(expectedStart);
        const actual = toMinutes(clock);
        const late = expected !== null && actual !== null && actual > expected + tolerance;

        const created = await createAttendance({
          employeeId: snapshot.employee.id,
          employee: snapshot.employee.name,
          department: snapshot.employee.department,
          date: today,
          entry: clock,
          exit: '',
          status: late ? 'Atraso' : 'Presente',
          notes: shift ? '' : 'Ponto registado por QR sem escala aplicável.',
        });

                setState((prev) =>
          prev.snapshot
            ? { ...prev, snapshot: { ...prev.snapshot, attendance: [created, ...prev.snapshot.attendance] } }
            : prev
        );

        void logPortalActivity({
          actor: session.name || snapshot.employee.name,
          actorId: session.userId,
          actorRole: session.memberRole,
          message: `registou a entrada às ${clock}.`,
          kind: 'attendance',
        });

        return { ok: true, message: `Entrada registada às ${clock}.` };
      }

      if (!record.exit) {
        const updated = await closeAttendance(
          record.id,
          clock,
          record.status === 'Atraso' ? 'Atraso' : 'Presente'
        );

        setState((prev) =>
          prev.snapshot
            ? {
                ...prev,
                snapshot: {
                  ...prev.snapshot,
                  attendance: prev.snapshot.attendance.map((item) =>
                    item.id === updated.id ? updated : item
                  ),
                },
              }
            : prev
        );

        void logPortalActivity({
          actor: session.name || snapshot.employee.name,
          actorId: session.userId,
          actorRole: session.memberRole,
          message: `registou a saída às ${clock}.`,
          kind: 'attendance',
        });

        return { ok: true, message: `Saída registada às ${clock}.` };
      }

      return { ok: true, message: 'O ponto de hoje já está concluído.' };
    } catch (error) {
      return { ok: false, message: describeDbError(error) };
    }
  }, [session]);

  const requestLeave = useCallback(async (input: LeaveInput): Promise<ActionResultLike> => {
    const snapshot = snapshotRef.current;
    if (!snapshot) return { ok: false, error: 'Sem colaborador associado.' };

    if (!input.startDate || !input.endDate) {
      return { ok: false, error: 'Indique o período do pedido.' };
    }
    if (input.endDate < input.startDate) {
      return { ok: false, error: 'A data de fim deve ser igual ou posterior ao início.' };
    }

    const days = countDays(input.startDate, input.endDate) ?? 0;
    if (days === 0) return { ok: false, error: 'Indique um período válido.' };

    const conflict = snapshot.leaveRequests.find(
      (request) =>
        request.status !== 'Rejeitada' &&
        rangesOverlap(input.startDate, input.endDate, request.startDate, request.endDate)
    );

    if (conflict) {
      return {
        ok: false,
        error: `Período sobrepõe-se ao pedido ${conflict.status.toLowerCase()} de ${conflict.startDate} a ${conflict.endDate}.`,
      };
    }

    const workingDays = workingDaysBetween(input.startDate, input.endDate);

    if (input.type === 'Férias') {
      const year = Number(input.startDate.slice(0, 4));
      const balance = balanceFor(snapshot.leaveRequests, year);

      if (workingDays > balance.available) {
        return {
          ok: false,
          error: `Saldo de férias insuficiente para ${year}: ${balance.available} dia(s) disponíveis, ${workingDays} pedidos.`,
        };
      }
    }

    try {
      const request = await createLeave({
        employeeId: snapshot.employee.id,
        employee: snapshot.employee.name,
        department: snapshot.employee.department,
        type: input.type,
        startDate: input.startDate,
        endDate: input.endDate,
        days,
        workingDays,
        status: 'Pendente',
        reason: input.reason.trim(),
        attachmentName: '',
      });

      const leaveRequests = [request, ...snapshot.leaveRequests];
      const year = Number(request.startDate.slice(0, 4));

      setState((prev) =>
        prev.snapshot
          ? {
              ...prev,
              snapshot: {
                ...prev.snapshot,
                leaveRequests,
                balance: balanceFor(leaveRequests, year),
              },
            }
          : prev
      );

      void logPortalActivity({
        actor: session.name || snapshot.employee.name,
        actorId: session.userId,
        actorRole: session.memberRole,
        message: `pediu ${input.type.toLowerCase()} de ${input.startDate} a ${input.endDate}.`,
        kind: 'leave',
      });

      return { ok: true };
    } catch (error) {
      return { ok: false, error: describeDbError(error) };
    }
  }, [session]);

  const loadCircular = useCallback(
    async (circular: Circular): Promise<{ ok: boolean; html?: string; error?: string }> => {
      if (circular.bodyHtml) return { ok: true, html: circular.bodyHtml };

      const cached = circularCacheRef.current.get(circular.id);
      if (cached) return { ok: true, html: cached };

      try {
        const full = await getCircular(circular.id);
        if (!full) return { ok: false, error: 'Comunicado indisponível.' };
        circularCacheRef.current.set(circular.id, full.bodyHtml);
        return { ok: true, html: full.bodyHtml };
      } catch (error) {
        return { ok: false, error: describeDbError(error) };
      }
    },
    []
  );

  return {
    ...state,
    reload: load,
    punch,
    requestLeave,
    loadCircular,
  };
}
