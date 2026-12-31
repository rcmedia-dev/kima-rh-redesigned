import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { AlertTriangle, CheckCircle2, Loader2, Mic, MicOff, Send, Smartphone } from 'lucide-react';
import { getDeviceId } from '../lib/device';
import { requireSupabase, SUPABASE_CONFIGURED } from '../lib/supabase/client';
import {
  COMPANION_CHANNEL_PREFIX,
  loadCompanionSession,
  redeemPairing,
  touchPairing,
  type CompanionSession,
} from '../lib/companion/pairing';
import { isSpeechSupported, VoiceRecognizer } from '../lib/voice/speech';
import './companion.css';

interface CompanionMobileProps {
  /** Código do QR (`#/companion?pair=...`), quando a página foi aberta pelo QR. */
  token: string | null;
  userEmail: string;
  /** Volta à app normal (painel ou portal). */
  onExit: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'bot' | 'error';
  text: string;
}

type Status = 'connecting' | 'ready' | 'error';

interface PendingResult {
  resolve: (value: { ok: boolean; text: string }) => void;
  timer: number;
}

const RESULT_TIMEOUT_MS = 20000;

export default function CompanionMobile({ token, userEmail, onExit }: CompanionMobileProps) {
  const [session, setSession] = useState<CompanionSession | null>(null);
  const [status, setStatus] = useState<Status>('connecting');
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [micNote, setMicNote] = useState('');
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pendingRef = useRef<Map<string, PendingResult>>(new Map());
  const recognizerRef = useRef<VoiceRecognizer | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const speechSupported = isSpeechSupported();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy]);

  useEffect(() => {
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    const supabase = SUPABASE_CONFIGURED ? requireSupabase() : null;

    setStatus('connecting');
    setError('');

    const start = async () => {
      if (!supabase) {
        setStatus('error');
        setError('O acesso online não está configurado nesta instalação.');
        return;
      }
      try {
        await supabase.realtime.setAuth();
        let stored: CompanionSession | null = null;
        if (token) {
          stored = await redeemPairing(token, getDeviceId());
          if (!stored) {
            if (cancelled) return;
            setStatus('error');
            setError('Código inválido ou expirado. Gere um novo QR no computador.');
            return;
          }
          // O código é de uso único: sai do URL para não ser reutilizado num refresh.
          try {
            window.history.replaceState(null, '', '#/companion');
          } catch {
            // Sem histórico: o efeito de redeem já marcou o código como usado.
          }
        } else {
          stored = loadCompanionSession();
        }
        if (cancelled) return;
        if (!stored) {
          setStatus('error');
          setError(
            'Este telemóvel ainda não está ligado. No computador, abra Configurações → Telemóvel e leia o QR.',
          );
          return;
        }
        setSession(stored);

        const alive = await touchPairing(stored);
        if (cancelled) return;
        if (!alive) {
          setStatus('error');
          setError('A ligação expirou ou foi desligada. Leia um novo QR no computador.');
          return;
        }

        channel = supabase
          .channel(`${COMPANION_CHANNEL_PREFIX}${stored.pairId}`, {
            config: { private: true, broadcast: { self: false } },
          })
          .on('broadcast', { event: 'result' }, (message) => {
            const payload = (message as { payload?: { reqId?: unknown; ok?: unknown; text?: unknown } })
              ?.payload;
            if (!payload || typeof payload.reqId !== 'string') return;
            const pending = pendingRef.current.get(payload.reqId);
            if (!pending) return;
            pendingRef.current.delete(payload.reqId);
            window.clearTimeout(pending.timer);
            pending.resolve({
              ok: payload.ok !== false,
              text: typeof payload.text === 'string' ? payload.text : '',
            });
          })
          .subscribe((state, err) => {
            if (cancelled) return;
            if (state === 'SUBSCRIBED') {
              setStatus('ready');
              setError('');
            } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
              setStatus('error');
              setError('Sem ligação ao computador. Confirme que o Kima RH está aberto lá e tente outra vez.');
              console.warn('[Companheiro] canal indisponível.', err);
            }
          });
        channelRef.current = channel;
      } catch (cause) {
        if (cancelled) return;
        setStatus('error');
        setError(cause instanceof Error ? cause.message : 'Não foi possível ligar ao computador.');
      }
    };

    void start();

    return () => {
      cancelled = true;
      recognizerRef.current?.stop();
      recognizerRef.current = null;
      for (const pending of pendingRef.current.values()) {
        window.clearTimeout(pending.timer);
        pending.resolve({ ok: false, text: 'Ligação interrompida.' });
      }
      pendingRef.current.clear();
      channelRef.current = null;
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [token]);

  const sendText = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      const channel = channelRef.current;
      if (!text || !session || !channel || status !== 'ready' || busy) return;
      setInput('');
      setInterim('');
      setMicNote('');
      setBusy(true);
      const reqId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const userMessage: ChatMessage = { id: `${reqId}-u`, role: 'user', text };
      setMessages((prev) => [...prev, userMessage]);

      const response = await new Promise<{ ok: boolean; text: string }>((resolve) => {
        const timer = window.setTimeout(() => {
          pendingRef.current.delete(reqId);
          resolve({
            ok: false,
            text: 'O computador não respondeu a tempo. Confirme que está ligado com o Kima RH aberto.',
          });
        }, RESULT_TIMEOUT_MS);
        pendingRef.current.set(reqId, { resolve, timer });
        void channel.send({
          type: 'broadcast',
          event: 'command',
          payload: { reqId, text, secret: session.secret },
        });
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `${reqId}-b`,
          role: response.ok ? 'bot' : 'error',
          text: response.text || (response.ok ? 'Pedido concluído.' : 'Sem resposta do computador.'),
        },
      ]);
      setBusy(false);
      void touchPairing(session);
    },
    [session, status, busy],
  );

  const toggleMic = () => {
    if (!speechSupported || status !== 'ready' || busy) return;
    if (listening) {
      recognizerRef.current?.stop();
      setListening(false);
      return;
    }
    setMicNote('');
    const recognizer = new VoiceRecognizer();
    recognizerRef.current = recognizer;
    const started = recognizer.start({
      onInterim: (text) => setInterim(text),
      onFinal: (text) => {
        setListening(false);
        setInterim('');
        void sendText(text);
      },
      onError: (code) => {
        setListening(false);
        setMicNote(
          code === 'not-allowed'
            ? 'Microfone recusado. Autorize o acesso e tente outra vez.'
            : code === 'no-speech'
              ? 'Não ouvi nada. Fale mais perto do microfone.'
              : 'Não consegui transcrever. Tente de novo ou escreva.',
        );
      },
      onEnd: () => setListening(false),
    });
    if (started) setListening(true);
    else setMicNote('Não foi possível ligar o microfone. Escreva o pedido.');
  };

  return (
    <div className="cmp-page">
      <header className="cmp-head">
        <div className="cmp-brand">
          <span className="cmp-logo" aria-hidden="true">
            <Smartphone size={18} />
          </span>
          <div>
            <h1>Companheiro Kima</h1>
            <p>{userEmail}</p>
          </div>
        </div>
        <button type="button" className="cmp-link" onClick={onExit}>
          Abrir app
        </button>
      </header>

      <div
        className={`cmp-status${status === 'error' ? ' is-error' : status === 'ready' ? ' is-ready' : ''}`}
        role="status"
      >
        {status === 'connecting' && (
          <>
            <Loader2 size={15} className="cmp-spin" aria-hidden="true" /> A ligar ao computador…
          </>
        )}
        {status === 'ready' && (
          <>
            <CheckCircle2 size={15} aria-hidden="true" /> Ligado ao computador
          </>
        )}
        {status === 'error' && (
          <>
            <AlertTriangle size={15} aria-hidden="true" /> Sem ligação
          </>
        )}
      </div>

      {status === 'error' && error ? (
        <div className="cmp-error" role="alert">
          {error}
        </div>
      ) : null}

      <main className="cmp-chat" aria-live="polite">
        {messages.length === 0 && status === 'ready' ? (
          <div className="cmp-empty">
            <Smartphone size={26} aria-hidden="true" />
            <p>Fale ou escreva o pedido. A resposta e a ação acontecem no computador.</p>
          </div>
        ) : null}
        {messages.map((message) => (
          <div key={message.id} className={`cmp-bubble cmp-${message.role}`}>
            {message.text}
          </div>
        ))}
        {busy ? (
          <div className="cmp-bubble cmp-bot cmp-typing" aria-label="A aguardar resposta">
            <span />
            <span />
            <span />
          </div>
        ) : null}
        <div ref={bottomRef} />
      </main>

      {interim ? <div className="cmp-interim">“{interim}”</div> : null}
      {micNote ? <div className="cmp-note">{micNote}</div> : null}

      <form
        className="cmp-inputbar"
        onSubmit={(event) => {
          event.preventDefault();
          void sendText(input);
        }}
      >
        <button
          type="button"
          className={`cmp-mic${listening ? ' is-on' : ''}`}
          onClick={toggleMic}
          disabled={!speechSupported || status !== 'ready' || busy}
          aria-label={listening ? 'Parar de falar' : 'Falar o pedido'}
          title={
            speechSupported
              ? listening
                ? 'Parar de falar'
                : 'Falar o pedido'
              : 'Ditado por voz não disponível neste navegador'
          }
        >
          {listening ? <MicOff size={20} /> : <Mic size={20} />}
        </button>
        <input
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={status === 'ready' ? 'Escreva o pedido…' : 'A ligar…'}
          disabled={status !== 'ready' || busy}
          aria-label="Pedido para o assistente"
          autoComplete="off"
        />
        <button
          type="submit"
          className="cmp-send"
          disabled={status !== 'ready' || busy || !input.trim()}
          aria-label="Enviar pedido"
        >
          <Send size={18} />
        </button>
      </form>

      {!speechSupported ? (
        <p className="cmp-hint">
          O ditado por voz não está disponível neste navegador. Use o microfone do teclado ou
          escreva o pedido.
        </p>
      ) : null}
    </div>
  );
}
