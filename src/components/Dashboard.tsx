import { useMemo } from 'react';
import {
  Users,
  Megaphone,
  UserPlus,
  Calendar,
  ClipboardCheck,
  FileCheck,
  Clock,
  CheckCircle2,
  Clock3,
  Settings,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import type { ActivityEntry } from '../mockData';
import { formatDateHuman, formatDateRange } from '../lib/dates';
import { useHr } from '../store/hr';
import {
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardHeader,
  DsCardTitle,
  DsPageHeader,
  DsStatCard,
} from './ds';

const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const PIE_COLORS = [
  'var(--ds-brand)',
  'var(--ds-success)',
  'var(--ds-warning)',
  'var(--ds-info)',
  'var(--ds-danger)',
  'var(--ds-indigo)',
];

const chartTooltipStyle = {
  backgroundColor: 'var(--ds-surface)',
  borderRadius: '9px',
  border: '1px solid var(--ds-line)',
  boxShadow: 'none',
  fontSize: '12.5px',
  color: 'var(--ds-ink)',
};

const lastMonths = (count: number) => {
  const now = new Date();
  const months: { key: string; label: string }[] = [];

  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    months.push({
      key: date.toISOString().slice(0, 7),
      label: MONTH_LABELS[date.getUTCMonth()],
    });
  }

  return months;
};

const relativeTime = (iso: string) => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';

  const diff = Date.now() - then;
  if (diff < 0) return formatDateHuman(iso.slice(0, 10));

  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `há ${days} dia${days === 1 ? '' : 's'}`;

  return formatDateHuman(iso.slice(0, 10));
};

const ACTIVITY_META: Record<ActivityEntry['kind'], { icon: LucideIcon; color: string }> = {
  employee: { icon: UserPlus, color: 'text-ds-success' },
  leave: { icon: FileCheck, color: 'text-ds-warning' },
  attendance: { icon: ClipboardCheck, color: 'text-ds-info' },
  payroll: { icon: Clock3, color: 'text-ds-brand' },
  org: { icon: Users, color: 'text-ds-brand' },
  event: { icon: Calendar, color: 'text-ds-info' },
  circular: { icon: Megaphone, color: 'text-ds-brand' },
  settings: { icon: Settings, color: 'text-ds-subtle' },
};

interface DashboardProps {
  onNavigate: (tab: string) => void;
}

export default function Dashboard({ onNavigate }: DashboardProps) {
  const { employees, attendance, leaveRequests, activity } = useHr();

  const today = new Date().toISOString().slice(0, 10);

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

  const onLeaveToday = useMemo(
    () =>
      leaveRequests.filter(
        (request) =>
          request.status === 'Aprovada' &&
          request.startDate <= today &&
          request.endDate >= today
      ).length,
    [leaveRequests, today]
  );

  const pendingLeave = useMemo(
    () => leaveRequests.filter((request) => request.status === 'Pendente').length,
    [leaveRequests]
  );

  const attendanceData = useMemo(
    () =>
      lastMonths(6).map((month) => {
        const records = attendance.filter((record) => record.date.startsWith(month.key));
        const total = records.length;
        const percent = (count: number) => (total === 0 ? 0 : Math.round((count / total) * 100));

        return {
          name: month.label,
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

  const departmentData = useMemo(() => {
    const counts = new Map<string, number>();

    for (const employee of employees) {
      if (employee.status !== 'Ativo') continue;
      const key = employee.department.trim() || 'Sem departamento';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return Array.from(counts.entries()).map(([name, value], index) => ({
      name,
      value,
      color: PIE_COLORS[index % PIE_COLORS.length],
    }));
  }, [employees]);

  const recentActivity = activity.slice(0, 5);
  const recentLeave = leaveRequests.slice(0, 3);

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Visão Geral"
        description="Resumo real do quadro, frequência e pedidos de hoje."
        actions={
          <DsButton variant="primary" size="md" onClick={() => onNavigate('add-employee')}>
            <UserPlus className="h-4 w-4" />
            Adicionar funcionário
          </DsButton>
        }
      />

      {/* Linha 1: indicadores derivados do domínio */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <DsStatCard
          label="Colaboradores ativos"
          value={String(activeEmployees.length)}
          hint={`${employees.length} no total`}
          icon={Users}
          tone="brand"
        />
        <DsStatCard
          label="Presentes hoje"
          value={String(presentToday)}
          hint={presentToday === 0 ? 'sem registos hoje' : 'entradas registadas'}
          icon={CheckCircle2}
          tone="success"
        />
        <DsStatCard
          label="Em licença"
          value={String(onLeaveToday)}
          hint="licenças aprovadas a decorrer"
          icon={Calendar}
          tone="info"
        />
        <DsStatCard
          label="Solicitações pendentes"
          value={String(pendingLeave)}
          hint="a aguardar decisão"
          icon={Clock}
          tone="warning"
        />
      </div>

      {/* Linha 2: gráficos */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DsCard>
          <DsCardHeader>
            <div>
              <DsCardTitle>Tendência de Frequência</DsCardTitle>
              <p className="mt-0.5 text-ds-xs text-ds-muted">Últimos 6 meses, em percentagem dos registos</p>
            </div>
          </DsCardHeader>
          <DsCardBody>
            {attendance.length === 0 ? (
              <div className="flex h-[300px] flex-col items-center justify-center gap-2 text-center">
                <ClipboardCheck className="h-6 w-6 text-ds-subtle" />
                <p className="text-ds-label font-semibold text-ds-ink">Sem registos de frequência</p>
                <p className="max-w-[260px] text-ds-sm text-ds-muted">
                  Registe o ponto da equipa para começar a ver a tendência.
                </p>
                <DsButton variant="secondary" className="mt-1" onClick={() => onNavigate('attendance')}>
                  Registar ponto
                </DsButton>
              </div>
            ) : (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={attendanceData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--ds-line-soft)" />
                    <XAxis
                      dataKey="name"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: 'var(--ds-muted)', fontSize: 11.5 }}
                      dy={10}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: 'var(--ds-muted)', fontSize: 11.5 }}
                      domain={[0, 100]}
                    />
                    <Tooltip contentStyle={chartTooltipStyle} />
                    <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 12, color: 'var(--ds-muted)' }} />
                    <Line type="monotone" dataKey="present" stroke="var(--ds-success)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} name="Presentes" />
                    <Line type="monotone" dataKey="absent" stroke="var(--ds-danger)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} name="Ausentes" />
                    <Line type="monotone" dataKey="onLeave" stroke="var(--ds-warning)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} name="Em Licença" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </DsCardBody>
        </DsCard>

        <DsCard>
          <DsCardHeader>
            <div>
              <DsCardTitle>Distribuição por Departamento</DsCardTitle>
              <p className="mt-0.5 text-ds-xs text-ds-muted">Colaboradores ativos por área</p>
            </div>
          </DsCardHeader>
          <DsCardBody>
            {departmentData.length === 0 ? (
              <div className="flex h-[300px] flex-col items-center justify-center gap-2 text-center">
                <Users className="h-6 w-6 text-ds-subtle" />
                <p className="text-ds-label font-semibold text-ds-ink">Sem colaboradores ativos</p>
                <p className="max-w-[260px] text-ds-sm text-ds-muted">
                  Adicione funcionários para ver a distribuição por departamento.
                </p>
              </div>
            ) : (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={departmentData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={4}
                      dataKey="value"
                      label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
                    >
                      {departmentData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} stroke="var(--ds-surface)" />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: 'var(--ds-muted)' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </DsCardBody>
        </DsCard>
      </div>

      {/* Linha 3: ações rápidas */}
      <DsCard>
        <DsCardHeader>
          <DsCardTitle>Ações Rápidas</DsCardTitle>
        </DsCardHeader>
        <DsCardBody>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {[
              { label: 'Adicionar Funcionário', icon: UserPlus, onClick: () => onNavigate('add-employee') },
              { label: 'Registar Presença', icon: ClipboardCheck, onClick: () => onNavigate('attendance') },
              { label: 'Aprovar Licenças', icon: FileCheck, onClick: () => onNavigate('leave') },
              { label: 'Eventos e Agenda', icon: Calendar, onClick: () => onNavigate('events-schedule') },
              { label: 'Ver Calendário', icon: Calendar, onClick: () => onNavigate('events-schedule') },
            ].map((action) => (
              <button
                key={action.label}
                onClick={action.onClick}
                className="flex flex-col items-center justify-center gap-2 rounded-ds-sm border border-ds-line bg-ds-surface px-3 py-4 text-ds-sm font-semibold text-ds-body transition-colors hover:border-ds-brand hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
              >
                <action.icon className="h-4 w-4 text-ds-brand" />
                <span className="text-center">{action.label}</span>
              </button>
            ))}
          </div>
        </DsCardBody>
      </DsCard>

      {/* Linha 4: atividade e solicitações */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DsCard>
          <DsCardHeader>
            <DsCardTitle>Atividade Recente</DsCardTitle>
          </DsCardHeader>
          <DsCardBody>
            {recentActivity.length === 0 ? (
              <p className="py-6 text-center text-ds-sm text-ds-muted">
                Sem atividade registada. As ações que fizer aparecem aqui.
              </p>
            ) : (
              <div className="divide-y divide-ds-line-soft">
                {recentActivity.map((entry) => {
                  const meta = ACTIVITY_META[entry.kind];
                  const Icon = meta.icon;

                  return (
                    <div key={entry.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                      <div className={`mt-0.5 ${meta.color}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-ds-label text-ds-muted">
                          <span className="font-semibold text-ds-ink">{entry.actor}</span> {entry.message}
                        </p>
                        <p className="mt-0.5 text-ds-xs text-ds-subtle">{relativeTime(entry.at)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </DsCardBody>
        </DsCard>

        <DsCard>
          <DsCardHeader>
            <DsCardTitle>Solicitações de Licença</DsCardTitle>
            <DsButton variant="ghost" onClick={() => onNavigate('leave')}>
              Ver todas
            </DsButton>
          </DsCardHeader>
          <DsCardBody className="space-y-3">
            {recentLeave.length === 0 ? (
              <p className="py-6 text-center text-ds-sm text-ds-muted">Sem pedidos registados.</p>
            ) : (
              recentLeave.map((request) => (
                <div
                  key={request.id}
                  className="flex items-start justify-between gap-3 rounded-ds-sm border border-ds-line px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-ds-label font-semibold text-ds-ink">{request.employee}</p>
                    <p className="text-ds-sm text-ds-muted">Licença {request.type}</p>
                    <p className="mt-0.5 text-ds-xs text-ds-subtle">
                      {formatDateRange(request.startDate, request.endDate)}
                    </p>
                  </div>
                  <DsBadge
                    tone={request.status === 'Aprovada' ? 'success' : request.status === 'Rejeitada' ? 'danger' : 'warning'}
                    dot
                  >
                    {request.status}
                  </DsBadge>
                </div>
              ))
            )}
          </DsCardBody>
        </DsCard>
      </div>

      {/* Linha 5: funcionários recentes */}
      <DsCard className="overflow-hidden">
        <DsCardHeader className="border-b border-ds-line-soft">
          <DsCardTitle>Funcionários Recentes</DsCardTitle>
          <DsButton variant="ghost" onClick={() => onNavigate('employees')}>
            Ver todos
          </DsButton>
        </DsCardHeader>
        {employees.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
            <Users className="h-6 w-6 text-ds-subtle" />
            <p className="text-ds-label font-semibold text-ds-ink">Ainda não existem funcionários</p>
            <DsButton variant="primary" className="mt-1" onClick={() => onNavigate('add-employee')}>
              Adicionar o primeiro
            </DsButton>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                <tr>
                  <th className="px-5 py-3 font-bold">Nome</th>
                  <th className="px-5 py-3 font-bold">E-mail</th>
                  <th className="px-5 py-3 font-bold">Departamento</th>
                  <th className="px-5 py-3 font-bold">Cargo</th>
                  <th className="px-5 py-3 text-center font-bold">Status</th>
                  <th className="px-5 py-3 font-bold">Data de Admissão</th>
                </tr>
              </thead>
              <tbody>
                {employees.slice(0, 5).map((emp) => (
                  <tr
                    key={emp.id}
                    className="border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <DsAvatar name={emp.name} size="md" />
                        <span className="truncate text-ds-label font-semibold text-ds-ink">{emp.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-ds-sm text-ds-muted">{emp.email}</td>
                    <td className="px-5 py-3 text-ds-label text-ds-body">{emp.department}</td>
                    <td className="px-5 py-3 text-ds-label text-ds-muted">{emp.role}</td>
                    <td className="px-5 py-3 text-center">
                      <DsBadge tone={emp.status === 'Ativo' ? 'success' : 'warning'} dot>
                        {emp.status}
                      </DsBadge>
                    </td>
                    <td className="px-5 py-3 text-ds-sm text-ds-muted tabular-nums">{emp.joinDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DsCard>
    </div>
  );
}
