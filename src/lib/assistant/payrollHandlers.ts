import { payrollNet, type PayrollEntry } from '../../mockData';
import { formatMoney } from '../money';
import { canView } from '../permissions';
import type {
  AssistantCell,
  AssistantClassification,
  AssistantDataContext,
  AssistantIntent,
  AssistantResult,
} from './engine';

const PAYROLL_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'payroll.summary',
  'payroll.headcount',
  'payroll.totalGross',
  'payroll.totalNet',
  'payroll.totalDeductions',
  'payroll.allowances',
  'payroll.overtime',
  'payroll.absenceDeductions',
  'payroll.avgNet',
  'payroll.highestNet',
  'payroll.lowestNet',
  'payroll.byDepartment',
  'payroll.byStatus',
  'payroll.paid',
  'payroll.approvedUnpaid',
  'payroll.withoutCalculation',
  'payroll.employerCost',
  'payroll.irtBrackets',
  'payroll.topIrt',
  'payroll.variance',
]);

export function classifyPayrollIntent(
  n: string,
): { intent: AssistantIntent; label: string } | null {
  // Preserva as intenções existentes.
  if (/resumo da folha/.test(n)) return null;
  if (/sem iban/.test(n)) return null;

  // 1. Resumo / panorama da folha
  if (/(resumo|panorama)/.test(n) && /(folha|salarial)/.test(n)) {
    return { intent: 'payroll.summary', label: 'Resumo da folha' };
  }

  // 2. Número de lançamentos
  if (/(quantos|numero de)/.test(n) && /(lancamento|colaborador|funcionario)/.test(n) && /(folha|processamento)/.test(n)) {
    return { intent: 'payroll.headcount', label: 'Lançamentos da folha' };
  }

  // 3. Massa salarial bruta
  if (/(massa salarial|salario bruto|total bruto|bruto total)/.test(n)) {
    return { intent: 'payroll.totalGross', label: 'Massa salarial bruta' };
  }

  // 4. Total líquido
  if (/(total liquido|liquido total|total a pagar)/.test(n)) {
    return { intent: 'payroll.totalNet', label: 'Total líquido da folha' };
  }

  // 5. Total de descontos
  if (/(total.*desconto|descontos totais|total de descontos)/.test(n)) {
    return { intent: 'payroll.totalDeductions', label: 'Total de descontos' };
  }

  // 6. Subsídios
  if (/(subsidio|subsidios)/.test(n) && /(total|folha|pago)/.test(n)) {
    return { intent: 'payroll.allowances', label: 'Total de subsídios' };
  }

  // 7. Horas extra
  if (/(horas extra)/.test(n) && /(total|folha|pag)/.test(n)) {
    return { intent: 'payroll.overtime', label: 'Horas extra na folha' };
  }

  // 8. Descontos por faltas
  if (/(descont.*falta|faltas.*descont)/.test(n)) {
    return { intent: 'payroll.absenceDeductions', label: 'Descontos por faltas' };
  }

  // 9. Líquido médio
  if (/(liquido medio|media.*liquido)/.test(n)) {
    return { intent: 'payroll.avgNet', label: 'Líquido médio' };
  }

  // 10. Maior líquido
  if (/(maior liquido|liquido mais alto|quem recebe mais)/.test(n)) {
    return { intent: 'payroll.highestNet', label: 'Maiores líquidos' };
  }

  // 11. Menor líquido
  if (/(menor liquido|liquido mais baixo|quem recebe menos)/.test(n)) {
    return { intent: 'payroll.lowestNet', label: 'Menores líquidos' };
  }

  // 12. Por departamento
  if (/(folha|liquido).*(por departamento)|(por departamento).*(folha|liquido)/.test(n)) {
    return { intent: 'payroll.byDepartment', label: 'Folha por departamento' };
  }

  // 13. Por estado
  if (/(por estado|distribuicao.*estado|estados da folha|em rascunho)/.test(n) && /(lancamento|folha)/.test(n)) {
    return { intent: 'payroll.byStatus', label: 'Lançamentos por estado' };
  }

  // 14. Aprovados por pagar
  if (/(aprovad)/.test(n) && /(nao.*pag|por pagar|ainda nao foram pagos)/.test(n)) {
    return { intent: 'payroll.approvedUnpaid', label: 'Aprovados por pagar' };
  }

  // 15. Já pagos
  if (/(pagos|foram pagos)/.test(n) && /(lancamento|folha)/.test(n) && !/(nao.*pag|por pagar)/.test(n)) {
    return { intent: 'payroll.paid', label: 'Lançamentos pagos' };
  }

  // 16. Sem cálculo do motor
  if (/(sem calculo|nao tem calculo|sem detalhe de calculo)/.test(n)) {
    return { intent: 'payroll.withoutCalculation', label: 'Lançamentos sem cálculo' };
  }

  // 17. Custo para a empresa
  if (/(custo.*empresa|custo empregador)/.test(n) && /(folha|salarial)/.test(n)) {
    return { intent: 'payroll.employerCost', label: 'Custo total para a empresa' };
  }

  // 18. Escalões de IRT
  if (/(escalao|escaloes)/.test(n) && /(irt)/.test(n)) {
    return { intent: 'payroll.irtBrackets', label: 'Escalões de IRT' };
  }

  // 19. Quem paga mais IRT
  if (/(mais irt|maior irt)/.test(n)) {
    return { intent: 'payroll.topIrt', label: 'Maiores contribuintes de IRT' };
  }

  // 20. Comparação com o mês anterior
  if (/(compara)/.test(n) && /(folha)/.test(n) && /(mes passado|anterior)/.test(n)) {
    return { intent: 'payroll.variance', label: 'Comparação da folha com o mês anterior' };
  }

  return null;
}

const denied = (intent: AssistantIntent): AssistantResult => ({
  intent,
  source: 'Folha de Pagamento · acesso restrito',
  sourceModule: 'Folha de Pagamento',
  lead: 'Não tem permissão de leitura para consultar a **Folha de Pagamento**. Peça à conta principal para ajustar o seu acesso em Configurações.',
  denied: true,
  followUps: [],
});

const out = (
  c: AssistantClassification,
  source: string,
  lead: string,
  rest: Partial<AssistantResult> = {},
): AssistantResult => ({
  intent: c.intent,
  source,
  sourceModule: 'Folha de Pagamento',
  lead,
  followUps: ['Simula a folha deste mês', 'Qual é o total de INSS (trabalhador e empresa) deste mês?'],
  ...rest,
});

const grossOf = (e: PayrollEntry): number =>
  e.calculation?.gross ?? e.salary + e.allowances + e.overtime;

const deductionsOf = (e: PayrollEntry): number =>
  e.calculation?.totalDeductions ?? e.deductions + e.absenceDeductions;

const money = (v: number) => `${formatMoney(v)} AOA`;

const sum = (list: number[]) => list.reduce((s, v) => s + v, 0);

const prevPeriod = (period: string): string => {
  const [y, m] = period.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
};

export function runPayrollQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !PAYROLL_INTENTS.has(c.intent)) return null;
  if (!canView(data.permissions, 'payroll')) return denied(c.intent);

  const entries = (data.payroll ?? []).filter((e) => e.period === c.period);
  const totalNet = sum(entries.map(payrollNet));

  if (c.intent === 'payroll.summary') {
    const totalGross = sum(entries.map(grossOf));
    const totalDed = sum(entries.map(deductionsOf));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Em **${c.periodLabel}** há **${entries.length} lançamento(s)**: bruto de **${money(totalGross)}**, descontos de **${money(totalDed)}** e líquido de **${money(totalNet)}**.`, {
      metrics: [
        { label: 'Lançamentos', value: String(entries.length) },
        { label: 'Bruto', value: money(totalGross) },
        { label: 'Descontos', value: money(totalDed) },
        { label: 'Líquido', value: money(totalNet) },
      ],
    });
  }

  if (c.intent === 'payroll.headcount') {
    const count = entries.length;
    const paid = entries.filter((e) => e.status === 'Pago').length;
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `A folha de **${c.periodLabel}** tem **${count} lançamento(s)**, dos quais **${paid}** já estão pagos.`, {
      metrics: [
        { label: 'Lançamentos', value: String(count) },
        { label: 'Pagos', value: String(paid) },
        { label: 'Por pagar', value: String(count - paid) },
      ],
    });
  }

  if (c.intent === 'payroll.totalGross') {
    const total = sum(entries.map(grossOf));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `A massa salarial bruta de **${c.periodLabel}** é de **${money(total)}**.`, {
      metrics: [{ label: 'Bruto total', value: money(total) }],
    });
  }

  if (c.intent === 'payroll.totalNet') {
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `O total líquido da folha de **${c.periodLabel}** é de **${money(totalNet)}**.`, {
      metrics: [{ label: 'Líquido total', value: money(totalNet) }],
    });
  }

  if (c.intent === 'payroll.totalDeductions') {
    const total = sum(entries.map(deductionsOf));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `O total de descontos da folha de **${c.periodLabel}** é de **${money(total)}**.`, {
      metrics: [{ label: 'Descontos totais', value: money(total) }],
    });
  }

  if (c.intent === 'payroll.allowances') {
    const total = sum(entries.map((e) => e.allowances));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `O total de subsídios pagos em **${c.periodLabel}** é de **${money(total)}**.`, {
      metrics: [{ label: 'Subsídios', value: money(total) }],
    });
  }

  if (c.intent === 'payroll.overtime') {
    const total = sum(entries.map((e) => e.overtime));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `O total de horas extra pagas em **${c.periodLabel}** é de **${money(total)}**.`, {
      metrics: [{ label: 'Horas extra', value: money(total) }],
    });
  }

  if (c.intent === 'payroll.absenceDeductions') {
    const total = sum(entries.map((e) => e.absenceDeductions));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Foram descontados **${money(total)}** por faltas na folha de **${c.periodLabel}**.`, {
      metrics: [{ label: 'Descontos por faltas', value: money(total) }],
    });
  }

  if (c.intent === 'payroll.avgNet') {
    const avg = entries.length ? totalNet / entries.length : 0;
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `O líquido médio por lançamento em **${c.periodLabel}** é de **${money(avg)}**.`, {
      metrics: [{ label: 'Líquido médio', value: money(avg) }],
    });
  }

  if (c.intent === 'payroll.highestNet' || c.intent === 'payroll.lowestNet') {
    const isHigh = c.intent === 'payroll.highestNet';
    const list = [...entries]
      .sort((a, b) => (isHigh ? payrollNet(b) - payrollNet(a) : payrollNet(a) - payrollNet(b)))
      .slice(0, 10);
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, isHigh
      ? `Os **maiores líquidos** da folha de **${c.periodLabel}**.`
      : `Os **menores líquidos** da folha de **${c.periodLabel}**.`, {
      table: list.length
        ? {
            title: isHigh ? 'Maiores líquidos' : 'Menores líquidos',
            subtitle: c.periodLabel,
            filename: `assistente-folha-${isHigh ? 'maiores' : 'menores'}-liquidos-${c.period}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'dept', label: 'Departamento' },
              { key: 'net', label: 'Líquido', num: true },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              name: { text: e.employee },
              dept: { text: e.department || '—' },
              net: { text: money(payrollNet(e)) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'payroll.byDepartment') {
    const map = new Map<string, { count: number; net: number }>();
    for (const e of entries) {
      const key = e.department || 'Sem departamento';
      const cur = map.get(key) ?? { count: 0, net: 0 };
      cur.count += 1;
      cur.net += payrollNet(e);
      map.set(key, cur);
    }
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([dept, v]) => ({
      dept: { text: dept },
      count: { text: String(v.count) },
      net: { text: money(v.net) },
    }));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Custo líquido da folha de **${c.periodLabel}** por departamento.`, {
      table: { title: 'Folha por departamento', subtitle: c.periodLabel, filename: `assistente-folha-departamentos-${c.period}`, columns: [{ key: 'dept', label: 'Departamento', strong: true }, { key: 'count', label: 'Lançamentos', num: true }, { key: 'net', label: 'Líquido', num: true }], rows },
    });
  }

  if (c.intent === 'payroll.byStatus') {
    const map = new Map<string, { count: number; net: number }>();
    for (const e of entries) {
      const cur = map.get(e.status) ?? { count: 0, net: 0 };
      cur.count += 1;
      cur.net += payrollNet(e);
      map.set(e.status, cur);
    }
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([status, v]) => ({
      status: { text: status },
      count: { text: String(v.count) },
      net: { text: money(v.net) },
    }));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Lançamentos de **${c.periodLabel}** por estado.`, {
      table: { title: 'Lançamentos por estado', subtitle: c.periodLabel, filename: `assistente-folha-estados-${c.period}`, columns: [{ key: 'status', label: 'Estado', strong: true }, { key: 'count', label: 'Lançamentos', num: true }, { key: 'net', label: 'Líquido', num: true }], rows },
    });
  }

  if (c.intent === 'payroll.paid') {
    const list = entries.filter((e) => e.status === 'Pago');
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Há **${list.length} lançamento(s) pago(s)** em **${c.periodLabel}**, no total de **${money(sum(list.map(payrollNet)))}**.`, {
      table: list.length
        ? {
            title: 'Lançamentos pagos',
            subtitle: c.periodLabel,
            filename: `assistente-folha-pagos-${c.period}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'net', label: 'Líquido', num: true },
              { key: 'paidAt', label: 'Pago em' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              name: { text: e.employee, sub: e.department || '—' },
              net: { text: money(payrollNet(e)) },
              paidAt: { text: e.paidAt ? e.paidAt.slice(0, 10) : '—' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'payroll.approvedUnpaid') {
    const list = entries.filter((e) => e.status === 'Aprovado');
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Há **${list.length} lançamento(s) aprovado(s) por pagar** em **${c.periodLabel}**, no total de **${money(sum(list.map(payrollNet)))}**.`, {
      table: list.length
        ? {
            title: 'Aprovados por pagar',
            subtitle: c.periodLabel,
            filename: `assistente-folha-aprovados-por-pagar-${c.period}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'net', label: 'Líquido', num: true },
              { key: 'state', label: 'Estado' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              name: { text: e.employee, sub: e.department || '—' },
              net: { text: money(payrollNet(e)) },
              state: { text: e.status, badgeTone: 'warning' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'payroll.withoutCalculation') {
    const list = entries.filter((e) => !e.calculation);
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Há **${list.length} lançamento(s)** sem detalhe de cálculo do motor em **${c.periodLabel}**.`, {
      table: list.length
        ? {
            title: 'Sem cálculo do motor',
            subtitle: c.periodLabel,
            filename: `assistente-folha-sem-calculo-${c.period}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'state', label: 'Estado' },
              { key: 'net', label: 'Líquido', num: true },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              name: { text: e.employee, sub: e.department || '—' },
              state: { text: e.status },
              net: { text: money(payrollNet(e)) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'payroll.employerCost') {
    const cost = sum(entries.map((e) => e.calculation?.employerCost ?? grossOf(e)));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `O custo total da folha de **${c.periodLabel}** para a empresa é de **${money(cost)}**.`, {
      metrics: [{ label: 'Custo empresa', value: money(cost) }],
    });
  }

  if (c.intent === 'payroll.irtBrackets') {
    const map = new Map<string, number>();
    for (const e of entries) {
      const key = e.calculation?.irtBracketLabel || 'Sem escalão';
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([bracket, count]) => ({
      bracket: { text: bracket },
      count: { text: String(count) },
    }));
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Escalões de IRT aplicados nos **${entries.length} lançamento(s)** de **${c.periodLabel}**.`, {
      table: { title: 'Escalões de IRT', subtitle: c.periodLabel, filename: `assistente-folha-escaloes-irt-${c.period}`, columns: [{ key: 'bracket', label: 'Escalão', strong: true }, { key: 'count', label: 'Lançamentos', num: true }], rows },
    });
  }

  if (c.intent === 'payroll.topIrt') {
    const list = [...entries]
      .sort((a, b) => (b.calculation?.irt ?? 0) - (a.calculation?.irt ?? 0))
      .slice(0, 10);
    return out(c, `Folha de Pagamento · ${c.periodLabel}`, `Colaboradores que mais contribuíram para o IRT em **${c.periodLabel}**.`, {
      table: list.length
        ? {
            title: 'Maiores contribuintes de IRT',
            subtitle: c.periodLabel,
            filename: `assistente-folha-top-irt-${c.period}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'irt', label: 'IRT', num: true },
              { key: 'net', label: 'Líquido', num: true },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              name: { text: e.employee, sub: e.department || '—' },
              irt: { text: money(e.calculation?.irt ?? 0) },
              net: { text: money(payrollNet(e)) },
            })),
          }
        : undefined,
    });
  }

  // payroll.variance
  const prev = prevPeriod(c.period);
  const prevEntries = (data.payroll ?? []).filter((e) => e.period === prev);
  const prevNet = sum(prevEntries.map(payrollNet));
  const diff = totalNet - prevNet;
  const pct = prevNet > 0 ? Math.round((diff / prevNet) * 1000) / 10 : null;
  return out(c, `Folha de Pagamento · ${c.periodLabel} vs ${prev}`, prevEntries.length === 0
    ? `Não há lançamentos em **${prev}** para comparar com **${c.periodLabel}** (líquido atual: **${money(totalNet)}**).`
    : `O líquido de **${c.periodLabel}** é **${money(totalNet)}**, contra **${money(prevNet)}** em **${prev}** (${diff >= 0 ? '+' : ''}${money(diff)}${pct !== null ? `, ${diff >= 0 ? '+' : ''}${pct}%` : ''}).`, {
    metrics: [
      { label: 'Líquido atual', value: money(totalNet) },
      { label: 'Líquido anterior', value: money(prevNet) },
      { label: 'Variação', value: money(diff) },
    ],
  });
}
