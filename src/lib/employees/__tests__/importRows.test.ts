import { describe, expect, it } from 'vitest';
import {
  analyzeColumns,
  autoMapColumns,
  buildImportPreview,
  buildImportTemplate,
  buildRejectedRowsCsv,
  findHeaderRow,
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
    expect(csv).toContain('Motivo da rejeição');
    expect(csv).toContain('Jo;beto@empresa.com;Indique o nome completo.');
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

  it('bloqueia e-mails existentes e repetidos no lote', () => {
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
    expect(preview.withErrors).toBe(2);
    expect(preview.rows[0].errors[0]).toMatch(/Já existe um funcionário/);
    expect(preview.rows[2].errors[0]).toMatch(/E-mail repetido na folha \(também na linha 3\)/);
  });

  it('só o nome bloqueia: salário inválido é aviso e fica por completar', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: mappingFrom(HEADERS),
      rows: [row(2, ['Ana Manuel', '', '', '', 'abc', '', '', ''])],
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
    expect(preview.rows[0].errors).toEqual(['Indique o nome completo.']);
  });

  it('importa uma linha sem e-mail, departamento, cargo, salário ou admissão', () => {
    const preview = buildImportPreview({
      ...baseOptions,
      mapping: mappingFrom(HEADERS),
      rows: [row(2, ['Ana Manuel Domingos', '', '', '', '', '', '', ''])],
    });

    expect(preview.ready).toBe(1);
    expect(preview.rows[0].errors).toHaveLength(0);
    expect(preview.rows[0].draft).not.toBeNull();
    expect(preview.rows[0].draft?.email).toBe('');
    expect(preview.rows[0].draft?.salary).toBe(0);
    expect(preview.rows[0].draft?.joinDate).toBe('');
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
