import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, RefreshCw, Send, ShieldCheck, XCircle } from 'lucide-react';
import { pushEmployee } from '../lib/supabase/hrRepository';
import { setRemoteTenant } from '../lib/supabase/tenantContext';
import { getSessionUser } from '../lib/supabase/auth';
import {
  activePendingInvite,
  createInvite,
  hasAcceptedInvite,
  listEmployeeInvites,
  revokeInvite,
  revokePendingInvites,
  type CreatedInvite,
  type EmployeeInvite,
} from '../lib/supabase/invites';
import type { Employee } from '../mockData';
import { cn } from '../lib/utils';
import { DsBadge, DsButton, DsDialog } from './ds';

interface EmployeeInviteDialogProps {
  open: boolean;
  employee: Employee | null;
  onClose: () => void;
}

const formatDateTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const describeInviteError = (error: unknown) => {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? (error as { status: unknown }).status
      : undefined;
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : '';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (status === 401) {
    return 'A sua sessão expirou. Volte a iniciar sessão para gerir convites.';
  }
  if (status === 403 || code === '42501' || /permission denied/i.test(msg)) {
    return 'Sem permissão para a tabela de convites. Aplique a migração supabase/migrations/20261217000000_invites_access.sql no SQL Editor do Supabase e tente de novo.';
  }
  if (status === 404) {
    return 'A tabela de convites não está configurada no Supabase. Aplique o SQL inicial no dashboard.';
  }
  if (/row-level security/i.test(msg)) {
    return 'Sem permissão para gravar o colaborador. Termine a sessão, volte a entrar e tente de novo.';
  }
  return msg || 'Não foi possível concluir a operação.';
}

async function copyToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Continua para o fallback abaixo.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

const STATUS_TONE: Record<EmployeeInvite['status'], 'success' | 'warning' | 'neutral' | 'danger'> = {
  Aceite: 'success',
  Pendente: 'warning',
  Expirado: 'neutral',
  Revogado: 'danger',
};

export function EmployeeInviteDialog({ open, employee, onClose }: EmployeeInviteDialogProps) {
  const [invites, setInvites] = useState<EmployeeInvite[]>([]);
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'link' | 'token' | null>(null);

  const refresh = useCallback(async () => {
    if (!employee) return;
    const list = await listEmployeeInvites(employee.id);
    setInvites(list);
  }, [employee]);

  useEffect(() => {
    if (!open || !employee) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    setCreated(null);
    setCopied(null);

    listEmployeeInvites(employee.id)
      .then((list) => {
        if (!cancelled) setInvites(list);
      })
      .catch((loadError) => {
        if (!cancelled) setError(describeInviteError(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, employee]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const pending = useMemo(() => activePendingInvite(invites), [invites]);
  const accepted = useMemo(() => hasAcceptedInvite(invites), [invites]);

  const handleGenerate = async () => {
    if (!employee) return;

    setBusy(true);
    setError(null);

    try {
      // Garante que existe uma empresa (membership) para o utilizador autenticado,
      // caso o provisionamento no login não tenha corrido.
      const user = await getSessionUser().catch(() => null);
      if (user?.id) {
        const { resolveMembershipForUser, provisionCompany } = await import('../lib/supabase/provisioning');
        const membership = await resolveMembershipForUser(user.id).catch(() => null);
        if (membership) {
          setRemoteTenant(membership.tenantId);
        } else {
          const tenantId = await provisionCompany({
            companyName: 'Kima RH',
            nif: '',
            companyEmail: user.email,
            responsibleName: '',
          });
          setRemoteTenant(tenantId);
        }
      }

      // Garante que o colaborador existe na BD Supabase antes de o convidar:
      // o desktop mantém a cópia local, mas o app mobile lê a BD partilhada.
      await pushEmployee(employee);
      if (pending) await revokePendingInvites(employee.id);
      const result = await createInvite(employee);
      setCreated(result);
      await refresh();
    } catch (generateError) {
      setError(describeInviteError(generateError));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!pending) return;

    setBusy(true);
    setError(null);

    try {
      await revokeInvite(pending.id);
      setCreated(null);
      await refresh();
    } catch (revokeError) {
      setError(describeInviteError(revokeError));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (value: string, kind: 'link' | 'token') => {
    if (await copyToClipboard(value)) setCopied(kind);
  };

  const footer = (
    <DsButton variant="secondary" size="md" onClick={onClose}>
      Fechar
    </DsButton>
  );

  return (
    <DsDialog
      open={open}
      title="Portal do colaborador"
      onClose={onClose}
      className="max-w-[540px]"
      description={
        employee ? (
          <>
            Convide <strong className="text-ds-ink">{employee.name}</strong> a ativar a conta no
            app mobile com o e-mail <span className="text-ds-body">{employee.email}</span>.
          </>
        ) : undefined
      }
      footer={footer}
    >
      <div className="space-y-4">
        {error && (
          <p className="rounded-ds-sm bg-ds-danger-soft px-3 py-2 text-ds-xs leading-relaxed text-ds-danger-ink">
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-6 text-center text-ds-sm text-ds-muted">A carregar convites…</p>
        ) : created ? (
          <div className="rounded-ds-sm border border-ds-brand-tint bg-ds-brand-soft p-4">
            <p className="flex items-center gap-2 text-ds-label font-semibold text-ds-brand-ink">
              <ShieldCheck className="h-4 w-4" />
              Convite criado
            </p>
            <p className="mt-1 text-ds-xs leading-relaxed text-ds-brand">
              Partilhe o link ou o código com o colaborador. Por segurança, o código só é
              mostrado uma vez. Expira em {formatDateTime(created.invite.expiresAt)}.
            </p>

            <label className="mt-3 block">
              <span className="text-ds-micro font-bold text-ds-brand">Link</span>
              <div className="mt-1 flex gap-2">
                <input
                  readOnly
                  value={created.link}
                  onFocus={(event) => event.currentTarget.select()}
                  className="h-9 min-w-0 flex-1 rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 text-ds-sm text-ds-ink"
                />
                <DsButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopy(created.link, 'link')}
                >
                  {copied === 'link' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied === 'link' ? 'Copiado' : 'Copiar'}
                </DsButton>
              </div>
            </label>

            <label className="mt-2.5 block">
              <span className="text-ds-micro font-bold text-ds-brand">Código</span>
              <div className="mt-1 flex gap-2">
                <input
                  readOnly
                  value={created.token}
                  onFocus={(event) => event.currentTarget.select()}
                  className="h-9 min-w-0 flex-1 rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 font-mono text-ds-xs text-ds-ink"
                />
                <DsButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopy(created.token, 'token')}
                >
                  {copied === 'token' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied === 'token' ? 'Copiado' : 'Copiar'}
                </DsButton>
              </div>
            </label>
          </div>
        ) : accepted ? (
          <div className="rounded-ds-sm border border-ds-line bg-ds-surface-muted p-4">
            <p className="flex items-center gap-2 text-ds-label font-semibold text-ds-ink">
              <ShieldCheck className="h-4 w-4 text-ds-success" />
              Portal ativo
            </p>
            <p className="mt-1 text-ds-xs leading-relaxed text-ds-muted">
              Este colaborador já ativou a conta e entra no app com o próprio e-mail e
              palavra-passe.
            </p>
          </div>
        ) : pending ? (
          <div className="rounded-ds-sm border border-ds-line bg-ds-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-ds-label font-semibold text-ds-ink">Convite pendente</p>
              <DsBadge tone="warning" dot>
                Pendente
              </DsBadge>
            </div>
            <p className="mt-1 text-ds-xs leading-relaxed text-ds-muted">
              Válido até {formatDateTime(pending.expiresAt)}. Reenvie para gerar um novo código
              (o anterior deixa de funcionar) ou revogue o convite.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <DsButton variant="primary" size="md" disabled={busy} onClick={() => void handleGenerate()}>
                <RefreshCw className={cn('h-4 w-4', busy && 'animate-spin')} />
                Reenviar convite
              </DsButton>
              <DsButton variant="danger" size="md" disabled={busy} onClick={() => void handleRevoke()}>
                <XCircle className="h-4 w-4" />
                Revogar
              </DsButton>
            </div>
          </div>
        ) : (
          <div className="rounded-ds-sm border border-ds-line bg-ds-surface p-4">
            <p className="text-ds-label font-semibold text-ds-ink">Ainda sem convite</p>
            <p className="mt-1 text-ds-xs leading-relaxed text-ds-muted">
              Gere um código de utilização única, válido por 7 dias, para o colaborador ativar a
              conta no app.
            </p>
            <DsButton
              variant="primary"
              size="md"
              className="mt-3"
              disabled={busy}
              onClick={() => void handleGenerate()}
            >
              <Send className="h-4 w-4" />
              {busy ? 'A gerar…' : 'Convidar para o portal'}
            </DsButton>
          </div>
        )}

        {invites.length > 0 && (
          <div>
            <p className="mb-1.5 text-ds-micro font-bold text-ds-muted">
              Histórico recente
            </p>
            <ul className="divide-y divide-ds-line-soft rounded-ds-sm border border-ds-line">
              {invites.slice(0, 4).map((invite) => (
                <li
                  key={invite.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-ds-xs text-ds-body">
                      {formatDateTime(invite.createdAt)}
                    </p>
                    <p className="text-ds-xs text-ds-subtle">
                      {invite.acceptedAt
                        ? `Aceite em ${formatDateTime(invite.acceptedAt)}`
                        : `Expira em ${formatDateTime(invite.expiresAt)}`}
                    </p>
                  </div>
                  <DsBadge tone={STATUS_TONE[invite.status]} dot>
                    {invite.status}
                  </DsBadge>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </DsDialog>
  );
}
