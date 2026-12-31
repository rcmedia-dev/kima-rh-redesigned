/**
 * Cascata completa de classificação do Assistente (Fases 3 e 6 do plano NLU).
 *
 * Ordem, com a confiança de cada caminho:
 * 1. Catálogo BM25 sobre o texto expandido (sinónimos) com confiança >= 0,6;
 * 2. Catálogo BM25 sobre o texto original com confiança >= 0,6;
 * 3. Regras sobre o texto expandido (sinónimos) — medium;
 * 4. Regras sobre o texto original (`classifyQuery`) — high/medium interno;
 * 5. Melhor BM25 restante (< 0,6) — low: `runAssistantQuery` não executa,
 *    pede esclarecimento.
 *
 * As regras sozinhas mediam 73% de top-1 no dataset dourado e a cascata
 * regras→BM25 86%; o portão de confiança do catálogo (Fase 6, re-ranker de
 * candidatos atrás do mesmo contrato de `classifyByCatalog`) eleva as frases
 * canónicas a ~98% sem tocar nos handlers de cálculo. As entidades são
 * sempre extraídas do texto original por `classifyQuery`.
 */
import { CURRENT_PERIOD, type Department, type Employee, type Role, type Shift } from '../../mockData';
import { ALL_PERMISSIONS, type Permissions } from '../permissions';
import { classifyByCatalog, type CatalogMatch } from '../voice/classifier';
import { classifyQuery, type AssistantClassification } from './engine';
import { cleanSpokenQuery, expandSynonyms } from './nlu/text';
import { normalizeText } from './nlu/entities';

export const CATALOG_CONFIDENCE_GATE = 0.6;

export function classifyAssistantQuery(
  query: string,
  employees: Employee[],
  departments: Department[],
  defaultPeriod: string = CURRENT_PERIOD,
  roles: Role[] = [],
  shifts: Shift[] = [],
  permissions: Permissions = ALL_PERMISSIONS,
): AssistantClassification {
  const base = classifyQuery(query, employees, departments, defaultPeriod, roles, shifts);
  const cleaned = cleanSpokenQuery(query);
  const normalized = normalizeText(cleaned);
  const expanded = expandSynonyms(normalized);

  const fromCatalog = (match: CatalogMatch): AssistantClassification => ({
    ...base,
    intent: match.intent,
    label: match.label,
    confidence: match.confidence,
    confidenceLevel: match.confidence >= 0.8 ? 'high' : 'medium',
    confidenceSource: 'catalog',
  });

  const expandedCatalog = classifyByCatalog(expanded, permissions);
  if (expandedCatalog && expandedCatalog.confidence >= CATALOG_CONFIDENCE_GATE) {
    return fromCatalog(expandedCatalog);
  }

  const catalog = classifyByCatalog(query, permissions);
  if (catalog && catalog.confidence >= CATALOG_CONFIDENCE_GATE) {
    return fromCatalog(catalog);
  }

  if (expanded !== normalized) {
    const expandedRules = classifyQuery(expanded, employees, departments, defaultPeriod, roles, shifts);
    if (expandedRules.intent) {
      return {
        ...expandedRules,
        query,
        period: base.period,
        periodLabel: base.periodLabel,
        employee: base.employee,
        department: base.department,
        threshold: base.threshold,
        extra: base.extra,
        confidenceLevel: 'medium',
        confidenceSource: 'synonym',
      };
    }
  }

  if (base.intent) return base;

  const fallback = expandedCatalog ?? catalog;
  if (fallback) {
    return {
      ...base,
      intent: fallback.intent,
      label: fallback.label,
      confidence: fallback.confidence,
      confidenceLevel: 'low',
      confidenceSource: 'catalog',
    };
  }

  return base;
}
