/**
 * Normalização de linguagem natural do Assistente Kima (Fase 1 do plano NLU).
 *
 * Duas camadas, ambas conservadoras:
 * 1. `normalizeQuery` limpa a frase (minúsculas, acentos, pontuação, wake word,
 *    números falados e ruído típico de transcrição).
 * 2. `expandSynonyms` aproxima a frase informal do vocabulário que as regras de
 *    intenção já usam. Só corre quando as regras falham no texto original.
 *
 * Nenhuma camada substitui as regras: são uma segunda tentativa.
 */

/** Minúsculas, sem acentos, sem pontuação e com espaços simples. */
export function normalizeQuery(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s+%/.\-<>=]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const WAKE_RE =
  /^(?:ol[aá]|ei|bom dia|boa tarde|boa noite)?[,\s]*(?:assistente\s+)?(?:kima|quima|kim[aá])\b[,\s]*/i;

export const NUMBER_WORDS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quinze: 15, dezasseis: 16, dezassete: 17, dezoito: 18, dezanove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70,
  oitenta: 80, noventa: 90, cem: 100,
};

const HUNDRED_WORDS: Record<string, number> = {
  duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500,
  seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
};

/** Erros típicos de transcrição (chave já sem acentos, como normalizeQuery produz). */
const ASR_FIXES: Record<string, string> = {
  salarioo: 'salario',
  folhade: 'folha de',
  assiduidadee: 'assiduidade',
  insss: 'inss',
  irtt: 'irt',
  kwanza: 'kz',
  kwanzas: 'kz',
};

/** Remove a wake word e converte números falados em contextos de quantidade. */
export function cleanSpokenQuery(value: string): string {
  let text = normalizeQuery(value);
  text = text.replace(WAKE_RE, '').trim();
  // "cinquenta mil" -> "50000"; "duzentos mil" -> "200000"; "50 mil" idem.
  text = text.replace(/\b([a-z]+|\d{1,3})\s+mil\b/g, (m, word: string) => {
    const base = /^\d+$/.test(word) ? Number(word) : (NUMBER_WORDS[word] ?? HUNDRED_WORDS[word]);
    return base === undefined ? m : String(base * 1000);
  });
  text = text.replace(
    /\b(mais de|acima de|superior a|pelo menos|menos de|ate|ha)\s+([a-z]+)/g,
    (m, marker: string, word: string) => {
      const value = NUMBER_WORDS[word];
      return value === undefined ? m : `${marker} ${value}`;
    },
  );
  for (const [wrong, right] of Object.entries(ASR_FIXES)) {
    text = text.replace(new RegExp(`\\b${wrong}\\b`, 'g'), right);
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}

type Rewrite = [RegExp, string];

/**
 * Reescreve formas informais para o vocabulário das regras.
 * Ordem importa: frases longas antes das palavras soltas.
 */
const REWRITES: Rewrite[] = [
  // Limpeza de cortesia e muletas.
  [/^(?:me|por favor|pode|podes|queria|gostava de)\s+/, ''],
  [/^quero ver\s+/, 'mostra '],
  [/\bme\s+(mostra|diz|da|passa)\b/g, '$1'],
  [/\bme\s+da\b/g, 'resume'],
  [/\bpodes\s+dizer\b/g, 'diz'],

  // Tempo.
  [/\b(esse|nesse)\s+mes\b/g, 'este mes'],
  [/\b(essa|nessa)\s+semana\b/g, 'esta semana'],
  [/\bdessa\s+semana\b/g, 'desta semana'],

  // Pessoas.
  [/\b(colaborador|colaboradores|pessoal|empregado|empregados|trabalhadores)\b/g, 'funcionario'],
  [/\bordenado\b|\bvencimento mensal\b/g, 'salario'],

  // Frequência.
  [/\bquem\s+anda\s+chegando\s+tarde\b/g, 'quem chegou atrasado mais de tres vezes'],
  [/\bquem\s+se\s+atrasou\b/g, 'quem chegou atrasado mais de tres vezes'],
  [/\bquem\s+(tem\s+)?faltado\s+muito\b/g, 'quem faltou mais de tres vezes este mes'],
  [/\bfalta\s+demais\b/g, 'faltou mais de tres vezes este mes'],
  [/\bquem\s+esqueceu\s+de\s+bater\s+a\s+saida\b/g, 'quem nao registou saida'],
  [/\bquantas\s+faltas\s+sem\s+justificacao\b/g, 'faltas injustificadas'],
  [/\bfaltas\s+pioraram\s+em\s+relacao\s+ao\s+mes\s+passado\b/g, 'compara as faltas com o mes passado'],
  [/\bquantas\s+horas\s+a\s+equipa\s+trabalhou\b/g, 'total de horas trabalhadas'],
  [/\bcomo\s+esta\s+a\s+assiduidade\s+da\s+equipa\b/g, 'resumo geral de frequencia'],

  // Escalas.
  [/\bquem\s+(trabalha|esta\s+de\s+turno)\s+hoje\b/g, 'quem esta escalado hoje'],

  // Licenças e férias.
  [/\btem\s+ferias\s+a\s+espera\s+de\s+aprovacao\b/g, 'pedidos de ferias pendentes'],
  [/\bbaixa\s+medica\b/g, 'licenca medica'],
  [/\btem\s+alguem\s+de\s+licenca\s+medica\b/g, 'licencas medicas ativas'],
  [/\bquanto\s+de\s+ferias\s+cada\s+um\s+ainda\s+tem\b/g, 'saldo de ferias'],
  [/\bquantas\s+ferias\s+e\s+quantas\s+licencas\b/g, 'pedidos por tipo de licenca'],

  // Funcionários.
  [/\bquem\s+tem\s+contrato\s+acabando\b/g, 'contrato a terminar'],
  [/\bquem\s+entrou\s+este\s+mes\b/g, 'admitidos recentemente'],
  [/\bquem\s+esta\s+com\s+documento\s+em\s+falta\b/g, 'documentos por preencher'],

  // Folha.
  [/\bcomo\s+esta\s+a\s+folha\s+este\s+mes\b/g, 'panorama da folha deste mes'],
  [/\bcomo\s+esta\s+o\s+estado\s+da\s+folha\b/g, 'distribuicao dos lancamentos por estado'],
  [/\bquanto\s+de\s+inss\s+vamos\s+pagar\b/g, 'total de inss'],
  [/\btem\s+folha\s+em\s+rascunho\b/g, 'lancamentos em rascunho ou sem iban'],
  [/\bfolha\s+em\s+rascunho\b/g, 'lancamentos em rascunho ou sem iban'],

  // Aprovações.
  [/\bo\s+que\s+esta\s+esperando\s+aprovacao\b/g, 'tudo o que esta a espera de aprovacao'],
  [/\btem\s+pedido\s+parado\s+ha\s+muito\s+tempo\b/g, 'pedidos pendentes ha mais de 5 dias'],

  // Eventos e comunicados.
  [/\bo\s+que\s+tem\s+na\s+agenda\s+esta\s+semana\b/g, 'eventos esta semana'],
  [/\btem\s+evento\s+hoje\b/g, 'eventos hoje'],
  [/\bque\s+tipo\s+de\s+eventos\s+temos\b/g, 'eventos por tipo'],
  [/\bquais\s+comunicados\s+ninguem\s+leu\b/g, 'comunicados por ler'],

  // Atividade.
  [/\bo\s+que\s+a\s+equipa\s+fez\s+hoje\b/g, 'acoes feitas hoje pela equipa'],
  [/\bquem\s+mexeu\s+no\s+sistema\s+esta\s+semana\b/g, 'atividade por utilizador esta semana'],
  [/\bquem\s+alterou\s+a\s+folha\b/g, 'quem fez alteracoes na folha de pagamento'],

  // Cargos e departamentos (vocabulário informal).
  [/\bquantas\s+pessoas\s+(tem\s+)?em\s+cada\s+cargo\b/g, 'efetivo por cargo'],
  [/\btem\s+cargo\s+vazio\b/g, 'cargos vazios'],
  [/\bquanto\s+cada\s+departamento\s+custa\b/g, 'custo de cada departamento'],

  // Visão geral e configurações.
  [/\bquais\s+sao\s+os\s+problemas\s+desta\s+semana\b/g, 'resume os principais alertas de rh desta semana'],
  [/\bresumo\s+da\s+semana\b/g, 'resumo da semana'],
  [/\bquais\s+as\s+regras\s+de\s+imposto\s+ativas\b/g, 'regras fiscais inss irt ativas'],
  [/\bqual\s+a\s+tolerancia\s+de\s+atraso\b/g, 'tolerancia de atraso e horario padrao'],
];

/** Aproxima a frase informal do vocabulário usado pelas regras de intenção. */
export function expandSynonyms(normalized: string): string {
  let text = normalized;
  for (const [pattern, replacement] of REWRITES) {
    text = text.replace(pattern, replacement);
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}
