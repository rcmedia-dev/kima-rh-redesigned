import { useMemo } from 'react';
import {
  Users,
  Megaphone,
  UserPlus,
  Calendar,
  CalendarDays,
  ClipboardCheck,
  FileCheck,
  Clock3,
  CreditCard,
  Check,
  X,
  Sun,
  Settings,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { ActivityEntry } from '../mockData';
import { formatDateRange } from '../lib/dates';
import { useHr } from '../store/hr';
import './dashboard-redesign.css';

const WEEKDAYS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const DEPT_COLORS = ['#7c3aed', '#10b981', '#f59e0b', '#6366f1', '#f43f5e', '#3b82f6'];
const AVATAR_TONES = ['t-brand', 't-indigo', 't-mint', 't-amber', 't-info', 't-neutral'];
const DEPT_TONES = ['d-indigo', 'd-brand', 'd-mint', 'd-amber'];
const REQ_AVATAR_TONES = ['t-indigo', 't-amber', 't-mint', 't-brand'];

type PulseState = '' | 'p' | 'a' | 'l' | 'f';

const ACTIVITY_META: Record<ActivityEntry['kind'], { icon: LucideIcon; tone: string }> = {
  employee: { icon: UserPlus, tone: 'tint-mint' },
  leave: { icon: FileCheck, tone: 'tint-amber' },
  attendance: { icon: ClipboardCheck, tone: 'tint-info' },
  payroll: { icon: Clock3, tone: 'tint-brand' },
  org: { icon: Users, tone: 'tint-brand' },
  event: { icon: Calendar, tone: 'tint-info' },
  circular: { icon: Megaphone, tone: 'tint-brand' },
  settings: { icon: Settings, tone: 'tint-neutral' },
};

const pad2 = (value: number) => String(value).padStart(2, '0');
const toIso = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

const monthShort = (iso: string) => {
  const [, month] = iso.split('-');
  const index = Number(month) - 1;
  return MONTHS_SHORT[index] ?? '';
};

const relativeTime = (iso: string) => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';

  const diff = Date.now() - then;
  if (diff < 0) {
    const [year, month, day] = iso.slice(0, 10).split('-');
    return `${Number(day)} de ${MONTHS_LONG[Number(month) - 1]} de ${year}`;
  }

  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `há ${days} dia${days === 1 ? '' : 's'}`;

  const [year, , day] = iso.slice(0, 10).split('-');
  return `${Number(day)} ${monthShort(iso)} ${year}`;
};

const lastMonths = (count: number) => {
  const now = new Date();
  const months: { key: string; label: string; fullLabel: string }[] = [];

  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const index = date.getMonth();
    months.push({
      key: `${date.getFullYear()}-${pad2(index + 1)}`,
      label: MONTHS_SHORT[index],
      fullLabel: MONTHS_LONG[index],
    });
  }

  return months;
};

interface Point {
  x: number;
  y: number;
}

const CHART = { left: 48, right: 543, top: 16, bottom: 190, width: 560, height: 232 };

const xFor = (index: number, count: number) =>
  count <= 1 ? (CHART.left + CHART.right) / 2 : CHART.left + index * ((CHART.right - CHART.left) / (count - 1));
const yFor = (value: number) =>
  CHART.bottom - (Math.min(100, Math.max(0, value)) / 100) * (CHART.bottom - CHART.top);

const smoothPath = (points: Point[]) => {
  if (points.length === 0) return '';
  const fmt = (value: number) => Number(value.toFixed(1));
  let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;

  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const clampY = (value: number) => Math.min(CHART.bottom, Math.max(CHART.top, value));
    const c1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${fmt(c1x)} ${fmt(c1y)}, ${fmt(c2x)} ${fmt(c2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`;
  }

  return d;
};

interface DashboardProps {
  onNavigate: (tab: string) => void;
  userName?: string;
}

export default function Dashboard({ onNavigate, userName = '' }: DashboardProps) {
  const { employees, attendance, leaveRequests, activity, decideLeave, settings } = useHr();

  const now = useMemo(() => new Date(), []);
  const today = toIso(now);
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite';
  const accountName = userName.trim();
  const firstName =
    accountName && accountName.toLowerCase() !== settings.name.trim().toLowerCase()
      ? accountName.split(/\s+/)[0]
      : '';
  const todayLabel = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;

  const activeEmployees = useMemo(
    () => employees.filter((employee) => employee.status === 'Ativo'),
    [employees]
  );

  const presentToday = useMemo(
    () =>
      attendance.filter(
        (record) =>
          record.date === today && (record.status === 'Presente' || record.status === 'Atraso')
      ).length,
    [attendance, today]
  );

  const lateToday = useMemo(
    () =>
      attendance.filter((record) => record.date === today && record.status === 'Atraso').length,
    [attendance, today]
  );

  const onLeaveToday = useMemo(
    () =>
      leaveRequests.filter(
        (request) =>
          request.status === 'Aprovada' &&
          request.startDate <= today &&
          request.endDate >= today
      ),
    [leaveRequests, today]
  );

  const pendingRequests = useMemo(
    () => leaveRequests.filter((request) => request.status === 'Pendente'),
    [leaveRequests]
  );

  // Pulso da equipa: semana atual (Seg–Dom), uma barra por pessoa ativa.
  const week = useMemo(() => {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const offset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - offset);

    const people = activeEmployees.slice(0, 8);
    const leaveByEmployee = new Map<string, { start: string; end: string }[]>();
    for (const request of leaveRequests) {
      if (request.status !== 'Aprovada') continue;
      const list = leaveByEmployee.get(request.employeeId) ?? [];
      list.push({ start: request.startDate, end: request.endDate });
      leaveByEmployee.set(request.employeeId, list);
    }
    const attendanceByKey = new Map<string, (typeof attendance)[number]>();
    for (const record of attendance) {
      attendanceByKey.set(`${record.employeeId}|${record.date}`, record);
    }

    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const iso = toIso(date);
      const segments: PulseState[] = people.map((employee) => {
        const onLeave = (leaveByEmployee.get(employee.id) ?? []).some(
          (range) => range.start <= iso && range.end >= iso
        );
        if (onLeave) return 'l';

        const record = attendanceByKey.get(`${employee.id}|${iso}`);
        if (!record) return '';
        if (record.status === 'Presente') return 'p';
        if (record.status === 'Atraso') return 'a';
        if (record.status === 'Ausente') return 'f';
        return 'l';
      });

      return {
        iso,
        dow: WEEKDAYS_SHORT[index],
        num: date.getDate(),
        isToday: iso === today,
        isFuture: iso > today,
        segments,
      };
    });

    const hasLate = days.some((day) => day.segments.includes('a'));
    const hasAbsent = days.some((day) => day.segments.includes('f'));

    return { days, peopleCount: people.length, hasLate, hasAbsent };
  }, [activeEmployees, attendance, leaveRequests, now, today]);

  const attendanceMonths = useMemo(
    () =>
      lastMonths(6).map((month) => {
        const records = attendance.filter((record) => record.date.startsWith(month.key));
        const total = records.length;
        const percent = (count: number) => (total === 0 ? 0 : Math.round((count / total) * 100));

        return {
          ...month,
          total,
          present: percent(
            records.filter((record) => record.status === 'Presente' || record.status === 'Atraso')
              .length
          ),
          absent: percent(records.filter((record) => record.status === 'Ausente').length),
          onLeave: percent(records.filter((record) => record.status === 'Férias').length),
        };
      }),
    [attendance]
  );

  // Selo de presença: mês mais recente com registos.
  const presenceKpi = useMemo(() => {
    for (let index = attendanceMonths.length - 1; index >= 0; index -= 1) {
      const month = attendanceMonths[index];
      if (month.total > 0) {
        return { value: month.present, label: month.fullLabel };
      }
    }
    return null;
  }, [attendanceMonths]);

  const chart = useMemo(() => {
    const count = attendanceMonths.length;
    const pointsFor = (key: 'present' | 'absent' | 'onLeave') =>
      attendanceMonths.map((month, index) => ({
        x: xFor(index, count),
        y: yFor(month[key]),
      }));

    const present = pointsFor('present');
    const absent = pointsFor('absent');
    const onLeave = pointsFor('onLeave');
    const presentLine = smoothPath(present);
    const area =
      present.length > 0
        ? `${presentLine} L ${present[present.length - 1].x} ${CHART.bottom} L ${present[0].x} ${CHART.bottom} Z`
        : '';

    let peakIndex = 0;
    attendanceMonths.forEach((month, index) => {
      if (month.present > attendanceMonths[peakIndex].present) peakIndex = index;
    });
    const peak = {
      ...present[peakIndex],
      value: attendanceMonths[peakIndex]?.present ?? 0,
    };

    return {
      present,
      presentLine,
      area,
      absentLine: smoothPath(absent),
      onLeaveLine: smoothPath(onLeave),
      peak,
    };
  }, [attendanceMonths]);

  const departmentData = useMemo(() => {
    const counts = new Map<string, number>();

    for (const employee of activeEmployees) {
      const key = employee.department.trim() || 'Sem departamento';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 6);
    if (sorted.length > 6) {
      const rest = sorted.slice(6).reduce((sum, [, value]) => sum + value, 0);
      top.push(['Outro', rest]);
    }

    const total = activeEmployees.length;
    let cursor = 0;
    const slices = top.map(([name, value], index) => {
      const percent = total === 0 ? 0 : (value / total) * 100;
      const gap = top.length > 1 ? 3 : 0;
      const start = cursor + gap / 2;
      const length = Math.max(percent - gap, 0.6);
      cursor += percent;
      return {
        name,
        value,
        percent: Math.round(percent),
        color: DEPT_COLORS[index % DEPT_COLORS.length],
        dashArray: `${Number(length.toFixed(2))} ${Number((100 - length).toFixed(2))}`,
        dashOffset: -Number(start.toFixed(2)),
      };
    });

    return { slices, total };
  }, [activeEmployees]);

  const teamDepartments = useMemo(() => {
    const order: string[] = [];
    for (const employee of employees) {
      const key = employee.department.trim();
      if (key && !order.includes(key)) order.push(key);
    }
    return order;
  }, [employees]);

  const team = employees.slice(0, 6);
  const recentActivity = activity.slice(0, 4);

  const handleDecision = (id: string, status: 'Aprovada' | 'Rejeitada', name: string) => {
    const result = decideLeave(id, status, '');
    if (!result.ok) {
      toast(result.error ?? 'Não foi possível decidir o pedido.');
      return;
    }
    toast(
      status === 'Aprovada'
        ? `Pedido de ${name} aprovado.`
        : `Pedido de ${name} recusado.`
    );
  };

  const lead = useMemo(() => {
    if (employees.length === 0) {
      return 'Ainda não há funcionários registados. Adiciona o primeiro para começares a acompanhar a equipa.';
    }
    let text =
      presentToday === 0
        ? 'Ainda sem registos de presença hoje'
        : `${presentToday} ${presentToday === 1 ? 'pessoa presente' : 'pessoas presentes'} hoje${
            lateToday > 0 ? ` (${lateToday} com atraso)` : ''
          }`;
    if (onLeaveToday.length > 0) {
      text += `, ${onLeaveToday.length} em licença`;
    }
    text += '. ';
    text +=
      pendingRequests.length > 0
        ? `Há ${pendingRequests.length} ${pendingRequests.length === 1 ? 'pedido' : 'pedidos'} à espera da tua decisão.`
        : 'Sem pedidos à espera de decisão.';
    return text;
  }, [employees.length, onLeaveToday.length, pendingRequests.length, presentToday, lateToday]);

  const leaveHint = useMemo(() => {
    if (onLeaveToday.length === 0) return 'sem licenças a decorrer';
    const types = Array.from(
      new Set(onLeaveToday.map((request) => request.type.toLowerCase()))
    ).join(', ');
    const latestEnd = onLeaveToday
      .map((request) => request.endDate)
      .sort()
      .slice(-1)[0];
    if (!latestEnd) return types;
    const endYear = latestEnd.slice(0, 4);
    const suffix = endYear === today.slice(0, 4) ? monthShort(latestEnd) : `${monthShort(latestEnd)} ${endYear}`;
    return `${types} até ${suffix}`;
  }, [onLeaveToday, today]);

  const pendingHint =
    pendingRequests.length === 0 ? 'tudo em ordem' : 'a aguardar decisão';

  return (
    <div className="dash">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="dash-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <Sun className="ic" />
                {todayLabel}
              </p>
              <h1 id="dash-hero-title">
                {greeting}
                {firstName ? `, ${firstName}` : ''}.
              </h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={() => onNavigate('add-employee')}>
                  <UserPlus className="ic" />
                  Adicionar funcionário
                </button>
                <button type="button" className="btn-ghost" onClick={() => onNavigate('payroll')}>
                  <CreditCard className="ic" />
                  Ver folha do mês
                </button>
              </div>
            </div>

            <div className="pulse" aria-label="Pulso da equipa nesta semana">
              <div className="pulse-head">
                <span className="pulse-title">Pulso da equipa</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="week">
                {week.days.map((day) => (
                  <div
                    key={day.iso}
                    className={`day${day.isToday ? ' today' : ''}${day.isFuture ? ' future' : ''}`}
                    aria-current={day.isToday ? 'date' : undefined}
                  >
                    <span className="dow">{day.dow}</span>
                    <span className="stack">
                      {day.segments.length === 0 ? (
                        <i className="seg" />
                      ) : (
                        day.segments.map((state, index) => (
                          <i key={index} className={`seg${state ? ` ${state}` : ''}`} />
                        ))
                      )}
                    </span>
                    <span className="num">{day.num}</span>
                  </div>
                ))}
              </div>
              <div className="pulse-foot">
                <span><i className="k-p" />Presente</span>
                <span><i className="k-a" />Atraso</span>
                {week.hasAbsent && <span><i className="k-f" />Falta</span>}
                <span><i className="k-l" />Licença</span>
                <span><i className="k-n" />Por registar</span>
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary" aria-label="Indicadores de hoje">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <Users className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Colaboradores ativos</p>
              <p className="value">{activeEmployees.length}</p>
              <p className="hint">{employees.length} no total</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <ClipboardCheck className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Presentes hoje</p>
              <p className="value">{presentToday}</p>
              <p className="hint">
                {lateToday > 0
                  ? `${lateToday} ${lateToday === 1 ? 'atraso registado' : 'atrasos registados'}`
                  : 'sem atrasos'}
              </p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <CalendarDays className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Em licença</p>
              <p className="value">{onLeaveToday.length}</p>
              <p className="hint">{leaveHint}</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <Clock3 className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Pedidos à espera</p>
              <p className="value">{pendingRequests.length}</p>
              <p className="hint">{pendingHint}</p>
            </div>
          </div>
        </section>

        {/* Gráficos */}
        <div className="row-2 rise">
          <section className="card" aria-labelledby="dash-freq-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="dash-freq-title">Tendência de frequência</h2>
                <p className="card-sub">Últimos 6 meses, em percentagem dos registos</p>
              </div>
              {presenceKpi && (
                <span className="mini-kpi">
                  <b>{presenceKpi.value}%</b> presença em {presenceKpi.label}
                </span>
              )}
            </div>
            <div className="card-body">
              {attendance.length === 0 ? (
                <div className="dash-empty tall">
                  <span className="dash-empty-ico">
                    <ClipboardCheck className="ic" />
                  </span>
                  <strong>Sem registos de frequência</strong>
                  <span>Registe o ponto da equipa para começar a ver a tendência.</span>
                  <button type="button" className="link-btn" onClick={() => onNavigate('attendance')}>
                    Registar ponto
                  </button>
                </div>
              ) : (
                <>
                  <div className="legend">
                    <span><i style={{ background: '#10b981' }} />Presentes</span>
                    <span><i style={{ background: '#f43f5e' }} />Ausentes</span>
                    <span><i style={{ background: '#f59e0b' }} />Em licença</span>
                  </div>
                  <svg
                    viewBox={`0 0 ${CHART.width} ${CHART.height}`}
                    width="100%"
                    role="img"
                    aria-label="Gráfico de frequência dos últimos seis meses."
                  >
                    <defs>
                      <linearGradient id="dashAreaGreen" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity=".28" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <g stroke="var(--line)" strokeWidth="1" strokeDasharray="3 5">
                      <line x1={CHART.left} y1={yFor(100)} x2={CHART.right} y2={yFor(100)} />
                      <line x1={CHART.left} y1={yFor(50)} x2={CHART.right} y2={yFor(50)} />
                      <line x1={CHART.left} y1={yFor(0)} x2={CHART.right} y2={yFor(0)} />
                    </g>
                    <g fill="var(--subtle)" fontSize="10.5" fontFamily="Inter, sans-serif">
                      <text x="38" y={yFor(100) + 4} textAnchor="end">100%</text>
                      <text x="38" y={yFor(50) + 4} textAnchor="end">50%</text>
                      <text x="38" y={yFor(0) + 4} textAnchor="end">0%</text>
                      {attendanceMonths.map((month, index) => (
                        <text
                          key={month.key}
                          x={xFor(index, attendanceMonths.length)}
                          y={CHART.bottom + 30}
                          textAnchor="middle"
                        >
                          {month.label.charAt(0).toUpperCase() + month.label.slice(1)}
                        </text>
                      ))}
                    </g>
                    <path d={chart.area} fill="url(#dashAreaGreen)" />
                    <path
                      d={chart.presentLine}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <path
                      d={chart.absentLine}
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray="1 6"
                    />
                    <path
                      d={chart.onLeaveLine}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray="5 5"
                    />
                    {chart.present.length > 0 && (
                      <>
                        <circle cx={chart.peak.x} cy={chart.peak.y} r="8" fill="#10b981" opacity=".16" />
                        <circle
                          cx={chart.peak.x}
                          cy={chart.peak.y}
                          r="4"
                          fill="#10b981"
                          stroke="var(--card)"
                          strokeWidth="2"
                        />
                        <text
                          x={Math.min(Math.max(chart.peak.x, CHART.left + 18), CHART.right - 18)}
                          y={Math.max(chart.peak.y - 12, 12)}
                          textAnchor="middle"
                          fill="var(--mint-ink)"
                          fontSize="11"
                          fontWeight="600"
                          fontFamily="Inter, sans-serif"
                        >
                          {chart.peak.value}%
                        </text>
                      </>
                    )}
                  </svg>
                </>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="dash-dept-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="dash-dept-title">Por departamento</h2>
                <p className="card-sub">Colaboradores ativos por área</p>
              </div>
            </div>
            <div className="card-body">
              {departmentData.slices.length === 0 ? (
                <div className="dash-empty tall">
                  <span className="dash-empty-ico">
                    <Users className="ic" />
                  </span>
                  <strong>Sem colaboradores ativos</strong>
                  <span>Adicione funcionários para ver a distribuição por departamento.</span>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                  <svg
                    viewBox="0 0 168 168"
                    width="164"
                    height="164"
                    role="img"
                    aria-label="Distribuição de colaboradores ativos por departamento."
                    style={{ flex: 'none' }}
                  >
                    <g transform="rotate(-90 84 84)" fill="none" strokeWidth="17">
                      <circle cx="84" cy="84" r="56" pathLength="100" stroke="var(--line-soft)" />
                      {departmentData.slices.map((slice) => (
                        <circle
                          key={slice.name}
                          cx="84"
                          cy="84"
                          r="56"
                          pathLength="100"
                          stroke={slice.color}
                          strokeDasharray={slice.dashArray}
                          strokeDashoffset={slice.dashOffset}
                        />
                      ))}
                    </g>
                    <text
                      x="84"
                      y="82"
                      textAnchor="middle"
                      fontFamily="'Bricolage Grotesque', Inter, sans-serif"
                      fontSize="32"
                      fontWeight="700"
                      fill="var(--ink)"
                    >
                      {departmentData.total}
                    </text>
                    <text
                      x="84"
                      y="102"
                      textAnchor="middle"
                      fontFamily="Inter, sans-serif"
                      fontSize="11.5"
                      fontWeight="600"
                      fill="var(--muted)"
                    >
                      {departmentData.total === 1 ? 'ativo' : 'ativos'}
                    </text>
                  </svg>
                  <div style={{ flex: 1, minWidth: 150, display: 'flex', flexDirection: 'column', gap: 11 }}>
                    {departmentData.slices.map((slice) => (
                      <div
                        key={slice.name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          fontSize: 12.5,
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            color: 'var(--ink)',
                            fontWeight: 600,
                            minWidth: 0,
                          }}
                        >
                          <i
                            style={{
                              width: 9,
                              height: 9,
                              borderRadius: '50%',
                              background: slice.color,
                              flex: 'none',
                            }}
                          />
                          {slice.name}
                        </span>
                        <span className="num" style={{ color: 'var(--muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {slice.value}{' '}
                          <span style={{ color: 'var(--subtle)', fontWeight: 500 }}>· {slice.percent}%</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Pedidos + ações rápidas */}
        <div className="row-2 rise">
          <section className="card" aria-labelledby="dash-req-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="dash-req-title">Pedidos à espera</h2>
                <p className="card-sub">Licenças que precisam da tua resposta</p>
              </div>
              <button type="button" className="link-btn" onClick={() => onNavigate('leave')}>
                Ver todas as licenças
              </button>
            </div>
            <div className="card-body">
              {pendingRequests.length === 0 ? (
                <div className="dash-empty">
                  <span className="dash-empty-ico">
                    <FileCheck className="ic" />
                  </span>
                  <strong>Sem pedidos à espera</strong>
                  <span>Os novos pedidos de licença aparecem aqui.</span>
                </div>
              ) : (
                pendingRequests.slice(0, 3).map((request, index) => (
                  <div key={request.id} className="req">
                    <span className={`av ${REQ_AVATAR_TONES[index % REQ_AVATAR_TONES.length]}`} aria-hidden="true">
                      {initials(request.employee)}
                    </span>
                    <div className="req-info">
                      <p className="req-name">{request.employee}</p>
                      <p className="req-meta">
                        {request.type} · {request.department}
                      </p>
                      <p className="req-dates">
                        {formatDateRange(request.startDate, request.endDate)} ·{' '}
                        {request.workingDays > 0
                          ? `${request.workingDays} ${request.workingDays === 1 ? 'dia útil' : 'dias úteis'}`
                          : `${request.days} ${request.days === 1 ? 'dia' : 'dias'}`}
                      </p>
                    </div>
                    <div className="req-actions">
                      <button
                        type="button"
                        className="btn-approve"
                        onClick={() => handleDecision(request.id, 'Aprovada', request.employee)}
                      >
                        <Check className="ic" />
                        Aprovar
                      </button>
                      <button
                        type="button"
                        className="btn-deny"
                        onClick={() => handleDecision(request.id, 'Rejeitada', request.employee)}
                      >
                        <X className="ic" />
                        Recusar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="dash-actions-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="dash-actions-title">Ações rápidas</h2>
                <p className="card-sub">O que costumas fazer a seguir</p>
              </div>
            </div>
            <div className="card-body">
              <div className="actions">
                <button type="button" className="action" onClick={() => onNavigate('add-employee')}>
                  <span className="action-ico tint-brand">
                    <UserPlus className="ic" />
                  </span>
                  <span className="action-label">Adicionar funcionário</span>
                </button>
                <button type="button" className="action" onClick={() => onNavigate('attendance')}>
                  <span className="action-ico tint-mint">
                    <ClipboardCheck className="ic" />
                  </span>
                  <span className="action-label">Registar presença</span>
                </button>
                <button type="button" className="action" onClick={() => onNavigate('leave')}>
                  <span className="action-ico tint-amber">
                    <FileCheck className="ic" />
                  </span>
                  <span className="action-label">Aprovar licenças</span>
                </button>
                <button type="button" className="action" onClick={() => onNavigate('events-schedule')}>
                  <span className="action-ico tint-info">
                    <Calendar className="ic" />
                  </span>
                  <span className="action-label">Eventos e agenda</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Equipa + atividade */}
        <div className="row-2 start rise">
          <section className="card" aria-labelledby="dash-team-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="dash-team-title">Equipa</h2>
                <p className="card-sub">
                  {employees.length} {employees.length === 1 ? 'pessoa' : 'pessoas'} ·{' '}
                  {activeEmployees.length} {activeEmployees.length === 1 ? 'ativa' : 'ativas'}
                </p>
              </div>
              <button type="button" className="link-btn" onClick={() => onNavigate('employees')}>
                Ver todos os funcionários
              </button>
            </div>
            <div className="card-body" style={{ paddingTop: 12 }}>
              {team.length === 0 ? (
                <div className="dash-empty">
                  <span className="dash-empty-ico">
                    <Users className="ic" />
                  </span>
                  <strong>Ainda não existem funcionários</strong>
                  <span>Adiciona o primeiro para começares a construir a equipa.</span>
                </div>
              ) : (
                team.map((employee, index) => (
                  <div key={employee.id} className="person">
                    <div className="person-id">
                      <span className={`av ${AVATAR_TONES[index % AVATAR_TONES.length]}`} aria-hidden="true">
                        {initials(employee.name)}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <strong>{employee.name}</strong>
                        <span>{employee.role}</span>
                      </div>
                    </div>
                    <span
                      className={`dept ${
                        DEPT_TONES[Math.max(0, teamDepartments.indexOf(employee.department.trim())) % DEPT_TONES.length]
                      }`}
                    >
                      {employee.department}
                    </span>
                    <span className={`status${employee.status === 'Ativo' ? '' : ' off'}`}>
                      <i />
                      {employee.status}
                    </span>
                    <span className="since">
                      Desde {monthShort(employee.joinDate)} {employee.joinDate.slice(0, 4)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="dash-feed-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="dash-feed-title">Atividade recente</h2>
                <p className="card-sub">O que mudou nos últimos dias</p>
              </div>
            </div>
            <div className="card-body">
              {recentActivity.length === 0 ? (
                <div className="dash-empty">
                  <span className="dash-empty-ico">
                    <Clock3 className="ic" />
                  </span>
                  <strong>Sem atividade registada</strong>
                  <span>As ações que fizer aparecem aqui.</span>
                </div>
              ) : (
                <div className="feed">
                  {recentActivity.map((entry) => {
                    const meta = ACTIVITY_META[entry.kind] ?? ACTIVITY_META.settings;
                    const Icon = meta.icon;
                    return (
                      <div key={entry.id} className="feed-item">
                        <span className={`feed-ico ${meta.tone}`}>
                          <Icon className="ic" />
                        </span>
                        <p className="feed-txt">
                          <b>{entry.actor}</b> {entry.message}
                          <span className="feed-time">{relativeTime(entry.at)}</span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
