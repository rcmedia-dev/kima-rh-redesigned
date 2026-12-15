import { describe, expect, it } from 'vitest';
import {
  analyzeColumns,
  autoMapColumns,
  buildImportPreview,
  buildImportTemplate,
  buildRejectedRowsCsv,
  findHeaderRow,
  headerMatchScore,
  matchKnownName,
  missingRequiredFields,
  parseImportDate,
  parseImportMoney,
  resolveEnum,
  type ImportMapping,
} from '../importRows';

const HEADERS = [
  'Nome completo',
  'E-mail',
  'Departamento',
  'Cargo',
  'Salário base',
  'Data de admissão',
  'NIF',
  'Género',
];

const mappingFrom = (headers: string[]): ImportMapping => autoMapColumns(headers);

const row = (line: number, values: string[]) => ({ line, values });

describe('parseImportMoney', () => {
  it('interpreta os formatos mais comuns', () => {
    expect(parseImportMoney('480.000')).toBe(480000);
    expect(parseImportMoney('8,000.00')).toBe(8000);
    expect(parseImportMoney('480.000,50')).toBe(480001);
    expect(parseImportMoney('1.234,56')).toBe(1235);
    expect(parseImportMoney('AOA 750 000')).toBe(750000);
    expect(parseImportMoney(750000)).toBe(750000);
  });

  it('devolve null quando não há valor', () => {
    expect(parseImportMoney('')).toBeNull();
    expect(parseImportMoney('n/a')).toBeNull();
  });
});

describe('parseImportDate', () => {
  it('aceita os formatos da folha', () => {
    expect(parseImportDate('2026-01-05')).toBe('2026-01-05');
    expect(parseImportDate('05/01/2026')).toBe('2026-01-05');
    expect(parseImportDate('5-1-26')).toBe('2026-01-05');
    expect(parseImportDate('12 de Abril de 1992')).toBe('1992-04-12');
  });

  it('aceita o serial do Excel e rejeita lixo', () => {
    expect(parseImportDate(25569)).toBe('1970-01-01');
    expect(parseImportDate('data qualquer')).toBeNull();
    expect(parseImportDate('31/02/2026')).toBeNull();
  });
});

describe('mapeamento de cabeçalhos', () => {
  it('deteta a linha de cabeçalho mesmo com título por cima', () => {
    const grid = [
      ['Mapa de funcionários 2026'],
      ['Nome', 'E-mail', 'Departamento', 'Cargo'],
      ['Ana', 'ana@empresa.com', 'RH', 'Técnica'],
    ];
    expect(findHeaderRow(grid)).toBe(1);
  });

  it('pontua a folha com mais cabeçalhos reconhecidos', () => {
    const capa = [['Relatório de efetivos'], ['Data'], ['2026-12-01']];
    const dados = [['Nome completo', 'E-mail', 'Departamento', 'Salário base', 'Admissão']];

    expect(headerMatchScore(capa)).toBeLessThan(headerMatchScore(dados));
  });

  it('associa cabeçalhos com acentos e sinónimos', () => {
    const mapping = mappingFrom(['Nome', 'E-mail', 'Departamento', 'Cargo', 'Vencimento', 'Admissão']);
    expect(mapping[0]).toBe('name');
    expect(mapping[4]).toBe('salary');
    expect(mapping[5]).toBe('joinDate');
    expect(missingRequiredFields(mapping)).toHaveLength(0);
  });

  it('só o nome é obrigatório', () => {
    const mapping = mappingFrom(['E-mail', 'Departamento']);
    const missing = missingRequiredFields(mapping).map((field) => field.key);
    expect(missing).toEqual(['name']);

    expect(missingRequiredFields(mappingFrom(['Nome', 'E-mail']))).toHaveLength(0);
  });
});

describe('analyzeColumns', () => {
  it('tolera gralhas e palavras a mais no cabeçalho', () => {
    const analysis = analyzeColumns([
      'Nome complto',
      'Vencimnto',
      'Data de admissão',
      'Salário Base Mensal (AOA)',
    ]);

    expect(analysis.mapping[0]).toBe('name');
    expect(analysis.mapping[1]).toBe('salary');
    expect(analysis.mapping[2]).toBe('joinDate');
    // "Salário" já pertence à coluna 1: nunca é atribuído duas vezes.
    expect(analysis.mapping[3]).toBe('ignore');
  });

  it('usa o conteúdo quando o cabeçalho não ajuda', () => {
    const analysis = analyzeColumns(
      ['', 'Coluna 2'],
      [
        { line: 2, values: ['Ana Manuel', 'ana@empresa.com'] },
        { line: 3, values: ['Beto Silva', 'beto@empresa.com'] },
        { line: 4, values: ['Carla Dias', 'carla@empresa.com'] },
      ]
    );

    expect(analysis.mapping[1]).toBe('email');
  });

  it('sugere em vez de adivinhar quando há duas leituras (telefone vs NISS)', () => {
    const analysis = analyzeColumns(
      ['Nº'],
      [
        { line: 2, values: ['923000111'] },
        { line: 3, values: ['924000222'] },
        { line: 4, values: ['925000333'] },
      ]
    );

    expect(analysis.mapping[0]).toBe('ignore');
    expect(analysis.suggestions).toHaveLength(1);
    expect(analysis.suggestions[0].column).toBe(0);
    expect(['phone', 'niss']).toContain(analysis.suggestions[0].field);
  });

  it('não associa o mesmo campo a duas colunas', () => {
    const analysis = analyzeColumns(['Telefone', 'Telemóvel', 'Nome']);

    expect(analysis.mapping[0]).toBe('phone');
    expect(analysis.mapping[1]).toBe('ignore');
    expect(analysis.mapping[2]).toBe('name');
  });
});

describe('matchKnownName', () => {
  it('encontra o nome existente apesar de maiúsculas e acentos', () => {
    expect(matchKnownName('OPERACOES', ['Operações', 'Financeiro'])).toBe('Operações');
    expect(matchKnownName('Tecnica de Logistica', ['Técnica de Logística'])).toBe(
      'Técnica de Logística'
    );
  });

  it('aceita o nome existente como parte do valor da folha', () => {
    expect(matchKnownName('Operações Luanda', ['Operações'])).toBe('Operações');
  });

  it('não força nomes claramente diferentes', () => {
    expect(matchKnownName('Financeiro', ['Operações', 'Recursos Humanos'])).toBeNull();
  });
});

describe('buildRejectedRowsCsv', () => {
  it('exporta as linhas rejeitadas com o motivo', () => {
    const headers = ['Nome', 'E-mail'];
    const preview = buildImportPreview({
      existingEmails: [],
      knownDepartments: [],
      knownRoles: [],
      mapping: { 0: 'name', 1: 'email' },
      rows: [
        { line: 2, values: ['Ana Manuel', 'ana@empresa.com'] },
        { line: 3, values: ['Jo', 'beto@empresa.com'] },
      ],
    });

    const csv = buildRejectedRowsCsv(headers, preview.rows);
    expect(csv).toContain('O que corrigir');
    expect(csv).toContain('Jo;beto@empresa.com;Falta o nome completo. Escreva o nome da pessoa na coluna do nome.');
    expect(csv).not.toContain('Ana Manuel');
  });
});

describe('resolveEnum', () => {
  it('normaliza sinónimos', () => {
    expect(resolveEnum('gender', 'F')).toBe('Feminino');
    expect(resolveEnum('gender', 'masculino')).toBe('Masculino');
    expect(resolveEnum('maritalStatus', 'solteiro')).toBe('Solteiro(a)');
    expect(resolveEnum('contract', 'estágio')).toBe('Estágio');
    expect(resolveEnum('educationLevel', 'Licenciatura')).toBe('Licenciatura');
    expect(resolveEnum('province', 'huila')).toBe('Huíla');
  });

  it('devolve null para valores desconhecidos', () => {
    expect(resolveEnum('gender', 'desconhecido')).toBeNull();
  });
});

describe('buildImportPreview', () => {
  const baseOptions = {
    existingEmails: ['existente@empresa.com'],
    knownDepartments: ['Engenharia'],
    knownRoles: ['Engenheiro de Software'],
  };

  it('prepara o rascunho a partir de uma linha válida', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: mappingFrom(HEADERS),
      rows: [
        row(2, [
          'Ana Manuel Domingos',
          'Ana@Empresa.com',
          'Operações',
          'Técnica de Logística',
          '750.000,00',
          '05/01/2026',
          '004123456LA041',
          'F',
        ]),
      ],
    });

    expect(preview.ready).toBe(1);
    expect(preview.withErrors).toBe(0);
    expect(preview.newDepartments).toEqual(['Operações']);
    expect(preview.newRoles).toEqual(['Técnica de Logística']);

    const draft = preview.rows[0].draft;
    expect(draft).not.toBeNull();
    expect(draft?.email).toBe('ana@empresa.com');
    expect(draft?.salary).toBe(750000);
    expect(draft?.joinDate).toBe('2026-01-05');
    expect(draft?.gender).toBe('Feminino');
    expect(draft?.contract).toBe('Efetivo');
    expect(draft?.status).toBe('Ativo');
    expect(draft?.nif).toBe('004123456LA041');
  });

  it('ignora e-mails existentes e bloqueia repetidos no lote', () => {
    const mapping = mappingFrom(HEADERS);
    const preview = buildImportPreview({
      ...baseOptions,
      mapping,
      rows: [
        row(2, ['Ana', 'existente@empresa.com', 'RH', 'Técnica', '500000', '2026-01-05', '', '']),
        row(3, ['Beto', 'beto@empresa.com', 'RH', 'Técnica', '500000', '2026-01-05', '', '']),
        row(4, ['Beto 2', 'beto@empresa.com', 'RH', 'Técnica', '500000', '2026-01-05', '', '']),
      ],
    });

    expect(preview.ready).toBe(1);
    expect(preview.withErrors).toBe(1);
    // Existente não é erro: é uma linha ignorada (ou atualizada, noutro modo).
    expect(preview.skipped).toBe(1);
    expect(preview.rows[0].errors).toEqual([]);
    expect(preview.rows[0].existing).toBe(true);
    expect(preview.rows[0].warnings[0]).toMatch(/Esta pessoa já existe/);
    expect(preview.rows[2].errors[0]).toMatch(/O mesmo e-mail aparece também na linha 3/);
  });

  it('no modo atualizar, os existentes entram como atualização parcial', () => {
    const mapping = mappingFrom(HEADERS);
    const preview = buildImportPreview({
      ...baseOptions,
      mapping,
      duplicateMode: 'update',
      rows: [
        row(2, ['Ana Silva', 'existente@empresa.com', 'RH', 'Técnica', '500000', '2026-01-05', '', '']),
      ],
    });

    expect(preview.ready).toBe(1);
    expect(preview.updates).toBe(1);
    expect(preview.withErrors).toBe(0);
    expect(preview.rows[0].existing).toBe(true);
    expect(preview.rows[0].draft).toBeNull();
    // Só os campos preenchidos: uma célula vazia não apaga a ficha.
    expect(preview.rows[0].patch?.name).toBe('Ana Silva');
    expect(preview.rows[0].patch?.salary).toBe(500000);
    expect(preview.rows[0].patch?.nif).toBeUndefined();
  });

  it('associa departamentos e cargos existentes sem criar duplicados', () => {
    const mapping = mappingFrom(['Nome', 'Departamento', 'Cargo', 'Telefone']);
    const preview = buildImportPreview({
      existingEmails: [],
      knownDepartments: ['Operações'],
      knownRoles: ['Técnica de Logística'],
      mapping,
      rows: [row(2, ['Ana Manuel', 'OPERACOES', 'Tecnica de Logistica', '935 111 222'])],
    });

    expect(preview.ready).toBe(1);
    expect(preview.newDepartments).toEqual([]);
    expect(preview.newRoles).toEqual([]);
    expect(preview.rows[0].draft?.department).toBe('Operações');
    expect(preview.rows[0].draft?.role).toBe('Técnica de Logística');
  });

  it('só o nome bloqueia contactos: salário inválido é aviso e fica por completar', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: mappingFrom(HEADERS),
      rows: [row(2, ['Ana Manuel', '', '', '', 'abc', '', '', ''])],
    });

    expect(preview.ready).toBe(0);
    expect(preview.rows[0].errors).toEqual([
      'Falta contacto válido. Escreva um e-mail válido ou um telefone angolano válido (9 números a começar por 9, ex.: +244 923 000 111).',
    ]);
    expect(preview.rows[0].draft).toBeNull();
  });

  it('ignora também o salário em falta quando há telefone angolano válido', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: { 0: 'name', 4: 'salary', 7: 'phone' },
      rows: [row(2, ['Ana Manuel', '', '', '', 'abc', '', '', '+244 935 111 222'])],
    });

    expect(preview.ready).toBe(1);
    expect(preview.rows[0].errors).toEqual([]);
    expect(preview.rows[0].warnings.some((warning) => /salário/i.test(warning))).toBe(true);
    expect(preview.rows[0].draft?.salary).toBe(0);
    expect(preview.rows[0].draft?.notes).toMatch(/Salário base por completar/);
    expect(preview.withoutSalary).toBe(1);
  });

  it('rejeita apenas o nome em falta', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: mappingFrom(HEADERS),
      rows: [row(2, ['', '', '', '', '', '', '', ''])],
    });

    expect(preview.ready).toBe(0);
    expect(preview.rows[0].errors).toContain('Falta o nome completo. Escreva o nome da pessoa na coluna do nome.');
    expect(preview.rows[0].errors).toContain(
      'Falta contacto válido. Escreva um e-mail válido ou um telefone angolano válido (9 números a começar por 9, ex.: +244 923 000 111).'
    );
  });

  it('importa sem e-mail quando há telefone angolano válido', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: { 0: 'name', 1: 'email', 7: 'phone' },
      rows: [row(2, ['Ana Manuel Domingos', '', '', '', '', '', '', '+244 935 111 222'])],
    });

    expect(preview.ready).toBe(1);
    expect(preview.rows[0].errors).toHaveLength(0);
    expect(preview.rows[0].draft).not.toBeNull();
    expect(preview.rows[0].draft?.email).toBe('');
    expect(preview.rows[0].draft?.phone).toBe('+244 935 111 222');
    expect(preview.rows[0].draft?.salary).toBe(0);
    expect(preview.rows[0].draft?.joinDate).toBe('');
  });

  it('bloqueia sem e-mail válido e sem telefone angolano válido', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: { 0: 'name', 1: 'email', 7: 'phone' },
      rows: [
        row(2, ['Ana Manuel Domingos', '', '', '', '', '', '', '']),
        row(3, ['Beto Silva Santos', 'sem-arroba', '', '', '', '', '', '923 111']),
      ],
    });

    expect(preview.ready).toBe(0);
    expect(preview.rows[0].errors).toContain(
      'Falta contacto válido. Escreva um e-mail válido ou um telefone angolano válido (9 números a começar por 9, ex.: +244 923 000 111).'
    );
    expect(preview.rows[1].errors.some((error) => /e-mail válido ou um telefone angolano/.test(error))).toBe(true);
  });

  it('normaliza enums desconhecidos em aviso, sem bloquear', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: mappingFrom(HEADERS),
      rows: [
        row(2, ['Ana', 'ana@empresa.com', 'Engenharia', 'Engenheiro de Software', '500000', '2026-01-05', '', 'Xyz']),
      ],
    });

    expect(preview.ready).toBe(1);
    expect(preview.rows[0].warnings.some((warning) => /género/.test(warning))).toBe(true);
    expect(preview.rows[0].draft?.gender).toBeUndefined();
  });
});

describe('buildImportTemplate', () => {
  it('inclui os cabeçalhos do modelo', () => {
    const csv = buildImportTemplate();
    expect(csv).toContain('Nome completo');
    expect(csv).toContain('E-mail');
    expect(csv).toContain('Data de admissão');
    expect(csv.split('\n')).toHaveLength(3);
  });
});
