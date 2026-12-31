/**
 * Normalizador PT-AO para entrada por voz (e texto): remove a wake word,
 * corrige erros típicos de transcrição e converte números falados.
 * Conservador por desenho: texto já bem escrito passa quase intacto
 * (o classificador existente faz o resto com `normalizeText`).
 */

// Formas faladas da wake word que o STT costuma devolver.
const WAKE_RE =
  /^(?:ol[áa]|ei|bom dia|boa tarde|boa noite)?[,\s]*(?:assistente\s+)?(?:kima|quima|quimá|kimá)\b[,\s]*/i;

// Erros frequentes de STT em vocabulário de RH (chave normalizada -> forma certa).
const ASR_FIXES: Record<string, string> = {
  'salárioo': 'salário',
  folhade: 'folha de',
  'fériaslhe': 'férias',
  assiduidadee: 'assiduidade',
  'insss': 'inss',
  'irtt': 'irt',
  'kwanzas': 'kz',
  'kwanza': 'kz',
};

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, três: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quinze: 15, dezanove: 19, vinte: 20, trinta: 30, quarenta: 40,
  cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100,
};

const HUNDREDS: Record<string, number> = {
  duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500,
  seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
};

/** "cinquenta mil" -> "50000"; "duzentos mil kz" -> "200000 kz". */
function convertSpokenAmounts(text: string): string {
  return text.replace(/\b([\p{L}]+|\d{1,3})\s+mil\b/gui, (match, word: string) => {
    const key = word.toLowerCase();
    const base = /^\d+$/.test(word) ? Number(word) : (NUMBER_WORDS[key] ?? HUNDREDS[key]);
    return base !== undefined ? String(base * 1000) : match;
  });
}

/** Troca palavras-número isoladas por dígitos (só contextuais: limiares/dias). */
function convertSpokenNumbers(text: string): string {
  return text.replace(/[a-zà-ÿ]+/gi, (word) => {
    const value = NUMBER_WORDS[word.toLowerCase()];
    return value !== undefined ? String(value) : word;
  });
}

export function normalizeVoiceText(raw: string): string {
  let text = (raw || '').trim();
  if (!text) return text;
  text = text.replace(WAKE_RE, '').trim();
  text = convertSpokenAmounts(text);
  // Não converter números por extenso dentro de nomes próprios é impossível
  // sem contexto; limitar a conversão após marcadores quantitativos comuns.
  text = text.replace(
    /\b(mais de|acima de|superior a|pelo menos|menos de|até|ate)\s+([a-zà-ÿ]+)/gi,
    (_m, marker: string, word: string) => {
      const value = NUMBER_WORDS[word.toLowerCase()];
      return value !== undefined ? `${marker} ${value}` : `${marker} ${word}`;
    },
  );
  text = text.replace(/\b\d+\s*(?:kz|kzs)\b/gi, (m) => m.replace(/\s+/g, ' '));
  for (const [wrong, right] of Object.entries(ASR_FIXES)) {
    text = text.replace(new RegExp(`\\b${wrong}\\b`, 'gi'), right);
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}

/** Texto falável a partir do `lead` Markdown do assistente. */
export function toSpeechText(markdown: string): string {
  const clean = (markdown || '')
    .replace(/\*\*/g, '')
    .replace(/[#>`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sentences = clean.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim());
  const text = sentences && sentences.length > 2 ? sentences.slice(0, 2).join(' ') : clean;
  return text.slice(0, 300);
}

export { convertSpokenNumbers };
