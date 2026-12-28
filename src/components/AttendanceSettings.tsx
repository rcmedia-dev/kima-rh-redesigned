import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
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
import './employees-redesign.css';
import './attendance-redesign.css';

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

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

export default function AttendanceSettings({ onBack }: { onBack: () => void }) {
  const { settings, saveAttendanceSettings } = useHr();

  const [enabled, setEnabled] = useState(settings.attendancePointEnabled !== false);
  const [method, setMethod] = useState<AttendanceMethod>(settings.attendanceMethod);
  const [validity, setValidity] = useState(String(settings.attendanceQrValiditySeconds));
  const [autoDeductions, setAutoDeductions] = useState(settings.attendanceAutoDeductions);

  const todayLabel = getTodayLabel();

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

  const discard = () => {
    setEnabled(settings.attendancePointEnabled !== false);
    setMethod(settings.attendanceMethod);
    setValidity(String(settings.attendanceQrValiditySeconds));
    setAutoDeductions(settings.attendanceAutoDeductions);
  };

  const checklist = [
    { label: 'Registo de ponto ativado', ok: enabled },
    { label: 'Método definido', ok: Boolean(method) },
    { label: 'Impacto na folha revisto', ok: true },
    { label: 'Sem alterações por guardar', ok: !dirty },
  ];

  return (
    <div className="emp-page att-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="atts-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="atts-title">Configurações da frequência</h1>
              <p className="lead">
                Escolha como o ponto é registado e como as faltas e atrasos passam para a folha.
              </p>
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleSave}
                  disabled={!dirty}
                  style={dirty ? undefined : { opacity: 0.55, cursor: 'default' }}
                >
                  <Check className="ic" />
                  Guardar configuração
                </button>
                <button type="button" className="btn-ghost" onClick={onBack}>
                  <ArrowLeft className="ic" />
                  Voltar
                </button>
              </div>
            </div>

            <div className="queue" aria-label="Estado do registo de ponto">
              <div className="queue-head">
                <span className="queue-title">Estado do registo de ponto</span>
                <span className={`live${enabled ? '' : ' amber'}`}>
                  <i />
                  {enabled ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              <div className="queue-total">
                <b className="sm">{enabled ? method : 'Inativo'}</b>
                <span>{enabled ? 'método aplicado ao app' : 'registo indisponível'}</span>
              </div>
              <div className="queue-foot">
                <span>
                  <i style={{ background: '#6ee7b7' }} />
                  {settings.attendanceAutoDeductions ? 'Descontos automáticos ligados' : 'Descontos manuais'}
                </span>
                {method === 'QR Code' && enabled && (
                  <span>
                    <i style={{ background: '#7dd3fc' }} />
                    Código válido {savedValidity < 60 ? `${savedValidity}s` : `${savedValidity / 60} min`}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        <div className="row-2 start sections-rise">
          {/* Formulário */}
          <div className="form-col">
            {/* Método */}
            <section className="card" aria-labelledby="atts-method-title">
              <div className="sec-head">
                <span className="sec-ico tint-brand" aria-hidden="true">
                  <QrCode className="ic" />
                </span>
                <div>
                  <h2 className="sec-title" id="atts-method-title">
                    Método de registo de ponto
                  </h2>
                  <p className="sec-sub">O método escolhido é aplicado ao app do colaborador.</p>
                </div>
              </div>
              <div className="card-body">
                <label className="switch-row-static" style={{ marginBottom: 14 }}>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(event) => setEnabled(event.target.checked)}
                    aria-label="Ativar registo de ponto"
                  />
                  <span className={`switch ${enabled ? 'on' : ''}`} aria-hidden="true">
                    <i />
                  </span>
                  <span className="switch-txt">
                    <strong>{enabled ? 'Registo de ponto ativo' : 'Registo de ponto desativado'}</strong>
                    <p>
                      Quando desativado, a aba Ponto desaparece para colaboradores e para o RH.
                    </p>
                  </span>
                </label>

                {!enabled && (
                  <p className="notice" style={{ marginBottom: 14 }}>
                    <Info className="ic" aria-hidden="true" />
                    O registo de ponto fica indisponível até voltar a ativar e guardar.
                  </p>
                )}

                <div className="method-grid" role="radiogroup" aria-label="Método de registo de ponto">
                  {METHOD_CARDS.map(({ value, title, description, icon: Icon }) => {
                    const selected = method === value;
                    return (
                      <label key={value} className={`method${selected ? ' on' : ''}`}>
                        <input
                          type="radio"
                          name="attendance-method"
                          value={value}
                          checked={selected}
                          onChange={() => setMethod(value)}
                        />
                        <span className="method-top">
                          <span className="method-ico">
                            <Icon className="ic" />
                          </span>
                          {selected && (
                            <span className="ok-tag">
                              <Check className="ic" /> Ativo
                            </span>
                          )}
                        </span>
                        <strong>{title}</strong>
                        <p>{description}</p>
                      </label>
                    );
                  })}
                </div>

                {method === 'QR Code' && (
                  <div style={{ marginTop: 16, maxWidth: 260 }}>
                    <label
                      htmlFor="attendance-qr-validity"
                      style={{
                        display: 'block',
                        marginBottom: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--ink)',
                      }}
                    >
                      Validade de cada código
                    </label>
                    <select
                      id="attendance-qr-validity"
                      className="select"
                      style={{ width: '100%' }}
                      value={validity}
                      onChange={(event) => setValidity(event.target.value)}
                    >
                      {ATTENDANCE_QR_VALIDITY_OPTIONS.map((seconds) => (
                        <option key={seconds} value={String(seconds)}>
                          {seconds < 60 ? `${seconds} segundos` : `${seconds / 60} minuto(s)`}
                        </option>
                      ))}
                    </select>
                    <p className="hint" style={{ marginTop: 6, fontSize: 11.5, color: 'var(--muted)' }}>
                      O código é renovado automaticamente no fim deste tempo.
                    </p>
                  </div>
                )}

                {dirty && (
                  <p className="notice" style={{ marginTop: 14 }}>
                    <Info className="ic" aria-hidden="true" />
                    Há alterações por guardar. O app só recebe a nova configuração depois de guardar.
                  </p>
                )}
              </div>
            </section>

            {/* Impacto na folha */}
            <section className="card" aria-labelledby="atts-pay-title">
              <div className="sec-head">
                <span className="sec-ico tint-mint" aria-hidden="true">
                  <Banknote className="ic" />
                </span>
                <div>
                  <h2 className="sec-title" id="atts-pay-title">
                    Impacto na folha de pagamento
                  </h2>
                  <p className="sec-sub">
                    Os registos de ponto alimentam os descontos da folha sem duplicar regras.
                  </p>
                </div>
              </div>
              <div className="card-body">
                <label className="switch-row-static" style={{ marginBottom: 14 }}>
                  <input
                    type="checkbox"
                    checked={autoDeductions}
                    onChange={(event) => setAutoDeductions(event.target.checked)}
                    aria-label="Descontar faltas e atrasos automaticamente"
                  />
                  <span className={`switch ${autoDeductions ? 'on' : ''}`} aria-hidden="true">
                    <i />
                  </span>
                  <span className="switch-txt">
                    <strong>
                      {autoDeductions
                        ? 'Descontar faltas e atrasos automaticamente'
                        : 'Descontos calculados manualmente'}
                    </strong>
                    <p>
                      Atrasos acima da tolerância da escala e faltas sem justificação são calculados
                      pela hora efetiva. As regras de IRT/INSS não são alteradas.
                    </p>
                  </span>
                </label>

                <ul className="rules">
                  <li>
                    <ShieldCheck className="ic" aria-hidden="true" />
                    <span>
                      Salário/hora legal: <b>Sm × 12 ÷ (52 × horas semanais)</b>.
                    </span>
                  </li>
                  <li>
                    <Timer className="ic" aria-hidden="true" />
                    <span>
                      A tolerância e o horário vêm da escala aplicada ao colaborador; o atraso
                      desconta apenas os minutos efetivamente não trabalhados.
                    </span>
                  </li>
                  <li>
                    <Info className="ic" aria-hidden="true" style={{ color: 'var(--brand)' }} />
                    <span>
                      Os lançamentos já gerados não são recalculados. As alterações aplicam-se à
                      próxima geração da folha.
                    </span>
                  </li>
                </ul>
              </div>
            </section>
          </div>

          {/* Coluna lateral */}
          <aside className="side-col">
            <section className="card" aria-labelledby="atts-qr-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="atts-qr-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <QrCode className="ic" style={{ width: 17, height: 17, color: 'var(--brand)' }} />
                    Código de ponto
                  </h2>
                  <p className="card-sub">Mostre este código para o colaborador ler no app.</p>
                </div>
              </div>
              <div className="card-body">
                {settings.attendancePointEnabled === false ? (
                  <div className="qr-idle">
                    <span className="ico" aria-hidden="true">
                      <Timer className="ic" />
                    </span>
                    <strong>Registo de ponto desativado</strong>
                    <p>Ative o registo de ponto e guarde para mostrar novamente a aba Ponto.</p>
                  </div>
                ) : !isQrActive ? (
                  <div className="qr-idle">
                    <span className="ico" aria-hidden="true">
                      <Fingerprint className="ic" />
                    </span>
                    <strong>Modo biométrico ativo</strong>
                    <p>
                      O QR só é apresentado quando a empresa usa o registo por código QR. Guarde a
                      configuração para alternar.
                    </p>
                  </div>
                ) : (
                  <div className="qr-box">
                    <div className="qr-frame">
                      {qrImage ? (
                        <img src={qrImage} alt="Código QR para registo de ponto" />
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {qrError || 'A gerar código…'}
                        </span>
                      )}
                    </div>
                    <div style={{ width: '100%' }}>
                      <div className="qr-bar" aria-hidden="true">
                        <i style={{ width: `${progress}%` }} />
                      </div>
                      <p className="qr-left" style={{ marginTop: 6 }}>
                        {remaining > 0
                          ? `Renova em ${remaining} segundo(s)`
                          : 'A renovar o código…'}
                      </p>
                    </div>
                    <button type="button" className="btn-line full" onClick={regenerate}>
                      <RefreshCw className="ic" />
                      Gerar novo código
                    </button>
                  </div>
                )}

                <div className="steps">
                  <span className="steps-lbl">No app do colaborador</span>
                  {isQrActive ? (
                    <>
                      <li>1. Abrir a aba Ponto.</li>
                      <li>2. Tocar em Ler código QR.</li>
                      <li>3. Apontar a câmara ao código apresentado aqui.</li>
                    </>
                  ) : (
                    <>
                      <li>1. O app abre no Início com um lembrete de pontualidade.</li>
                      <li>2. A aba Ponto não é mostrada, porque o registo é feito no leitor biométrico.</li>
                      <li>3. O RH importa os registos do leitor para a frequência.</li>
                    </>
                  )}
                </div>

                <div className="checklist">
                  {checklist.map((item) => (
                    <div key={item.label} className={`chk${item.ok ? '' : ' todo'}`}>
                      <span className="ok">
                        {item.ok ? <Check className="ic" /> : <AlertCircle className="ic" />}
                      </span>
                      {item.label}
                    </div>
                  ))}
                </div>

                <div className="side-acts">
                  <button
                    type="button"
                    className="btn-solid"
                    onClick={handleSave}
                    disabled={!dirty}
                    style={dirty ? undefined : { opacity: 0.55, cursor: 'default' }}
                  >
                    <Check className="ic" />
                    Guardar configuração
                  </button>
                  <button type="button" className="btn-line full" onClick={discard} disabled={!dirty}>
                    Descartar alterações
                  </button>
                  <button type="button" className="btn-line full" onClick={onBack}>
                    Voltar à frequência
                  </button>
                </div>
                <p className="side-note">
                  O app só recebe a configuração depois de guardar.
                </p>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Ligado ao ponto e à folha</strong>
                <p>
                  O método de registo controla a aba Ponto no app. Os descontos automáticos usam a
                  tolerância da escala e as horas registadas na frequência.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
