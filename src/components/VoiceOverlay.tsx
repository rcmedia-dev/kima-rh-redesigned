import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, MessageSquareText, Mic, MicOff, Trash2, X } from 'lucide-react';
import {
  type AssistantBadgeTone,
  type AssistantResult,
} from '../lib/assistant/engine';
import { classifyAssistantQuery } from '../lib/assistant/rerank';
import { parseConfirmation, suggestClosestCommand } from '../lib/voice/clarify';
import { useAssistant } from './AssistantContext';
import { useHr } from '../store/hr';
import { isSpeechSupported, VoiceRecognizer } from '../lib/voice/speech';
import { speakPt, stopSpeaking } from '../lib/voice/speak';
import { normalizeVoiceText, toSpeechText } from '../lib/voice/normalizer';
import { VOICE_CONFIG } from '../lib/voice/session';
import './voice-overlay.css';

type OverlayState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'confirming'
  | 'done'
  | 'unsupported';

interface PendingSuggestion {
  phrase: string;
  label: string;
  heard: string;
}

export interface GlobalHintItem {
  text: string;
  module: string;
}

interface VoiceOverlayProps {
  contextLabel: string;
  /** Nome curto do ecrã actual (ex.: "Frequência", "Folha de Pagamento"). */
  screenLabel?: string;
  /** Resumo contextual em tempo real do ecrã actual. */
  screenSummary?: string;
  /** Abre a conversa textual completa (aba Assistente Kima). */
  onOpenChat?: () => void;
  /** Navega para o módulo de origem de um resultado. */
  onOpenModule?: (tab: string) => void;
  /** Perguntas contextualizadas do ecrã actual. */
  hints?: string[];
  /** Perguntas de outros módulos permitidos (escopo "Toda a aplicação"). */
  globalHints?: GlobalHintItem[];
  /** Verdadeiro quando a overlay foi aberta pela wake word global. */
  initialAutoListen?: boolean;
  /** Comando dito logo após a wake word global (antes da overlay abrir). */
  initialWakeCommand?: string | null;
  /** Confiança do comando dito com a wake word global. */
  initialWakeConfidence?: number;
  /** Limpa a intenção de wake word depois de consumida pela overlay. */
  onWakeIntentConsumed?: () => void;
  /** Permite reactivar a wake word global caso o utilizador autorize o microfone. */
  onMicPermissionGranted?: () => void;
}

const SOURCE_MODULE_TO_TAB: Record<string, string> = {
  'Visão Geral': 'dashboard',
  'Aprovações': 'approvals',
  'Funcionários': 'employees',
  'Cargos': 'roles',
  'Departamentos': 'departments',
  'Frequência': 'attendance',
  'Escalas': 'shift',
  'Licenças e Férias': 'leave',
  'Eventos e Agenda': 'events-schedule',
  'Folha de Pagamento': 'payroll',
  'Atividade da equipa': 'team-activity',
  'Configurações': 'settings',
};

const stripMd = (text: string) => text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

const formatTimer = (seconds: number) =>
  `00:${String(seconds % 60).padStart(2, '0')}`;

function badgeClass(tone?: AssistantBadgeTone) {
  if (!tone) return '';
  return `kv-dr-badge ${tone}`;
}

/**
 * Orbe acústica de precisão em Canvas 2D: camadas orgânicas foscas, anel de
 * referência e arco de actividade — sempre visível em todos os estados
 * (inclui repouso e sem suporte de voz). Respeita dark mode e reduced-motion.
 */
function AcousticOrb({
  state,
  level,
  disabled,
  onClick,
  ariaLabel,
  title,
}: {
  state: OverlayState;
  level: number;
  disabled: boolean;
  onClick: () => void;
  ariaLabel: string;
  title: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  const levelRef = useRef(level);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motionQuery.matches;
    const onMotionChange = () => {
      reduced = motionQuery.matches;
    };
    motionQuery.addEventListener('change', onMotionChange);

    let raf = 0;
    let last = performance.now();
    let t = 0;
    let smoothAmp = 0.08;
    let smoothSat = stateRef.current === 'unsupported' ? 0 : 1;

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      const currentState = stateRef.current;
      const isDark = document.documentElement.classList.contains('dark');

      let targetAmp = 0.1;
      let speed = 0.45;
      let targetSat = 1;

      if (currentState === 'listening') {
        const mic = levelRef.current;
        const gentleWave = 0.28 + 0.18 * Math.sin(now * 0.005) * Math.cos(now * 0.0027);
        targetAmp = Math.min(1, Math.max(gentleWave, mic * 1.15));
        speed = 1.1 + mic * 1.0;
      } else if (currentState === 'processing') {
        targetAmp = 0.42;
        speed = 2.1;
      } else if (currentState === 'done') {
        targetAmp = 0.18;
        speed = 0.6;
      } else if (currentState === 'unsupported') {
        targetAmp = 0.02;
        speed = 0.1;
        targetSat = 0;
      }

      smoothAmp += (targetAmp - smoothAmp) * (1 - Math.exp(-dt * 6));
      smoothSat += (targetSat - smoothSat) * (1 - Math.exp(-dt * 5));
      if (!reduced) t += dt * speed;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssSize = canvas.clientWidth || 124;
      const size = Math.max(1, Math.round(cssSize * dpr));
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
      }

      const cx = size / 2;
      const cy = size / 2;
      const R = size * 0.41;

      ctx.clearRect(0, 0, size, size);

      // Anel exterior preciso de referência
      ctx.beginPath();
      ctx.arc(cx, cy, R + size * 0.062, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.09)';
      ctx.lineWidth = Math.max(1, dpr);
      ctx.stroke();

      // Arco de actividade em escuta ou análise
      if (currentState === 'listening' || currentState === 'processing') {
        const start = currentState === 'processing' ? t * 2.2 : -Math.PI / 2;
        const span =
          currentState === 'processing'
            ? Math.PI * 0.72
            : Math.PI * 2 * (0.28 + smoothAmp * 0.62);
        ctx.beginPath();
        ctx.arc(cx, cy, R + size * 0.062, start, start + span);
        ctx.strokeStyle = isDark ? '#a78bfa' : '#7c3aed';
        ctx.lineWidth = Math.max(1.8, dpr * 1.6);
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Recorte esférico
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();

      const base = ctx.createRadialGradient(
        cx - R * 0.3,
        cy - R * 0.34,
        R * 0.08,
        cx,
        cy,
        R * 1.15,
      );
      if (smoothSat < 0.2) {
        base.addColorStop(0, isDark ? '#475569' : '#cbd5e1');
        base.addColorStop(0.6, isDark ? '#334155' : '#94a3b8');
        base.addColorStop(1, isDark ? '#1e293b' : '#64748b');
      } else {
        base.addColorStop(0, isDark ? '#c4b5fd' : '#ede9fe');
        base.addColorStop(0.32, '#8b5cf6');
        base.addColorStop(0.75, '#5b21b6');
        base.addColorStop(1, '#2e1065');
      }
      ctx.fillStyle = base;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      // 3 camadas orgânicas esculpidas dentro da esfera
      if (smoothSat > 0.05) {
        const layers = [
          { amp: 0.14, freq: 1.8, phase: 0.0, yOff: 0.06, color: 'rgba(237, 233, 254, 0.26)' },
          { amp: 0.18, freq: 2.3, phase: 2.1, yOff: 0.16, color: 'rgba(196, 181, 253, 0.24)' },
          { amp: 0.12, freq: 1.4, phase: 4.0, yOff: -0.06, color: 'rgba(76, 29, 149, 0.32)' },
        ];
        layers.forEach((layer, idx) => {
          ctx.beginPath();
          ctx.moveTo(cx - R, cy + R);
          const steps = 40;
          for (let i = 0; i <= steps; i += 1) {
            const u = i / steps;
            const x = cx - R + u * R * 2;
            const env = Math.sin(u * Math.PI);
            const wave = Math.sin(u * Math.PI * layer.freq + t * (1.2 + idx * 0.35) + layer.phase);
            const y = cy + R * layer.yOff + wave * R * layer.amp * (0.28 + smoothAmp * 0.95) * env;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(cx + R, cy + R);
          ctx.closePath();
          ctx.fillStyle = layer.color;
          ctx.fill();
        });
      }

      // Especular discreto para volume táctil
      const spec = ctx.createRadialGradient(
        cx - R * 0.32,
        cy - R * 0.36,
        0,
        cx - R * 0.28,
        cy - R * 0.32,
        R * 0.56,
      );
      spec.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
      spec.addColorStop(0.5, 'rgba(255, 255, 255, 0.1)');
      spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = spec;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      ctx.restore();

      // Contorno fino para nitidez sobre claro e escuro
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)';
      ctx.lineWidth = Math.max(1, dpr * 0.9);
      ctx.stroke();

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      motionQuery.removeEventListener('change', onMotionChange);
    };
  }, []);

  return (
    <button
      type="button"
      className="kv-orb-slot"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
    </button>
  );
}

/** Drawer editorial de dados (sem cartões aninhados; separação por linhas de 1px). */
function ResultDrawer({
  result,
  query,
  onClose,
  onFollowUp,
  onOpenChat,
  onOpenModule,
}: {
  result: AssistantResult;
  query: string | null;
  onClose: () => void;
  onFollowUp: (text: string) => void;
  onOpenChat?: () => void;
  onOpenModule?: (tab: string) => void;
}) {
  const metrics = result.metrics ?? [];
  const primaryMetric = metrics[0];
  const secondaryMetrics = metrics.slice(1, 5);
  const table = result.table;
  const tableRows = table?.rows ?? [];
  const columns = table?.columns.slice(0, 3) ?? [];
  const moduleTab = SOURCE_MODULE_TO_TAB[result.sourceModule];

  return (
    <>
      <div className="kv-dr-head">
        <div>
          <p className="kv-dr-source">{result.sourceModule || result.source || 'Assistente Kima'}</p>
          <h3 className="kv-dr-query">{query || result.source}</h3>
        </div>
        <button
          type="button"
          className="kv-icon-btn"
          onClick={onClose}
          aria-label="Fechar painel de dados"
          title="Fechar dados (Esc)"
        >
          <X aria-hidden="true" />
        </button>
      </div>

      <div className="kv-dr-scroll">
        <div className="kv-dr-section">
          {primaryMetric && (
            <div className="kv-dr-summary">
              <div className="kv-dr-metric-num">{primaryMetric.value}</div>
              <div className="kv-dr-metric-unit">{primaryMetric.label}</div>
            </div>
          )}
          <p className="kv-dr-lead">{stripMd(result.lead)}</p>
          {secondaryMetrics.length > 0 && (
            <div className="kv-dr-stats-strip">
              {secondaryMetrics.map((m) => (
                <div className="kv-dr-stat-cell" key={m.label}>
                  <p className="kv-dr-stat-label">{m.label}</p>
                  <p className="kv-dr-stat-val">{m.value}</p>
                </div>
              ))}
            </div>
          )}
          {result.metricsNote && <p className="kv-dr-note">{stripMd(result.metricsNote)}</p>}
        </div>

        {table && tableRows.length > 0 && columns.length > 0 && (
          <div className="kv-dr-section">
            <div className="kv-dr-section-head">
              <h4 className="kv-dr-section-title">{table.title}</h4>
              <span className="kv-dr-section-count">
                {tableRows.length === 1 ? '1 registo' : `${tableRows.length} registos`}
              </span>
            </div>
            <table className="kv-dr-table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col.key} className={col.num ? 'num' : undefined}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.slice(0, 8).map((row, idx) => (
                  <tr key={idx}>
                    {columns.map((col) => {
                      const cell = row[col.key];
                      if (!cell) return <td key={col.key} />;
                      return (
                        <td key={col.key} className={col.num ? 'num' : undefined}>
                          {cell.badgeTone ? (
                            <span className={badgeClass(cell.badgeTone)}>{cell.text}</span>
                          ) : (
                            <>
                              <span className="kv-dr-row-main">{cell.text}</span>
                              {cell.sub && <span className="kv-dr-row-sub">{cell.sub}</span>}
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {tableRows.length > 8 && (
              <p className="kv-dr-note">
                +{tableRows.length - 8} registos adicionais disponíveis na conversa completa.
              </p>
            )}
            {table.note && <p className="kv-dr-note">{table.note}</p>}
          </div>
        )}

        {result.simulationNote && (
          <div className="kv-dr-section">
            <p className="kv-dr-sim-note">{result.simulationNote}</p>
          </div>
        )}

        {result.followUps.length > 0 && (
          <div className="kv-dr-section">
            <div className="kv-dr-section-head">
              <h4 className="kv-dr-section-title">Continuar conversa</h4>
            </div>
            <div className="kv-dr-followups">
              {result.followUps.map((text) => (
                <button
                  key={text}
                  type="button"
                  className="kv-dr-followup-btn"
                  onClick={() => onFollowUp(text)}
                >
                  <span>{text}</span>
                  <span aria-hidden="true">↵</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="kv-dr-footer">
        <span>Só leitura · Dados actualizados agora</span>
        {moduleTab && onOpenModule ? (
          <button type="button" className="kv-dr-footer-btn" onClick={() => onOpenModule(moduleTab)}>
            Abrir {result.sourceModule}
          </button>
        ) : onOpenChat ? (
          <button type="button" className="kv-dr-footer-btn" onClick={onOpenChat}>
            Abrir chat
          </button>
        ) : null}
      </div>
    </>
  );
}

/**
 * Modo Voz (Ctrl+K): superfície de comando editorial + drawer acoplado à direita.
 * Reusa o mesmo caminho de conversa: transcrição -> sendQuery (com TTS).
 */
export function VoiceOverlay({
  contextLabel,
  screenLabel,
  screenSummary,
  onOpenChat,
  onOpenModule,
  hints = [],
  globalHints = [],
  initialAutoListen = false,
  initialWakeCommand = null,
  initialWakeConfidence = 1,
  onWakeIntentConsumed,
  onMicPermissionGranted,
}: VoiceOverlayProps) {
  const { messages, isBusy, sendQuery, closeDrawer, clearConversation } = useAssistant();
  const { employees, departments, permissions, currentUserId, shifts } = useHr();
  const supported = useMemo(() => isSpeechSupported(), []);
  const [state, setState] = useState<OverlayState>(supported ? 'idle' : 'unsupported');
  const [interim, setInterim] = useState('');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [continuousListening, setContinuousListening] = useState(
    () => Boolean(initialAutoListen || initialWakeCommand),
  );
  const continuousListeningRef = useRef(continuousListening);
  const [pendingSuggestion, setPendingSuggestion] = useState<PendingSuggestion | null>(null);
  const [pendingWakeBoot, setPendingWakeBoot] = useState(
    () => Boolean(initialAutoListen || initialWakeCommand),
  );
  const wakeBootRanRef = useRef(false);
  const listenModeRef = useRef<'command' | 'confirm'>('command');
  const pendingSuggestionRef = useRef<PendingSuggestion | null>(null);
  const pendingTtsTimerRef = useRef<number | null>(null);
  const startListeningRef = useRef<(mode?: 'command' | 'confirm') => void>(() => {});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    continuousListeningRef.current = continuousListening;
  }, [continuousListening]);

  useEffect(() => {
    pendingSuggestionRef.current = pendingSuggestion;
  }, [pendingSuggestion]);
  // Apenas abre o drawer para resultados produzidos *nesta* abertura/ecrã;
  // mensagens antigas continuam preservadas no histórico da aba Assistente Kima.
  const [dismissedId, setDismissedId] = useState<string | null>(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg.role === 'bot' && msg.result) return msg.id;
    }
    return null;
  });
  const [micLevel, setMicLevel] = useState(0);
  const [listenSeconds, setListenSeconds] = useState(0);
  const [promptScope, setPromptScope] = useState<'screen' | 'global'>('screen');
  const recognizerRef = useRef<VoiceRecognizer | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const micLevelAtRef = useRef(0);
  const screenKey = screenLabel ?? contextLabel;
  const prevScreenKeyRef = useRef(screenKey);

  const firstName = useMemo(() => {
    const me = employees.find((e) => e.id === currentUserId);
    return me?.name.split(/\s+/)[0];
  }, [employees, currentUserId]);

  const clearPendingTtsTimer = useCallback(() => {
    if (pendingTtsTimerRef.current !== null) {
      window.clearTimeout(pendingTtsTimerRef.current);
      pendingTtsTimerRef.current = null;
    }
  }, []);

  const disableContinuousListening = useCallback(() => {
    continuousListeningRef.current = false;
    setContinuousListening(false);
  }, []);

  const stopListening = useCallback(() => {
    clearPendingTtsTimer();
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    setInterim('');
    setState((prev) => (prev === 'listening' ? 'idle' : prev));
  }, [clearPendingTtsTimer]);

  // Para explicitamente o modo contínuo e volta ao modo normal (repouso).
  const stopListeningByUser = useCallback(() => {
    disableContinuousListening();
    clearPendingTtsTimer();
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    stopSpeaking();
    setPendingSuggestion(null);
    listenModeRef.current = 'command';
    setInterim('');
    setError(null);
    setState(supported ? 'idle' : 'unsupported');
  }, [disableContinuousListening, clearPendingTtsTimer, supported]);

  const scheduleListenAfterSpeech = useCallback(
    (mode: 'command' | 'confirm', delayMs = 240) => {
      clearPendingTtsTimer();
      pendingTtsTimerRef.current = window.setTimeout(() => {
        pendingTtsTimerRef.current = null;
        if (!mountedRef.current) return;
        if (mode === 'command' && !continuousListeningRef.current) return;
        startListeningRef.current(mode);
      }, delayMs);
    },
    [clearPendingTtsTimer],
  );

  const resumeContinuousIfActive = useCallback(() => {
    if (continuousListeningRef.current) {
      scheduleListenAfterSpeech('command', 360);
    }
  }, [scheduleListenAfterSpeech]);

  // Avalia a frase reconhecida: executa se for clara e reconhecida;
  // caso contrário, pergunta por voz/ecrã pela função mais próxima.
  const resolveSpokenCommand = useCallback(
    (rawText: string, confidence: number) => {
      const clean = normalizeVoiceText(rawText);
      if (!clean) {
        resumeContinuousIfActive();
        return;
      }

      const primary = classifyAssistantQuery(clean, employees, departments, undefined, [], shifts, permissions);
      const hasIntent = Boolean(primary.intent);

      if (hasIntent && confidence >= VOICE_CONFIG.autoSendConfidence) {
        setPendingSuggestion(null);
        listenModeRef.current = 'command';
        void sendQuery(clean, contextLabel, {
          speak: true,
          onSpeakEnd: resumeContinuousIfActive,
        });
        return;
      }

      const suggestion = suggestClosestCommand(clean, hints, permissions);
      if (suggestion) {
        const next: PendingSuggestion = {
          phrase: suggestion.phrase,
          label: suggestion.label,
          heard: clean,
        };
        setPendingSuggestion(next);
        setState('confirming');
        speakPt(
          `Não percebi bem. Será que quis dizer: ${suggestion.phrase}? Diz sim ou não.`,
          { onEnd: () => scheduleListenAfterSpeech('confirm', 240) },
        );
      } else {
        setPendingSuggestion(null);
        setState('confirming');
        speakPt('Não percebi o pedido. Estou a ouvir.', {
          onEnd: () => scheduleListenAfterSpeech('command', 240),
        });
      }
    },
    [
      employees,
      departments,
      permissions,
      hints,
      sendQuery,
      contextLabel,
      scheduleListenAfterSpeech,
      resumeContinuousIfActive,
    ],
  );

  const confirmSuggestionYes = useCallback(() => {
    const suggestion = pendingSuggestionRef.current;
    if (!suggestion) return;
    clearPendingTtsTimer();
    stopListening();
    stopSpeaking();
    setPendingSuggestion(null);
    listenModeRef.current = 'command';
    void sendQuery(suggestion.phrase, contextLabel, {
      speak: true,
      onSpeakEnd: resumeContinuousIfActive,
    });
  }, [clearPendingTtsTimer, stopListening, sendQuery, contextLabel, resumeContinuousIfActive]);

  const confirmSuggestionNo = useCallback(() => {
    clearPendingTtsTimer();
    stopListening();
    stopSpeaking();
    setPendingSuggestion(null);
    listenModeRef.current = 'command';
    setState('idle');
    speakPt('Estou a ouvir.', {
      onEnd: () => {
        if (mountedRef.current) startListeningRef.current('command');
      },
    });
  }, [clearPendingTtsTimer, stopListening]);

  const startListening = useCallback(
    (mode: 'command' | 'confirm' = 'command') => {
      if (!supported || isBusy) return;
      clearPendingTtsTimer();
      stopSpeaking();
      setError(null);
      setMicDenied(false);
      setInterim('');
      if (mode === 'command') setPendingSuggestion(null);
      listenModeRef.current = mode;
      recognizerRef.current?.stop();
      const recognizer = new VoiceRecognizer();
      recognizerRef.current = recognizer;
      const started = recognizer.start({
        onInterim: (text) => {
          if (recognizerRef.current !== recognizer) return;
          setInterim(text);
        },
        onFinal: (text, confidence) => {
          if (recognizerRef.current !== recognizer) return;
          recognizerRef.current = null;
          setInterim('');
          if (listenModeRef.current === 'confirm' && pendingSuggestionRef.current) {
            const reply = parseConfirmation(text);
            if (reply === 'yes') {
              confirmSuggestionYes();
              return;
            }
            if (reply === 'no') {
              confirmSuggestionNo();
              return;
            }
            // Se repetiu outro pedido directamente, processa como novo comando.
            listenModeRef.current = 'command';
            setPendingSuggestion(null);
          }
          setState('idle');
          resolveSpokenCommand(text, confidence);
        },
        onError: (code) => {
          if (recognizerRef.current !== recognizer) return;
          recognizerRef.current = null;
          // Se estava à espera de "sim/não", mantém o cartão visível para clique ou nova tentativa.
          if (listenModeRef.current === 'confirm' && pendingSuggestionRef.current) {
            if (continuousListeningRef.current && (code === 'no-speech' || code === 'aborted')) {
              scheduleListenAfterSpeech('confirm', 260);
              return;
            }
            setState('confirming');
            return;
          }
          // Em modo contínuo (aberto pela wake word), silêncio ou erro transitório rearmam a escuta.
          if (code === 'no-speech' && continuousListeningRef.current) {
            scheduleListenAfterSpeech('command', 220);
            return;
          }
          if ((code === 'network' || code === 'aborted') && continuousListeningRef.current) {
            scheduleListenAfterSpeech('command', 900);
            return;
          }
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            disableContinuousListening();
            setMicDenied(true);
          } else if (code === 'audio-capture') {
            disableContinuousListening();
          }
          setState('idle');
          setError(
            code === 'not-allowed' || code === 'service-not-allowed'
              ? 'Microfone recusado. Autoriza nas permissões do navegador e tenta novamente.'
              : code === 'no-speech'
                ? 'Não foi detectada voz. Fala mais perto do microfone ou escreve abaixo.'
                : 'Não foi possível transcrever o áudio. Tenta falar de novo ou escreve abaixo.',
          );
        },
        onEnd: () => {
          if (recognizerRef.current !== recognizer) return;
          recognizerRef.current = null;
          if (listenModeRef.current === 'confirm' && pendingSuggestionRef.current) {
            if (continuousListeningRef.current) {
              scheduleListenAfterSpeech('confirm', 260);
            } else {
              setState((prev) => (prev === 'listening' ? 'confirming' : prev));
            }
            return;
          }
          if (continuousListeningRef.current) {
            scheduleListenAfterSpeech('command', 240);
            return;
          }
          setState((prev) => (prev === 'listening' ? 'idle' : prev));
        },
      });
      if (started) {
        setState('listening');
        onMicPermissionGranted?.();
      } else {
        recognizerRef.current = null;
        if (mode === 'confirm' && pendingSuggestionRef.current) {
          setState('confirming');
        } else if (continuousListeningRef.current) {
          scheduleListenAfterSpeech('command', 600);
        } else {
          setError('Entrada por voz indisponível neste ambiente. Escreve o pedido abaixo.');
        }
      }
    },
    [
      supported,
      isBusy,
      clearPendingTtsTimer,
      disableContinuousListening,
      scheduleListenAfterSpeech,
      resolveSpokenCommand,
      confirmSuggestionYes,
      confirmSuggestionNo,
      onMicPermissionGranted,
    ],
  );

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Nível real do microfone (RMS) comanda a orbe e o medidor discreto.
  useEffect(() => {
    if (state !== 'listening' || !navigator.mediaDevices?.getUserMedia) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;

    void navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = s;
        ctx = new AudioContext();
        const source = ctx.createMediaStreamSource(s);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);

        const tick = () => {
          if (cancelled) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const level = Math.min(1, Math.sqrt(sum / data.length) * 3.5);
          const now = performance.now();
          if (now - micLevelAtRef.current > 70) {
            micLevelAtRef.current = now;
            setMicLevel(level);
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => {
        /* sem permissão extra para medidor visual: a orbe mantém pulso suave */
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      setMicLevel(0);
      stream?.getTracks().forEach((track) => track.stop());
      void ctx?.close();
    };
  }, [state]);

  // Temporizador de escuta
  useEffect(() => {
    if (state !== 'listening') {
      setListenSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setListenSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [state]);

  // Se a overlay foi aberta pela wake word global (com o assistente fechado),
  // entra directamente em modo de listening (ou avalia o comando já dito).
  useEffect(() => {
    if (!pendingWakeBoot) return;
    const cmd = initialWakeCommand ? normalizeVoiceText(initialWakeCommand) : '';
    if (cmd) {
      if (wakeBootRanRef.current) return;
      wakeBootRanRef.current = true;
      setPendingWakeBoot(false);
      onWakeIntentConsumed?.();
      resolveSpokenCommand(cmd, initialWakeConfidence);
      return;
    }
    if (!initialAutoListen) {
      setPendingWakeBoot(false);
      return;
    }
    // Pequeno atraso para o reconhecimento contínuo global libertar o microfone.
    const timer = window.setTimeout(() => {
      setPendingWakeBoot(false);
      onWakeIntentConsumed?.();
      startListeningRef.current('command');
    }, 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingWakeBoot]);

  // Garante limpeza completa do microfone e TTS ao fechar/desmontar.
  useEffect(() => {
    return () => {
      clearPendingTtsTimer();
      recognizerRef.current?.stop();
      recognizerRef.current = null;
      stopSpeaking();
    };
  }, [clearPendingTtsTimer]);

  const close = useCallback(() => {
    disableContinuousListening();
    clearPendingTtsTimer();
    stopListening();
    stopSpeaking();
    setPendingSuggestion(null);
    closeDrawer();
  }, [disableContinuousListening, clearPendingTtsTimer, stopListening, closeDrawer]);

  const submitText = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = normalizeVoiceText(draft.trim());
    if (!text || isBusy) return;
    disableContinuousListening();
    clearPendingTtsTimer();
    stopListening();
    stopSpeaking();
    setPendingSuggestion(null);
    setDraft('');
    void sendQuery(text, contextLabel, { speak: true });
  };

  const lastLead = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg.role === 'bot' && msg.result?.lead) return toSpeechText(msg.result.lead);
    }
    return null;
  }, [messages]);

  const lastBot = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg.role === 'bot' && msg.result) return msg;
    }
    return null;
  }, [messages]);

  const lastUserText = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user' && messages[i].id !== lastBot?.id) return messages[i].text;
    }
    return null;
  }, [messages, lastBot]);

  const drawerOpen = !!lastBot && !isBusy && lastBot.id !== dismissedId;

  // Se o utilizador mudar de ecrã com a overlay aberta (ex.: botão voltar do browser),
  // fecha o drawer anterior e repõe o âmbito para o ecrã actual.
  useEffect(() => {
    if (prevScreenKeyRef.current === screenKey) return;
    prevScreenKeyRef.current = screenKey;
    setDismissedId(lastBot?.id ?? null);
    setPendingSuggestion(null);
    setPromptScope('screen');
    setState((prev) => (prev === 'done' || prev === 'confirming' ? (supported ? 'idle' : 'unsupported') : prev));
  }, [screenKey, lastBot, supported]);

  const ask = useCallback(
    (text: string) => {
      if (isBusy || !text.trim()) return;
      disableContinuousListening();
      clearPendingTtsTimer();
      stopListening();
      stopSpeaking();
      setPendingSuggestion(null);
      setError(null);
      void sendQuery(normalizeVoiceText(text), contextLabel, { speak: true });
    },
    [isBusy, disableContinuousListening, clearPendingTtsTimer, stopListening, sendQuery, contextLabel],
  );

  const openChatPage = useCallback(() => {
    if (!onOpenChat) return;
    disableContinuousListening();
    clearPendingTtsTimer();
    stopListening();
    stopSpeaking();
    onOpenChat();
  }, [onOpenChat, disableContinuousListening, clearPendingTtsTimer, stopListening]);

  const openModulePage = useCallback(
    (tab: string) => {
      if (!onOpenModule) return;
      disableContinuousListening();
      clearPendingTtsTimer();
      stopListening();
      stopSpeaking();
      onOpenModule(tab);
    },
    [onOpenModule, disableContinuousListening, clearPendingTtsTimer, stopListening],
  );

  // Esc fecha primeiro o drawer de dados; só no segundo Esc fecha a overlay.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (lastBot) setDismissedId(lastBot.id);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drawerOpen, lastBot]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(null), 8000);
    return () => window.clearTimeout(timer);
  }, [error]);

  const processing = isBusy;
  const listening = state === 'listening' && !processing;
  const visualState: OverlayState = processing ? 'processing' : state;

  useEffect(() => {
    if (processing) setState('processing');
    else if (state === 'processing') setState(lastLead ? 'done' : 'idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processing]);

  const isConfirming = visualState === 'confirming';

  const headlineText = processing
    ? 'A consultar os dados…'
    : isConfirming && pendingSuggestion
      ? `Quis dizer “${pendingSuggestion.phrase}”?`
      : isConfirming
        ? 'Não percebi o pedido'
        : listening
          ? interim
            ? `“${interim}”`
            : listenModeRef.current === 'confirm' && pendingSuggestion
              ? `Diz “sim” ou “não”`
              : firstName
                ? `Estou a ouvir, ${firstName}`
                : 'Estou a ouvir'
          : visualState === 'unsupported'
            ? 'Escreve o teu pedido'
            : drawerOpen && lastLead
              ? lastLead
              : lastLead && visualState === 'done'
                ? lastLead
                : 'Em que posso ajudar?';

  const subText = processing
    ? 'A validar intenção e registos autorizados.'
    : isConfirming && pendingSuggestion
      ? `Ouvi “${pendingSuggestion.heard}” · ${pendingSuggestion.label}. Diz sim para executar ou não para repetir.`
      : isConfirming
        ? 'Vou voltar a ouvir assim que terminar de falar.'
        : listening
          ? listenModeRef.current === 'confirm' && pendingSuggestion
            ? `Confirmar: ${pendingSuggestion.phrase}`
            : continuousListening
              ? 'Modo contínuo activo · toca em silenciar microfone para voltar ao modo normal.'
              : 'Toca na esfera ou no microfone para parar quando terminares.'
          : visualState === 'unsupported'
            ? screenSummary || 'A leitura de resultados continua disponível normalmente.'
            : continuousListening && visualState === 'done'
              ? 'Assim que terminar de responder, volto a ouvir. Toca no microfone para silenciar.'
              : drawerOpen
                ? 'Os dados detalhados estão abertos ao lado. Pergunta sobre qualquer módulo para continuar.'
                : screenSummary || 'Fala naturalmente ou escreve o teu pedido abaixo.';

  const statusLabel = processing
    ? 'A analisar'
    : isConfirming
      ? 'A aguardar confirmação'
      : listening
        ? listenModeRef.current === 'confirm'
          ? 'A ouvir resposta (sim/não)'
          : continuousListening
            ? 'A ouvir · contínuo'
            : 'A ouvir'
        : visualState === 'unsupported'
          ? 'Voz indisponível'
          : micDenied
            ? 'Microfone recusado'
            : visualState === 'done'
              ? continuousListening
                ? 'A responder · voltará a ouvir'
                : 'Resposta pronta'
              : 'Pronto para ouvir';

  const voiceActive = listening || continuousListening;

  const hasGlobalHints = globalHints.length > 0;
  const activeScope = hasGlobalHints ? promptScope : 'screen';
  const showPrompts =
    (hints.length > 0 || hasGlobalHints) && !processing && !listening && !isConfirming;
  const screenScopeTitle = screenLabel ? `Neste ecrã · ${screenLabel}` : 'Neste ecrã';
  const promptLimit = drawerOpen ? 3 : 4;

  const calloutMessage =
    error ??
    (visualState === 'unsupported'
      ? 'Este navegador não suporta transcrição por voz. Escreve o pedido abaixo ou usa Chrome/Edge.'
      : null);

  return (
    <div
      className="kv-overlay"
      data-state={visualState}
      data-wake={continuousListening && !listening && !processing}
      data-drawer={drawerOpen}
      role="dialog"
      aria-modal="true"
      aria-label="Assistente Kima"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className="kv-sheet" aria-label="Comando de voz">
        <div className="kv-head">
          <div className="kv-context">
            <strong>Assistente Kima</strong>
            <span className="kv-slash" aria-hidden="true">/</span>
            <span className="kv-context-label">{contextLabel}</span>
          </div>
          <div className="kv-head-actions">
            {messages.length > 0 && (
              <button
                type="button"
                className="kv-icon-btn"
                onClick={() => {
                  disableContinuousListening();
                  clearPendingTtsTimer();
                  stopListening();
                  stopSpeaking();
                  clearConversation();
                  setPendingSuggestion(null);
                  setDismissedId(null);
                  setState(supported ? 'idle' : 'unsupported');
                }}
                aria-label="Limpar conversa"
                title="Limpar conversa"
              >
                <Trash2 aria-hidden="true" />
              </button>
            )}
            {onOpenChat && (
              <button
                type="button"
                className="kv-ghost-btn"
                onClick={openChatPage}
                title="Abrir conversa completa"
              >
                <MessageSquareText aria-hidden="true" />
                <span>Abrir chat</span>
              </button>
            )}
            <button
              type="button"
              className="kv-icon-btn"
              onClick={close}
              aria-label="Fechar assistente"
              title="Fechar (Esc)"
            >
              <X aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="kv-stage">
          <AcousticOrb
            state={visualState}
            level={micLevel}
            disabled={!supported || (processing && !continuousListening)}
            onClick={voiceActive ? stopListeningByUser : () => startListening('command')}
            ariaLabel={voiceActive ? 'Parar de ouvir' : 'Falar com o Assistente Kima'}
            title={
              listening
                ? 'A ouvir — toque para parar e voltar ao modo normal'
                : continuousListening
                  ? 'Modo contínuo — toque para silenciar microfone'
                  : 'Toque para falar'
            }
          />

          <div className="kv-readout">
            <h2
              className={`kv-headline${listening && interim ? ' is-transcript' : ''}`}
              aria-live="polite"
            >
              {headlineText}
            </h2>
            <p className="kv-sub">{subText}</p>
            {(isConfirming || (listening && listenModeRef.current === 'confirm')) &&
              pendingSuggestion && (
                <div className="kv-confirm-actions">
                  <button
                    type="button"
                    className="kv-confirm-btn primary"
                    onClick={confirmSuggestionYes}
                  >
                    Sim, executar
                  </button>
                  <button
                    type="button"
                    className="kv-confirm-btn secondary"
                    onClick={confirmSuggestionNo}
                  >
                    Não, repetir
                  </button>
                </div>
              )}
            <div className="kv-meter-row">
              <span className="kv-status">
                <span className="kv-status-dot" aria-hidden="true" />
                <span>{statusLabel}</span>
              </span>
              {listening && (
                <>
                  <span className="kv-bars" aria-hidden="true">
                    {[0, 1, 2, 3, 4, 5, 6].map((idx) => {
                      const shape = 1 - Math.abs(idx - 3) * 0.14;
                      const height = Math.round(4 + Math.max(0.18, micLevel) * 12 * shape);
                      return <i key={idx} style={{ height: `${height}px` }} />;
                    })}
                  </span>
                  <span className="kv-timer">{formatTimer(listenSeconds)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {processing && <div className="kv-progress" aria-hidden="true" />}

        {calloutMessage && (
          <div className="kv-callout" role="alert">
            <AlertCircle className="kv-callout-ico" aria-hidden="true" />
            <p>{calloutMessage}</p>
            {error && (
              <button
                type="button"
                className="kv-callout-close"
                onClick={() => setError(null)}
                aria-label="Fechar aviso"
                title="Fechar aviso"
              >
                <X aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {showPrompts && (
          <div className="kv-prompts" aria-label="Sugestões de perguntas">
            <div className="kv-prompts-head">
              <div className="kv-scope-tabs" role="tablist" aria-label="Âmbito das sugestões">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeScope === 'screen'}
                  className={`kv-scope-btn${activeScope === 'screen' ? ' active' : ''}`}
                  onClick={() => setPromptScope('screen')}
                >
                  {screenScopeTitle}
                </button>
                {hasGlobalHints && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeScope === 'global'}
                    className={`kv-scope-btn${activeScope === 'global' ? ' active' : ''}`}
                    onClick={() => setPromptScope('global')}
                  >
                    Toda a aplicação
                  </button>
                )}
              </div>
            </div>
            {activeScope === 'screen'
              ? hints.slice(0, promptLimit).map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    className="kv-prompt-row"
                    onClick={() => ask(hint)}
                    disabled={isBusy}
                  >
                    <span>{hint}</span>
                    <span className="kv-prompt-return" aria-hidden="true">↵</span>
                  </button>
                ))
              : globalHints.slice(0, promptLimit).map((item) => (
                  <button
                    key={`${item.module}-${item.text}`}
                    type="button"
                    className="kv-prompt-row"
                    onClick={() => ask(item.text)}
                    disabled={isBusy}
                  >
                    <span>{item.text}</span>
                    <span className="kv-prompt-meta">
                      <span className="kv-prompt-mod">{item.module}</span>
                      <span className="kv-prompt-return" aria-hidden="true">↵</span>
                    </span>
                  </button>
                ))}
          </div>
        )}

        <form className="kv-composer" onSubmit={submitText}>
          <button
            type="button"
            className={`kv-mic-btn${voiceActive ? ' is-on' : ''}`}
            onClick={voiceActive ? stopListeningByUser : () => startListening('command')}
            disabled={!supported || (processing && !continuousListening)}
            aria-label={
              !supported
                ? 'Voz indisponível neste navegador'
                : listening
                  ? 'Parar de ouvir'
                  : continuousListening
                    ? 'Silenciar microfone'
                    : micDenied
                      ? 'Microfone recusado — tentar novamente'
                      : 'Falar'
            }
            aria-pressed={voiceActive}
            title={
              !supported
                ? 'Voz indisponível neste navegador'
                : listening
                  ? 'A ouvir — toque para parar e voltar ao modo normal'
                  : continuousListening
                    ? 'Modo contínuo — toque para silenciar microfone'
                    : micDenied
                      ? 'Microfone recusado. Autoriza nas permissões do navegador.'
                      : 'Falar com o Assistente Kima'
            }
          >
            {!supported || micDenied ? (
              <MicOff aria-hidden="true" />
            ) : (
              <Mic aria-hidden="true" />
            )}
          </button>
          <input
            ref={inputRef}
            className="kv-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Pergunta sobre este ecrã ou qualquer módulo…"
            aria-label="Escrever pedido para o Assistente Kima"
            autoComplete="off"
          />
          <button type="submit" className="kv-send-btn" disabled={isBusy || !draft.trim()}>
            Enviar
          </button>
        </form>

        <div className="kv-hint-bar">
          <div className="kv-hint-keys">
            <span className="kv-hint-item">
              <span className="kv-kbd">Esc</span> fechar
            </span>
            <span className="kv-hint-item">
              <span className="kv-kbd">Enter</span> enviar
            </span>
          </div>
          <span>Apenas leitura</span>
        </div>
      </section>

      <aside
        className="kv-data-drawer"
        data-open={drawerOpen}
        aria-label="Dados da consulta"
        aria-hidden={!drawerOpen}
      >
        {lastBot?.result && (
          <ResultDrawer
            result={lastBot.result}
            query={lastUserText}
            onClose={() => setDismissedId(lastBot.id)}
            onFollowUp={ask}
            onOpenChat={onOpenChat ? openChatPage : undefined}
            onOpenModule={onOpenModule ? openModulePage : undefined}
          />
        )}
      </aside>
    </div>
  );
}
