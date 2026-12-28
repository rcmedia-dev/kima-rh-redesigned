import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Eye,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { isValidEmail } from '../lib/auth';
import {
  ALL_PERMISSIONS,
  MODULES,
  PRESETS,
  canView,
  levelOf,
  normalizePermissions,
  samePermissions,
  type ModuleDef,
  type PermissionLevel,
  type Permissions,
  type PresetKey,
} from '../lib/permissions';
import {
  createTeamInvite,
  listTeamInvites,
  listTeamMembers,
  removeTeamMember,
  revokeTeamInvite,
  subscribeToTeamChanges,
  updateMemberPermissions,
  type CreatedTeamInvite,
  type TeamInvite,
  type TeamMember,
} from '../lib/supabase/team';
import { getRemoteTenant } from '../lib/supabase/tenantContext';
import { DsBadge, DsButton, DsCard, DsCardDescription, DsCardHeader, DsCardTitle, DsDialog } from './ds';

interface TeamPermissionsProps {
  currentUser: { userId?: string; name: string; email: string };
}

const GROUPS = Array.from(new Set(MODULES.map((module) => module.group)));

const LEVEL_LABEL: Record<PermissionLevel, string> = {
  none: 'Sem acesso',
  view: 'Apenas ver',
  edit: 'Pode editar',
};

const moduleOptions = (module: ModuleDef): PermissionLevel[] =>
  module.viewOnly ? ['none', 'view'] : ['none', 'view', 'edit'];

const optionLabel = (module: ModuleDef, level: PermissionLevel) =>
  level === 'edit' ? module.editLabel ?? LEVEL_LABEL.edit : LEVEL_LABEL[level];

const initialsOf = (name: string, email: string) => {
  const base = name.trim() || email.trim();
  if (!base) return '?';
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return (parts[0]?.[0] ?? '?').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase();
};

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fallback abaixo
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/* ── Linha de permissão de um módulo ── */
function ModuleAccessRow({
  module,
  level,
  onChange,
  disabled,
}: {
  module: ModuleDef;
  level: PermissionLevel;
  onChange: (next: PermissionLevel) => void;
  disabled?: boolean;
}) {
  const options = moduleOptions(module);
  return (
    <div className="flex flex-col gap-2 border-b border-ds-line-soft px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-ds-label font-semibold text-ds-ink">{module.label}</p>
          {module.sensitive && (
            <DsBadge tone="warning" className="gap-1">
              Sensível
            </DsBadge>
          )}
        </div>
        <p className="mt-0.5 text-ds-xs text-ds-muted">{module.description}</p>
      </div>
      <div
        role="group"
        aria-label={`Permissão para ${module.label}`}
        className={cn(
          'inline-grid shrink-0 rounded-ds-sm border border-ds-line bg-ds-surface-muted p-0.5',
          options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
        )}
      >
        {options.map((option) => {
          const active = level === option;
          return (
            <button
              key={option}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={cn(
                'h-8 rounded-[7px] px-2.5 text-[11.5px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ds-ring disabled:opacity-50',
                active
                  ? option === 'none'
                    ? 'bg-ds-surface text-ds-body shadow-sm'
                    : option === 'view'
                      ? 'bg-ds-info-soft text-ds-info-ink shadow-sm'
                      : 'bg-ds-brand-soft text-ds-brand-ink shadow-sm'
                  : 'text-ds-subtle hover:text-ds-body'
              )}
            >
              {optionLabel(module, option)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── Lista de módulos por grupos ── */
function ModuleList({
  permissions,
  onChange,
  disabled,
}: {
  permissions: Permissions;
  onChange: (moduleId: ModuleDef['id'], level: PermissionLevel) => void;
  disabled?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-ds border border-ds-line bg-ds-surface">
      {GROUPS.map((group) => {
        const modules = MODULES.filter((module) => module.group === group);
        return (
          <div key={group}>
            <p className="border-b border-ds-line-soft bg-ds-surface-muted px-4 py-2 text-ds-micro font-bold uppercase tracking-wide text-ds-subtle">
              {group}
            </p>
            {modules.map((module) => (
              <ModuleAccessRow
                key={module.id}
                module={module}
                level={levelOf(permissions, module.id)}
                onChange={(next) => onChange(module.id, next)}
                disabled={disabled}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function permissionsSummary(permissions: Permissions): string {
  const visible = MODULES.filter((module) => canView(permissions, module.id));
  if (visible.length === 0) return 'Sem acesso a nenhum módulo';
  const editable = visible.filter((module) => levelOf(permissions, module.id) === 'edit');
  const viewOnly = visible.length - editable.length;
  const parts: string[] = [];
  if (editable.length) parts.push(`edita ${editable.length} ${editable.length === 1 ? 'módulo' : 'módulos'}`);
  if (viewOnly) parts.push(`só vê ${viewOnly}`);
  return `Vê ${visible.length} de ${MODULES.length} módulos · ${parts.join(' · ')}`;
}

/* ── Painel principal ── */
export function TeamPermissions({ currentUser }: TeamPermissionsProps) {
  const tenantId = getRemoteTenant();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>('owner');
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TeamMember | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<TeamInvite | null>(null);
  const [created, setCreated] = useState<CreatedTeamInvite | null>(null);
  const [copied, setCopied] = useState(false);

  // Convite
  const [inviteOpen, setInviteOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePerms, setInvitePerms] = useState<Permissions>(() => ({
    ...PRESETS.rh.permissions,
  }));
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const [nextMembers, nextInvites] = await Promise.all([listTeamMembers(), listTeamInvites()]);
      if (!mounted.current) return;
      setMembers(nextMembers);
      setInvites(nextInvites);
      setError(null);
    } catch (loadError) {
      if (!mounted.current) return;
      setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar a equipa.');
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const unsubscribe = subscribeToTeamChanges(tenantId ?? '', () => {
      void load();
    });
    return unsubscribe;
  }, [load, tenantId]);

  const owner = useMemo(() => {
    const row = members.find((member) => member.role === 'owner');
    return {
      userId: row?.userId ?? currentUser.userId ?? 'owner',
      role: 'owner' as const,
      permissions: null,
      email: row?.email || currentUser.email,
      displayName: row?.displayName || currentUser.name || currentUser.email,
    };
  }, [members, currentUser]);

  const rhMembers = useMemo(() => members.filter((member) => member.role === 'rh'), [members]);
  const activeMember = useMemo(
    () => (selected === 'owner' ? owner : rhMembers.find((member) => member.userId === selected) ?? null),
    [selected, owner, rhMembers]
  );
  const selectedInvite = useMemo(
    () => (selected.startsWith('invite:') ? invites.find((invite) => `invite:${invite.id}` === selected) ?? null : null),
    [selected, invites]
  );

  // Se o selecionado deixou de existir, volta ao owner.
  useEffect(() => {
    if (selected === 'owner') return;
    if (selected.startsWith('invite:')) {
      if (!selectedInvite) setSelected('owner');
    } else if (!activeMember) {
      setSelected('owner');
    }
  }, [selected, selectedInvite, activeMember]);

  const changePermission = useCallback(
    async (member: TeamMember, moduleId: ModuleDef['id'], level: PermissionLevel) => {
      const current = normalizePermissions(member.permissions);
      const next = { ...current, [moduleId]: level } as Permissions;
      if (samePermissions(current, next)) return;

      // Atualização otimista: o menu do membro responde logo.
      setMembers((prev) =>
        prev.map((item) =>
          item.userId === member.userId ? { ...item, permissions: next } : item
        )
      );
      setSaving(true);
      try {
        await updateMemberPermissions(member.userId, next);
      } catch (saveError) {
        setMembers((prev) =>
          prev.map((item) =>
            item.userId === member.userId ? { ...item, permissions: current } : item
          )
        );
        toast.error(saveError instanceof Error ? saveError.message : 'Não foi possível guardar a permissão.');
      } finally {
        if (mounted.current) setSaving(false);
      }
    },
    []
  );

  async function confirmRemove() {
    if (!removeTarget) return;
    setBusyAction(removeTarget.userId);
    try {
      await removeTeamMember(removeTarget.userId);
      toast.success(`${removeTarget.displayName || removeTarget.email} deixou de ter acesso.`);
      setRemoveTarget(null);
      setSelected('owner');
      await load();
    } catch (removeError) {
      toast.error(removeError instanceof Error ? removeError.message : 'Não foi possível remover o acesso.');
    } finally {
      if (mounted.current) setBusyAction(null);
    }
  }

  async function confirmRevoke() {
    if (!revokeTarget) return;
    setBusyAction(revokeTarget.id);
    try {
      await revokeTeamInvite(revokeTarget.id);
      toast.success('Convite revogado.');
      setRevokeTarget(null);
      setSelected('owner');
      await load();
    } catch (revokeError) {
      toast.error(revokeError instanceof Error ? revokeError.message : 'Não foi possível revogar o convite.');
    } finally {
      if (mounted.current) setBusyAction(null);
    }
  }

  async function resendInvite(invite: TeamInvite) {
    setBusyAction(invite.id);
    try {
      await revokeTeamInvite(invite.id);
      const next = await createTeamInvite({
        name: invite.name,
        email: invite.email,
        permissions: normalizePermissions(invite.permissions),
      });
      setCreated(next);
      setCopied(false);
      await load();
    } catch (resendError) {
      toast.error(resendError instanceof Error ? resendError.message : 'Não foi possível reenviar o convite.');
    } finally {
      if (mounted.current) setBusyAction(null);
    }
  }

  function openInvite() {
    setInviteName('');
    setInviteEmail('');
    setInvitePerms({ ...PRESETS.rh.permissions });
    setInviteError(null);
    setStep(1);
    setInviteOpen(true);
  }

  async function closeInvite() {
    setInviteOpen(false);
    setCreated(null);
    setCopied(false);
    await load();
  }

  function inviteNext() {
    setInviteError(null);
    if (!inviteOpen) return;
    if (step === 1) {
      const name = inviteName.trim();
      const email = inviteEmail.trim().toLowerCase();
      if (name.length < 2) {
        setInviteError('Indique o nome do membro.');
        return;
      }
      if (!isValidEmail(email)) {
        setInviteError('Indique um e-mail válido.');
        return;
      }
      const exists =
        rhMembers.some((member) => member.email.toLowerCase() === email) ||
        invites.some((invite) => invite.email.toLowerCase() === email) ||
        owner.email.toLowerCase() === email;
      if (exists) {
        setInviteError('Já existe um membro ou convite com este e-mail.');
        return;
      }
      setInviteEmail(email);
      setStep(2);
      return;
    }
    if (step === 2) {
      const visible = MODULES.filter((module) => canView(invitePerms, module.id));
      if (visible.length === 0) {
        setInviteError('Atribua pelo menos um módulo ao membro.');
        return;
      }
      void sendInvite();
    }
  }

  async function sendInvite() {
    setInviteBusy(true);
    setInviteError(null);
    try {
      const result = await createTeamInvite({
        name: inviteName,
        email: inviteEmail,
        permissions: normalizePermissions(invitePerms),
      });
      setCreated(result);
      setCopied(false);
      setStep(3);
      await load();
    } catch (sendError) {
      setInviteError(sendError instanceof Error ? sendError.message : 'Não foi possível criar o convite.');
    } finally {
      if (mounted.current) setInviteBusy(false);
    }
  }

  async function copyInviteLink() {
    if (!created) return;
    const ok = await copyText(created.link);
    setCopied(ok);
    if (ok) toast.success('Link copiado.');
    else toast.error('Não foi possível copiar. Selecione o link e copie manualmente.');
  }

  const inviteVisible = MODULES.filter((module) => canView(invitePerms, module.id)).length;

  if (loading) {
    return (
      <DsCard>
        <DsCardHeader>
          <div>
            <DsCardTitle>Equipa e permissões</DsCardTitle>
            <DsCardDescription>A carregar membros…</DsCardDescription>
          </div>
        </DsCardHeader>
      </DsCard>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-ds border border-ds-danger/30 bg-ds-danger-soft px-4 py-3 text-ds-sm text-ds-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void load();
              }}
              className="mt-1 text-ds-xs font-semibold underline"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      )}

      {/* ── Membros ── */}
      <DsCard>
        <DsCardHeader className="border-b border-ds-line-soft">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <DsCardTitle>Equipa e permissões</DsCardTitle>
              <DsCardDescription>
                A conta principal tem acesso total. Cada membro RH vê e edita apenas os módulos que
                lhe atribuir.
              </DsCardDescription>
            </div>
            <DsButton variant="primary" size="md" onClick={openInvite}>
              <UserPlus className="h-4 w-4" />
              Convidar RH
            </DsButton>
          </div>
        </DsCardHeader>

        <ul className="divide-y divide-ds-line-soft">
          {[
            {
              key: 'owner',
              title: owner.displayName,
              email: owner.email,
              badge: 'Conta principal',
              tone: 'brand' as const,
              perms: ALL_PERMISSIONS,
              summary: 'Acesso total · todas as permissões',
            },
            ...rhMembers.map((member) => ({
              key: member.userId,
              title: member.displayName || member.email.split('@')[0],
              email: member.email,
              badge: 'RH',
              tone: 'info' as const,
              perms: normalizePermissions(member.permissions),
              summary: permissionsSummary(normalizePermissions(member.permissions)),
            })),
            ...invites.map((invite) => ({
              key: `invite:${invite.id}`,
              title: invite.name || invite.email.split('@')[0],
              email: invite.email,
              badge: 'Convite pendente',
              tone: 'warning' as const,
              perms: normalizePermissions(invite.permissions),
              summary: `Convite válido até ${formatDate(invite.expiresAt)}`,
            })),
          ].map((row) => {
            const isSelected = selected === row.key;
            return (
              <li key={row.key}>
                <button
                  type="button"
                  onClick={() => setSelected(row.key)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ds-ring',
                    isSelected ? 'bg-ds-brand-soft/60' : 'hover:bg-ds-surface-muted'
                  )}
                >
                  <span
                    className={cn(
                      'grid h-9 w-9 shrink-0 place-items-center rounded-full text-[12px] font-bold',
                      row.tone === 'brand'
                        ? 'bg-ds-brand-gradient text-white'
                        : row.tone === 'info'
                          ? 'bg-ds-info-soft text-ds-info-ink'
                          : 'bg-ds-warning-soft text-ds-warning-ink'
                    )}
                  >
                    {row.tone === 'warning' ? <Clock className="h-4 w-4" /> : initialsOf(row.title, row.email)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-ds-label font-semibold text-ds-ink">{row.title}</span>
                      <DsBadge tone={row.tone}>{row.badge}</DsBadge>
                    </span>
                    <span className="mt-0.5 block truncate text-ds-xs text-ds-muted">{row.email}</span>
                    <span className="mt-0.5 block truncate text-ds-xs text-ds-subtle">{row.summary}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </DsCard>

      {/* ── Editor de permissões ── */}
      {activeMember && (
        <DsCard>
          <DsCardHeader className="border-b border-ds-line-soft">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <DsCardTitle>
                  {activeMember.role === 'owner'
                    ? 'Permissões da conta principal'
                    : `Permissões de ${activeMember.displayName || activeMember.email}`}
                </DsCardTitle>
                <DsCardDescription>
                  {activeMember.role === 'owner'
                    ? 'A conta principal tem sempre acesso total e não pode ser alterada.'
                    : saving
                      ? 'A guardar alteração…'
                      : 'As alterações aplicam-se logo ao menu e aos ecrãs do membro.'}
                </DsCardDescription>
              </div>
              {activeMember.role === 'rh' && (
                <DsButton
                  variant="danger"
                  size="sm"
                  onClick={() => setRemoveTarget(activeMember)}
                  disabled={busyAction === activeMember.userId}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remover acesso
                </DsButton>
              )}
            </div>
          </DsCardHeader>

          {activeMember.role === 'owner' ? (
            <ul className="grid grid-cols-1 gap-x-6 gap-y-1 px-4 py-4 sm:grid-cols-2">
              {MODULES.map((module) => (
                <li key={module.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-ds-label text-ds-body">{module.label}</span>
                  <span className="flex items-center gap-1.5 text-ds-xs font-semibold text-ds-success-ink">
                    <Check className="h-3.5 w-3.5" />
                    Acesso total
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-4">
              <ModuleList
                permissions={normalizePermissions(activeMember.permissions)}
                onChange={(moduleId, level) => void changePermission(activeMember, moduleId, level)}
              />
            </div>
          )}
        </DsCard>
      )}

      {/* ── Convite pendente selecionado ── */}
      {selectedInvite && (
        <DsCard>
          <DsCardHeader className="border-b border-ds-line-soft">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <DsCardTitle>Convite para {selectedInvite.name || selectedInvite.email}</DsCardTitle>
                <DsCardDescription>
                  {selectedInvite.email} · válido até {formatDate(selectedInvite.expiresAt)}. O membro
                  entra quando abrir o link e criar a palavra-passe.
                </DsCardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <DsButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void resendInvite(selectedInvite)}
                  disabled={busyAction === selectedInvite.id}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reenviar convite
                </DsButton>
                <DsButton
                  variant="danger"
                  size="sm"
                  onClick={() => setRevokeTarget(selectedInvite)}
                  disabled={busyAction === selectedInvite.id}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Revogar
                </DsButton>
              </div>
            </div>
          </DsCardHeader>
          <div className="p-4">
            <p className="mb-3 text-ds-xs text-ds-muted">
              Quando este convite for aceite, o membro terá:
            </p>
            <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {MODULES.map((module) => {
                const level = levelOf(normalizePermissions(selectedInvite.permissions), module.id);
                return (
                  <li key={module.id} className="flex items-center justify-between gap-2 py-1">
                    <span
                      className={cn(
                        'text-ds-label',
                        level === 'none' ? 'text-ds-subtle line-through' : 'text-ds-body'
                      )}
                    >
                      {module.label}
                    </span>
                    {level === 'none' ? (
                      <span className="text-ds-xs text-ds-subtle">Sem acesso</span>
                    ) : level === 'view' ? (
                      <span className="flex items-center gap-1.5 text-ds-xs font-semibold text-ds-info-ink">
                        <Eye className="h-3.5 w-3.5" />
                        Apenas ver
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-ds-xs font-semibold text-ds-brand-ink">
                        <Pencil className="h-3.5 w-3.5" />
                        {optionLabel(module, 'edit')}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </DsCard>
      )}

      {/* ── Modal de convite ── */}
      <DsDialog
        open={inviteOpen}
        title={
          step === 1
            ? 'Convidar membro RH'
            : step === 2
              ? 'Permissões do membro'
              : 'Convite criado'
        }
        description={
          step === 1
            ? 'Passo 1 de 3 · Dados do membro.'
            : step === 2
              ? 'Passo 2 de 3 · Escolha o que o membro pode ver e fazer.'
              : 'Passo 3 de 3 · Envie o link ao membro. O convite é válido por 7 dias.'
        }
        onClose={() => void closeInvite()}
        className="sm:max-w-[620px]"
        footer={
          step === 1 ? (
            <>
              <DsButton variant="secondary" size="md" onClick={() => void closeInvite()}>
                Cancelar
              </DsButton>
              <DsButton variant="primary" size="md" onClick={inviteNext}>
                Continuar
              </DsButton>
            </>
          ) : step === 2 ? (
            <>
              <DsButton variant="secondary" size="md" onClick={() => setStep(1)} disabled={inviteBusy}>
                Voltar
              </DsButton>
              <DsButton variant="primary" size="md" onClick={inviteNext} disabled={inviteBusy}>
                {inviteBusy ? 'A criar convite…' : 'Criar convite'}
              </DsButton>
            </>
          ) : (
            <DsButton variant="primary" size="md" onClick={() => void closeInvite()}>
              Concluir
            </DsButton>
          )
        }
      >
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label htmlFor="team-invite-name" className="mb-1 block text-ds-label font-semibold text-ds-body">
                Nome
              </label>
              <input
                id="team-invite-name"
                value={inviteName}
                onChange={(event) => {
                  setInviteName(event.target.value);
                  setInviteError(null);
                }}
                placeholder="Ex.: Ana Martins"
                autoComplete="off"
                className="h-11 w-full rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 text-ds-label text-ds-ink outline-none focus-visible:ring-2 focus-visible:ring-ds-ring"
              />
            </div>
            <div>
              <label htmlFor="team-invite-email" className="mb-1 block text-ds-label font-semibold text-ds-body">
                E-mail
              </label>
              <input
                id="team-invite-email"
                type="email"
                value={inviteEmail}
                onChange={(event) => {
                  setInviteEmail(event.target.value);
                  setInviteError(null);
                }}
                placeholder="ana@empresa.co.ao"
                autoComplete="off"
                className="h-11 w-full rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 text-ds-label text-ds-ink outline-none focus-visible:ring-2 focus-visible:ring-ds-ring"
              />
              <p className="mt-1 text-ds-xs text-ds-muted">
                O membro vai criar a palavra-passe ao aceitar o convite. A conta principal nunca vê a
                palavra-passe.
              </p>
            </div>
            {inviteError && (
              <p role="alert" className="rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-xs text-ds-danger-ink">
                {inviteError}
              </p>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-ds-micro font-bold uppercase tracking-wide text-ds-subtle">
                Perfis rápidos
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(Object.keys(PRESETS) as PresetKey[]).map((key) => {
                  const preset = PRESETS[key];
                  const active = samePermissions(normalizePermissions(invitePerms), preset.permissions);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setInvitePerms({ ...preset.permissions });
                        setInviteError(null);
                      }}
                      className={cn(
                        'rounded-ds-sm border px-3 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ds-ring',
                        active
                          ? 'border-ds-brand bg-ds-brand-soft text-ds-brand-ink'
                          : 'border-ds-line bg-ds-surface text-ds-body hover:bg-ds-surface-muted'
                      )}
                    >
                      <span className="block text-ds-label font-semibold">{preset.label}</span>
                      <span className="mt-0.5 block text-ds-xs text-ds-muted">{preset.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-ds-micro font-bold uppercase tracking-wide text-ds-subtle">
                  Permissões por módulo
                </p>
                <span className="text-ds-xs text-ds-muted">{permissionsSummary(invitePerms)}</span>
              </div>
              <div className="max-h-[42dvh] overflow-y-auto rounded-ds">
                <ModuleList
                  permissions={invitePerms}
                  onChange={(moduleId, level) => {
                    setInvitePerms((prev) => ({ ...prev, [moduleId]: level }));
                    setInviteError(null);
                  }}
                />
              </div>
            </div>

            <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3 py-2.5 text-ds-xs text-ds-muted">
              <p className="font-semibold text-ds-body">O que o membro vai ver no menu</p>
              {inviteVisible === 0 ? (
                <p className="mt-1">Sem acesso a nenhum módulo. Escolha pelo menos um.</p>
              ) : (
                <p className="mt-1">
                  {MODULES.filter((module) => canView(invitePerms, module.id))
                    .map((module) => `${module.label} (${optionLabel(module, levelOf(invitePerms, module.id))})`)
                    .join(' · ')}
                </p>
              )}
            </div>

            {inviteError && (
              <p role="alert" className="rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-xs text-ds-danger-ink">
                {inviteError}
              </p>
            )}
          </div>
        )}

        {step === 3 && created && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-ds border border-ds-success/30 bg-ds-success-soft px-4 py-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ds-success-ink" />
              <div className="min-w-0">
                <p className="text-ds-label font-semibold text-ds-success-ink">
                  Convite criado para {created.invite.email}
                </p>
                <p className="mt-0.5 text-ds-xs text-ds-success-ink">
                  Envie o link ou o código. Válido até {formatDate(created.invite.expiresAt)}.
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1 text-ds-label font-semibold text-ds-body">Link do convite</p>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 truncate rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 py-2.5 text-ds-xs text-ds-body">
                  {created.link}
                </code>
                <DsButton variant="secondary" size="md" onClick={() => void copyInviteLink()}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copiado' : 'Copiar'}
                </DsButton>
              </div>
            </div>

            <div>
              <p className="mb-1 text-ds-label font-semibold text-ds-body">Código</p>
              <div className="rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 py-2.5 font-mono text-ds-xs break-all text-ds-body">
                {created.token}
              </div>
              <p className="mt-1 text-ds-xs text-ds-muted">
                Na página de entrada, o membro escolhe "Ativar conta", cola o link ou o código e define
                a palavra-passe.
              </p>
            </div>

            <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3 py-2.5">
              <p className="text-ds-xs font-semibold text-ds-body">Módulos atribuídos</p>
              <p className="mt-1 text-ds-xs text-ds-muted">{permissionsSummary(created.invite.permissions)}</p>
            </div>
          </div>
        )}
      </DsDialog>

      {/* Reenvio de convite: mostra o novo link */}
      <DsDialog
        open={Boolean(created) && !inviteOpen}
        title="Novo link do convite"
        description="O link anterior deixou de funcionar. Envie o novo link ao membro."
        onClose={() => {
          setCreated(null);
          setCopied(false);
        }}
        footer={
          <DsButton
            variant="primary"
            size="md"
            onClick={() => {
              setCreated(null);
              setCopied(false);
            }}
          >
            Concluir
          </DsButton>
        }
      >
        {created && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 py-2.5 text-ds-xs text-ds-body">
                {created.link}
              </code>
              <DsButton variant="secondary" size="md" onClick={() => void copyInviteLink()}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copiado' : 'Copiar'}
              </DsButton>
            </div>
            <p className="text-ds-xs text-ds-muted">
              Válido até {formatDate(created.invite.expiresAt)}.
            </p>
          </div>
        )}
      </DsDialog>

      {/* Confirmar remoção */}
      <DsDialog
        open={Boolean(removeTarget)}
        title="Remover acesso"
        description={
          removeTarget
            ? `${removeTarget.displayName || removeTarget.email} perde o acesso ao painel de RH. O colaborador e os dados ficam intactos.`
            : undefined
        }
        onClose={() => setRemoveTarget(null)}
        footer={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setRemoveTarget(null)}>
              Cancelar
            </DsButton>
            <DsButton
              variant="danger"
              size="md"
              onClick={() => void confirmRemove()}
              disabled={Boolean(busyAction)}
            >
              Remover acesso
            </DsButton>
          </>
        }
      >
        <p className="text-ds-sm text-ds-muted">
          Pode voltar a convidar esta pessoa mais tarde com novas permissões.
        </p>
      </DsDialog>

      {/* Confirmar revogação */}
      <DsDialog
        open={Boolean(revokeTarget)}
        title="Revogar convite"
        description={
          revokeTarget
            ? `O link enviado para ${revokeTarget.email} deixa de funcionar.`
            : undefined
        }
        onClose={() => setRevokeTarget(null)}
        footer={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setRevokeTarget(null)}>
              Cancelar
            </DsButton>
            <DsButton
              variant="danger"
              size="md"
              onClick={() => void confirmRevoke()}
              disabled={Boolean(busyAction)}
            >
              Revogar
            </DsButton>
          </>
        }
      >
        <p className="text-ds-sm text-ds-muted">Pode criar um novo convite mais tarde.</p>
      </DsDialog>
    </div>
  );
}

