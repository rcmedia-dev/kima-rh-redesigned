import { toast } from 'sonner';
import { useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  Download,
  Filter,
  Layers,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ActivityEntry } from '../mockData';
import { csvFilename, exportCsv } from '../lib/csv';
import { useHr } from '../store/hr';
import './employees-redesign.css';
import './team-activity-redesign.css';

const KIND_LABELS: Record<ActivityEntry['kind'], string> = {
  employee: 'Funcionários',
  leave: 'Licenças e Férias',
  attendance: 'Frequência',
  payroll: 'Folha de Pagamento',
  org: 'Organização',
  event: 'Eventos',
  circular: 'Comunicados',
  settings: 'Configurações',
};

const KIND_CHIP: Record<ActivityEntry['kind'], string> = {
  employee: 'brand',
  leave: 'amber',
  attendance: 'mint',
  payroll: 'info',
  org: 'neutral',
  event: 'brand',
  circular: 'rose',
  settings: 'neutral',
};

const KIND_COLOR: Record<ActivityEntry['kind'], string> = {
  employee: '#a78bfa',
  leave: '#fbbf24',
  attendance: '#6ee7b7',
  payroll: '#7dd3fc',
  org: '#cbd5e1',
  event: '#818cf8',
  circular: '#fda4af',
  settings: '#94a3b8',
};

const KIND_BAR_GRADIENT: Record<ActivityEntry['kind'], string> = {
  employee: 'linear-gradient(90deg, #a78bfa, #7c3aed)',
  leave: 'linear-gradient(90deg, #fcd34d, #f59e0b)',
  attendance: 'linear-gradient(90deg, #6ee7b7, #10b981)',
  payroll: 'linear-gradient(90deg, #7dd3fc, #38bdf8)',
  org: 'linear-gradient(90deg, #cbd5e1, #94a3b8)',
  event: 'linear-gradient(90deg, #a5b4fc, #6366f1)',
  circular: 'linear-gradient(90deg, #fda4af, #f43f5e)',
  settings: 'linear-gradient(90deg, #cbd5e1, #64748b)',
};

const ROLE_LABELS: Record<string, string> = {
  owner: 'Conta principal',
  rh: 'RH',
  colaborador: 'Colaborador',
};

const AV_TONES = ['t-brand', 't-indigo', 't-mint', 't-info', 't-amber', 't-neutral'];

const avToneFor = (name: string) => {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) sum += name.charCodeAt(i);
  return AV_TONES[sum % AV_TONES.length];
};

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'RH';

const formatWhen = (iso: string) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const WEEKDAYS_LONG = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];
const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Auditoria da equipa, visível apenas à conta principal. */
export default function TeamActivity() {
  const { activity } = useHr();
  const [search, setSearch] = useState('');
  const [actorFilter, setActorFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState('all');
  const [onlyRecent, setOnlyRecent] = useState(false);

  const todayLabel = getTodayLabel();
  const recentCutoff = useMemo(() => Date.now() - 7 * DAY_MS, []);

  const actors = useMemo(() => {
    const names = new Set<string>();
    for (const entry of activity) {
      if (entry.actor) names.add(entry.actor);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [activity]);

  const entries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...activity]
      .filter((entry) => actorFilter === 'all' || entry.actor === actorFilter)
      .filter((entry) => kindFilter === 'all' || entry.kind === kindFilter)
      .filter((entry) => {
        if (!onlyRecent) return true;
        const ts = new Date(entry.at).getTime();
        return !Number.isNaN(ts) && ts >= recentCutoff;
      })
      .filter((entry) => {
        if (!query) return true;
        const actor = (entry.actor || 'Equipa de RH').toLowerCase();
        const kindLabel = (KIND_LABELS[entry.kind] ?? entry.kind).toLowerCase();
        return (
          actor.includes(query) ||
          entry.message.toLowerCase().includes(query) ||
          kindLabel.includes(query)
        );
      })
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }, [activity, actorFilter, kindFilter, onlyRecent, recentCutoff, search]);

  const stats = useMemo(() => {
    const recentCount = activity.filter((entry) => {
      const ts = new Date(entry.at).getTime();
      return !Number.isNaN(ts) && ts >= recentCutoff;
    }).length;

    const byKindMap = new Map<ActivityEntry['kind'], number>();
    for (const entry of activity) {
      byKindMap.set(entry.kind, (byKindMap.get(entry.kind) ?? 0) + 1);
    }

    const byKind = (Object.keys(KIND_LABELS) as ActivityEntry['kind'][])
      .map((kind) => ({ kind, count: byKindMap.get(kind) ?? 0 }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || KIND_LABELS[a.kind].localeCompare(KIND_LABELS[b.kind], 'pt'));

    return {
      total: activity.length,
      actors: actors.length,
      modules: byKind.length,
      recent: recentCount,
      byKind,
    };
  }, [activity, actors.length, recentCutoff]);

  const lead =
    stats.total === 0
      ? 'Ainda não há atividade registada. As ações da equipa aparecem aqui assim que forem feitas.'
      : `${stats.total} ${stats.total === 1 ? 'registo' : 'registos'} de auditoria por ${stats.actors} ${
          stats.actors === 1 ? 'pessoa' : 'pessoas'
        } em ${stats.modules} ${stats.modules === 1 ? 'módulo' : 'módulos'}. ${stats.recent} ${
          stats.recent === 1 ? 'ação nos últimos 7 dias' : 'ações nos últimos 7 dias'
        }.`;

  const hasFilters = Boolean(search.trim()) || actorFilter !== 'all' || kindFilter !== 'all' || onlyRecent;

  const clearFilters = () => {
    setSearch('');
    setActorFilter('all');
    setKindFilter('all');
    setOnlyRecent(false);
  };

  const exportVisible = () => {
    if (entries.length === 0) {
      toast('Não há registos para exportar.');
      return;
    }

    exportCsv(csvFilename('atividade-equipa'), entries, [
      { header: 'Data/Hora', value: (entry) => formatWhen(entry.at) },
      { header: 'Pessoa', value: (entry) => entry.actor || 'Equipa de RH' },
      { header: 'Perfil', value: (entry) => (entry.actorRole ? ROLE_LABELS[entry.actorRole] ?? entry.actorRole : '') },
      { header: 'Modulo', value: (entry) => KIND_LABELS[entry.kind] ?? entry.kind },
      { header: 'Acao', value: (entry) => entry.message },
    ]);
    toast(`Exportados ${entries.length} registo(s) em CSV.`);
  };

  const maxKindCount = Math.max(1, ...stats.byKind.map((item) => item.count));
  const topKinds = stats.byKind.slice(0, 4);

  return (
    <div className="emp-page activity-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="activity-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="activity-hero-title">Atividade da equipa</h1>
              <p className="lead">{lead}</p>
              <div className="hero-actions">
                <button type="button" className="btn-primary" onClick={exportVisible}>
                  <Download className="ic" />
                  Exportar CSV
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setOnlyRecent((prev) => !prev);
                    document.getElementById('activity-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  <Clock className="ic" />
                  {onlyRecent ? 'Mostrar tudo' : 'Últimos 7 dias'}
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Distribuição por módulo">
              <div className="queue-head">
                <span className="queue-title">Atividade por módulo</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="queue-total">
                <b>{stats.total}</b>
                <span>{stats.total === 1 ? 'registo no total' : 'registos no total'}</span>
              </div>
              {stats.total > 0 && (
                <div className="queue-bar" aria-hidden="true">
                  {stats.byKind.map((item) => (
                    <i
                      key={item.kind}
                      style={{
                        width: `${(item.count / stats.total) * 100}%`,
                        background: KIND_COLOR[item.kind],
                      }}
                    />
                  ))}
                </div>
              )}
              <div className="queue-foot">
                {topKinds.length > 0 ? (
                  topKinds.map((item) => (
                    <span key={item.kind}>
                      <i style={{ background: KIND_COLOR[item.kind] }} />
                      {KIND_LABELS[item.kind]} {item.count}
                    </span>
                  ))
                ) : (
                  <span>Sem movimentos registados</span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Resumo */}
        <section className="summary" aria-label="Resumo da atividade">
          <div className="stat">
            <div className="stat-ico tint-brand">
              <Activity className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Registos</p>
              <p className="value">{stats.total}</p>
              <p className="hint">ações auditadas</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-info">
              <Users className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Pessoas</p>
              <p className="value">{stats.actors}</p>
              <p className="hint">com atividade registada</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-mint">
              <Layers className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Módulos</p>
              <p className="value">{stats.modules}</p>
              <p className="hint">áreas com registos</p>
            </div>
          </div>
          <div className="stat">
            <div className="stat-ico tint-amber">
              <Clock className="ic" />
            </div>
            <div className="stat-txt">
              <p className="label">Últimos 7 dias</p>
              <p className="value">{stats.recent}</p>
              <p className="hint">registos recentes</p>
            </div>
          </div>
        </section>

        {/* Histórico */}
        <section
          className="card"
          id="activity-feed"
          aria-labelledby="activity-feed-title"
          style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
        >
          <div className="card-head">
            <div>
              <h2 className="card-title" id="activity-feed-title">
                Histórico de ações
              </h2>
              <p className="card-sub">
                Tudo o que o RH e os colaboradores fazem: aprovações, alterações, ponto e pedidos.
              </p>
            </div>
            {hasFilters && (
              <button type="button" className="link-btn" onClick={clearFilters}>
                Limpar filtros
              </button>
            )}
          </div>

          <div className="toolbar">
            <label className="srch">
              <Search className="ic" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por pessoa, ação ou módulo…"
                aria-label="Buscar atividade"
              />
            </label>
            <select
              className="select"
              aria-label="Filtrar por pessoa"
              value={actorFilter}
              onChange={(event) => setActorFilter(event.target.value)}
            >
              <option value="all">Todas as pessoas</option>
              {actors.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className="select"
              aria-label="Filtrar por módulo"
              value={kindFilter}
              onChange={(event) => setKindFilter(event.target.value)}
            >
              <option value="all">Todos os módulos</option>
              {Object.entries(KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <span className="tbl-count">
              {entries.length} {entries.length === 1 ? 'registo' : 'registos'}
            </span>
          </div>

          {entries.length === 0 ? (
            <div className="emp-empty">
              <span className="emp-empty-ico">
                <Activity className="ic" />
              </span>
              <h3>Sem atividade registada</h3>
              <p>
                {hasFilters
                  ? 'Nenhum registo corresponde aos filtros aplicados.'
                  : 'As ações da equipa aparecem aqui assim que forem feitas.'}
              </p>
              {hasFilters && (
                <div className="emp-empty-acts">
                  <button type="button" className="btn-line sm" onClick={clearFilters}>
                    <RotateCcw className="ic" />
                    Limpar filtros
                  </button>
                </div>
              )}
            </div>
          ) : (
            <ul className="act-list" aria-label="Lista de atividades da equipa">
              {entries.map((entry) => {
                const actorName = entry.actor || 'Equipa de RH';
                const kindLabel = KIND_LABELS[entry.kind] ?? entry.kind;
                return (
                  <li key={entry.id} className="act-item">
                    <span className={`av ${avToneFor(actorName)}`} aria-hidden="true">
                      {initials(actorName)}
                    </span>
                    <div className="act-main">
                      <p className="act-msg">
                        <strong>{actorName}</strong> {entry.message}
                      </p>
                      <div className="act-meta">
                        <span className="act-time">
                          <Clock className="ic" aria-hidden="true" />
                          {formatWhen(entry.at)}
                        </span>
                        {entry.actorRole && (
                          <span className="act-role">
                            {ROLE_LABELS[entry.actorRole] ?? entry.actorRole}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="act-side">
                      <span className={`chip ${KIND_CHIP[entry.kind] ?? 'neutral'}`}>
                        {kindLabel}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Distribuição por módulo + ações */}
        <div className="row-2 start sections-rise">
          <section className="card" aria-labelledby="activity-modules-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="activity-modules-title">
                  Registos por módulo
                </h2>
                <p className="card-sub">Onde a equipa realizou mais ações recentemente</p>
              </div>
              {kindFilter !== 'all' && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setKindFilter('all')}
                >
                  Ver todos
                </button>
              )}
            </div>
            <div className="card-body">
              {stats.byKind.length > 0 ? (
                stats.byKind.map((item) => (
                  <div key={item.kind} className="dep">
                    <div className="dep-top">
                      <span className={`chip ${KIND_CHIP[item.kind]}`}>
                        {KIND_LABELS[item.kind]}
                      </span>
                      <span className="dep-val num">
                        {item.count} {item.count === 1 ? 'registo' : 'registos'}
                      </span>
                    </div>
                    <div className="dep-bar">
                      <i
                        style={{
                          width: `${(item.count / maxKindCount) * 100}%`,
                          background: KIND_BAR_GRADIENT[item.kind],
                        }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="card-sub">Sem registos para mostrar.</p>
              )}
            </div>
          </section>

          <div className="stack">
            <section className="card" aria-labelledby="activity-actions-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="activity-actions-title">
                    Ações rápidas
                  </h2>
                  <p className="card-sub">Atalhos úteis para consultar a auditoria</p>
                </div>
              </div>
              <div className="card-body">
                <div className="actions">
                  <button type="button" className="action" onClick={exportVisible}>
                    <span className="action-ico tint-mint">
                      <Download className="ic" />
                    </span>
                    <span className="action-label">Exportar CSV</span>
                  </button>
                  <button
                    type="button"
                    className="action"
                    onClick={() => {
                      setOnlyRecent(true);
                      document.getElementById('activity-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    <span className="action-ico tint-amber">
                      <Clock className="ic" />
                    </span>
                    <span className="action-label">Últimos 7 dias</span>
                  </button>
                  <button
                    type="button"
                    className="action"
                    onClick={() => {
                      setKindFilter('payroll');
                      document.getElementById('activity-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    <span className="action-ico tint-info">
                      <Filter className="ic" />
                    </span>
                    <span className="action-label">Só folha salarial</span>
                  </button>
                  <button type="button" className="action" onClick={clearFilters}>
                    <span className="action-ico tint-brand">
                      <RotateCcw className="ic" />
                    </span>
                    <span className="action-label">Limpar filtros</span>
                  </button>
                </div>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Auditoria exclusiva da conta principal</strong>
                <p>
                  Este registo é visível apenas para a conta principal e ajuda a acompanhar
                  aprovações, edições de folha, pedidos e movimentos da equipa com total
                  transparência.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
