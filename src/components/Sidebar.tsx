import { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Building2,
  CalendarClock,
  CreditCard,
  Settings,
  ClipboardCheck,
  Calendar,
  Shield,
  Clock,
  ChevronDown,
  Inbox
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import { mediaSrc } from '../lib/media';
import { useHr } from '../store/hr';
import { motion, AnimatePresence } from 'framer-motion';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  userRole: 'admin' | 'employee';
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

export default function Sidebar({
  activeTab,
  setActiveTab,
  userRole,
}: SidebarProps) {
  const { settings } = useHr();
  const logoSrc = mediaSrc(settings.logoUrl);

  const navGroups: NavGroup[] = [
    {
      label: 'Geral',
      items: [
        { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
        { id: 'approvals', label: 'Aprovações', icon: Inbox, hidden: userRole === 'employee' },
      ],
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
  ];

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navGroups.map((group) => [group.label, true]))
  );

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-ds-line bg-ds-rail">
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
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto px-3 pb-4 space-y-1">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => !item.hidden);

          if (visibleItems.length === 0) return null;

          const isOpen = openGroups[group.label] ?? true;

          return (
            <div key={group.label}>
              <button
                type="button"
                onClick={() => toggleGroup(group.label)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between rounded-ds-sm px-3 py-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-ds-ring"
              >
                <span className="text-ds-micro uppercase">{group.label}</span>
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
                            onClick={() => setActiveTab(item.id)}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                              'group flex h-9 w-full items-center justify-between rounded-ds-sm px-3 text-ds-label transition-colors focus-visible:ring-2 focus-visible:ring-ds-ring',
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
        <button
          onClick={() => setActiveTab('settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={cn(
            'flex h-9 w-full items-center gap-2.5 rounded-ds-sm px-3 text-ds-label transition-colors focus-visible:ring-2 focus-visible:ring-ds-ring',
            activeTab === 'settings'
              ? 'bg-white/10 font-semibold text-white'
              : 'text-slate-300 hover:bg-white/5 hover:text-white'
          )}
        >
          <Settings className="h-4 w-4" />
          <span>Configurações</span>
        </button>
      </div>
    </aside>
  );
}
