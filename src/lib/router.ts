import { useEffect, useState } from 'react';

/** Ecrãs navegáveis por hash. Mantém deep links e o botão "voltar" do browser. */
export const VALID_TABS = new Set([
  'dashboard',
  'assistant',
  'approvals',
  'employees',
  'add-employee',
  'roles',
  'departments',
  'attendance',
  'shift',
  'leave',
  'events-schedule',
  'payroll',
  'settings',
  // Área pessoal (Início, Ponto, Escalas, Férias, Recibos, Perfil).
  'inicio',
  'ponto',
  'escalas',
  'ferias',
  'recibos',
  'perfil',
  // Auditoria da equipa (conta principal).
  'team-activity',
]);

export const DEFAULT_TAB = 'dashboard';

/** Rota do companheiro no telemóvel (`#/companion?pair=...`). */
export interface CompanionRoute {
  active: boolean;
  token: string | null;
}

const readCompanionRoute = (): CompanionRoute => {
  if (typeof window === 'undefined') return { active: false, token: null };
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  if (path !== 'companion') return { active: false, token: null };
  const token = (new URLSearchParams(query).get('pair') ?? '').trim();
  return { active: true, token: token || null };
};

/** Verdadeiro quando o URL atual é o ecrã Companheiro. */
export function isCompanionRoute(): boolean {
  return readCompanionRoute().active;
}

export function useCompanionRoute(): CompanionRoute {
  const [route, setRoute] = useState<CompanionRoute>(() => readCompanionRoute());

  useEffect(() => {
    const sync = () => setRoute(readCompanionRoute());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  return route;
}

const readTab = (): string => {
  if (typeof window === 'undefined') return DEFAULT_TAB;
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return VALID_TABS.has(raw) ? raw : DEFAULT_TAB;
};

/**
 * Navegação real baseada no hash (`#/employees`).
 * - sobrevive a refresh e permite deep link;
 * - integra o histórico do browser (voltar/avançar);
 * - não introduz dependências novas.
 */
export function useHashTab() {
  const [tab, setTab] = useState<string>(() => readTab());

  useEffect(() => {
    const sync = () => setTab(readTab());

    if (!window.location.hash) {
      window.history.replaceState(null, '', `#/${DEFAULT_TAB}`);
    }

    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const navigate = (next: string) => {
    const target = VALID_TABS.has(next) ? next : DEFAULT_TAB;

    if (readTab() === target && window.location.hash) {
      setTab(target);
      return;
    }

    window.location.hash = `/${target}`;
  };

  return { tab, navigate };
}
