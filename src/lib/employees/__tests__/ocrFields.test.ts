import { describe, expect, it } from 'vitest';
import { parseBiText } from '../ocrFields';

describe('parseBiText', () => {
  it('extrai campos de um BI com etiquetas em grelha (etiqueta numa linha, valor na seguinte)', () => {
    const text = `
      REPUBLICA DE ANGOLA
      BILHETE DE IDENTIDADE
      NOME
      JOAO MANUEL DA SILVA
      FILIACAO
      PAI: ANTONIO DA SILVA
      MAE: MARIA MANUEL
      DATA DE NASCIMENTO
      12/03/1990
      SEXO
      M
      NACIONALIDADE
      ANGOLANA
      NATURALIDADE
      PROVINCIA DE LUANDA
      ESTADO CIVIL
      SOLTEIRO
      NUMERO DO BILHETE
      001234567LA012
      DATA DE EMISSAO
      05/06/2018
      DATA DE VALIDADE
      05/06/2028
      MORADA
      RUA DA LIBERDADE, N 12, INGOMBOTAS
    `;

    const { fields, method } = parseBiText(text, 'image-ocr');

    expect(method).toBe('image-ocr');
    expect(fields.name).toEqual({ value: 'Joao Manuel da Silva', confidence: expect.any(Number) });
    expect(fields.birthDate?.value).toBe('1990-03-12');
    expect(fields.gender?.value).toBe('Masculino');
    expect(fields.nationality?.value).toBe('Angolana');
    expect(fields.birthPlace?.value).toBe('Luanda');
    expect(fields.maritalStatus?.value).toBe('Solteiro(a)');
    expect(fields.documentNumber?.value).toBe('001234567LA012');
    expect(fields.nif?.value).toBe('001234567LA012');
    expect(fields.documentIssuedAt?.value).toBe('2018-06-05');
    expect(fields.documentExpiresAt?.value).toBe('2028-06-05');
    expect(fields.address?.value).toBe('RUA DA LIBERDADE, N 12, INGOMBOTAS');
    expect(fields.documentType?.value).toBe('Bilhete de Identidade');
  });

  it('extrai campos no formato etiqueta: valor na mesma linha', () => {
    const text = `
      NOME COMPLETO: MARIA DA CONCEICAO
      DATA DE NASCIMENTO: 03-11-1985
      SEXO: FEMININO
      NACIONALIDADE: ANGOLANA
      NATURALIDADE: BENGUELA
      ESTADO CIVIL: CASADO
      NUMERO: 009876543BE321
      DATA DE EMISSAO: 01/02/2020
      DATA DE VALIDADE: 01/02/2030
    `;

    const { fields } = parseBiText(text);

    expect(fields.name?.value).toBe('Maria da Conceicao');
    expect(fields.birthDate?.value).toBe('1985-11-03');
    expect(fields.gender?.value).toBe('Feminino');
    expect(fields.birthPlace?.value).toBe('Benguela');
    expect(fields.maritalStatus?.value).toBe('Casado(a)');
    expect(fields.documentNumber?.value).toBe('009876543BE321');
    expect(fields.documentIssuedAt?.value).toBe('2020-02-01');
    expect(fields.documentExpiresAt?.value).toBe('2030-02-01');
  });

  it('corrige confusões comuns do OCR no número do BI', () => {
    const { fields } = parseBiText('NÚMERO DO BILHETE\n00I234567LAO12');
    expect(fields.documentNumber?.value).toBe('001234567LA012');
    expect(fields.nif?.value).toBe('001234567LA012');
    expect(fields.documentNumber?.confidence).toBeLessThan(0.9);
  });

  it('usa o MRZ (TD1) como fallback quando faltam etiquetas', () => {
    const text = [
      'IDAGO1234567890<<<<<<<<<<<<<<<',
      '9003120M2806050AGO<<<<<<<<<<<<',
      'SILVA<<JOAO<MANUEL<<<<<<<<<<<<',
    ].join('\n');

    const { fields } = parseBiText(text);

    expect(fields.birthDate?.value).toBe('1990-03-12');
    expect(fields.documentExpiresAt?.value).toBe('2028-06-05');
    expect(fields.gender?.value).toBe('Masculino');
    expect(fields.nationality?.value).toBe('Angolana');
  });

  it('lida com grelha de várias colunas em que valores e etiquetas partilham linhas', () => {
    const text = `
      REPUBLICA DE ANGOLA
      BILHETE DE IDENTIDADE
      NOME COMPLETO
      JOAO MANUEL DA SILVA
      DATA DE NASCIMENTO SEXO ESTADO CIVIL
      12/05/1990 M SOLTEIRO
      NATURALIDADE NACIONALIDADE
      LUANDA ANGOLANA
      NUMERO DO BILHETE
      001234567LA012
      MORADA
      RUA DA LIBERDADE 12
    `;

    const { fields } = parseBiText(text, 'image-ocr');

    expect(fields.birthDate?.value).toBe('1990-05-12');
    expect(fields.gender?.value).toBe('Masculino');
    expect(fields.birthPlace?.value).toBe('Luanda');
    expect(fields.maritalStatus?.value).toBe('Solteiro(a)');
    expect(fields.nationality?.value).toBe('Angolana');
  });

  it('tolera ruído do OCR em datas, sexo e naturalidade', () => {
    const text = `
      BILHETE DE IDENTIDADE
      DATA DE NASCIMENTO
      l2-O5-l99O
      SEXO
      MASCU1INO
      NATURAL/DADE
      LUANDA
    `;

    const { fields } = parseBiText(text, 'image-ocr');

    expect(fields.birthDate?.value).toBe('1990-05-12');
    expect(fields.gender?.value).toBe('Masculino');
    expect(fields.birthPlace?.value).toBe('Luanda');
  });

  it('infere datas por ordem quando não há etiquetas', () => {
    const text = `
      REPUBLICA DE ANGOLA
      BILHETE DE IDENTIDADE
      15/07/1988
      10/01/2019
      10/01/2029
    `;

    const { fields } = parseBiText(text);

    expect(fields.birthDate?.value).toBe('1988-07-15');
    expect(fields.documentIssuedAt?.value).toBe('2019-01-10');
    expect(fields.documentExpiresAt?.value).toBe('2029-01-10');
  });
});
