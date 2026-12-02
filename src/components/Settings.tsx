import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Building2, Info, Lock, Upload, Check, CalendarDays, Database } from 'lucide-react';
import { cn } from '../lib/utils';
import type { CompanySettings } from '../mockData';
import { useHr } from '../store/hr';
import { DsCard, DsCardHeader, DsCardTitle, DsCardDescription } from './ds/Card';
import { DsPageHeader } from './ds/PageHeader';
import { DsField, DsInput, DsSelect } from './ds/Form';
import { DsButton } from './ds/Button';
import { readSnapshot } from '../lib/db/snapshot';

/* ── Types ── */
type Panel = 'empresa' | 'politicas' | 'dados' | 'senha';

interface NavItem {
  id: Panel;
  label: string;
  icon: React.ElementType;
}

/* ── Static data ── */
const NAV_ITEMS: NavItem[] = [
  { id: 'empresa',   label: 'Dados da empresa', icon: Building2 },
  { id: 'politicas', label: 'Políticas de RH',  icon: CalendarDays },
  { id: 'dados',     label: 'Dados e backup',   icon: Database },
  { id: 'senha',     label: 'Palavra-passe',    icon: Lock },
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
const MAX_LOGO_BYTES = 1024 * 1024;

/* ── Toast ── */
function Toast({
  message,
  tone,
  onDone,
}: {
  message: string;
  tone: 'success' | 'info';
  onDone: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ds-ink px-4 py-2.5 text-ds-sm font-medium text-white shadow-lg"
    >
      {tone === 'success' ? (
        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
      ) : (
        <Info className="h-3.5 w-3.5 shrink-0 text-sky-300" />
      )}
      {message}
      <button
        type="button"
        onClick={onDone}
        className="ml-1 text-ds-xs font-semibold text-white/70 hover:text-white"
      >
        Fechar
      </button>
    </div>
  );
}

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
  logoDataUrl: string;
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
  logoDataUrl: settings.logoDataUrl,
});

function PanelEmpresa({ onSave }: { onSave: (msg: string, tone: 'success' | 'info') => void }) {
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

  function handleLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrors((prev) => ({ ...prev, logo: 'Selecione um ficheiro de imagem (PNG, JPG ou SVG).' }));
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setErrors((prev) => ({ ...prev, logo: 'O logótipo não pode exceder 1 MB.' }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        setForm((prev) => ({ ...prev, logoDataUrl: result }));
        setErrors((prev) => ({ ...prev, logo: undefined }));
      }
    };
    reader.onerror = () => {
      setErrors((prev) => ({ ...prev, logo: 'Não foi possível ler o ficheiro.' }));
    };
    reader.readAsDataURL(file);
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
      logoDataUrl: form.logoDataUrl,
    });

    if (!result.ok) {
      onSave(result.error ?? 'Não foi possível guardar os dados da empresa.', 'info');
      return;
    }

    onSave('Dados da empresa guardados com sucesso.', 'success');
  }

  function handleCancel() {
    setForm(toEmpresaForm(settings));
    setErrors({});
  }

  const initial = form.name.trim().charAt(0).toUpperCase() || 'K';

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
          {form.logoDataUrl ? (
            <img
              src={form.logoDataUrl}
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
            <p className="mt-0.5 text-ds-xs text-ds-muted">PNG, JPG ou SVG, máx. 1 MB.</p>
            {errors.logo && <p className="mt-1 text-ds-xs text-ds-danger-ink">{errors.logo}</p>}
            <div className="mt-2 flex gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="hidden"
                onChange={handleLogo}
              />
              <DsButton variant="secondary" size="sm" onClick={() => logoInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                Carregar
              </DsButton>
              <DsButton
                variant="ghost"
                size="sm"
                disabled={!form.logoDataUrl}
                onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: '' }))}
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
  onSave: (msg: string, tone: 'success' | 'info') => void;
}) {
  const { settings, updateSettings } = useHr();
  const [days, setDays] = useState(String(settings.vacationDaysPerYear));

  function handleSave() {
    const value = Number(days);
    if (!Number.isFinite(value) || value < 0 || value > 60) {
      onSave('Indique um número de dias entre 0 e 60.', 'info');
      return;
    }

    const result = updateSettings({ ...settings, vacationDaysPerYear: Math.round(value) });
    onSave(
      result.ok ? 'Política de férias guardada.' : result.error ?? 'Não foi possível guardar.',
      result.ok ? 'success' : 'info'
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
  const { settings, employees, payroll, attendance, leaveRequests, shifts, events, activity } =
    useHr();

  function handleExport() {
    const snapshot = readSnapshot();
    if (!snapshot) return;

    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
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
          <DsCardDescription>Estado atual dos dados guardados neste dispositivo.</DsCardDescription>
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
            <dt className="text-ds-micro font-bold uppercase text-ds-muted">{item.label}</dt>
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

function PanelSenha({ onSave }: { onSave: (msg: string, tone: 'success' | 'info') => void }) {
  const [form, setForm] = useState<SenhaForm>(SENHA_EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof SenhaForm, string>>>({});

  const set = (key: keyof SenhaForm) => (value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  function handleSave() {
    const next: typeof errors = {};

    if (!form.current) {
      next.current = 'Indique a palavra-passe atual.';
    }

    const pwOk =
      form.next.length >= 8 &&
      /\d/.test(form.next) &&
      /[^a-zA-Z0-9]/.test(form.next);
    if (!form.next || !pwOk) {
      next.next = 'Mínimo 8 caracteres, incluindo número e símbolo.';
    }

    if (!form.confirm || form.confirm !== form.next) {
      next.confirm = 'As palavras-passe não coincidem.';
    }

    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }

    setForm(SENHA_EMPTY);
    setErrors({});
    onSave(
      'Alteração de palavra-passe indisponível: será ativada com a autenticação no servidor (Fase 1).',
      'info'
    );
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

      <div className="flex items-start gap-2 border-b border-ds-line-soft bg-ds-warning-soft px-5 py-3 text-ds-sm text-ds-body">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-ds-warning-ink" />
        <p>
          A alteração de palavra-passe depende da autenticação no servidor e ainda não está ativa
          nesta versão. Os campos abaixo validam o formato, mas não alteram a conta.
        </p>
      </div>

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
          />
        </DsField>

        <DsField
          label="Nova palavra-passe"
          htmlFor="pwNew"
          required
          hint="Mínimo 8 caracteres, incluindo número e símbolo."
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
          />
        </DsField>
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-ds-line-soft bg-ds-surface-muted px-5 py-3.5">
        <span className="mr-auto text-ds-xs text-ds-subtle">
          Os campos com <span className="text-ds-brand">*</span> são obrigatórios.
        </span>
        <DsButton variant="secondary" size="md" onClick={handleCancel}>
          Cancelar
        </DsButton>
        <DsButton variant="primary" size="md" onClick={handleSave}>
          <Check className="h-3.5 w-3.5" />
          Alterar palavra-passe
        </DsButton>
      </div>
    </DsCard>
  );
}

/* ── Main component ── */
export default function Settings() {
  const [active, setActive] = useState<Panel>('empresa');
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'info' } | null>(null);

  function showToast(message: string, tone: 'success' | 'info') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3200);
  }

  return (
    <div className="flex flex-col gap-5">
      <DsPageHeader
        title="Configurações"
        description="Dados da empresa e segurança da conta."
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[200px_1fr]">

        {/* ── Sidebar nav ── */}
        <nav
          aria-label="Secções de configurações"
          className="flex flex-row flex-wrap gap-1 rounded-ds border border-ds-line bg-ds-surface p-2 lg:flex-col"
        >
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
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
          {active === 'empresa'   && <PanelEmpresa onSave={showToast} />}
          {active === 'politicas' && <PanelPoliticas onSave={showToast} />}
          {active === 'dados'     && <PanelDados />}
          {active === 'senha'     && <PanelSenha   onSave={showToast} />}
        </div>
      </div>

      {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}
