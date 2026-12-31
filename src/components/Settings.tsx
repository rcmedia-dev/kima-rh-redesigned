import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { toast } from 'sonner';
import { Building2, Info, Lock, Upload, Check, CalendarDays, Database, Users, Volume2, Smartphone } from 'lucide-react';
import type { CompanySettings } from '../mockData';
import { useHr } from '../store/hr';
import { DsField, DsInput, DsSelect } from './ds/Form';
import { APP_STATE_VERSION } from '../lib/appState';
import { passwordProblem } from '../lib/auth';
import { MediaError, deleteImage, isOwnedMedia, mediaSrc, saveImage } from '../lib/media';
import { AboutPanel } from './AboutPanel';
import CompanionPanel from './CompanionPanel';
import { TeamPermissions } from './TeamPermissions';
import { loadTtsSettings, saveTtsSettings, type TtsEngine, type TtsSettings } from '../lib/voice/ttsSettings';
import {
  PIPER_VOICES,
  ensurePiperVoice,
  isPiperVoiceCached,
  removePiperVoiceCache,
  subscribePiperVoice,
} from '../lib/voice/piperEngine';
import { speakPt } from '../lib/voice/speak';
import './employees-redesign.css';
import './settings-redesign.css';

/* ── Types ── */
type Panel = 'empresa' | 'politicas' | 'dados' | 'senha' | 'voz' | 'telemovel' | 'sobre' | 'equipa';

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
  { id: 'voz',       label: 'Voz do assistente', icon: Volume2 },
  { id: 'telemovel', label: 'Telemóvel',        icon: Smartphone },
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

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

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
    <section className="card" aria-labelledby="set-empresa-title">
      <div className="sec-head">
        <span className="sec-ico tint-brand" aria-hidden="true">
          <Building2 className="ic" />
        </span>
        <div>
          <h2 className="sec-title" id="set-empresa-title">
            Dados da empresa
          </h2>
          <p className="sec-sub">Informações legais e de identificação.</p>
        </div>
      </div>

      <div className="card-body">
        {/* Logo */}
        <div className="logo-row">
          {logoSrc ? (
            <span className="logo-prev">
              <img src={logoSrc} alt="Logótipo da empresa" />
            </span>
          ) : (
            <span className="logo-prev" aria-hidden="true">
              {initial}
            </span>
          )}
          <div className="min-w-0">
            <div className="logo-txt">
              <strong>Logótipo</strong>
              <span>PNG, JPG ou SVG, máx. 5 MB.</span>
            </div>
            {errors.logo && <span className="logo-err">{errors.logo}</span>}
            <div className="logo-acts">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="sr-only"
                onChange={(event) => void handleLogo(event)}
              />
              <button
                type="button"
                className="btn-line sm"
                onClick={() => logoInputRef.current?.click()}
              >
                <Upload className="ic" />
                Carregar
              </button>
              <button
                type="button"
                className="btn-line sm danger"
                disabled={!form.logoUrl}
                onClick={() => setForm((prev) => ({ ...prev, logoUrl: '' }))}
              >
                Remover
              </button>
            </div>
          </div>
        </div>

        {/* Fields */}
        <div className="fgrid">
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

          <DsField label="Morada" htmlFor="compAddress" className="span-2">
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
      </div>

      <div className="form-foot">
        <span className="foot-note">
          Os campos com <span className="req">*</span> são obrigatórios.
        </span>
        <div className="acts">
          <button type="button" className="btn-line" onClick={handleCancel}>
            Cancelar
          </button>
          <button type="button" className="btn-solid" onClick={handleSave}>
            <Check className="ic" />
            Guardar alterações
          </button>
        </div>
      </div>
    </section>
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
    <section className="card" aria-labelledby="set-policy-title">
      <div className="sec-head">
        <span className="sec-ico tint-amber" aria-hidden="true">
          <CalendarDays className="ic" />
        </span>
        <div>
          <h2 className="sec-title" id="set-policy-title">
            Políticas de RH
          </h2>
          <p className="sec-sub">Regras usadas nos saldos e validações de ausências.</p>
        </div>
      </div>

      <div className="card-body">
        <div className="fgrid">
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
      </div>

      <div className="form-foot">
        <span className="foot-note">Aplica-se aos saldos de férias do ano atual.</span>
        <div className="acts">
          <button
            type="button"
            className="btn-line"
            onClick={() => setDays(String(settings.vacationDaysPerYear))}
          >
            Cancelar
          </button>
          <button type="button" className="btn-solid" onClick={handleSave}>
            <Check className="ic" />
            Guardar política
          </button>
        </div>
      </div>
    </section>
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
    <section className="card" aria-labelledby="set-data-title">
      <div className="sec-head">
        <span className="sec-ico tint-info" aria-hidden="true">
          <Database className="ic" />
        </span>
        <div>
          <h2 className="sec-title" id="set-data-title">
            Dados e backup
          </h2>
          <p className="sec-sub">Estado atual dos dados sincronizados com o Supabase.</p>
        </div>
      </div>

      <div className="card-body">
        <div className="metrics">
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
            <div key={item.label} className="metric">
              <span>{item.label}</span>
              <b>{item.value}</b>
            </div>
          ))}
        </div>
      </div>

      <div className="form-foot">
        <span className="foot-note">O backup inclui todos os módulos do tenant.</span>
        <div className="acts">
          <button type="button" className="btn-line" onClick={handleExport}>
            <Database className="ic" />
            Exportar backup JSON
          </button>
        </div>
      </div>
    </section>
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
    <section className="card" aria-labelledby="set-pw-title">
      <div className="sec-head">
        <span className="sec-ico tint-neutral" aria-hidden="true">
          <Lock className="ic" />
        </span>
        <div>
          <h2 className="sec-title" id="set-pw-title">
            Alterar palavra-passe
          </h2>
          <p className="sec-sub">Escolha uma palavra-passe segura para proteger a sua conta.</p>
        </div>
      </div>

      <div className="card-body">
        <div className="fgrid" style={{ maxWidth: 420 }}>
          <DsField
            label="Palavra-passe atual"
            htmlFor="pwCurrent"
            required
            error={errors.current}
            className="span-2"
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
            className="span-2"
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
            className="span-2"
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
      </div>

      <div className="form-foot">
        <span className="foot-note">
          Os campos com <span className="req">*</span> são obrigatórios.
        </span>
        <div className="acts">
          <button type="button" className="btn-line" onClick={handleCancel} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-solid"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            <Check className="ic" />
            {busy ? 'A alterar…' : 'Alterar palavra-passe'}
          </button>
        </div>
      </div>
    </section>
  );
}

/* ── Voz do assistente panel ── */
const TTS_ENGINE_OPTIONS: { value: TtsEngine; label: string }[] = [
  { value: 'piper', label: 'Piper (recomendado)' },
  { value: 'native', label: 'Voz do dispositivo' },
  { value: 'off', label: 'Desligado' },
];

const TTS_SPEED_OPTIONS = [
  { value: '0.8', label: '0,8× — mais lenta' },
  { value: '0.9', label: '0,9×' },
  { value: '1', label: '1,0× — normal' },
  { value: '1.1', label: '1,1×' },
  { value: '1.25', label: '1,25×' },
  { value: '1.5', label: '1,5× — mais rápida' },
];

function PanelVoz({ onSave }: { onSave: (msg: string, tone: 'success' | 'info' | 'error') => void }) {
  const [tts, setTts] = useState<TtsSettings>(() => loadTtsSettings());
  const [cached, setCached] = useState<boolean | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const voiceDef = PIPER_VOICES[tts.voiceId] ?? PIPER_VOICES.faber;

  useEffect(() => {
    let alive = true;
    void isPiperVoiceCached(tts.voiceId).then((value) => {
      if (alive) setCached(value);
    });
    // A voz também é descarregada automaticamente ao abrir a app; reflecte
    // esse progresso/resultado aqui sem precisar de clicar em nada.
    const unsubscribe = subscribePiperVoice((event) => {
      if (!alive || event.voiceId !== tts.voiceId) return;
      if (event.status === 'downloading') {
        setDownloading(true);
        setProgress({
          loaded: event.loaded ?? 0,
          total: event.total ?? voiceDef.sizeBytes,
        });
      } else if (event.status === 'ready') {
        setCached(true);
        setDownloading(false);
        setProgress(null);
      } else if (event.status === 'error') {
        setDownloading(false);
        setProgress(null);
      }
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [tts.voiceId, voiceDef.sizeBytes]);

  const update = (patch: Partial<TtsSettings>) => {
    setTts(saveTtsSettings(patch));
  };

  async function handleDownload() {
    setDownloading(true);
    setProgress({ loaded: 0, total: voiceDef.sizeBytes });
    try {
      await ensurePiperVoice(tts.voiceId, {
        onProgress: (loaded, total) => setProgress({ loaded, total }),
      });
      setCached(true);
      onSave('Voz Piper descarregada. O assistente já fala com esta voz.', 'success');
    } catch {
      onSave('Não foi possível descarregar a voz. A voz do dispositivo continua disponível.', 'error');
    } finally {
      // Se outro pedido concorrente (pré-carregamento) continuar, os eventos
      // mantêm o estado; só fecha quando não há descarga activa.
      setProgress(null);
    }
  }

  async function handleRemove() {
    await removePiperVoiceCache(tts.voiceId);
    setCached(false);
    onSave('Voz descarregada removida deste aparelho.', 'info');
  }

  const progressPct =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : 0;

  return (
    <section className="card" aria-labelledby="set-voz-title">
      <div className="sec-head">
        <span className="sec-ico tint-brand" aria-hidden="true">
          <Volume2 className="ic" />
        </span>
        <div>
          <h2 className="sec-title" id="set-voz-title">
            Voz do assistente
          </h2>
          <p className="sec-sub">Como o Assistente Kima lê as respostas em voz alta.</p>
        </div>
      </div>

      <div className="card-body">
        <div className="fgrid" style={{ maxWidth: 640 }}>
          <DsField label="Motor de voz" htmlFor="ttsEngine" className="span-2">
            <DsSelect
              id="ttsEngine"
              value={tts.engine}
              options={TTS_ENGINE_OPTIONS}
              onChange={(e) => update({ engine: e.target.value as TtsEngine })}
            />
          </DsField>

          <DsField
            label="Voz"
            htmlFor="ttsVoice"
            className="span-2"
            hint={
              cached
                ? 'Voz já descarregada neste aparelho.'
                : tts.engine === 'piper'
                  ? 'É descarregada automaticamente (~18 MB) ao abrir a app; o botão só repete o pedido.'
                  : 'Só é usada com o motor Piper.'
            }
          >
            <DsSelect
              id="ttsVoice"
              value={tts.voiceId}
              options={Object.values(PIPER_VOICES).map((voice) => ({ value: voice.id, label: voice.label }))}
              disabled={tts.engine !== 'piper'}
              onChange={(e) => update({ voiceId: e.target.value })}
            />
          </DsField>

          <DsField label="Velocidade" htmlFor="ttsSpeed" className="span-2">
            <DsSelect
              id="ttsSpeed"
              value={String(tts.speed)}
              options={TTS_SPEED_OPTIONS}
              onChange={(e) => update({ speed: Number(e.target.value) })}
            />
          </DsField>
        </div>

        <div className="logo-acts" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="btn-line sm"
            onClick={() => void handleDownload()}
            disabled={downloading || cached === true}
          >
            {downloading
              ? `A descarregar… ${progressPct}%`
              : cached
                ? 'Voz descarregada'
                : 'Descarregar voz (~18 MB)'}
          </button>
          <button
            type="button"
            className="btn-line sm danger"
            disabled={!cached || downloading}
            onClick={() => void handleRemove()}
          >
            Remover voz descarregada
          </button>
          <button
            type="button"
            className="btn-line sm"
            onClick={() => speakPt('Olá. Esta é a voz do Assistente Kima.')}
          >
            Ouvir teste
          </button>
        </div>
        {downloading && (
          <p className="foot-note" role="status" style={{ marginTop: 8 }}>
            A descarregar a voz Piper… {progressPct}% — pode usar o assistente; a fala usa a voz do dispositivo até terminar.
          </p>
        )}
      </div>
    </section>
  );
}

/* ── Main component ── */
interface SettingsProps {
  /** A equipa só é gerida pela conta principal. */
  canManageTeam?: boolean;
  currentUser?: { userId?: string; name: string; email: string };
}

export default function Settings({ canManageTeam = false, currentUser }: SettingsProps) {
  const { settings, employees } = useHr();
  const [active, setActive] = useState<Panel>(canManageTeam ? 'equipa' : 'empresa');
  const navItems = NAV_ITEMS.filter((item) => item.id !== 'equipa' || canManageTeam);
  const todayLabel = getTodayLabel();

  function showToast(message: string, tone: 'success' | 'info' | 'error') {
    if (tone === 'success') toast.success(message);
    else if (tone === 'error') toast.error(message);
    else toast.info(message);
  }

  const activeLabel = navItems.find((item) => item.id === active)?.label ?? 'Configurações';

  return (
    <div className="emp-page set-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="set-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="set-hero-title">Configurações</h1>
              <p className="lead">
                {canManageTeam
                  ? 'Equipa, dados da empresa e segurança da conta.'
                  : 'Dados da empresa e segurança da conta.'}
              </p>
            </div>

            <div className="queue" aria-label="Resumo da conta">
              <div className="queue-head">
                <span className="queue-title">Resumo da conta</span>
                <span className="live">
                  <i />
                  Em direto
                </span>
              </div>
              <div className="queue-total">
                <b>{navItems.length}</b>
                <span>{navItems.length === 1 ? 'secção disponível' : 'secções disponíveis'}</span>
              </div>
              <div className="queue-foot">
                <span>
                  <i style={{ background: '#a78bfa' }} />
                  {settings.name || 'Empresa'}
                </span>
                <span>
                  <i style={{ background: '#fbbf24' }} />
                  {employees.length} colaborador(es)
                </span>
                <span>
                  <i style={{ background: '#6ee7b7' }} />
                  Moeda {settings.currency}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Navegação + painel */}
        <div className="set-grid sections-rise">
          <aside className="card set-nav" aria-label="Secções de configurações">
            {navItems.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActive(id)}
                aria-current={active === id ? 'page' : undefined}
                className={`set-nav-btn${active === id ? ' on' : ''}`}
              >
                <Icon className="ic" aria-hidden="true" />
                {label}
              </button>
            ))}
          </aside>

          <div className="set-panel" aria-label={activeLabel}>
            {active === 'equipa' && canManageTeam && currentUser && (
              <TeamPermissions currentUser={currentUser} />
            )}
            {active === 'empresa'   && <PanelEmpresa onSave={showToast} />}
            {active === 'politicas' && <PanelPoliticas onSave={showToast} />}
            {active === 'dados'     && <PanelDados />}
            {active === 'senha'     && <PanelSenha   onSave={showToast} />}
            {active === 'voz'       && <PanelVoz     onSave={showToast} />}
            {active === 'telemovel' && <CompanionPanel />}
            {active === 'sobre'     && <AboutPanel />}
          </div>
        </div>
      </div>
    </div>
  );
}
