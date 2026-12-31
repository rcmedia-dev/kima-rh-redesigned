import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Building2,
  CalendarClock,
  CreditCard,
  Settings,
  X,
  ClipboardCheck,
  Calendar,
  Shield,
  Clock,
  ChevronDown,
  Inbox,
  Home,
  CalendarCheck,
  CalendarDays,
  Wallet,
  UserRound,
  History,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import { mediaSrc } from '../lib/media';
import { useHr } from '../store/hr';
import { motion, AnimatePresence } from 'framer-motion';
import { canView, moduleForTab, type Permissions } from '../lib/permissions';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  userRole: 'admin' | 'employee';
  /** Permissões por módulo (papel `rh`); o owner tem tudo. */
  permissions?: Permissions;
  /** Abas pessoais visíveis (Início, Ponto, Escalas, Férias, Recibos, Perfil). */
  personalTabs?: string[];
  /** Mostra o item de auditoria da equipa (só conta principal). */
  canSeeTeamActivity?: boolean;
  /** Drawer em ecrãs <lg; no desktop a rail é permanente. */
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  hidden?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const PERSONAL_NAV: Record<string, { label: string; icon: LucideIcon }> = {
  inicio: { label: 'Início', icon: Home },
  ponto: { label: 'Ponto', icon: Clock },
  escalas: { label: 'Escalas', icon: CalendarCheck },
  ferias: { label: 'Férias', icon: CalendarDays },
  recibos: { label: 'Recibos', icon: Wallet },
  perfil: { label: 'Perfil', icon: UserRound },
};

export default function Sidebar({
  activeTab,
  setActiveTab,
  userRole,
  permissions,
  personalTabs = [],
  canSeeTeamActivity = false,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const { settings } = useHr();
  const logoSrc = mediaSrc(settings.logoUrl);
  const personalItems: NavItem[] = personalTabs
    .map((id) => {
      const item = PERSONAL_NAV[id];
      return item ? { id, label: item.label, icon: item.icon } : null;
    })
    .filter((item): item is NavItem => item !== null);

  const navGroups: NavGroup[] = [
    {
      label: 'Geral',
      items: [
        { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
        { id: 'assistant', label: 'Assistente Kima', icon: Sparkles, hidden: userRole === 'employee' },
        { id: 'approvals', label: 'Aprovações', icon: Inbox, hidden: userRole === 'employee' },
      ],
    },
    {
      label: 'A minha área',
      items: personalItems,
    },
    {
      label: 'Pessoas',
      items: [
        { id: 'employees', label: 'Funcionários', icon: Users, hidden: userRole === 'employee' },
        { id: 'roles', label: 'Cargos', icon: Shield, hidden: userRole === 'employee' },
        { id: 'departments', label: 'Departamentos', icon: Building2, hidden: userRole === 'employee' },
      ],
    },
    {
      label: 'Jornada',
      items: [
        { id: 'attendance', label: 'Frequência', icon: ClipboardCheck },
        { id: 'shift', label: 'Escalas', icon: Clock },
        { id: 'leave', label: 'Licenças e Férias', icon: Calendar },
        { id: 'events-schedule', label: 'Eventos e Agenda', icon: CalendarClock },
      ],
    },
    {
      label: 'Administração',
      items: [
        { id: 'payroll', label: 'Folha de Pagamento', icon: CreditCard, hidden: userRole === 'employee' },
      ],
    },
    {
      label: 'Equipa',
      items: [
        {
          id: 'team-activity',
          label: 'Atividade da equipa',
          icon: History,
          hidden: !canSeeTeamActivity,
        },
      ],
    },
  ];

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navGroups.map((group) => [group.label, true]))
  );

  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile?.();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [mobileOpen, onCloseMobile]);

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const goTo = (tab: string) => {
    setActiveTab(tab);
    onCloseMobile?.();
  };

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Fechar menu de navegação"
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-[rgba(15,23,42,0.45)] lg:hidden"
        />
      )}
      <aside
        id="app-sidebar"
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? true : undefined}
        aria-label="Menu de navegação"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex h-[100dvh] w-72 max-w-[85vw] shrink-0 flex-col border-r border-ds-line bg-ds-rail pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:translate-x-0 lg:transition-none lg:visible',
          mobileOpen ? 'translate-x-0' : 'invisible -translate-x-full'
        )}
      >
      <div className="flex shrink-0 items-center gap-2.5 px-5 py-5">
        {logoSrc ? (
          <img
            src={logoSrc}
            alt={settings.name}
            className="h-9 w-9 shrink-0 rounded-ds-sm bg-white/10 object-contain p-1"
          />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ds-sm bg-ds-brand-gradient text-ds-sm font-bold text-white">
            RH
          </div>
        )}
        <div className="min-w-0">
          <p className="truncate text-ds-heading text-white">{settings.name || 'Kima RH'}</p>
          <p className="truncate text-ds-xs text-slate-400">Recursos Humanos</p>
        </div>
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu de navegação"
          className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-ds-sm text-slate-300 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/70 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Secções da aplicação" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (item.hidden) return false;
            const module = moduleForTab(item.id);
            // Itens pessoais e de auditoria não pertencem a um módulo de gestão.
            return !module || canView(permissions, module);
          });

          if (visibleItems.length === 0) return null;

          const isOpen = openGroups[group.label] ?? true;

          return (
            <div key={group.label}>
              <button
                type="button"
                onClick={() => toggleGroup(group.label)}
                aria-expanded={isOpen}
                className="flex min-h-11 w-full items-center justify-between rounded-ds-sm px-3 py-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-slate-200"
              >
                <span className="text-ds-micro">{group.label}</span>
                <motion.span
                  animate={{ rotate: isOpen ? 0 : -90 }}
                  transition={{ duration: 0.2 }}
                  className="shrink-0"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </motion.span>
              </button>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    key="content"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-0.5 pt-0.5">
                      {visibleItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeTab === item.id;

                        return (
                          <button
                            key={item.id}
                            onClick={() => goTo(item.id)}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                              'group flex h-11 w-full items-center justify-between rounded-ds-sm px-3 text-ds-label transition-colors',
                              isActive
                                ? 'bg-ds-brand-gradient font-semibold text-white'
                                : 'text-slate-300 hover:bg-white/5 hover:text-white'
                            )}
                          >
                            <span className="flex items-center gap-2.5">
                              <Icon
                                className={cn(
                                  'h-4 w-4 shrink-0 transition-colors',
                                  isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                                )}
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {isActive && (
                              <motion.span
                                layoutId="activeTab"
                                className="h-1.5 w-1.5 rounded-full bg-white"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        {canView(permissions, 'settings') && (
        <button
          onClick={() => goTo('settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={cn(
            'flex h-11 w-full items-center gap-2.5 rounded-ds-sm px-3 text-ds-label transition-colors',
            activeTab === 'settings'
              ? 'bg-white/10 font-semibold text-white'
              : 'text-slate-300 hover:bg-white/5 hover:text-white'
          )}
        >
          <Settings className="h-4 w-4" />
          <span>Configurações</span>
        </button>
        )}
      </div>
      </aside>
    </>
  );
}
