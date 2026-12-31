/**
 * Provider de transcrição: Web Speech API (`pt-PT`, streaming).
 * Sem suporte (Firefox, WebView2/Tauri sem garantia) -> `isSpeechSupported()`
 * é false e a UI pede texto. O fallback Whisper.cpp é a Fase 3 do plano;
 * até lá nunca fingimos que há transcrição local onde não há.
 */

interface SpeechAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechResultLike {
  isFinal: boolean;
  [index: number]: SpeechAlternativeLike;
}
interface SpeechEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionCtor = new () => RecognitionLike;

function ctor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const found = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof found === 'function' ? (found as RecognitionCtor) : null;
}

export function isSpeechSupported(): boolean {
  return ctor() !== null;
}

export interface VoiceResultDetail {
  transcript: string;
  alternatives: string[];
  /** Últimos segmentos juntos (evita perder wake word dividida em 2 resultados). */
  windowTranscript: string;
  isFinal: boolean;
  confidence: number;
}

export interface VoiceListenCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string, confidence: number) => void;
  onResult?: (detail: VoiceResultDetail) => void;
  onStart?: () => void;
  onError?: (code: string) => void;
  onEnd?: () => void;
}

export interface VoiceListenOptions {
  /** Mantém o reconhecimento aberto continuamente (usado para wake word). */
  continuous?: boolean;
  /** Número de hipóteses por segmento (maior em modo wake word). */
  maxAlternatives?: number;
}

export class VoiceRecognizer {
  private rec: RecognitionLike | null = null;

  start(callbacks: VoiceListenCallbacks, options?: VoiceListenOptions): boolean {
    const Ctor = ctor();
    if (!Ctor) return false;
    this.stop();
    const rec = new Ctor();
    rec.lang = 'pt-PT';
    rec.interimResults = true;
    rec.continuous = options?.continuous ?? false;
    rec.maxAlternatives = options?.maxAlternatives ?? 1;
    rec.onresult = (event) => {
      if (this.rec !== rec) return;
      // Janela rolante dos últimos resultados para apanhar "assistente" + "kima"
      // mesmo quando o Chrome parte a frase entre dois segmentos.
      const windowStart = Math.max(0, event.resultIndex - 2);
      let windowTranscript = '';
      for (let w = windowStart; w < event.results.length; w += 1) {
        const piece = event.results[w]?.[0]?.transcript;
        if (piece) windowTranscript += `${piece} `;
      }
      windowTranscript = windowTranscript.trim();

      let interim = '';
      const interimAlts: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const alt = result[0];
        if (!alt) continue;
        const alts: string[] = [];
        const altCount = Math.min(rec.maxAlternatives, (result as { length?: number }).length ?? 1);
        for (let a = 0; a < altCount; a += 1) {
          const text = result[a]?.transcript?.trim();
          if (text) alts.push(text);
        }
        if (result.isFinal) {
          const text = alt.transcript.trim();
          const confidence = alt.confidence || 0;
          callbacks.onResult?.({
            transcript: text,
            alternatives: alts,
            windowTranscript,
            isFinal: true,
            confidence,
          });
          callbacks.onFinal(text, confidence);
        } else {
          interim += `${alt.transcript} `;
          interimAlts.push(...alts);
        }
      }
      const cleanInterim = interim.trim();
      if (cleanInterim) {
        callbacks.onResult?.({
          transcript: cleanInterim,
          alternatives: interimAlts,
          windowTranscript,
          isFinal: false,
          confidence: 0,
        });
        callbacks.onInterim(cleanInterim);
      }
    };
    rec.onstart = () => {
      if (this.rec !== rec) return;
      callbacks.onStart?.();
    };
    rec.onerror = (event) => {
      if (this.rec !== rec) return;
      callbacks.onError?.(event.error);
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      callbacks.onEnd?.();
    };
    this.rec = rec;
    try {
      rec.start();
      return true;
    } catch {
      this.rec = null;
      return false;
    }
  }

  stop(): void {
    const rec = this.rec;
    this.rec = null;
    if (!rec) return;
    // Desliga handlers antes de parar para evitar eventos atrasados (ex.: StrictMode / cliques rápidos).
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      // abort() liberta o microfone imediatamente no Chrome/Edge para handoff limpo.
      if (typeof rec.abort === 'function') rec.abort();
      else rec.stop();
    } catch {
      /* já parado */
    }
  }
}
