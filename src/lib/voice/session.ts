/**
 * Máquina de estados da sessão de voz (plano: docs/plano-kima-voice-rh.md §7).
 * Pura e testável: a UI traduz eventos do microfone/STT/TTS para isto.
 * Wake word contínua (evento HEARD) fica reservada à Fase 2 (modelo KWS).
 */

export type VoiceStateName =
  | 'disabled'
  | 'standby'
  | 'listening'
  | 'processing'
  | 'clarifying'
  | 'speaking';

export type VoiceEvent =
  | 'ENABLE' // utilizador activa e autoriza o microfone
  | 'DISABLE' // desliga / revoga permissão
  | 'WAKE' // push-to-talk premido (Fase 2: wake word detectada)
  | 'SPEECH_FINAL' // transcrição final recebida
  | 'UNCLEAR' // intenção ambígua -> pedir esclarecimento
  | 'DONE' // execução/resposta concluída
  | 'SPEAK_DONE' // TTS terminou
  | 'TIMEOUT'
  | 'CANCEL';

export interface VoiceConfig {
  commandTimeoutMs: number;
  maxClarifications: number;
  /** Confiança mínima do STT para enviar sem revisão manual do texto. */
  autoSendConfidence: number;
}

export const VOICE_CONFIG: VoiceConfig = {
  commandTimeoutMs: 8000,
  maxClarifications: 2,
  autoSendConfidence: 0.8,
};

const TRANSITIONS: Partial<Record<VoiceStateName, Partial<Record<VoiceEvent, VoiceStateName>>>> = {
  disabled: { ENABLE: 'standby' },
  standby: { WAKE: 'listening', DISABLE: 'disabled' },
  listening: {
    SPEECH_FINAL: 'processing',
    TIMEOUT: 'standby',
    CANCEL: 'standby',
    DISABLE: 'disabled',
  },
  processing: {
    UNCLEAR: 'clarifying',
    DONE: 'speaking',
    TIMEOUT: 'standby',
    CANCEL: 'standby',
    DISABLE: 'disabled',
  },
  clarifying: {
    SPEECH_FINAL: 'processing',
    TIMEOUT: 'standby',
    CANCEL: 'standby',
    DISABLE: 'disabled',
  },
  speaking: {
    SPEAK_DONE: 'standby',
    TIMEOUT: 'standby',
    CANCEL: 'standby',
    DISABLE: 'disabled',
  },
};

export function transition(state: VoiceStateName, event: VoiceEvent): VoiceStateName {
  return TRANSITIONS[state]?.[event] ?? state;
}

// shortcut: DONE vai sempre para `speaking`; a UI salta-o com SPEAK_DONE imediato quando o TTS está desligado.
