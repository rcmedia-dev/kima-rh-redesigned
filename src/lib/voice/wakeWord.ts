/**
 * Detecção leve de wake word sobre o texto devolvido pelo STT (`pt-PT`).
 * O reconhecedor nativo do browser frequentemente não conhece a palavra "kima"
 * e devolve aproximações fonéticas ("quima", "cima", "tema", "clima", "kim,a")
 * ou parte "assistente" / "kima" em segmentos consecutivos.
 */

export interface WakeMatch {
  matched: boolean;
  /** Comando dito logo a seguir à wake word, se existir. */
  command: string;
}

// Normaliza acentos para facilitar o match sem quebrar índices (texto de entrada em NFC).
function fold(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// "assistente" com tolerância leve a início cortado pelo STT ("ssistente", "asistente", "assistência").
const ASSIST_PREFIX = 'a?ssist(?:[ea]nt[ea]?s?|encia|e)';

// Variantes fonéticas comuns devolvidas pelo STT PT-PT para "kima".
// As aproximações genéricas ("clima", "tema", "queima", etc.) só disparam
// quando precedidas por "assistente", evitando falsos positivos em frases normais.
const KIMA_NEAR_ASSIST =
  '(?:kim[,\\s]+a|k[ií][,\\s]+m?a|k+i+m+a+|quima|queima|keima|kyma|kema|cima|tema|clima|lima|tima|rima|prima|pima|china|quina|quema|aquima|guima|gima|qui[,\\s]+ma|que[,\\s]+ma|k\\s+ma|kim|quim|qima|shima|schima|chima)';

const KIMA_EXACT = '(?:kima|quima|kyma|kiima|kim[,\\s]*a|k[ií],\\s*ma)';

const WAKE_WORD_RE = new RegExp(
  `\\b(?:${ASSIST_PREFIX}[\\s,.:;!?-]*(?:(?:o|a)[\\s,]+)?${KIMA_NEAR_ASSIST}|(?:oi|ola|ei|ok|okay|fala)[\\s,]+${KIMA_EXACT})\\b[\\s,.:;!?-]*`,
  'i',
);

export function matchWakeWord(transcript: string): WakeMatch {
  const raw = (transcript || '').normalize('NFC').trim();
  if (!raw) return { matched: false, command: '' };
  const folded = fold(raw);
  const match = WAKE_WORD_RE.exec(folded);
  if (!match) return { matched: false, command: '' };
  const afterIndex = match.index + match[0].length;
  const originalRest = raw.slice(Math.min(afterIndex, raw.length));
  const cleaned = originalRest.replace(/^[\s,.:;!?-]+/, '').trim();
  return { matched: true, command: cleaned };
}

/** Testa múltiplas alternativas / janela de transcrição e devolve o primeiro match. */
export function matchWakeWordAny(candidates: string[]): WakeMatch {
  for (const candidate of candidates) {
    const res = matchWakeWord(candidate);
    if (res.matched) return res;
  }
  return { matched: false, command: '' };
}

/**
 * Sinal sonoro muito discreto (2 notas suaves via Web Audio) para confirmar
 * activação mãos-livres. Falha em silêncio se o áudio não estiver disponível.
 */
export function playWakeChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    gain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.075); // E5
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.17);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    /* sem áudio: mantém apenas o feedback visual */
  }
}
