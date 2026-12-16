/** Tipos da importação de assiduidade do relógio de ponto. */

export interface PunchDay {
  /** Hora de entrada (HH:MM) ou null quando não marcou. */
  in: string | null;
  /** Hora de saída (HH:MM) ou null quando não marcou. */
  out: string | null;
}

export interface PunchEmployee {
  /** ID do ficheiro (coluna Employee ID). */
  id: string;
  name: string;
  /** Marcações por data (AAAA-MM-DD). Dias sem marcação não aparecem. */
  days: Record<string, PunchDay>;
}

export interface PunchFile {
  fileName: string;
  /** Datas das colunas do ficheiro, ordenadas (AAAA-MM-DD). */
  dates: string[];
  employees: PunchEmployee[];
}

export type PunchMatchStatus = 'matched' | 'ambiguous' | 'unmatched';

export interface PunchMatchCandidate {
  employeeId: string;
  name: string;
}

export interface PunchMatch {
  fileEmployee: PunchEmployee;
  employeeId: string | null;
  status: PunchMatchStatus;
  /** Funcionários do app com o mesmo nome (ou parecidos, quando não há exacto). */
  candidates: PunchMatchCandidate[];
}

export const JUSTIFICATION_REASONS = ['Doença', 'Férias', 'Licença', 'Outro'] as const;

export type JustificationReason = (typeof JUSTIFICATION_REASONS)[number];
