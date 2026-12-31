/**
 * Pré-processamento central de texto para síntese de voz (TTS) em Português de Angola.
 * Mantém o texto visual (`originalText`) intacto na interface e transforma apenas a
 * cópia enviada ao motor de voz (`speechText`).
 */

const UNITS = [
  'zero', 'um', 'dois', 'três', 'quatro', 'cinco',
  'seis', 'sete', 'oito', 'nove', 'dez', 'onze',
  'doze', 'treze', 'catorze', 'quinze', 'dezasseis',
  'dezassete', 'dezoito', 'dezanove',
];

const TENS = [
  '', '', 'vinte', 'trinta', 'quarenta', 'cinquenta',
  'sessenta', 'setenta', 'oitenta', 'noventa',
];

const HUNDREDS = [
  '', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos',
  'seiscentos', 'setecentos', 'oitocentos', 'novecentos',
];

function integerBelow1000(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(HUNDREDS[h]);
  if (rest > 0) {
    if (rest < 20) {
      parts.push(UNITS[rest]);
    } else {
      const t = Math.floor(rest / 10);
      const u = rest % 10;
      parts.push(u > 0 ? `${TENS[t]} e ${UNITS[u]}` : TENS[t]);
    }
  }
  return parts.join(' e ');
}

/** Converte um inteiro não negativo (até 999.999.999.999) em palavras PT-AO. */
export function numberToPortugueseWords(value: number): string {
  if (!Number.isFinite(value)) return '';
  if (value < 0) return `menos ${numberToPortugueseWords(Math.abs(value))}`;
  const n = Math.floor(value);
  if (n === 0) return 'zero';
  if (n < 1000) return integerBelow1000(n);

  const scales: { div: number; singular: string; plural: string }[] = [
    { div: 1_000_000_000, singular: 'mil milhões', plural: 'mil milhões' },
    { div: 1_000_000, singular: 'um milhão', plural: 'milhões' },
    { div: 1_000, singular: 'mil', plural: 'mil' },
  ];

  let remaining = n;
  const parts: string[] = [];

  for (const scale of scales) {
    const chunk = Math.floor(remaining / scale.div);
    if (chunk === 0) continue;
    remaining %= scale.div;
    if (scale.div === 1_000 && chunk === 1) {
      parts.push('mil');
    } else if (scale.div === 1_000_000 && chunk === 1) {
      parts.push(scale.singular);
    } else {
      parts.push(`${integerBelow1000(chunk)} ${scale.plural}`);
    }
  }

  if (remaining > 0) {
    const useAnd =
      parts.length > 0 && (remaining < 100 || remaining % 100 === 0);
    parts.push(`${useAnd ? 'e ' : ''}${integerBelow1000(remaining)}`);
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Resolve formas flexionais entre parênteses sem ler os parênteses em voz alta.
 * Quando existe um número imediatamente antes:
 *   - "1 pedido(s)" -> "1 pedido"
 *   - "3 pedido(s)" -> "3 pedidos"
 *   - "1 colaborador(es)" -> "1 colaborador"
 *   - "2 colaborador(es)" -> "2 colaboradores"
 * Sem número anterior:
 *   - "mau(s)" -> "maus"
 *   - "aluno(a)" -> "aluna"
 *   - "senhor(a)" -> "senhora"
 *   - "utilizador(es)" -> "utilizadores"
 *   - "casa(s)" -> "casas"
 */
function expandInflectionalParentheses(text: string): string {
  // 1) Caso especial "-ção(ões)" / "-são(ões)" com ou sem número antes
  let out = text.replace(
    /(\b\d+\s+)?([\p{L}]+)(?:a|ã)o\(ões\)/giu,
    (_m, numPrefix: string | undefined, stem: string) => {
      const isSingular = numPrefix ? Number(numPrefix.trim()) === 1 : false;
      const prefix = numPrefix ?? '';
      return isSingular ? `${prefix}${stem}ão` : `${prefix}${stem}ões`;
    },
  );

  // 2) "-o(a)" / "-o(a)(s)": aluno(a) -> aluna, amigo(a) -> amiga
  out = out.replace(
    /([\p{L}]+)o\(a\)\(s\)/giu,
    (_m, stem: string) => `${stem}as`,
  );
  out = out.replace(
    /([\p{L}]+)o\(a\)/giu,
    (_m, stem: string) => `${stem}a`,
  );

  // 3) Com número imediatamente antes: "1 pedido(s) pendente(s)" -> singular; "3 pedido(s) pendente(s)" -> plural
  out = out.replace(
    /(\b\d+)\s+([\p{L}]+)\((es|as|os|s|a|e)\)(?:\s+([\p{L}]+)\((es|as|os|s|a|e)\))?/giu,
    (
      _m,
      numStr: string,
      w1: string,
      s1: string,
      w2: string | undefined,
      s2: string | undefined,
    ) => {
      const isSingular = Number(numStr) === 1;
      const first = isSingular ? w1 : `${w1}${s1}`;
      if (!w2 || !s2) return `${numStr} ${first}`;
      const second = isSingular ? w2 : `${w2}${s2}`;
      return `${numStr} ${first} ${second}`;
    },
  );

  // 4) Sem número antes: "mau(s)" -> "maus", "senhor(a)" -> "senhora", "utilizador(es)" -> "utilizadores"
  out = out.replace(
    /([\p{L}]+)\((es|as|os|s|a|e)\)/giu,
    (_m, word: string, suffix: string) => `${word}${suffix}`,
  );

  // 5) Parênteses editoriais residuais -> pausa natural com vírgula (nunca lê parênteses)
  out = out
    .replace(/\(\s*\)/g, '')
    .replace(/\s*\(([^()]*)\)\s*/g, (_m, inner: string) => {
      const trimmed = inner.trim();
      return trimmed ? `, ${trimmed}, ` : ' ';
    });

  return out;
}

/** Converte abreviaturas, siglas de RH e unidades para forma falável PT-AO. */
function expandAbbreviations(text: string): string {
  return text
    .replace(/\bp\.p\./gi, 'pontos percentuais')
    .replace(/\bn\.º\s*/gi, 'número ')
    .replace(/\bnº\s*/gi, 'número ')
    .replace(/\bs\/\s*/gi, 'sem ')
    .replace(/\bc\/\s*/gi, 'com ')
    .replace(/\bvs\.?(?=\s|$)/gi, 'versus')
    .replace(/\bex\.(?=\s|$)/gi, 'por exemplo')
    .replace(/\betc\.(?=\s|$)/gi, 'etcétera')
    .replace(/\bobs\.(?=\s|$)/gi, 'observações')
    .replace(/\bdocs\.(?=\s|$)/gi, 'documentos')
    .replace(/\bdepto?\.?(?=\s|$)/gi, 'departamento')
    .replace(/\bprof\.(?=\s|$)/gi, 'profissional')
    .replace(/\bemerg\.(?=\s|$)/gi, 'emergência')
    .replace(/\brasc\.(?=\s|$)/gi, 'rascunho')
    .replace(/\bapr\.(?=\s|$)/gi, 'aprovado')
    .replace(/\best\.(?=\s|$)/gi, 'estimativa')
    .replace(/\b(\d+)\s*min\b/gi, (_m, n: string) =>
      Number(n) === 1 ? '1 minuto' : `${n} minutos`,
    )
    .replace(/\b(\d+)\s*h\b/gi, (_m, n: string) =>
      Number(n) === 1 ? '1 hora' : `${n} horas`,
    )
    .replace(/\b(\d+)\s*d\b/gi, (_m, n: string) =>
      Number(n) === 1 ? '1 dia' : `${n} dias`,
    )
    // Moeda angolana
    .replace(/\b(\d[\d.\s]*)\s*(?:AOA|Kzs?|kz)\b/g, (_m, num: string) => {
      const clean = num.replace(/[.\s]/g, '');
      const val = Number(clean);
      return val === 1 ? `${num.trim()} kwanza` : `${num.trim()} kwanzas`;
    })
    .replace(/\b(?:AOA|Kzs)\b/g, 'kwanzas')
    .replace(/\bKz\b/g, 'kwanza')
    // Siglas frequentes do domínio RH (soletradas de forma limpa)
    .replace(/\bINSS\b/g, 'I N S S')
    .replace(/\bIRT\b/g, 'I R T')
    .replace(/\bNIF\b/g, 'N I F')
    .replace(/\bNISS\b/g, 'N I S S')
    .replace(/\bBI\b/g, 'B I');
}

/** Trata símbolos matemáticos e separadores visuais. */
function expandSymbols(text: string): string {
  return text
    .replace(/≤|<=/g, ' menor ou igual a ')
    .replace(/≥|>=/g, ' maior ou igual a ')
    .replace(/>/g, ' maior que ')
    .replace(/</g, ' menor que ')
    .replace(/±/g, ' mais ou menos ')
    .replace(/×/g, ' vezes ')
    .replace(/=/g, ' igual a ')
    .replace(/\+(\d)/g, 'mais $1')
    .replace(/(\d+(?:[.,]\d+)?)\s*%/g, '$1 por cento')
    .replace(/(\d+)\s*\/\s*(\d+)/g, '$1 de $2')
    .replace(/[·•|—–]+/g, ', ');
}

/** Converte números (incluindo separadores de milhar PT e decimais) em palavras. */
function expandNumbers(text: string): string {
  // Decimais com vírgula: 12,5 -> doze vírgula cinco
  let out = text.replace(/\b(\d{1,3}(?:\.\d{3})+|\d+),(\d+)\b/g, (_m, intPart: string, decPart: string) => {
    const intVal = Number(intPart.replace(/\./g, ''));
    const decDigits = decPart
      .split('')
      .map((d) => UNITS[Number(d)] ?? d)
      .join(' ');
    return `${numberToPortugueseWords(intVal)} vírgula ${decDigits}`;
  });

  // Inteiros com separador de milhar PT: 1.250.000 -> um milhão duzentos e cinquenta mil
  out = out.replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (match) => {
    const val = Number(match.replace(/\./g, ''));
    return numberToPortugueseWords(val);
  });

  // Inteiros simples: 3 -> três, 45 -> quarenta e cinco
  out = out.replace(/\b\d+\b/g, (match) => {
    if (match.length > 12) return match; // evita códigos/IBANs muito longos
    const val = Number(match);
    return numberToPortugueseWords(val);
  });

  return out;
}

/** Limpeza final de espaços e pontuação para leitura fluida. */
function cleanupPunctuation(text: string): string {
  return text
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,+/g, ', ')
    .replace(/,\s*\./g, '.')
    .replace(/\.\s*,/g, '. ')
    .replace(/^\s*,\s*/, '')
    .replace(/\s*,\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Normaliza qualquer texto Markdown/UI para leitura natural pelo motor TTS (PT-AO).
 * Use sempre `originalText` para exibição visual e `speechText = normalizeTextForSpeech(originalText)`
 * apenas no envio ao `SpeechSynthesisUtterance`.
 */
export function normalizeTextForSpeech(originalText: string): string {
  if (!originalText) return '';
  let speechText = originalText
    // Remove marcação Markdown sem perder conteúdo
    .replace(/\*\*/g, '')
    .replace(/[#>`*_~]/g, '')
    // Mantém apenas as 2 primeiras frases para respostas faladas objectivas
    .replace(/\s+/g, ' ')
    .trim();

  const sentences = speechText.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim());
  if (sentences && sentences.length > 2) {
    speechText = sentences.slice(0, 2).join(' ');
  }

  speechText = expandInflectionalParentheses(speechText);
  speechText = expandAbbreviations(speechText);
  speechText = expandSymbols(speechText);
  speechText = expandNumbers(speechText);
  speechText = cleanupPunctuation(speechText);

  return speechText.slice(0, 420);
}
