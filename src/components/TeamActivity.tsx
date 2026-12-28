import { useMemo, useState } from 'react';
import type { ActivityEntry } from '../mockData';
import { useHr } from '../store/hr';
import { DsCard, DsPageHeader, DsSelect } from './ds';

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

const ROLE_LABELS: Record<string, string> = {
  owner: 'Conta principal',
  rh: 'RH',
  colaborador: 'Colaborador',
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

/** Auditoria da equipa, visível apenas à conta principal. */
export default function TeamActivity() {
  const { activity } = useHr();
  const [actorFilter, setActorFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState('all');

  const actors = useMemo(() => {
    const names = new Set<string>();
    for (const entry of activity) {
      if (entry.actor) names.add(entry.actor);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [activity]);

  const entries = useMemo(() => {
    return [...activity]
      .filter((entry) => actorFilter === 'all' || entry.actor === actorFilter)
      .filter((entry) => kindFilter === 'all' || entry.kind === kindFilter)
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }, [activity, actorFilter, kindFilter]);

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Atividade da equipa"
        description="Tudo o que o RH e os colaboradores fazem: aprovações, alterações, ponto e pedidos."
      />

      <DsCard className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="mb-1 text-ds-xs font-semibold text-ds-muted">Pessoa</p>
            <DsSelect
              aria-label="Filtrar por pessoa"
              value={actorFilter}
              onChange={(event) => setActorFilter(event.target.value)}
              options={[
                { value: 'all', label: 'Todas as pessoas' },
                ...actors.map((name) => ({ value: name, label: name })),
              ]}
            />
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-ds-xs font-semibold text-ds-muted">Módulo</p>
            <DsSelect
              aria-label="Filtrar por módulo"
              value={kindFilter}
              onChange={(event) => setKindFilter(event.target.value)}
              options={[
                { value: 'all', label: 'Todos os módulos' },
                ...Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })),
              ]}
            />
          </div>
        </div>
        <p className="shrink-0 text-ds-xs text-ds-muted">
          {entries.length} {entries.length === 1 ? 'registo' : 'registos'}
        </p>
      </DsCard>

      <DsCard className="overflow-hidden">
        {entries.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-ds-label font-semibold text-ds-ink">Sem atividade registada.</p>
            <p className="mt-1 text-ds-sm text-ds-muted">
              As ações da equipa aparecem aqui assim que forem feitas.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-ds-line-soft">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ds-brand-soft text-ds-xs font-bold text-ds-brand-ink">
                  {initials(entry.actor)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-ds-body text-ds-ink">
                    <span className="font-semibold">{entry.actor || 'Equipa de RH'}</span>{' '}
                    {entry.message}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-ds-xs text-ds-muted">
                    <span>{formatWhen(entry.at)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{KIND_LABELS[entry.kind] ?? entry.kind}</span>
                    {entry.actorRole && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-ds-body">
                          {ROLE_LABELS[entry.actorRole] ?? entry.actorRole}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DsCard>
    </div>
  );
}
