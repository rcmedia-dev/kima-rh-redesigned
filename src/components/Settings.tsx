import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { toast } from 'sonner';
import { Building2, Info, Lock, Upload, Check, CalendarDays, Database, Users } from 'lucide-react';
import { cn } from '../lib/utils';
import type { CompanySettings } from '../mockData';
import { useHr } from '../store/hr';
import { DsCard, DsCardHeader, DsCardTitle, DsCardDescription } from './ds/Card';
import { DsPageHeader } from './ds/PageHeader';
import { DsField, DsInput, DsSelect } from './ds/Form';
import { DsButton } from './ds/Button';
import { APP_STATE_VERSION } from '../lib/appState';
import { passwordProblem } from '../lib/auth';
import { MediaError, deleteImage, isOwnedMedia, mediaSrc, saveImage } from '../lib/media';
import { AboutPanel } from './AboutPanel';
import { TeamPermissions } from './TeamPermissions';

/* ── Types ── */
type Panel = 'empresa' | 'politicas' | 'dados' | 'senha' | 'sobre' | 'equipa';

interface NavItem {
  id: Panel;
  label: string;
  icon: React.ElementType;
}

/* ── Static data ── */
const NAV_ITEMS: NavItem[] = [
  { id: 'equipa',    label: 'Equipa e permissões', icon: Users },
  { id: 'empresa',   label: 'Dados da empresa', icon: Building2 },
  { id: 'politicas', label: 'Políticas de RH',  icon: CalendarDays },
  { id: 'dados',     label: 'Dados e backup',   icon: Database },
  { id: 'senha',     label: 'Palavra-passe',    icon: Lock },
  { id: 'sobre',     label: 'Sobre',            icon: Info },
];

const SECTOR_OPTIONS = [
  { value: 'tecnologia',  label: 'Tecnologia' },
  { value: 'comercio',    label: 'Comércio' },
  { value: 'servicos',    label: 'Serviços' },
  { value: 'industria',   label: 'Indústria' },
  { value: 'saude',       label: 'Saúde' },
  { value: 'educacao',    label: 'Educação' },
  { value: 'outro',       label: 'Outro' },
];

const SIZE_OPTIONS = [
  { value: '1-10',    label: '1–10 colaboradores' },
  { value: '11-50',   label: '11–50 colaboradores' },
  { value: '51-200',  label: '51–200 colaboradores' },
  { value: '201-500', label: '201–500 colaboradores' },
  { value: '500+',    label: '+500 colaboradores' },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ── Empresa panel ── */
interface EmpresaForm {
  name: string;
  nif: string;
  sector: string;
  size: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  logoUrl: string;
}

type EmpresaErrors = Partial<Record<'name' | 'email' | 'logo', string>>;

const toEmpresaForm = (settings: CompanySettings): EmpresaForm => ({
  name: settings.name,
  nif: settings.nif,
  sector: settings.sector,
  size: settings.size,
  address: settings.address,
  city: settings.city,
  country: settings.country,
  phone: settings.phone,
  email: settings.email,
  logoUrl: settings.logoUrl,
});

function PanelEmpresa({ onSave }: { onSave: (msg: string, tone: 'success' | 'info' | 'error') => void }) {
  const { settings, updateSettings } = useHr();
  const [form, setForm] = useState<EmpresaForm>(() => toEmpresaForm(settings));
  const [errors, setErrors] = useState<EmpresaErrors>({});
  const logoInputRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof EmpresaForm) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === 'name' || key === 'email') {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  async function handleLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      // Guardado em ficheiro no desktop (o estado só recebe o caminho).
      const reference = await saveImage(file, { folder: 'logo', maxSize: 512, format: 'png' });
      setForm((prev) => ({ ...prev, logoUrl: reference }));
      setErrors((prev) => ({ ...prev, logo: undefined }));
    } catch (error) {
      setErrors((prev) => ({
        ...prev,
        logo: error instanceof MediaError ? error.message : 'Não foi possível carregar o logótipo.',
      }));
    }
  }

  function handleSave() {
    const next: EmpresaErrors = {};
    if (!form.name.trim()) next.name = 'O nome da empresa é obrigatório.';
    if (form.email.trim() && !EMAIL_PATTERN.test(form.email.trim())) {
      next.email = 'Indique um e-mail válido.';
    }
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }

    const result = updateSettings({
      ...settings,
      name: form.name.trim(),
      nif: form.nif.trim(),
      sector: form.sector,
      size: form.size,
      address: form.address.trim(),
      city: form.city.trim(),
      country: form.country.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      logoUrl: form.logoUrl,
    });

    if (!result.ok) {
      onSave(result.error ?? 'Não foi possível guardar os dados da empresa.', 'error');
      return;
    }

    // O ficheiro anterior deixa de ser referenciado: não fica a ocupar espaço.
    if (settings.logoUrl && settings.logoUrl !== form.logoUrl) {
      void deleteImage(settings.logoUrl);
    }

    onSave('Dados da empresa guardados com sucesso.', 'success');
  }

  function handleCancel() {
    // Logótipo carregado mas não guardado: não deixa o ficheiro órfão.
    if (isOwnedMedia(form.logoUrl) && form.logoUrl !== settings.logoUrl) {
      void deleteImage(form.logoUrl);
    }
    setForm(toEmpresaForm(settings));
    setErrors({});
  }

  const initial = form.name.trim().charAt(0).toUpperCase() || 'K';
  const logoSrc = mediaSrc(form.logoUrl);

  return (
    <div className="flex flex-col gap-5">
      <DsCard>
        <DsCardHeader className="border-b border-ds-line-soft">
          <div>
            <DsCardTitle>Dados da empresa</DsCardTitle>
            <DsCardDescription>Informações legais e de identificação.</DsCardDescription>
          </div>
        </DsCardHeader>

        {/* Logo */}
        <div className="flex items-center gap-4 border-b border-ds-line-soft px-5 py-4">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt="Logótipo da empresa"
              className="h-[60px] w-[60px] shrink-0 rounded-ds border border-ds-line object-contain"
            />
          ) : (
            <div className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-ds bg-ds-brand-gradient text-[22px] font-bold text-white">
              {initial}
            </div>
          )}
          <div>
            <p className="text-ds-label font-semibold text-ds-ink">Logótipo</p>
            <p className="mt-0.5 text-ds-xs text-ds-muted">PNG, JPG ou SVG, máx. 5 MB.</p>
            {errors.logo && <p className="mt-1 text-ds-xs text-ds-danger-ink">{errors.logo}</p>}
            <div className="mt-2 flex gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="hidden"
                onChange={(event) => void handleLogo(event)}
              />
              <DsButton variant="secondary" size="sm" onClick={() => logoInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                Carregar
              </DsButton>
              <DsButton
                variant="ghost"
                size="sm"
                disabled={!form.logoUrl}
                onClick={() => setForm((prev) => ({ ...prev, logoUrl: '' }))}
                className="text-ds-danger-ink hover:bg-ds-danger-soft disabled:opacity-50"
              >
                Remover
              </DsButton>
            </div>
          </div>
        </div>

        {/* Fields */}
        <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 px-5 py-5 sm:grid-cols-2">
          <DsField label="Nome da empresa" htmlFor="compName" required error={errors.name}>
            <DsInput
              id="compName"
              value={form.name}
              onChange={(e) => set('name')(e.target.value)}
              invalid={!!errors.name}
            />
          </DsField>

          <DsField label="NIF / NIPC" htmlFor="compNIF">
            <DsInput
              id="compNIF"
              value={form.nif}
              onChange={(e) => set('nif')(e.target.value)}
            />
          </DsField>

          <DsField label="Sector de actividade" htmlFor="compSector">
            <DsSelect
              id="compSector"
              value={form.sector}
              onChange={(e) => set('sector')(e.target.value)}
              options={SECTOR_OPTIONS}
            />
          </DsField>

          <DsField label="Dimensão" htmlFor="compSize">
            <DsSelect
              id="compSize"
              value={form.size}
              onChange={(e) => set('size')(e.target.value)}
              options={SIZE_OPTIONS}
            />
          </DsField>

          <DsField label="Morada" htmlFor="compAddress" className="sm:col-span-2">
            <DsInput
              id="compAddress"
              value={form.address}
              onChange={(e) => set('address')(e.target.value)}
            />
          </DsField>

          <DsField label="Cidade" htmlFor="compCity">
            <DsInput
              id="compCity"
              value={form.city}
              onChange={(e) => set('city')(e.target.value)}
            />
          </DsField>

          <DsField label="País" htmlFor="compCountry">
            <DsInput
              id="compCountry"
              value={form.country}
              onChange={(e) => set('country')(e.target.value)}
            />
          </DsField>

          <DsField label="Telefone" htmlFor="compPhone">
            <DsInput
              id="compPhone"
              type="tel"
              value={form.phone}
              onChange={(e) => set('phone')(e.target.value)}
            />
          </DsField>

          <DsField label="E-mail de contacto" htmlFor="compEmail" error={errors.email}>
            <DsInput
              id="compEmail"
              type="email"
              value={form.email}
              onChange={(e) => set('email')(e.target.value)}
              invalid={!!errors.email}
            />
          </DsField>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-ds-line-soft bg-ds-surface-muted px-5 py-3.5">
          <span className="mr-auto text-ds-xs text-ds-subtle">
            Os campos com <span className="text-ds-brand">*</span> são obrigatórios.
          </span>
          <DsButton variant="secondary" size="md" onClick={handleCancel}>
            Cancelar
          </DsButton>
          <DsButton variant="primary" size="md" onClick={handleSave}>
            <Check className="h-3.5 w-3.5" />
            Guardar alterações
          </DsButton>
        </div>
      </DsCard>
    </div>
  );
}

/* ── Políticas panel ── */
function PanelPoliticas({
  onSave,
}: {
  onSave: (msg: string, tone: 'success' | 'info' | 'error') => void;
}) {
  const { settings, updateSettings } = useHr();
  const [days, setDays] = useState(String(settings.vacationDaysPerYear));

  function handleSave() {
    const value = Number(days);
    if (!Number.isFinite(value) || value < 0 || value > 60) {
      onSave('Indique um número de dias entre 0 e 60.', 'error');
      return;
    }

    const result = updateSettings({ ...settings, vacationDaysPerYear: Math.round(value) });
    onSave(
      result.ok ? 'Política de férias guardada.' : result.error ?? 'Não foi possível guardar.',
      result.ok ? 'success' : 'error'
    );
  }

  return (
    <DsCard>
      <DsCardHeader className="border-b border-ds-line-soft">
        <div>
          <DsCardTitle>Políticas de RH</DsCardTitle>
          <DsCardDescription>
            Regras usadas nos saldos e validações de ausências.
          </DsCardDescription>
        </div>
      </DsCardHeader>

      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 px-5 py-5 sm:grid-cols-2">
        <DsField
          label="Dias de férias por ano"
          htmlFor="policyVacationDays"
          required
          hint="Direito anual por colaborador. Os saldos e conflitos de férias usam este valor."
        >
          <DsInput
            id="policyVacationDays"
            type="number"
            min={0}
            max={60}
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
        </DsField>
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-ds-line-soft bg-ds-surface-muted px-5 py-3.5">
        <DsButton variant="secondary" size="md" onClick={() => setDays(String(settings.vacationDaysPerYear))}>
          Cancelar
        </DsButton>
        <DsButton variant="primary" size="md" onClick={handleSave}>
          <Check className="h-3.5 w-3.5" />
          Guardar política
        </DsButton>
      </div>
    </DsCard>
  );
}

/* ── Dados panel ── */
function PanelDados() {
  const {
    settings,
    employees,
    payroll,
    attendance,
    leaveRequests,
    shifts,
    shiftAssignments,
    events,
    circulars,
    departments,
    roles,
    activity,
    payrollRules,
    punchImports,
  } = useHr();

  function handleExport() {
    // Backup do estado atual (sincronizado com o Supabase), montado em memória.
    const backup = {
      version: APP_STATE_VERSION,
      exportedAt: new Date().toISOString(),
      employees,
      payroll,
      attendance,
      leaveRequests,
      shifts,
      shiftAssignments,
      events,
      circulars,
      departments,
      roles,
      settings,
      activity,
      payrollRules,
      punchImports,
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kima-rh-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <DsCard>
      <DsCardHeader className="border-b border-ds-line-soft">
        <div>
          <DsCardTitle>Dados e backup</DsCardTitle>
          <DsCardDescription>Estado atual dos dados sincronizados com o Supabase.</DsCardDescription>
        </div>
      </DsCardHeader>

      <dl className="grid grid-cols-2 gap-3 px-5 py-5 sm:grid-cols-4">
        {[
          { label: 'Funcionários', value: employees.length },
          { label: 'Folha', value: payroll.length },
          { label: 'Frequência', value: attendance.length },
          { label: 'Licenças', value: leaveRequests.length },
          { label: 'Escalas', value: shifts.length },
          { label: 'Eventos', value: events.length },
          { label: 'Atividade', value: activity.length },
          { label: 'Moeda', value: settings.currency },
        ].map((item) => (
          <div key={item.label} className="rounded-ds-sm border border-ds-line bg-ds-surface px-3.5 py-3">
            <dt className="text-ds-micro font-bold text-ds-muted">{item.label}</dt>
            <dd className="mt-0.5 text-ds-heading text-ds-ink tabular-nums">{item.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex items-center justify-end gap-2.5 border-t border-ds-line-soft bg-ds-surface-muted px-5 py-3.5">
        <DsButton variant="secondary" size="md" onClick={handleExport}>
          <Database className="h-3.5 w-3.5" />
          Exportar backup JSON
        </DsButton>
      </div>
    </DsCard>
  );
}

/* ── Senha panel ── */
interface SenhaForm {
  current: string;
  next: string;
  confirm: string;
}

const SENHA_EMPTY: SenhaForm = { current: '', next: '', confirm: '' };

function PanelSenha({ onSave }: { onSave: (msg: string, tone: 'success' | 'info' | 'error') => void }) {
  const [form, setForm] = useState<SenhaForm>(SENHA_EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof SenhaForm, string>>>({});
  const [busy, setBusy] = useState(false);

  const set = (key: keyof SenhaForm) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  async function handleSave() {
    const next: typeof errors = {};

    if (!form.current) {
      next.current = 'Indique a palavra-passe atual.';
    }

    const problem = passwordProblem(form.next);
    if (problem) {
      next.next = problem;
    }

    if (!form.confirm || form.confirm !== form.next) {
      next.confirm = 'As palavras-passe não coincidem.';
    }

    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }

    setBusy(true);
    try {
      const { changeCurrentPassword } = await import('../lib/supabase/auth');
      await changeCurrentPassword(form.current, form.next);
      setForm(SENHA_EMPTY);
      setErrors({});
      onSave('Palavra-passe alterada com sucesso.', 'success');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Não foi possível alterar a palavra-passe.';
      if (message.includes('incorreta')) {
        setErrors({ current: message });
      } else {
        onSave(message, 'info');
      }
    } finally {
      setBusy(false);
    }
  }

  function handleCancel() {
    setForm(SENHA_EMPTY);
    setErrors({});
  }

  return (
    <DsCard>
      <DsCardHeader className="border-b border-ds-line-soft">
        <div>
          <DsCardTitle>Alterar palavra-passe</DsCardTitle>
          <DsCardDescription>Escolha uma palavra-passe segura para proteger a sua conta.</DsCardDescription>
        </div>
      </DsCardHeader>

      <div className="flex flex-col gap-3.5 px-5 py-5" style={{ maxWidth: 380 }}>
        <DsField
          label="Palavra-passe atual"
          htmlFor="pwCurrent"
          required
          error={errors.current}
        >
          <DsInput
            id="pwCurrent"
            type="password"
            placeholder="••••••••"
            autoComplete="current-password"
            value={form.current}
            onChange={(e) => set('current')(e.target.value)}
            invalid={!!errors.current}
            disabled={busy}
          />
        </DsField>

        <DsField
          label="Nova palavra-passe"
          htmlFor="pwNew"
          required
          hint="Mínimo de 8 caracteres, com letras e números."
          error={errors.next}
        >
          <DsInput
            id="pwNew"
            type="password"
            placeholder="••••••••"
            autoComplete="new-password"
            value={form.next}
            onChange={(e) => set('next')(e.target.value)}
            invalid={!!errors.next}
            disabled={busy}
          />
        </DsField>

        <DsField
          label="Confirmar nova palavra-passe"
          htmlFor="pwConfirm"
          required
          error={errors.confirm}
        >
          <DsInput
            id="pwConfirm"
            type="password"
            placeholder="••••••••"
            autoComplete="new-password"
            value={form.confirm}
            onChange={(e) => set('confirm')(e.target.value)}
            invalid={!!errors.confirm}
            disabled={busy}
          />
        </DsField>
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-ds-line-soft bg-ds-surface-muted px-5 py-3.5">
        <span className="mr-auto text-ds-xs text-ds-subtle">
          Os campos com <span className="text-ds-brand">*</span> são obrigatórios.
        </span>
        <DsButton variant="secondary" size="md" onClick={handleCancel} disabled={busy}>
          Cancelar
        </DsButton>
        <DsButton variant="primary" size="md" onClick={() => void handleSave()} disabled={busy}>
          <Check className="h-3.5 w-3.5" />
          {busy ? 'A alterar…' : 'Alterar palavra-passe'}
        </DsButton>
      </div>
    </DsCard>
  );
}

/* ── Main component ── */
interface SettingsProps {
  /** A equipa só é gerida pela conta principal. */
  canManageTeam?: boolean;
  currentUser?: { userId?: string; name: string; email: string };
}

export default function Settings({ canManageTeam = false, currentUser }: SettingsProps) {
  const [active, setActive] = useState<Panel>(canManageTeam ? 'equipa' : 'empresa');
  const navItems = NAV_ITEMS.filter((item) => item.id !== 'equipa' || canManageTeam);

  function showToast(message: string, tone: 'success' | 'info' | 'error') {
    if (tone === 'success') toast.success(message);
    else if (tone === 'error') toast.error(message);
    else toast.info(message);
  }

  return (
    <div className="flex flex-col gap-5">
      <DsPageHeader
        title="Configurações"
        description={
          canManageTeam
            ? 'Equipa, dados da empresa e segurança da conta.'
            : 'Dados da empresa e segurança da conta.'
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[200px_1fr]">

        {/* ── Sidebar nav ── */}
        <nav
          aria-label="Secções de configurações"
          className="flex flex-row flex-wrap gap-1 rounded-ds border border-ds-line bg-ds-surface p-2 lg:flex-col"
        >
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActive(id)}
              aria-current={active === id ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-ds-sm px-3 py-2 text-ds-label transition-colors focus-visible:ring-2 focus-visible:ring-ds-ring',
                active === id
                  ? 'bg-ds-brand-soft font-semibold text-ds-brand-ink'
                  : 'text-ds-body hover:bg-ds-brand-soft hover:text-ds-brand-ink',
              )}
            >
              <Icon
                className={cn(
                  'h-[15px] w-[15px] shrink-0',
                  active === id ? 'text-ds-brand' : 'text-ds-subtle',
                )}
              />
              {label}
            </button>
          ))}
        </nav>

        {/* ── Panels ── */}
        <div>
          {active === 'equipa' && canManageTeam && currentUser && (
            <TeamPermissions currentUser={currentUser} />
          )}
          {active === 'empresa'   && <PanelEmpresa onSave={showToast} />}
          {active === 'politicas' && <PanelPoliticas onSave={showToast} />}
          {active === 'dados'     && <PanelDados />}
          {active === 'senha'     && <PanelSenha   onSave={showToast} />}
          {active === 'sobre'     && <AboutPanel />}
        </div>
      </div>
    </div>
  );
}
