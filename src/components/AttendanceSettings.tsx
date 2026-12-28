import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import {
  Check,
  Fingerprint,
  Info,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import type { AttendanceMethod } from '../mockData';
import {
  ATTENDANCE_QR_VALIDITY_OPTIONS,
  attendanceQrText,
  createAttendanceQrPayload,
} from '../lib/attendancePoint';
import { getRemoteTenant } from '../lib/supabase/tenantContext';
import { useHr } from '../store/hr';
import { cn } from '../lib/utils';
import {
  DsButton,
  DsCard,
  DsCardBody,
  DsCardFooter,
  DsCardHeader,
  DsCardTitle,
  DsField,
  DsPageHeader,
  DsSelect,
  DsSwitch,
} from './ds';

const METHOD_CARDS: {
  value: AttendanceMethod;
  title: string;
  description: string;
  icon: React.ElementType;
}[] = [
  {
    value: 'QR Code',
    title: 'Código QR',
    description:
      'O Kima RH apresenta um código rotativo. O colaborador lê-o no app e o ponto fica registado.',
    icon: QrCode,
  },
  {
    value: 'Biométrico',
    title: 'Biométrico',
    description:
      'O registo é feito no leitor biométrico da empresa. O RH mantém a correção manual na frequência.',
    icon: Fingerprint,
  },
];

export default function AttendanceSettings({ onBack }: { onBack: () => void }) {
  const { settings, saveAttendanceSettings } = useHr();

  const [enabled, setEnabled] = useState(settings.attendancePointEnabled !== false);
  const [method, setMethod] = useState<AttendanceMethod>(settings.attendanceMethod);
  const [validity, setValidity] = useState(String(settings.attendanceQrValiditySeconds));
  const [autoDeductions, setAutoDeductions] = useState(settings.attendanceAutoDeductions);

  // Mantém o formulário alinhado quando a configuração é guardada.
  useEffect(() => {
    setEnabled(settings.attendancePointEnabled !== false);
    setMethod(settings.attendanceMethod);
    setValidity(String(settings.attendanceQrValiditySeconds));
    setAutoDeductions(settings.attendanceAutoDeductions);
  }, [
    settings.attendancePointEnabled,
    settings.attendanceMethod,
    settings.attendanceQrValiditySeconds,
    settings.attendanceAutoDeductions,
  ]);

  const savedValidity = settings.attendanceQrValiditySeconds;
  const isQrActive = settings.attendanceMethod === 'QR Code' && settings.attendancePointEnabled !== false;
  const dirty =
    enabled !== (settings.attendancePointEnabled !== false) ||
    method !== settings.attendanceMethod ||
    Number(validity) !== savedValidity ||
    autoDeductions !== settings.attendanceAutoDeductions;

  const [issuedAt, setIssuedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [qrImage, setQrImage] = useState('');
  const [qrError, setQrError] = useState('');

  const regenerate = useCallback(() => setIssuedAt(Date.now()), []);

  // Ao ativar o modo QR, começa com um código novo (nunca expirado).
  useEffect(() => {
    if (isQrActive) {
      const current = Date.now();
      setIssuedAt(current);
      setNow(current);
    }
  }, [isQrActive]);

  // Relógio do código: fecha e renova o QR quando a validade termina.
  useEffect(() => {
    if (!isQrActive) return;

    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= issuedAt + savedValidity * 1000) {
        setIssuedAt(current);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isQrActive, issuedAt, savedValidity]);

  const payload = useMemo(
    () =>
      createAttendanceQrPayload({
        tenantId: getRemoteTenant(),
        validitySeconds: savedValidity,
        now: issuedAt,
      }),
    [issuedAt, savedValidity]
  );

  useEffect(() => {
    if (!isQrActive) {
      setQrImage('');
      return;
    }

    let cancelled = false;
    setQrError('');

    QRCode.toDataURL(attendanceQrText(payload), {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrImage(url);
      })
      .catch(() => {
        if (!cancelled) setQrError('Não foi possível gerar o código QR.');
      });

    return () => {
      cancelled = true;
    };
  }, [isQrActive, payload]);

  const expiresAt = issuedAt + savedValidity * 1000;
  const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const progress = Math.max(0, Math.min(100, (remaining / savedValidity) * 100));

  const handleSave = () => {
    const parsedValidity = Number(validity);
    if (!ATTENDANCE_QR_VALIDITY_OPTIONS.includes(parsedValidity)) {
      toast('Escolha uma validade de código válida.');
      return;
    }

    const result = saveAttendanceSettings({
      enabled,
      method,
      qrValiditySeconds: parsedValidity,
      autoDeductions,
    });

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar a configuração.');
      return;
    }

    toast.success(
      !enabled
        ? 'Registo de ponto desativado. A aba Ponto desaparece para todos.'
        : method === 'QR Code'
          ? 'Registo por código QR ativado. O código já está disponível.'
          : 'Registo biométrico ativado.'
    );
  };

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Configurações da frequência"
        description="Escolha como o ponto é registado e como as faltas e atrasos passam para a folha."
        onBack={onBack}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Método de registo de ponto</DsCardTitle>
                <p className="mt-0.5 text-ds-xs text-ds-muted">
                  O método escolhido é aplicado ao app do colaborador.
                </p>
              </div>
            </DsCardHeader>

            <DsCardBody className="space-y-4 pt-4">
              <div className="flex items-start justify-between gap-4 rounded-ds-sm border border-ds-line bg-ds-surface-muted px-4 py-3">
                <div className="min-w-0">
                  <p className="text-ds-label font-semibold text-ds-ink">Ativar registo de ponto</p>
                  <p className="mt-0.5 text-ds-xs leading-relaxed text-ds-muted">
                    Quando desativado, a aba Ponto desaparece para colaboradores e para o RH.
                  </p>
                </div>
                <DsSwitch
                  checked={enabled}
                  onChange={setEnabled}
                  label=""
                  ariaLabel="Ativar registo de ponto"
                />
              </div>

              {!enabled && (
                <p className="flex items-start gap-2 rounded-ds-sm border border-ds-warning-soft bg-ds-warning-soft px-3 py-2 text-ds-xs text-ds-body">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ds-warning-ink" />
                  O registo de ponto fica indisponível até voltar a ativar e guardar.
                </p>
              )}

              <div role="radiogroup" aria-label="Método de registo de ponto" className="grid gap-3 sm:grid-cols-2">
                {METHOD_CARDS.map(({ value, title, description, icon: Icon }) => {
                  const selected = method === value;
                  return (
                    <label
                      key={value}
                      className={cn(
                        'relative flex cursor-pointer flex-col gap-2 rounded-ds border p-4 transition-colors focus-within:ring-2 focus-within:ring-ds-ring',
                        selected
                          ? 'border-ds-brand-tint bg-ds-brand-soft'
                          : 'border-ds-line bg-ds-surface hover:border-ds-line-strong'
                      )}
                    >
                      <input
                        type="radio"
                        name="attendance-method"
                        value={value}
                        checked={selected}
                        onChange={() => setMethod(value)}
                        className="sr-only"
                      />
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'grid h-9 w-9 place-items-center rounded-ds-sm',
                            selected
                              ? 'bg-ds-brand text-white'
                              : 'bg-ds-surface-muted text-ds-muted'
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        {selected && (
                          <span className="flex items-center gap-1 text-ds-xs font-semibold text-ds-brand-ink">
                            <Check className="h-3.5 w-3.5" /> Ativo
                          </span>
                        )}
                      </span>
                      <span className="text-ds-label font-bold text-ds-ink">{title}</span>
                      <span className="text-ds-xs leading-relaxed text-ds-muted">{description}</span>
                    </label>
                  );
                })}
              </div>

              {method === 'QR Code' && (
                <DsField
                  label="Validade de cada código"
                  htmlFor="attendance-qr-validity"
                  hint="O código é renovado automaticamente no fim deste tempo."
                >
                  <DsSelect
                    id="attendance-qr-validity"
                    value={validity}
                    onChange={(event) => setValidity(event.target.value)}
                    options={ATTENDANCE_QR_VALIDITY_OPTIONS.map((seconds) => ({
                      value: String(seconds),
                      label: seconds < 60 ? `${seconds} segundos` : `${seconds / 60} minuto(s)`,
                    }))}
                    className="max-w-[220px]"
                  />
                </DsField>
              )}

              {dirty && (
                <p className="flex items-start gap-2 rounded-ds-sm border border-ds-warning-soft bg-ds-warning-soft px-3 py-2 text-ds-xs text-ds-body">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ds-warning-ink" />
                  Há alterações por guardar. O app só recebe a nova configuração depois de guardar.
                </p>
              )}
            </DsCardBody>

            <DsCardFooter className="flex flex-wrap items-center justify-end gap-2.5 bg-ds-surface-muted">
              <DsButton
                variant="secondary"
                size="md"
                onClick={() => {
                  setEnabled(settings.attendancePointEnabled !== false);
                  setMethod(settings.attendanceMethod);
                  setValidity(String(settings.attendanceQrValiditySeconds));
                  setAutoDeductions(settings.attendanceAutoDeductions);
                }}
                disabled={!dirty}
              >
                Descartar
              </DsButton>
              <DsButton variant="primary" size="md" onClick={handleSave} disabled={!dirty}>
                <Check className="h-4 w-4" />
                Guardar configuração
              </DsButton>
            </DsCardFooter>
          </DsCard>

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Impacto na folha de pagamento</DsCardTitle>
                <p className="mt-0.5 text-ds-xs text-ds-muted">
                  Os registos de ponto alimentam os descontos da folha sem duplicar regras.
                </p>
              </div>
            </DsCardHeader>

            <DsCardBody className="space-y-4 pt-4">
              <div className="flex items-start justify-between gap-4 rounded-ds-sm border border-ds-line bg-ds-surface-muted px-4 py-3">
                <div className="min-w-0">
                  <p className="text-ds-label font-semibold text-ds-ink">
                    Descontar faltas e atrasos automaticamente
                  </p>
                  <p className="mt-0.5 text-ds-xs leading-relaxed text-ds-muted">
                    Atrasos acima da tolerância da escala e faltas sem justificação são calculados
                    pela hora efetiva. As regras de IRT/INSS não são alteradas.
                  </p>
                </div>
                <DsSwitch
                  checked={autoDeductions}
                  onChange={setAutoDeductions}
                  label=""
                  ariaLabel="Descontar faltas e atrasos automaticamente"
                />
              </div>

              <ul className="space-y-2 text-ds-xs text-ds-muted">
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ds-success-ink" />
                  Salário/hora legal: <span className="font-semibold text-ds-body">Sm × 12 ÷ (52 × horas semanais)</span>.
                </li>
                <li className="flex items-start gap-2">
                  <Timer className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ds-success-ink" />
                  A tolerância e o horário vêm da escala aplicada ao colaborador; o atraso
                  desconta apenas os minutos efetivamente não trabalhados.
                </li>
                <li className="flex items-start gap-2">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ds-info-ink" />
                  Os lançamentos já gerados não são recalculados. As alterações aplicam-se à
                  próxima geração da folha.
                </li>
              </ul>
            </DsCardBody>
          </DsCard>
        </div>

        <DsCard className="h-fit lg:sticky lg:top-5">
          <DsCardHeader className="border-b border-ds-line-soft">
            <div>
              <DsCardTitle className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-ds-brand" />
                Código de ponto
              </DsCardTitle>
              <p className="mt-0.5 text-ds-xs text-ds-muted">
                Mostre este código para o colaborador ler no app.
              </p>
            </div>
          </DsCardHeader>

          <DsCardBody className="pt-5">
            {settings.attendancePointEnabled === false ? (
              <div className="flex flex-col items-center gap-3 rounded-ds border border-dashed border-ds-line-strong px-5 py-10 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-ds bg-ds-surface-muted text-ds-muted">
                  <Timer className="h-6 w-6" />
                </span>
                <p className="text-ds-label font-semibold text-ds-ink">Registo de ponto desativado</p>
                <p className="max-w-[260px] text-ds-xs leading-relaxed text-ds-muted">
                  Ative o registo de ponto e guarde para mostrar novamente a aba Ponto.
                </p>
              </div>
            ) : !isQrActive ? (
              <div className="flex flex-col items-center gap-3 rounded-ds border border-dashed border-ds-line-strong px-5 py-10 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-ds bg-ds-surface-muted text-ds-muted">
                  <Fingerprint className="h-6 w-6" />
                </span>
                <p className="text-ds-label font-semibold text-ds-ink">Modo biométrico ativo</p>
                <p className="max-w-[260px] text-ds-xs leading-relaxed text-ds-muted">
                  O QR só é apresentado quando a empresa usa o registo por código QR. Guarde a
                  configuração para alternar.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 text-center">
                <div className="rounded-ds border border-ds-line bg-white p-2.5">
                  {qrImage ? (
                    <img
                      src={qrImage}
                      alt="Código QR para registo de ponto"
                      className="h-[220px] w-[220px]"
                    />
                  ) : (
                    <div className="grid h-[220px] w-[220px] place-items-center text-ds-xs text-ds-muted">
                      {qrError || 'A gerar código…'}
                    </div>
                  )}
                </div>

                <div className="w-full">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-ds-surface-muted">
                    <div
                      className="h-full rounded-full bg-ds-brand transition-[width] duration-1000 ease-linear"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-ds-xs text-ds-muted tabular-nums">
                    {remaining > 0
                      ? `Renova em ${remaining} segundo(s)`
                      : 'A renovar o código…'}
                  </p>
                </div>

                <DsButton variant="secondary" size="md" onClick={regenerate} className="w-full">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Gerar novo código
                </DsButton>
              </div>
            )}

            <div className="mt-4 border-t border-ds-line-soft pt-4">
              <p className="text-ds-micro font-bold uppercase text-ds-muted">No app do colaborador</p>
              {isQrActive ? (
                <ol className="mt-2 space-y-1.5 text-ds-xs text-ds-muted">
                  <li>1. Abrir a aba Ponto.</li>
                  <li>2. Tocar em Ler código QR.</li>
                  <li>3. Apontar a câmara ao código apresentado aqui.</li>
                </ol>
              ) : (
                <ol className="mt-2 space-y-1.5 text-ds-xs text-ds-muted">
                  <li>1. O app abre no Início com um lembrete de pontualidade.</li>
                  <li>2. A aba Ponto não é mostrada, porque o registo é feito no leitor biométrico.</li>
                  <li>3. O RH importa os registos do leitor para a frequência.</li>
                </ol>
              )}
            </div>
          </DsCardBody>
        </DsCard>
      </div>
    </div>
  );
}
