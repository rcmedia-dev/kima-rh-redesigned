import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { isSpeechSupported, VoiceRecognizer } from '../lib/voice/speech';
import { stopSpeaking } from '../lib/voice/speak';
import { VOICE_CONFIG } from '../lib/voice/session';

interface VoiceMicButtonProps {
  disabled?: boolean;
  /** Texto parcial enquanto fala (para pré-visualização no campo). */
  onInterim?: (text: string) => void;
  /** Transcrição final; `confidence` do STT decide auto-envio no pai. */
  onFinal: (text: string, confidence: number) => void;
}

/**
 * Push-to-talk (Fase 0 do plano): clique começa, clique seguinte ou fim da
 * frase terminam. Sem suporte (Firefox/WebView2) fica visível mas inactivo,
 * com explicação — nunca simula escuta.
 */
export function VoiceMicButton({ disabled, onInterim, onFinal }: VoiceMicButtonProps) {
  const supported = isSpeechSupported();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognizerRef = useRef<VoiceRecognizer | null>(null);
  const callbacksRef = useRef({ onInterim, onFinal });
  callbacksRef.current = { onInterim, onFinal };

  useEffect(
    () => () => {
      recognizerRef.current?.stop();
    },
    [],
  );

  const toggle = () => {
    if (disabled || !supported) return;
    if (listening) {
      recognizerRef.current?.stop();
      setListening(false);
      return;
    }
    stopSpeaking();
    setError(null);
    const recognizer = new VoiceRecognizer();
    recognizerRef.current = recognizer;
    const started = recognizer.start({
      onInterim: (text) => callbacksRef.current.onInterim?.(text),
      onFinal: (text, confidence) => {
        setListening(false);
        callbacksRef.current.onFinal(text, confidence);
      },
      onError: (code) => {
        setListening(false);
        setError(
          code === 'not-allowed'
            ? 'Microfone recusado. Autorize o acesso e tente de novo.'
            : code === 'no-speech'
              ? 'Não ouvi nada. Fale mais perto do microfone.'
              : 'Não consegui transcrever. Tente de novo ou escreva.',
        );
      },
      onEnd: () => setListening(false),
    });
    if (!started) {
      setError('Voz não suportada neste navegador. Escreva o pedido.');
      return;
    }
    setListening(true);
    window.setTimeout(() => {
      if (recognizerRef.current === recognizer) {
        recognizer.stop();
        setListening(false);
      }
    }, VOICE_CONFIG.commandTimeoutMs + 12_000);
  };

  const title = !supported
    ? 'Entrada por voz não suportada neste navegador — escreva o pedido'
    : listening
      ? 'A ouvir… clique para parar'
      : 'Falar com o Assistente Kima (pt-PT)';

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 4 }}>
      <button
        type="button"
        className="btn-ghost"
        onClick={toggle}
        disabled={disabled || !supported}
        aria-label={title}
        aria-pressed={listening}
        title={error ?? title}
        style={
          listening
            ? { borderColor: 'var(--brand)', color: 'var(--brand-ink)', background: 'var(--brand-soft)' }
            : undefined
        }
      >
        {listening ? <Mic className="ic" aria-hidden="true" /> : <MicOff className="ic" aria-hidden="true" />}
        <span className="long">{listening ? 'A ouvir…' : 'Falar'}</span>
      </button>
      {error && (
        <span role="alert" style={{ fontSize: 11, color: 'var(--danger-ink, #be123c)', maxWidth: 220 }}>
          {error}
        </span>
      )}
    </span>
  );
}
