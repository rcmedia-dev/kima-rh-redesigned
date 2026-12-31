import { normalizeTextForSpeech } from './speechText';
import {
  ensurePiperVoice,
  getPiperPlayer,
  isPiperVoiceCached,
  splitSentences,
  stopPiperPlayer,
} from './piperEngine';
import { loadTtsSettings, type TtsSettings } from './ttsSettings';

export { normalizeTextForSpeech };

let activeToken = 0;
let activeTimer: number | null = null;
let startDelayTimer: number | null = null;
// Mantém referência forte à utterance activa para evitar GC prematuro no Chrome/Linux.
let activeUtterance: SpeechSynthesisUtterance | null = null;

function clearActiveTimers() {
  if (activeTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (startDelayTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(startDelayTimer);
    startDelayTimer = null;
  }
}

/** TTS pt: voz `pt-*` melhor disponível; nunca assume voz angolana instalada. */
export function pickPortugueseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => /^pt[-_](AO|ao)\b/i.test(v.lang)) ??
    voices.find((v) => /^pt[-_]/i.test(v.lang)) ??
    null
  );
}

export interface SpeakOptions {
  /** Chamado uma única vez quando a fala termina (ou em fallback se a voz falhar). */
  onEnd?: () => void;
}

function speakNativeInternal(text: string, options: SpeakOptions | undefined, token: number): boolean {
  const finish = options?.onEnd;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (finish) setTimeout(finish, 120);
    return false;
  }
  const speechText = normalizeTextForSpeech(text);
  if (!speechText) {
    if (finish) window.setTimeout(finish, 120);
    return false;
  }

  clearActiveTimers();
  activeUtterance = null;

  const synth = window.speechSynthesis;
  const wasActive = synth.speaking || synth.pending;
  if (wasActive) {
    synth.cancel();
  }

  let settled = false;
  let started = false;
  let idleSince: number | null = null;
  const queuedAt = performance.now();
  const hardCapMs = Math.min(60000, Math.max(15000, speechText.length * 180));

  const done = () => {
    if (settled || token !== activeToken) return;
    settled = true;
    clearActiveTimers();
    activeUtterance = null;
    finish?.();
  };

  // Watchdog que NUNCA corta a fala enquanto o sintetizador estiver a falar/pendente.
  // Só liberta em caso de voz Linux que não dispara `onend` após terminar o áudio.
  const scheduleWatchdog = () => {
    if (!finish || settled || token !== activeToken) return;
    activeTimer = window.setTimeout(() => {
      activeTimer = null;
      if (settled || token !== activeToken) return;
      const now = performance.now();
      const elapsed = now - queuedAt;
      if (elapsed >= hardCapMs) {
        done();
        return;
      }
      const busy = synth.speaking || synth.pending;
      if (busy) {
        started = true;
        idleSince = null;
        scheduleWatchdog();
        return;
      }
      if (!started) {
        // Dá até 2.8s para o motor TTS arrancar (comum no Chrome/Linux).
        if (elapsed >= 2800) {
          done();
          return;
        }
        scheduleWatchdog();
        return;
      }
      if (idleSince === null) {
        idleSince = now;
        scheduleWatchdog();
        return;
      }
      if (now - idleSince >= 750) {
        done();
        return;
      }
      scheduleWatchdog();
    }, 350);
  };

  const enqueueSpeak = () => {
    if (settled || token !== activeToken) return;
    try {
      const utterance = new SpeechSynthesisUtterance(speechText);
      const voice = pickPortugueseVoice();
      utterance.lang = voice?.lang ?? 'pt-PT';
      if (voice) utterance.voice = voice;
      utterance.rate = 1;
      utterance.onstart = () => {
        if (token !== activeToken || activeUtterance !== utterance) return;
        started = true;
        idleSince = null;
      };
      utterance.onboundary = () => {
        if (token !== activeToken || activeUtterance !== utterance) return;
        started = true;
        idleSince = null;
      };
      utterance.onend = () => {
        if (activeUtterance !== utterance) return;
        done();
      };
      utterance.onerror = (event) => {
        // Se foi apenas cancelado internamente para nova fala, `token` já mudou.
        if (activeUtterance !== utterance) return;
        if (event.error === 'interrupted' && token !== activeToken) return;
        done();
      };
      activeUtterance = utterance;
      synth.speak(utterance);
      if (finish) scheduleWatchdog();
    } catch {
      done();
    }
  };

  if (wasActive) {
    // Pequena pausa após cancel() para evitar bug do Chromium que corta a fala seguinte.
    startDelayTimer = window.setTimeout(() => {
      startDelayTimer = null;
      enqueueSpeak();
    }, 60);
  } else {
    enqueueSpeak();
  }
  return true;
}

/**
 * Fala com Piper quando a voz já está descarregada; na primeira utilização
 * descarrega em segundo plano e esta frase sai já pela voz nativa (nunca
 * bloqueia a conversa à espera de ~18 MB). Falhas do Piper antes do primeiro
 * áudio caem para o nativo; depois do primeiro áudio, termina sem repetir.
 */
async function speakWithPiper(
  originalText: string,
  speechText: string,
  settings: TtsSettings,
  token: number,
  finish?: () => void,
): Promise<void> {
  const cancelled = () => token !== activeToken;
  try {
    const cached = await isPiperVoiceCached(settings.voiceId);
    if (cancelled()) return;
    if (!cached) {
      void ensurePiperVoice(settings.voiceId).catch(() => undefined);
      speakNativeInternal(originalText, { onEnd: finish }, token);
      return;
    }
    const result = await getPiperPlayer().speak(splitSentences(speechText), {
      voiceId: settings.voiceId,
      speed: settings.speed,
      isCancelled: cancelled,
    });
    if (cancelled()) return;
    if (result.playedAny) {
      finish?.();
    } else {
      speakNativeInternal(originalText, { onEnd: finish }, token);
    }
  } catch {
    if (!cancelled()) speakNativeInternal(originalText, { onEnd: finish }, token);
  }
}

/**
 * Ponto de entrada público (contrato inalterado: `AssistantContext` e
 * `VoiceOverlay` não mudam). Motor predefinido: Piper; fallback: nativo.
 */
export function speakPt(text: string, options?: SpeakOptions): boolean {
  const finish = options?.onEnd;
  const settings = loadTtsSettings();

  if (settings.engine === 'off') {
    if (finish) setTimeout(finish, 120);
    return false;
  }

  activeToken += 1;
  const token = activeToken;

  if (settings.engine === 'native') {
    return speakNativeInternal(text, options, token);
  }

  const speechText = normalizeTextForSpeech(text);
  if (!speechText) {
    if (finish) setTimeout(finish, 120);
    return false;
  }
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    (window.speechSynthesis.speaking || window.speechSynthesis.pending)
  ) {
    window.speechSynthesis.cancel();
  }
  void speakWithPiper(text, speechText, settings, token, finish);
  return true;
}

export function stopSpeaking(): void {
  activeToken += 1;
  clearActiveTimers();
  activeUtterance = null;
  stopPiperPlayer();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
