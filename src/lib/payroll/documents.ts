import type { CompanySettings, Employee, PayrollEntry } from '../../mockData';
import { payrollNet } from '../../mockData';
import { exportExcel } from '../excel';
import { formatPeriod } from '../dates';
import { buildPayrollEntryDetail, formatExactMoney } from './entryDetail';

/**
 * Documentos da folha de pagamento.
 *
 * - Recibo de pagamento: um por funcionário, com salário base, subsídios,
 *   horas extra e descontos detalhados (INSS, IRT, faltas, atrasos e ajuste).
 * - Carta ao banco: um ofício por período, com a lista nome + IBAN + valor.
 *
 * Os dois são gerados como HTML imprimível (A4) numa janela nova.
 */

const esc = (value: string | number | undefined | null): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const money = (value: number): string => `${formatExactMoney(value)} Kz`;

const dateLong = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-AO', { day: '2-digit', month: 'long', year: 'numeric' });
};

const dateShort = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${d.getFullYear()}`;
};

/** IBAN angolano com os blocos de 4 caracteres costumados. */
export const formatIban = (value: string | undefined): string => {
  const clean = (value ?? '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return '[Sem IBAN na ficha]';
  return clean.replace(/(.{4})(?=.)/g, '$1 ');
};

const CSS = `
  :root{--ink:#17202b;--muted:#5b6b7c;--line:#cfd8e3;--soft:#eef2f6;--brand:#1b4f8a;--danger:#b42318;background:#e9edf2}
  *{box-sizing:border-box}
  body{margin:0;background:#e9edf2;color:#17202b;font-family:Arial,Helvetica,sans-serif;padding:24px}
  .toolbar{max-width:800px;margin:0 auto 16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
  .toolbar p{margin:0;font-size:13px;color:#5b6b7c}
  .toolbar button{border:1px solid #1b4f8a;background:#fff;color:#1b4f8a;border-radius:6px;padding:8px 14px;font-size:13px;cursor:pointer}
  .sheet{background:#fff;max-width:800px;margin:0 auto;padding:44px 48px 36px;box-shadow:0 4px 24px rgba(16,24,40,.12)}
  header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;border-bottom:3px solid #1b4f8a;padding-bottom:18px}
  .logo{width:54px;height:54px;border-radius:8px;background:#1b4f8a;color:#fff;display:grid;place-items:center;font-weight:bold;font-size:20px;flex:none;overflow:hidden}
  .logo img{width:100%;height:100%;object-fit:contain;background:#fff}
  .company{flex:1}.company h1{margin:0;font-size:20px}.company p{margin:3px 0 0;font-size:12px;color:#5b6b7c;line-height:1.5}
  .doc-title{text-align:right;flex:none}.doc-title h2{margin:0;font-size:19px;letter-spacing:.03em;color:#1b4f8a}
  .doc-title p{margin:4px 0 0;font-size:12px;color:#5b6b7c}.doc-title .ref{font-weight:bold;color:#17202b}
  .doc-title.small{font-size:12px;line-height:1.7}.doc-title.small h2{font-size:15px}
  section{margin-top:22px}
  h3{margin:0 0 10px;font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:#1b4f8a;border-bottom:1px solid #cfd8e3;padding-bottom:6px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 28px;font-size:13px;margin:0}
  .grid div{display:flex;justify-content:space-between;gap:12px;padding:4px 0}
  .grid dt{color:#5b6b7c}.grid dd{margin:0;font-weight:bold;text-align:right}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th{background:#eef2f6;color:#5b6b7c;font-size:11px;text-transform:uppercase;letter-spacing:.05em;text-align:left;padding:8px 10px;border:1px solid #cfd8e3}
  th.r,td.r{text-align:right}th.c,td.c{text-align:center}
  td{padding:8px 10px;border:1px solid #cfd8e3;vertical-align:top}
  td.detail{color:#5b6b7c;font-size:12px}
  td.r{font-variant-numeric:tabular-nums;white-space:nowrap}
  td.neg{color:#b42318;font-weight:bold}
  td.num{color:#5b6b7c;white-space:nowrap}
  td.iban{font-variant-numeric:tabular-nums;white-space:nowrap}
  tr.total td{background:#eef2f6;font-weight:bold;border-top:2px solid #1b4f8a}
  .net{margin-top:18px;border:2px solid #1b4f8a;border-radius:8px;padding:16px 18px;display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap}
  .net .label{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#5b6b7c;font-weight:bold}
  .net .value{font-size:26px;font-weight:bold;color:#1b4f8a;font-variant-numeric:tabular-nums}
  .words{margin-top:8px;font-size:13px;color:#5b6b7c}.words strong{color:#17202b}
  .note{margin-top:16px;font-size:12px;color:#5b6b7c;line-height:1.6;background:#eef2f6;border-radius:6px;padding:10px 12px}
  .dest{margin-top:24px;font-size:13px;line-height:1.7}.dest strong{font-size:14px}
  .subject{margin-top:20px;font-size:13px}.subject strong{background:#eef2f6;padding:2px 6px;border-radius:4px}
  p.body{font-size:13.5px;line-height:1.75;margin:14px 0 0}
  ol.instructions{margin:0;padding-left:20px;font-size:13px;line-height:1.8}
  .annex{margin-top:16px;display:flex;align-items:center;gap:10px;font-size:13px;border:1px dashed #cfd8e3;border-radius:6px;padding:10px 12px}
  .annex .icon{display:grid;place-items:center;width:34px;height:30px;border-radius:6px;background:#e6f4ea;color:#137333;font-weight:bold;font-size:11px;flex:none}
  .signatures{display:grid;grid-template-columns:1fr 1fr;gap:48px;margin-top:52px;font-size:12px;color:#5b6b7c;text-align:center}
  .signatures .line{border-top:1px solid #17202b;padding-top:8px;margin-top:44px}
  footer{margin-top:36px;border-top:1px solid #cfd8e3;padding-top:10px;font-size:11px;color:#5b6b7c;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
  @media (max-width:640px){body{padding:12px}.sheet{padding:26px 20px}header{flex-direction:column}.doc-title{text-align:left}.grid,.signatures{grid-template-columns:1fr}.signatures{gap:28px}table{font-size:12px}}
  @media print{body{background:#fff;padding:0}.toolbar{display:none}.sheet{box-shadow:none;max-width:none;padding:0}@page{size:A4;margin:16mm}}
`;

interface DocContext {
  company: CompanySettings;
  logoUrl?: string;
  employee?: Employee | null;
  attendance?: Parameters<typeof buildPayrollEntryDetail>[0]['attendance'];
  shifts?: Parameters<typeof buildPayrollEntryDetail>[0]['shifts'];
  shiftAssignments?: Parameters<typeof buildPayrollEntryDetail>[0]['shiftAssignments'];
  payrollRules: Parameters<typeof buildPayrollEntryDetail>[0]['payrollRules'];
}

const headerHtml = (ctx: DocContext, right: string): string => {
  const c = ctx.company;
  const logo = ctx.logoUrl
    ? `<div class="logo"><img src="${esc(ctx.logoUrl)}" alt=""></div>`
    : `<div class="logo">${esc((c.name || 'E').charAt(0))}</div>`;
  const meta = [
    c.nif ? `NIF: ${esc(c.nif)}` : '',
    c.address,
    [c.city, c.country].filter(Boolean).join(', '),
    c.phone ? `Tel.: ${esc(c.phone)}` : '',
    c.email,
  ]
    .filter(Boolean)
    .join(' · ');
  return `<header>${logo}<div class="company"><h1>${esc(c.name || 'Empresa')}</h1><p>${meta}</p></div><div class="doc-title">${right}</div></header>`;
};

const openDoc = (title: string, body: string): boolean => {
  const html = `<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  return true;
};

/** Recibo de pagamento de um lançamento. */
export function openPayrollReceipt(entry: PayrollEntry, ctx: DocContext): boolean {
  const employee = ctx.employee ?? null;
  const detail = buildPayrollEntryDetail({
    entry,
    employee,
    attendance: ctx.attendance ?? [],
    shifts: ctx.shifts ?? [],
    shiftAssignments: ctx.shiftAssignments ?? [],
    payrollRules: ctx.payrollRules,
  });

  const net = detail.net;
  const gross = detail.gross;
  const periodLabel = formatPeriod(entry.period);
  const ref = `REC-${entry.period}-${(employee?.employeeNumber || entry.employeeId).replace(/[^A-Za-z0-9-]/g, '')}`;
  const today = new Date().toISOString().slice(0, 10);
  const paidDate = entry.paidAt ?? entry.approvedAt ?? today;

  const earningRows = detail.earnings
    .map(
      (item) =>
        `<tr><td>${esc(item.label)}</td><td class="detail">${item.inssBase !== undefined ? `Base INSS: ${money(item.inssBase)} · Base IRT: ${money(item.irtBase ?? 0)}` : ''}</td><td class="r">${money(item.amount)}</td></tr>`
    )
    .join('');

  const deductionRows = detail.deductions
    .map((item) => {
      const detailText = [item.formulaOrBasis, item.meta].filter(Boolean).join('<br>');
      return `<tr><td>${esc(item.label)}</td><td class="detail">${detailText}</td><td class="r ${item.amount > 0 ? 'neg' : ''}">${item.amount > 0 ? `− ${money(item.amount)}` : money(0)}</td></tr>`;
    })
    .join('');

  const body = `
    <div class="toolbar"><p>Recibo de pagamento · ${esc(periodLabel)}</p><button type="button" onclick="window.print()">Imprimir / guardar em PDF</button></div>
    <article class="sheet">
      ${headerHtml(
        ctx,
        `<h2>RECIBO DE PAGAMENTO</h2><p>Referência: <span class="ref">${esc(ref)}</span></p><p>Emitido em: ${esc(dateShort(today))}</p>`
      )}
      <section>
        <h3>Dados do funcionário</h3>
        <dl class="grid">
          <div><dt>Nome</dt><dd>${esc(entry.employee)}</dd></div>
          <div><dt>N.º de funcionário</dt><dd>${esc(employee?.employeeNumber ?? '—')}</dd></div>
          <div><dt>Cargo</dt><dd>${esc(entry.role || '—')}</dd></div>
          <div><dt>Departamento</dt><dd>${esc(entry.department || '—')}</dd></div>
          <div><dt>Período</dt><dd>${esc(periodLabel)}</dd></div>
          <div><dt>Data de pagamento</dt><dd>${esc(dateShort(paidDate))}</dd></div>
          <div><dt>NIF</dt><dd>${esc(employee?.nif ?? '—')}</dd></div>
          <div><dt>IBAN</dt><dd>${esc(formatIban(employee?.iban))}</dd></div>
        </dl>
      </section>

      <section>
        <h3>Remunerações</h3>
        <table>
          <thead><tr><th>Descrição</th><th>Detalhe</th><th class="r">Valor (Kz)</th></tr></thead>
          <tbody>
            ${earningRows}
            <tr class="total"><td colspan="2">Total bruto</td><td class="r">${money(gross)}</td></tr>
          </tbody>
        </table>
      </section>

      <section>
        <h3>Descontos detalhados</h3>
        <table>
          <thead><tr><th>Desconto</th><th>Base de cálculo</th><th class="r">Valor (Kz)</th></tr></thead>
          <tbody>
            ${deductionRows}
            <tr class="total"><td colspan="2">Total de descontos</td><td class="r neg">− ${money(detail.totalDeductions)}</td></tr>
          </tbody>
        </table>
      </section>

      <div class="net"><span class="label">Líquido a pagar</span><span class="value">${money(net)}</span></div>

      <p class="note">O pagamento é feito por transferência bancária para o IBAN indicado acima. O INSS e o IRT são calculados pelas regras em vigor no período. Em caso de dúvida sobre qualquer valor, contacte o departamento de Recursos Humanos.</p>

      <div class="signatures">
        <div><div class="line">Assinatura do funcionário<br>${esc(entry.employee)}</div></div>
        <div><div class="line">Recursos Humanos / Finanças<br>[Nome e assinatura]</div></div>
      </div>

      <footer><span>${esc(ctx.company.name || '')} · NIF ${esc(ctx.company.nif || '—')}</span><span>Recibo ${esc(ref)} · ${esc(entry.status)}</span></footer>
    </article>`;
  return openDoc(`Recibo de pagamento — ${entry.employee}`, body);
}

export interface BankLetterRow {
  name: string;
  iban: string;
  amount: number;
}

export interface BankLetterInput {
  /** Período no formato AAAA-MM. */
  period: string;
  /** Data de valor no formato AAAA-MM-DD (transferências). */
  valueDate: string;
  /** Conta da empresa a debitar. Opcional: casas entre colchetes são assinaladas. */
  companyAccount?: string;
  companyIban?: string;
  /** Nome do banco. Opcional. */
  bankName?: string;
  rows: BankLetterRow[];
}

/** Lista do banco em Excel: nome, IBAN e valor a pagar, com o total no fim. */
export async function exportBankPayrollExcel(input: BankLetterInput): Promise<boolean> {
  const total = input.rows.reduce((sum, row) => sum + row.amount, 0);
  const saved = await exportExcel({
    filename: `pagamento-salarios-${input.period}.xlsx`,
    sheetName: 'Pagamentos',
    rows: [...input.rows, { name: 'TOTAL', iban: '', amount: total }],
    columns: [
      { header: 'Nome do funcionário', width: 32, value: (row) => row.name },
      { header: 'IBAN', width: 30, value: (row) => row.iban },
      { header: 'Valor a pagar (Kz)', width: 20, value: (row) => row.amount },
    ],
  });
  return saved;
}

/** Carta ao banco com a lista de transferências do período (nome, IBAN, valor). */
export function openBankLetter(input: BankLetterInput, ctx: DocContext): boolean {
  const total = input.rows.reduce((sum, row) => sum + row.amount, 0);
  const periodLabel = formatPeriod(input.period);
  const reference = `SAL-${input.period}`;
  const today = new Date().toISOString().slice(0, 10);
  const missingIban = input.rows.filter((row) => !row.iban.trim()).length;

  const rowsHtml = input.rows
    .map(
      (row, index) =>
        `<tr><td class="c num">${index + 1}</td><td>${esc(row.name)}</td><td class="iban">${esc(formatIban(row.iban))}</td><td class="r">${formatExactMoney(row.amount)}</td></tr>`
    )
    .join('');

  const body = `
    <div class="toolbar"><p>Carta ao banco · ${esc(periodLabel)}</p><button type="button" onclick="window.print()">Imprimir / guardar em PDF</button></div>
    <article class="sheet">
      ${headerHtml(
        ctx,
        `<p>Ofício n.º <strong>FIN-${input.period}-001</strong><br>${esc(ctx.company.city || 'Luanda')}, ${esc(dateLong(today))}</p>`
      )}

      <div class="dest">
        <strong>Ao Banco${input.bankName ? ` ${esc(input.bankName)}` : ''}</strong><br>
        [Agência ou Departamento de Empresas]<br>
        [Morada do banco]<br>
        ${esc(ctx.company.city || 'Luanda')}
      </div>

      <p class="subject">Assunto: <strong>Pedido de transferência de salários — período de ${esc(periodLabel.toLowerCase())}</strong></p>

      <p class="body">Exmos. Senhores,</p>
      <p class="body">Solicitamos a V. Ex.as que procedam ao débito da nossa conta <strong>n.º ${esc(input.companyAccount || '[indicar a conta da empresa]')}</strong> e à transferência dos valores abaixo indicados para as contas dos nossos funcionários, referentes ao processamento salarial do período de <strong>${esc(periodLabel.toLowerCase())}</strong>, com valor data de <strong>${esc(dateShort(input.valueDate))}</strong>.</p>

      <section>
        <h3>Dados do pagamento</h3>
        <dl class="grid">
          <div><dt>Conta a debitar</dt><dd>${esc(input.companyAccount || '[indicar a conta]')}</dd></div>
          <div><dt>IBAN da conta</dt><dd>${esc(formatIban(input.companyIban))}</dd></div>
          <div><dt>Período</dt><dd>${esc(periodLabel)}</dd></div>
          <div><dt>Valor data</dt><dd>${esc(dateShort(input.valueDate))}</dd></div>
          <div><dt>N.º de transferências</dt><dd>${input.rows.length}</dd></div>
          <div><dt>Referência</dt><dd>${esc(reference)}</dd></div>
        </dl>
      </section>

      <section>
        <h3>Transferências solicitadas</h3>
        <table>
          <thead><tr><th class="c" style="width:36px">#</th><th>Nome do funcionário</th><th>IBAN</th><th class="r">Valor a pagar (Kz)</th></tr></thead>
          <tbody>
            ${rowsHtml}
            <tr class="total"><td colspan="3">Total a transferir</td><td class="r">${formatExactMoney(total)}</td></tr>
          </tbody>
        </table>
      </section>

      <div class="annex">
        <span class="icon">XLSX</span>
        <span><strong>Anexo:</strong> folha em Excel com a mesma lista (nome do funcionário, IBAN e valor a pagar), para carregamento no banco. O total do Excel tem de ser igual ao total desta carta.</span>
      </div>

      <section>
        <h3>Instruções</h3>
        <ol class="instructions">
          <li>Debitar a conta indicada pela soma dos valores da tabela.</li>
          <li>Transferir cada valor para o IBAN correspondente, com a referência <strong>${esc(reference)}</strong>.</li>
          <li>Sem comissões de transferência para a nossa conta, salvo indicação em contrário.</li>
          <li>Enviar o comprovativo das transferências por e-mail para ${esc(ctx.company.email || '[e-mail financeiro]')}.</li>
        </ol>
      </section>

      <p class="note">Em caso de IBAN inválido ou divergência de valores, pedimos que não executem essa transferência e que nos informem de imediato, para correção.${missingIban > 0 ? ` Atenção: ${missingIban} funcionário(s) não tem IBAN na ficha.` : ''}</p>

      <p class="body">Agradecemos a habitual colaboração.</p>

      <div class="signatures">
        <div><div class="line">Administração / Finanças<br>[Nome e assinatura]</div></div>
        <div><div class="line">Recursos Humanos<br>[Nome e assinatura]</div></div>
      </div>

      <footer><span>${esc(ctx.company.name || '')} · NIF ${esc(ctx.company.nif || '—')}</span><span>Ofício FIN-${esc(input.period)}-001 · Anexo: folha Excel</span></footer>
    </article>`;
  return openDoc(`Carta ao banco — ${periodLabel}`, body);
}

/** Valor líquido de um lançamento, para a lista do banco. */
export const bankAmountOf = (entry: PayrollEntry): number => payrollNet(entry);
