import { normalizeText, type AssistantIntent } from '../assistant/engine';
import { canView, type Permissions } from '../permissions';
import { INTENT_CATALOG } from './intentCatalog';

/**
 * Classificador de reserva BM25 sobre os exemplos do catálogo.
 * Papel (plano §6, versão sem treino offline): só actua quando as regras
 * primárias de `classifyQuery` não encontram intenção — nunca as substitui.
 * shortcut: sem pesos aprendidos; quando houver dataset rotulado ≥2 320 frases,
 * trocar a pontuação TF-IDF por LogReg esparso treinado (mesmo contrato).
 */

export interface CatalogMatch {
  intent: AssistantIntent;
  label: string;
  score: number;
  confidence: number; // 0..1 (margem top1/top2 + força absoluta)
}

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'o', 'a', 'os', 'as', 'um', 'uma', 'e', 'que', 'qual', 'quais', 'quem', 'este', 'esta', 'isto', 'isso']);

function tokens(text: string): string[] {
  return normalizeText(text)
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

// Índice construído uma vez: tf por intenção + df global.
interface IndexEntry {
  intent: AssistantIntent;
  tf: Map<string, number>;
  length: number;
}
let INDEX: IndexEntry[] | null = null;
let DF = new Map<string, number>();

function buildIndex(): { entries: IndexEntry[]; avgLen: number } {
  if (INDEX) {
    const avgLen = INDEX.reduce((s, e) => s + e.length, 0) / Math.max(1, INDEX.length);
    return { entries: INDEX, avgLen };
  }
  DF = new Map();
  INDEX = (Object.entries(INTENT_CATALOG) as [AssistantIntent, (typeof INTENT_CATALOG)[AssistantIntent]][]).map(
    ([intent, entry]) => {
      const tf = new Map<string, number>();
      let length = 0;
      for (const example of entry.examples) {
        const seen = new Set<string>();
        for (const token of tokens(example)) {
          tf.set(token, (tf.get(token) ?? 0) + 1);
          length += 1;
          if (!seen.has(token)) {
            seen.add(token);
            DF.set(token, (DF.get(token) ?? 0) + 1);
          }
        }
      }
      return { intent, tf, length: Math.max(1, length) };
    },
  );
  const avgLen = INDEX.reduce((s, e) => s + e.length, 0) / Math.max(1, INDEX.length);
  return { entries: INDEX, avgLen };
}

const K1 = 1.2;
const B = 0.75;

/** Melhor intenção para `text` entre as permitidas; null se nada for convincente. */
export function classifyByCatalog(
  text: string,
  permissions: Permissions,
  minConfidence = 0.45,
): CatalogMatch | null {
  const query = tokens(text);
  if (query.length === 0) return null;
  const { entries, avgLen } = buildIndex();
  const n = entries.length;
  const scores: { intent: AssistantIntent; score: number }[] = [];

  for (const entry of entries) {
    if (!canView(permissions, INTENT_CATALOG[entry.intent].module)) continue;
    let score = 0;
    for (const token of query) {
      const tf = entry.tf.get(token);
      if (!tf) continue;
      const df = DF.get(token) ?? 1;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      const denom = tf + K1 * (1 - B + (B * entry.length) / avgLen);
      score += idf * ((tf * (K1 + 1)) / denom);
    }
    if (score > 0) scores.push({ intent: entry.intent, score });
  }
  if (scores.length === 0) return null;
  scores.sort((a, b) => b.score - a.score);
  const top = scores[0];
  const second = scores[1]?.score ?? 0;
  const margin = top.score > 0 ? 1 - second / top.score : 0;
  // Confiança heurística calibrada nos testes: exemplo literal -> alta.
  const coverage = Math.min(1, top.score / 6);
  const confidence = Math.round((0.55 * coverage + 0.45 * margin) * 100) / 100;
  if (confidence < minConfidence) return null;
  return {
    intent: top.intent,
    label: INTENT_CATALOG[top.intent].label,
    score: top.score,
    confidence,
  };
}
