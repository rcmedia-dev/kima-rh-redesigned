/**
 * Extração heurística dos campos do Bilhete de Identidade angolano a partir
 * do texto devolvido pelo OCR. O resultado é sempre revisto no formulário;
 * por isso cada campo leva uma confiança (0..1) para o RH saber o que validar.
 */

import { PROVINCES } from '../../mockData';
import type { DocumentType, Gender, MaritalStatus } from '../../mockData';

export interface BiFieldValue<T extends string = string> {
  value: T;
  confidence: number;
}

export interface BiExtraction {
  name?: BiFieldValue;
  birthDate?: BiFieldValue;
  gender?: BiFieldValue<Gender>;
  maritalStatus?: BiFieldValue<MaritalStatus>;
  nationality?: BiFieldValue;
  birthPlace?: BiFieldValue;
  documentType?: BiFieldValue<DocumentType>;
  documentNumber?: BiFieldValue;
  documentIssuedAt?: BiFieldValue;
  documentExpiresAt?: BiFieldValue;
  address?: BiFieldValue;
  nif?: BiFieldValue;
}

export interface BiExtractionResult {
  fields: BiExtraction;
  rawText: string;
  method: 'pdf-text' | 'pdf-ocr' | 'image-ocr';
}

const stripAccents = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const normalize = (value: string) =>
  stripAccents(value).toUpperCase().replace(/\s+/g, ' ').trim();

const cleanText = (value: string) =>
  value.replace(/^[\s:;.,\-–—]+/, '').replace(/\s+/g, ' ').trim();

interface OcrLine {
  raw: string;
  norm: string;
  rawIndex: number[];
}

const prepareLines = (rawText: string): OcrLine[] =>
  rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((raw) => raw.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .map((raw) => {
      let norm = '';
      const rawIndex: number[] = [];
      for (let index = 0; index < raw.length; index += 1) {
        const folded = stripAccents(raw[index]).toUpperCase();
        for (const char of folded) {
          norm += char;
          rawIndex.push(index);
        }
      }
      return { raw, norm, rawIndex };
    });

const rawAfterNormIndex = (line: OcrLine, normIndex: number): string =>
  normIndex >= line.norm.length
    ? ''
    : line.raw.slice(line.rawIndex[normIndex] ?? line.raw.length);

const rawBeforeNormIndex = (line: OcrLine, normIndex: number): string =>
  normIndex <= 0
    ? ''
    : line.raw.slice(0, line.rawIndex[normIndex] ?? line.raw.length);

const KNOWN_LABELS =
  /\b(DATA(?:\s+DE)?\s*(?:NASC[A-Z]*(?:[O0])?|EMISSAO|VALIDADE)?|NASC[A-Z]*(?:[O0])?|SEX[O0]|GENER[O0]|NACIONALIDADE|NATUR[A-Z0-9/|\\-]*|ESTADO\s+CIVIL|MORADA|RESIDENCIA|ENDERECO|EMISSAO|EMITIDO\s+EM|VALIDADE|VALIDO\s+ATE|BILHETE|IDENTIDADE|NUMERO|NIF|FILIACAO|PAI|MAE|ASSINATURA|REPUBLICA|ALTURA|LOCAL\s+DE\s+NASC[A-Z]*(?:[O0])?|PROVINCIA(?:\s+DE)?)(?![A-Z])/;

const NAME_LABEL = /\bNOME(?:\s+COMPLETO)?\b(?!\s+(?:DO|DA)\s+(?:PAI|MAE))/;
const GENDER_LABEL = /\b(SEX[O0]|GENER[O0])(?![A-Z])/;
const MARITAL_LABEL = /\bESTADO\s+CIVIL\b/;
const NATIONALITY_LABEL = /\bNACIONALIDADE\b/;
const BIRTH_PLACE_LABEL =
  /\b(NATUR[A-Z0-9/|\\-]*|LOCAL\s+DE\s+NASC[A-Z]*(?:[O0])?|PROVINCIA\s+DE|PROVINCIA)(?![A-Z])/;
const ADDRESS_LABEL = /\b(MORADA|RESIDENCIA|ENDERECO)\b/;
const BIRTH_DATE_LABEL = /\b(DATA\s+(?:DE\s+)?NASC[A-Z]*(?:[O0])?|NASC[A-Z]*(?:[O0])?)(?![A-Z])/;
const ISSUED_DATE_LABEL = /\b(EMITID[OA]\s+EM|EMISSAO|DATA\s+(?:DE\s+)?EMISSAO)(?![A-Z])/;
const EXPIRES_DATE_LABEL = /\b(VALID[OA]\s+ATE|VALIDADE|DATA\s+(?:DE\s+)?VALIDADE)(?![A-Z])/;

const startsWithKnownLabel = (norm: string): boolean => {
  const match = norm.match(KNOWN_LABELS);
  return match?.index === 0;
};

const firstKnownLabelIndex = (norm: string): number => {
  const match = norm.match(KNOWN_LABELS);
  return match?.index ?? -1;
};

/**
 * Encontra o valor de um campo com etiqueta. Aceita o valor na mesma linha
 * (`NOME: ...`) ou na linha seguinte (layout em grelha do BI).
 */
const acceptFromCandidate = (
  line: OcrLine,
  accept: (raw: string) => string | null
): string | null => {
  const direct = accept(cleanText(line.raw));
  if (direct) return direct;

  const labelIndex = firstKnownLabelIndex(line.norm);
  if (labelIndex > 0) {
    const prefix = cleanText(rawBeforeNormIndex(line, labelIndex));
    if (prefix) {
      const accepted = accept(prefix);
      if (accepted) return accepted;
    }
  }

  return null;
};

const findLabeledValue = (
  lines: OcrLine[],
  label: RegExp,
  accept: (raw: string) => string | null
): BiFieldValue | null => {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const match = line.norm.match(label);
    if (!match || match.index === undefined) continue;

    const afterLabel = cleanText(rawAfterNormIndex(line, match.index + match[0].length));
    if (afterLabel) {
      const accepted = accept(afterLabel);
      if (accepted) return { value: accepted, confidence: 0.92 };
    }

    const beforeLabel = cleanText(rawBeforeNormIndex(line, match.index));
    if (beforeLabel) {
      const accepted = accept(beforeLabel);
      if (accepted) return { value: accepted, confidence: 0.9 };
    }

    for (let offset = 1; offset <= 3 && index + offset < lines.length; offset += 1) {
      const candidate = lines[index + offset];
      if (startsWithKnownLabel(candidate.norm)) break;
      const accepted = acceptFromCandidate(candidate, accept);
      if (accepted) {
        return { value: accepted, confidence: 0.86 - (offset - 1) * 0.05 };
      }
    }
  }
  return null;
};

const NAME_CONNECTORS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

const capitalizeWord = (word: string) =>
  word
    .split('-')
    .map((part) => part.charAt(0).toLocaleUpperCase('pt') + part.slice(1))
    .join('-');

const titleCaseWords = (value: string) =>
  value
    .toLocaleLowerCase('pt')
    .split(' ')
    .filter(Boolean)
    .map((word, index) =>
      index > 0 && NAME_CONNECTORS.has(word) ? word : capitalizeWord(word)
    )
    .join(' ');

const acceptName = (raw: string) => {
  const value = cleanText(raw);
  if (!/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' .-]{2,}$/.test(value)) return null;
  if (/\d/.test(value)) return null;
  if (KNOWN_LABELS.test(normalize(value))) return null;
  return titleCaseWords(value);
};

const pad2 = (value: number) => String(value).padStart(2, '0');

const toIsoDate = (day: number, month: number, year: number): string | null => {
  let fullYear = year;
  if (fullYear < 100) fullYear += fullYear >= 40 ? 1900 : 2000;
  if (fullYear < 1900 || fullYear > 2100) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    date.getUTCFullYear() !== fullYear ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${fullYear}-${pad2(month)}-${pad2(day)}`;
};

const DATE_DIGIT_CHARS = '0-9OILSBZG|';

const dateDigits = (value: string): number =>
  Number(
    value
      .replace(/O/g, '0')
      .replace(/[IL|]/g, '1')
      .replace(/S/g, '5')
      .replace(/B/g, '8')
      .replace(/Z/g, '2')
      .replace(/G/g, '6')
  );

const MONTH_NAMES: Record<string, number> = {
  JAN: 1,
  FEV: 2,
  MAR: 3,
  ABR: 4,
  MAI: 5,
  JUN: 6,
  JUL: 7,
  AGO: 8,
  SET: 9,
  OUT: 10,
  NOV: 11,
  DEZ: 12,
};

const numericDatePatterns = () => {
  const chars = DATE_DIGIT_CHARS;
  const sep = '\\s*[\\/\\-.,–—]\\s*';
  return {
    ymd: new RegExp(
      `(?<!\\d)([${chars}]{4})${sep}([${chars}]{1,2})${sep}([${chars}]{1,2})(?!\\d)`,
      'g'
    ),
    dmy: new RegExp(
      `(?<!\\d)([${chars}]{1,2})${sep}([${chars}]{1,2})${sep}([${chars}]{2,4})(?!\\d)`,
      'g'
    ),
    dmySpaced: /(?<!\d)(\d{1,2})[ \t]+(\d{1,2})[ \t]+(\d{4})(?!\d)/g,
    named:
      /(?<!\d)(\d{1,2})\s*(?:DE\s+)?([A-Z]{3,12})\s*(?:DE\s+)?(\d{4})(?!\d)/g,
  };
};

const extractDates = (rawText: string): string[] => {
  const text = normalize(rawText);
  const dates: string[] = [];
  const patterns = numericDatePatterns();

  for (const match of text.matchAll(patterns.ymd)) {
    const iso = toIsoDate(
      dateDigits(match[3]),
      dateDigits(match[2]),
      dateDigits(match[1])
    );
    if (iso) dates.push(iso);
  }
  for (const match of text.matchAll(patterns.dmy)) {
    const iso = toIsoDate(
      dateDigits(match[1]),
      dateDigits(match[2]),
      dateDigits(match[3])
    );
    if (iso) dates.push(iso);
  }
  for (const match of text.matchAll(patterns.dmySpaced)) {
    const iso = toIsoDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (iso) dates.push(iso);
  }
  for (const match of text.matchAll(patterns.named)) {
    const month = MONTH_NAMES[match[2].slice(0, 3)];
    if (!month) continue;
    const iso = toIsoDate(Number(match[1]), month, Number(match[3]));
    if (iso) dates.push(iso);
  }
  return dates;
};

const findDateNearLabel = (lines: OcrLine[], label: RegExp): BiFieldValue | null => {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const match = line.norm.match(label);
    if (!match || match.index === undefined) continue;

    const afterLabel = rawAfterNormIndex(line, match.index + match[0].length);
    const afterDates = extractDates(afterLabel);
    if (afterDates.length > 0) return { value: afterDates[0], confidence: 0.94 };

    const beforeLabel = rawBeforeNormIndex(line, match.index);
    const beforeDates = extractDates(beforeLabel);
    if (beforeDates.length > 0) return { value: beforeDates[0], confidence: 0.9 };

    for (let offset = 1; offset <= 3 && index + offset < lines.length; offset += 1) {
      const candidate = lines[index + offset];
      if (startsWithKnownLabel(candidate.norm)) break;
      const dates = extractDates(candidate.raw);
      if (dates.length > 0) {
        return { value: dates[0], confidence: 0.86 - (offset - 1) * 0.05 };
      }
    }
  }
  return null;
};

const parseGenderToken = (raw: string): Gender | null => {
  const norm = normalize(raw);
  if (/\bM\s*\/\s*F\b/.test(norm) || /\bF\s*\/\s*M\b/.test(norm)) return null;
  const match = norm.match(/\b(MASC\w*|FEM\w*|M|F)\b/);
  if (!match) return null;
  const token = match[1];
  if (token === 'M' || token.startsWith('MASC')) return 'Masculino';
  if (token === 'F' || token.startsWith('FEM')) return 'Feminino';
  return null;
};

const parseMarital = (raw: string): MaritalStatus | null => {
  const norm = normalize(raw);
  if (norm.includes('UNIAO DE FACTO')) return 'União de facto';
  if (norm.includes('SOLTEIR')) return 'Solteiro(a)';
  if (norm.includes('CASAD')) return 'Casado(a)';
  if (norm.includes('DIVORCIAD')) return 'Divorciado(a)';
  if (norm.includes('VIUV')) return 'Viúvo(a)';
  return null;
};

const acceptNationality = (raw: string) => {
  let value = cleanText(raw);
  if (!/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' -]{2,}$/.test(value)) return null;
  const norm = normalize(value);
  if (KNOWN_LABELS.test(norm)) return null;

  const provincePrefix = PROVINCES.map((province) => normalize(province))
    .sort((a, b) => b.length - a.length)
    .find((province) => norm.startsWith(`${province} `));
  if (provincePrefix) {
    const remainder = norm.slice(provincePrefix.length + 1).trim();
    if (remainder) value = titleCaseWords(remainder);
  }

  return titleCaseWords(value);
};

const matchProvince = (value: string): string | null => {
  const norm = normalize(value);
  for (const province of PROVINCES) {
    if (norm.includes(normalize(province))) return province;
  }
  return null;
};

const acceptBirthPlace = (raw: string) => {
  const value = cleanText(
    raw
      .replace(/\b(prov[ií]ncia|munic[ií]pio)\s+(?:de\s+)?/gi, '')
      .replace(/^de\s+/i, '')
      .replace(/[(),;]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[.,;]+$/, '')
  );
  if (!/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' .-]{1,}$/.test(value)) return null;
  if (KNOWN_LABELS.test(normalize(value))) return null;
  return matchProvince(value) ?? titleCaseWords(value);
};

const acceptAddress = (raw: string) => {
  const value = cleanText(raw);
  if (value.length < 4) return null;
  if (!/[A-Za-zÀ-ÿ]/.test(value)) return null;
  if (KNOWN_LABELS.test(normalize(value))) return null;
  return value;
};

const fixDocumentDigits = (value: string) =>
  value.replace(/[O|]/g, '0').replace(/[IL]/g, '1');

const findDocumentNumber = (text: string): BiFieldValue | null => {
  const norm = normalize(text);

  const strict = norm.match(/\b\d{9}[A-Z]{2}\d{3}\b/);
  if (strict) return { value: strict[0], confidence: 0.94 };

  const loose = norm.match(/\b[0-9OIL|]{9}[A-Z]{2}[0-9OIL|]{3}\b/);
  if (loose) {
    const fixed = `${fixDocumentDigits(loose[0].slice(0, 9))}${loose[0].slice(9, 11)}${fixDocumentDigits(
      loose[0].slice(11)
    )}`;
    if (/^\d{9}[A-Z]{2}\d{3}$/.test(fixed)) {
      return { value: fixed, confidence: 0.76 };
    }
  }

  return null;
};

interface MrzData {
  birthDate?: string;
  documentExpiresAt?: string;
  gender?: Gender;
  nationality?: string;
}

const parseMrzDate = (value: string, kind: 'birth' | 'expiry'): string | null => {
  if (!/^\d{6}$/.test(value)) return null;
  const yy = Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const day = Number(value.slice(4, 6));
  const currentYY = new Date().getFullYear() % 100;
  const year =
    kind === 'expiry' ? 2000 + yy : yy > currentYY ? 1900 + yy : 2000 + yy;
  return toIsoDate(day, month, year);
};

/** Fallback para o MRZ (formato TD1, cartões de identidade de 3 linhas). */
const parseMrz = (lines: OcrLine[]): MrzData => {
  const data: MrzData = {};
  for (let index = 0; index + 2 < lines.length; index += 1) {
    const trio = [lines[index], lines[index + 1], lines[index + 2]];
    if (!trio.every((line) => line.norm.length === 30)) continue;
    if (!trio[2].norm.includes('<')) continue;

    const second = trio[1].norm;
    if (!/^[A-Z0-9<]{30}$/.test(second)) continue;

    const birth = parseMrzDate(second.slice(0, 6), 'birth');
    const expiry = parseMrzDate(second.slice(8, 14), 'expiry');
    const sexChar = second.slice(7, 8);
    const nationalityCode = second.slice(15, 18);

    if (birth) data.birthDate = birth;
    if (expiry) data.documentExpiresAt = expiry;
    if (sexChar === 'M') data.gender = 'Masculino';
    if (sexChar === 'F') data.gender = 'Feminino';
    if (nationalityCode === 'AGO') data.nationality = 'Angolana';
  }
  return data;
};

const heuristicDates = (
  allText: string,
  fields: BiExtraction
): void => {
  const dates = Array.from(new Set(extractDates(allText))).sort();
  if (dates.length === 0) return;

  const today = new Date().toISOString().slice(0, 10);
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 10);
  const birthCutoff = cutoff.toISOString().slice(0, 10);

  if (!fields.birthDate) {
    const birth = dates.find((date) => date <= birthCutoff);
    if (birth) fields.birthDate = { value: birth, confidence: 0.55 };
  }

  const remaining = dates.filter((date) => date !== fields.birthDate?.value);

  if (!fields.documentExpiresAt && remaining.length > 0) {
    const latest = remaining[remaining.length - 1];
    if (latest >= today || remaining.length > 1) {
      fields.documentExpiresAt = { value: latest, confidence: 0.5 };
    }
  }

  const afterExpiry = remaining.filter(
    (date) => date !== fields.documentExpiresAt?.value
  );
  if (!fields.documentIssuedAt && afterExpiry.length > 0) {
    const issue = afterExpiry[afterExpiry.length - 1];
    if (issue <= today) fields.documentIssuedAt = { value: issue, confidence: 0.5 };
  }
};

export function parseBiText(
  rawText: string,
  method: BiExtractionResult['method'] = 'image-ocr'
): BiExtractionResult {
  const lines = prepareLines(rawText);
  const allText = lines.map((line) => line.raw).join('\n');
  const fullNorm = normalize(rawText);
  const fields: BiExtraction = {};

  const hasBiMarkers =
    /\bBILHETE\s+DE\s+IDENTIDADE\b/.test(fullNorm) ||
    /\bIDAGO/.test(fullNorm) ||
    /\bBILHETE\b/.test(fullNorm);
  fields.documentType = {
    value: 'Bilhete de Identidade',
    confidence: hasBiMarkers ? 0.98 : 0.55,
  };

  const name = findLabeledValue(lines, NAME_LABEL, acceptName);
  if (name) fields.name = name;

  const birthDate = findDateNearLabel(lines, BIRTH_DATE_LABEL);
  if (birthDate) fields.birthDate = birthDate;

  const issuedAt = findDateNearLabel(lines, ISSUED_DATE_LABEL);
  if (issuedAt) fields.documentIssuedAt = issuedAt;

  const expiresAt = findDateNearLabel(lines, EXPIRES_DATE_LABEL);
  if (expiresAt) fields.documentExpiresAt = expiresAt;

  const gender = findLabeledValue(lines, GENDER_LABEL, (raw) => parseGenderToken(raw));
  if (gender) fields.gender = { value: gender.value as Gender, confidence: gender.confidence };

  const marital = findLabeledValue(lines, MARITAL_LABEL, (raw) => parseMarital(raw));
  if (marital) {
    fields.maritalStatus = {
      value: marital.value as MaritalStatus,
      confidence: marital.confidence,
    };
  }

  const nationality = findLabeledValue(lines, NATIONALITY_LABEL, acceptNationality);
  if (nationality) fields.nationality = nationality;

  const birthPlace = findLabeledValue(lines, BIRTH_PLACE_LABEL, acceptBirthPlace);
  if (birthPlace) fields.birthPlace = birthPlace;

  const address = findLabeledValue(lines, ADDRESS_LABEL, acceptAddress);
  if (address) fields.address = address;

  const documentNumber = findDocumentNumber(allText);
  if (documentNumber) fields.documentNumber = documentNumber;

  const nifLabel = findLabeledValue(lines, /\bNIF\b/, (raw) => {
    const compact = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return /^[A-Z0-9]{9,14}$/.test(compact) ? compact : null;
  });
  if (nifLabel) {
    fields.nif = nifLabel;
  } else if (documentNumber) {
    fields.nif = { value: documentNumber.value, confidence: Math.min(documentNumber.confidence, 0.85) };
  }

  const mrz = parseMrz(lines);
  if (!fields.birthDate && mrz.birthDate) {
    fields.birthDate = { value: mrz.birthDate, confidence: 0.85 };
  }
  if (!fields.documentExpiresAt && mrz.documentExpiresAt) {
    fields.documentExpiresAt = { value: mrz.documentExpiresAt, confidence: 0.85 };
  }
  if (!fields.gender && mrz.gender) {
    fields.gender = { value: mrz.gender, confidence: 0.85 };
  }
  if (!fields.nationality && mrz.nationality) {
    fields.nationality = { value: mrz.nationality, confidence: 0.85 };
  }

  if (!fields.gender) {
    const explicit = fullNorm.match(
      /\b(?:SEX[O0]|GENER[O0])\b[\s\S]{0,24}?\b(MASC\w*|FEM\w*|M|F)\b/
    );
    const explicitGender = explicit ? parseGenderToken(explicit[1]) : null;
    if (explicitGender) {
      fields.gender = { value: explicitGender, confidence: 0.72 };
    } else if (/\bMASC\w*\b/.test(fullNorm)) {
      fields.gender = { value: 'Masculino', confidence: 0.58 };
    } else if (/\bFEM\w*\b/.test(fullNorm)) {
      fields.gender = { value: 'Feminino', confidence: 0.58 };
    }
  }

  if (!fields.nationality && /\bANGOLAN[OA]S?\b/.test(fullNorm)) {
    fields.nationality = { value: 'Angolana', confidence: 0.6 };
  }

  if (!fields.maritalStatus) {
    const maritalFallback = parseMarital(allText);
    if (maritalFallback) {
      fields.maritalStatus = { value: maritalFallback, confidence: 0.55 };
    }
  }

  heuristicDates(allText, fields);

  return { fields, rawText, method };
}
