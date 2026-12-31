import { normalizeText } from '../assistant/engine';
import { canView, type Permissions } from '../permissions';
import { INTENT_CATALOG } from './intentCatalog';
import { normalizeVoiceText } from './normalizer';

export interface CommandSuggestion {
  phrase: string;
  label: string;
  score: number;
}

const STOP = new Set([
  'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'e', 'ou',
  'que', 'me', 'te', 'se', 'por', 'para', 'pra', 'com', 'este',
  'esta', 'isto', 'isso', 'aqui', 'la', 'vai', 'ver', 'pode', 'podes',
  'quero', 'queria', 'gostava', 'diz', 'diga', 'mostra', 'mostrar',
]);

function contentTokens(text: string): string[] {
  return normalizeText(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

function bigrams(text: string): Set<string> {
  const clean = normalizeText(text).replace(/[^a-z0-9]/g, '');
  const set = new Set<string>();
  for (let i = 0; i < clean.length - 1; i += 1) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

function diceSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let hits = 0;
  for (const item of a) {
    if (b.has(item)) hits += 1;
  }
  return (2 * hits) / (a.size + b.size);
}

function scorePair(queryRaw: string, queryTokens: string[], queryBi: Set<string>, candidate: string): number {
  const candNorm = normalizeText(candidate);
  const queryNorm = normalizeText(queryRaw);
  if (!candNorm || !queryNorm) return 0;

  // Cobertura de tokens (com tolerância a prefixo / erro de 1–2 letras do STT).
  const candTokens = contentTokens(candidate);
  let tokenHits = 0;
  for (const qt of queryTokens) {
    const matched = candTokens.some(
      (ct) =>
        ct === qt ||
        (qt.length >= 3 && ct.startsWith(qt.slice(0, Math.min(4, qt.length)))) ||
        (ct.length >= 3 && qt.startsWith(ct.slice(0, Math.min(4, ct.length)))),
    );
    if (matched) tokenHits += 1;
  }
  const tokenScore = queryTokens.length > 0 ? tokenHits / queryTokens.length : 0;

  // Similaridade por bigramas (ajuda quando o STT deforma palavras).
  const biScore = diceSimilarity(queryBi, bigrams(candidate));

  // Penaliza ligeiramente candidatos sem qualquer palavra em comum se o texto for longo.
  const exactBonus = candNorm.includes(queryNorm) || queryNorm.includes(candNorm) ? 0.25 : 0;
  return 0.58 * tokenScore + 0.42 * biScore + exactBonus;
}

/**
 * Sugere a função mais próxima da app de acordo com o contexto do ecrã actual
 * e o catálogo de intenções permitidas para o utilizador.
 */
export function suggestClosestCommand(
  rawText: string,
  screenHints: string[],
  permissions: Permissions,
  minScore = 0.24,
): CommandSuggestion | null {
  const query = normalizeVoiceText((rawText || '').trim());
  if (!query || query.length < 3) return null;

  const queryTokens = contentTokens(query);
  const queryBi = bigrams(query);
  const seen = new Set<string>();
  let best: CommandSuggestion | null = null;

  const consider = (phrase: string, label: string, boost: number) => {
    const key = normalizeText(phrase);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const score = scorePair(query, queryTokens, queryBi, phrase) + boost;
    if (!best || score > best.score) {
      best = { phrase, label, score };
    }
  };

  // 1) Dicas do ecrã actual recebem prioridade contextual.
  for (const hint of screenHints) {
    consider(hint, 'Neste ecrã', 0.22);
  }

  // 2) Exemplos canónicos do catálogo (filtrados por permissão).
  for (const entry of Object.values(INTENT_CATALOG)) {
    if (!canView(permissions, entry.module)) continue;
    for (const example of entry.examples) {
      consider(example, entry.label, 0);
    }
  }

  if (!best || (best as CommandSuggestion).score < minScore) return null;
  return best;
}

export type ConfirmationReply = 'yes' | 'no' | 'other';

const YES_RE =
  /^(?:s+i+m+|isso|isso mesmo|e isso|exato|exacto|correto|correcto|certo|claro|confirmo|confirma|pode ser|pode|executa|executar|ok|okay|ta bem|esta bem|bora|avanca|vai|yes|yeah|yup|sim por favor|com certeza|afirmativo)\b/i;

const NO_RE =
  /^(?:n+a+o+|nao obrigado|nop|nope|errado|negativo|outra coisa|nada disso|nao e isso|cancelar|cancela|no|espera|repete|repetir|de novo)\b/i;

/** Classifica a resposta curta do utilizador a uma pergunta de confirmação. */
export function parseConfirmation(transcript: string): ConfirmationReply {
  const norm = normalizeText(transcript)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return 'other';
  // Respostas curtas com "não" têm prioridade se começarem por negação.
  if (NO_RE.test(norm) && norm.split(' ').length <= 5) return 'no';
  if (YES_RE.test(norm) && norm.split(' ').length <= 5) return 'yes';
  return 'other';
}
