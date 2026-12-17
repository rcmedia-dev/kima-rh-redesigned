import type { CompanySettings, Employee, PayrollEntry } from '../../mockData';
import { payrollNet } from '../../mockData';
import { exportExcel } from '../excel';
import { formatPeriod } from '../dates';
import { buildPayrollEntryDetail, formatExactMoney } from './entryDetail';

/**
 * Documentos da folha de pagamento.
 *
 * - Recibo de pagamento: folha A4 com duas vias (empresa + colaborador,
 *   cortar ao meio), com salário base, subsídios, horas extra e descontos
 *   detalhados (INSS, IRPS/IRT com a taxa do escalão, faltas e atrasos).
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

const parseDate = (value: string): Date | null => {
  if (!value) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};

const dateLong = (iso: string): string => {
  const d = parseDate(iso);
  if (!d) return iso;
  return d.toLocaleDateString('pt-AO', { day: '2-digit', month: 'long', year: 'numeric' });
};

const dateShort = (iso: string): string => {
  const d = parseDate(iso);
  if (!d) return iso;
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

const openDoc = (title: string, body: string, extraCss = ''): boolean => {
  const html = `<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}${extraCss}</style></head><body>${body}</body></html>`;
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  return true;
};

/* ── Recibo A4 em duas vias (empresa + colaborador, cortar ao meio) ── */

const EXT_UNITS = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
const EXT_TEENS = [
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
];
const EXT_TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const EXT_HUNDREDS = [
  '', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos',
];

const extensoAte999 = (n: number): string => {
  if (n === 100) return 'cem';
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  if (hundreds > 0) parts.push(EXT_HUNDREDS[hundreds]);
  const rest = n % 100;
  if (rest >= 10 && rest < 20) {
    parts.push(EXT_TEENS[rest - 10]);
  } else {
    const tens = Math.floor(rest / 10);
    if (tens > 0) parts.push(EXT_TENS[tens]);
    const units = rest % 10;
    if (units > 0) parts.push(EXT_UNITS[units]);
  }
  return parts.join(' e ');
};

const extensoInteiro = (n: number): string => {
  if (n === 0) return 'zero';
  const groups: { value: number; text: string }[] = [];
  const millions = Math.floor(n / 1000000);
  const thousands = Math.floor((n % 1000000) / 1000);
  const remainder = n % 1000;
  if (millions > 0) {
    groups.push({
      value: millions,
      text: `${extensoAte999(millions)} ${millions === 1 ? 'milhão' : 'milhões'}`,
    });
  }
  if (thousands > 0) {
    groups.push({
      value: thousands,
      text: thousands === 1 ? 'mil' : `${extensoAte999(thousands)} mil`,
    });
  }
  if (remainder > 0) groups.push({ value: remainder, text: extensoAte999(remainder) });
  if (groups.length === 1) return groups[0].text;
  const last = groups[groups.length - 1];
  const head = groups.slice(0, -1).map((g) => g.text).join(', ');
  const joiner = last.value < 100 || last.value % 100 === 0 ? ' e ' : ', ';
  return `${head}${joiner}${last.text}`;
};

/** Valor por extenso em kwanzas (ex.: "quatrocentos e trinta e seis mil … kwanzas e cinquenta cêntimos"). */
const extensoKz = (value: number): string => {
  const totalCents = Math.round(Math.abs(value) * 100);
  const inteiros = Math.floor(totalCents / 100);
  const centimos = totalCents % 100;
  let texto = `${extensoInteiro(inteiros)} kwanzas`;
  if (centimos > 0) texto += ` e ${extensoInteiro(centimos)} cêntimos`;
  return texto;
};

const fmtRate = (rate: number): string => `${String(Number(rate.toFixed(2))).replace('.', ',')}%`;

const RECEIPT_CSS = `
  @page recibo { size: A4 portrait; margin: 0; }
  .rc-sheet section{margin-top:0}
  .rc-sheet header{border-bottom:0;padding-bottom:0}
  .rc-toolbar{max-width:210mm}
  .rc-sheet{page:recibo;width:210mm;height:297mm;background:#fff;color:#17202b;padding:10mm 10mm 8mm;margin:0 auto;box-shadow:0 4px 24px rgba(16,24,40,.12);display:flex;flex-direction:column}
  .rc-via{height:135mm;display:flex;flex-direction:column;overflow:hidden}
  .rc-cut{height:9mm;flex:none;display:flex;align-items:center;justify-content:center;position:relative}
  .rc-cut::before{content:"";position:absolute;left:0;right:0;top:50%;border-top:0.4mm dashed #94a3b8}
  .rc-cutlbl{position:relative;background:#fff;padding:0 10px;font-size:7.5px;font-weight:bold;letter-spacing:.22em;color:#94a3b8;text-transform:uppercase}
  .rc-scissors{position:absolute;left:0;top:50%;transform:translateY(-52%);background:#fff;padding-right:6px;font-size:12px;color:#94a3b8}
  .rc-head{display:flex;align-items:center;gap:4mm}
  .rc-logo{width:13mm;height:13mm;border-radius:2.5mm;background:linear-gradient(135deg,#7c3aed,#6366f1);color:#fff;display:grid;place-items:center;font-weight:bold;font-size:17px;flex:none;overflow:hidden}
  .rc-logo img{width:100%;height:100%;object-fit:contain;background:#fff}
  .rc-company{flex:1;min-width:0}
  .rc-company h1{margin:0;font-size:13.5px;font-weight:bold;line-height:1.2}
  .rc-company p{margin:1mm 0 0;font-size:9px;color:#5b6b7c;line-height:1.45}
  .rc-docid{text-align:right;flex:none}
  .rc-docid h2{margin:0;font-size:11.5px;font-weight:bold;letter-spacing:.06em}
  .rc-docid p{margin:1mm 0 0;font-size:9px;color:#5b6b7c}
  .rc-docid .rc-ref{font-weight:bold;color:#17202b}
  .rc-pill{display:inline-flex;margin-top:2mm;border-radius:999px;padding:1.2mm 3.5mm;font-size:8.5px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase}
  .rc-pill.empresa{background:linear-gradient(135deg,#7c3aed,#6366f1);color:#fff}
  .rc-pill.colaborador{border:0.3mm solid #ede9fe;background:#f5f3ff;color:#5b21b6}
  .rc-accent{height:0.9mm;background:linear-gradient(135deg,#7c3aed,#6366f1);border-radius:999px;margin:3mm 0 3.5mm;flex:none}
  .rc-info{display:grid;grid-template-columns:1.7fr 1fr 1.2fr 1.2fr;gap:2.5mm 6mm;margin:0 0 3.5mm}
  .rc-f dt{font-size:7.5px;font-weight:bold;letter-spacing:.09em;text-transform:uppercase;color:#94a3b8}
  .rc-f dd{margin:0.6mm 0 0;font-size:10px;font-weight:600;color:#17202b;line-height:1.35;overflow-wrap:break-word}
  .rc-tables{display:flex;gap:6mm}
  .rc-tbl{flex:1}
  .rc-tbl h3{margin:0;font-size:8px;font-weight:bold;letter-spacing:.1em;text-transform:uppercase;color:#5b6b7c;background:#eef2f6;border:0.25mm solid #e6ebf2;border-bottom:0;border-radius:2mm 2mm 0 0;padding:1.5mm 3mm}
  .rc-tbl table{width:100%;border-collapse:collapse;border:0.25mm solid #e6ebf2;border-top:0}
  .rc-tbl td{font-size:10px;line-height:1.35;padding:1.45mm 3mm;border-bottom:0.25mm solid #e6ebf2;color:#334155;vertical-align:top}
  .rc-tbl td.r{text-align:right;font-variant-numeric:tabular-nums;font-weight:600;color:#17202b;white-space:nowrap}
  .rc-tbl td.neg{color:#be123c}
  .rc-tbl td.detail{color:#5b6b7c;font-size:9.5px}
  .rc-tbl tr.total td{border-bottom:0;border-top:0.4mm solid #cfd8e3;font-weight:bold;color:#17202b;background:#fbfcfe;padding-top:1.9mm}
  .rc-tbl tr.total td.neg{color:#be123c}
  .rc-netband{display:flex;align-items:center;justify-content:space-between;gap:6mm;background:#f5f3ff;border:0.3mm solid #ede9fe;border-radius:2.5mm;padding:2.6mm 3.5mm;margin-top:3.5mm}
  .rc-netband .rc-lb{margin:0;font-size:8px;font-weight:bold;letter-spacing:.1em;text-transform:uppercase;color:#5b21b6}
  .rc-netband .rc-sb{margin:0;font-size:8.5px;color:#5b6b7c}
  .rc-netband .rc-vl{margin:0;font-size:17px;font-weight:bold;font-variant-numeric:tabular-nums;white-space:nowrap}
  .rc-extenso{margin:2mm 0 0;font-size:9.5px;font-style:italic;color:#5b6b7c;line-height:1.45}
  .rc-note{margin:1.5mm 0 0;font-size:8.5px;color:#5b6b7c;line-height:1.5}
  .rc-signatures{display:flex;gap:14mm;margin-top:auto;padding-top:3mm}
  .rc-signatures .rc-sig{flex:1}
  .rc-signatures .rc-line{border-top:0.35mm solid #cfd8e3;padding-top:1.8mm;font-size:9px;color:#5b6b7c;line-height:1.5}
  .rc-signatures .rc-line b{display:block;font-size:9.5px;color:#17202b;font-weight:600}
  .rc-vfoot{display:flex;justify-content:space-between;gap:8mm;border-top:0.25mm solid #e6ebf2;margin-top:2.5mm;padding-top:1.8mm;font-size:7.5px;color:#94a3b8}
  @media print{ .rc-sheet{box-shadow:none;margin:0} }
`;

interface ReceiptViaSpec {
  pillClass: 'empresa' | 'colaborador';
  pillText: string;
  viaIndex: number;
}

const receiptViaHtml = (
  ctx: DocContext,
  entry: PayrollEntry,
  employee: Employee | null,
  ref: string,
  today: string,
  paidDate: string,
  periodText: string,
  earningRows: string,
  deductionRows: string,
  gross: number,
  totalDeductions: number,
  net: number,
  via: ReceiptViaSpec
): string => {
  const c = ctx.company;
  const logo = ctx.logoUrl
    ? `<div class="rc-logo"><img src="${esc(ctx.logoUrl)}" alt=""></div>`
    : `<div class="rc-logo">${esc((c.name || 'E').charAt(0))}</div>`;
  const meta = [
    c.nif ? `NIF: ${esc(c.nif)}` : '',
    c.address,
    [c.city, c.country].filter(Boolean).join(', '),
    c.phone ? `Tel.: ${esc(c.phone)}` : '',
    c.email,
  ]
    .filter(Boolean)
    .join(' · ');
  const field = (label: string, value: string) =>
    `<div class="rc-f"><dt>${label}</dt><dd>${esc(value)}</dd></div>`;

  return `<section class="rc-via">
      <header class="rc-head">
        ${logo}
        <div class="rc-company"><h1>${esc(c.name || 'Empresa')}</h1><p>${meta}</p></div>
        <div class="rc-docid">
          <h2>RECIBO DE PAGAMENTO</h2>
          <p>Referência: <span class="rc-ref">${esc(ref)}</span><br>Emitido em: ${esc(dateShort(today))}</p>
          <span class="rc-pill ${via.pillClass}">${esc(via.pillText)}</span>
        </div>
      </header>
      <div class="rc-accent"></div>
      <dl class="rc-info">
        ${field('Nome do funcionário', entry.employee)}
        ${field('N.º de funcionário', employee?.employeeNumber ?? '—')}
        ${field('Cargo', entry.role || '—')}
        ${field('Departamento', entry.department || '—')}
        ${field('Período', periodText)}
        ${field('Data de pagamento', dateShort(paidDate))}
        ${field('NIF', employee?.nif ?? '—')}
        ${field('IBAN', formatIban(employee?.iban))}
      </dl>
      <div class="rc-tables">
        <div class="rc-tbl">
          <h3>Vencimentos</h3>
          <table>
            ${earningRows}
            <tr class="total"><td>Total bruto</td><td class="r">${money(gross)}</td></tr>
          </table>
        </div>
        <div class="rc-tbl">
          <h3>Descontos</h3>
          <table>
            ${deductionRows}
            <tr class="total"><td>Total de descontos</td><td class="r neg">− ${money(totalDeductions)}</td></tr>
          </table>
        </div>
      </div>
      <div class="rc-netband">
        <div><p class="rc-lb">Líquido a pagar</p><p class="rc-sb">valor líquido recebido</p></div>
        <p class="rc-vl">${money(net)}</p>
      </div>
      <p class="rc-extenso">(${esc(extensoKz(net))})</p>
      <p class="rc-note">O pagamento é feito via transferência bancária para o IBAN indicado acima. Em caso de dúvida, contacte o departamento de Recursos Humanos.</p>
      <div class="rc-signatures">
        <div class="rc-sig"><div class="rc-line"><b>${esc(entry.employee)}</b>Assinatura do colaborador</div></div>
        <div class="rc-sig"><div class="rc-line"><b>[Nome e assinatura]</b>Recursos Humanos / Finanças</div></div>
      </div>
      <footer class="rc-vfoot">
        <span>${esc(c.name || '')} · NIF ${esc(c.nif || '—')}</span>
        <span>Recibo ${esc(ref)} · ${esc(entry.status)} · ${via.viaIndex}.ª via</span>
      </footer>
    </section>`;
};

/** Recibo de pagamento em duas vias A4 (empresa + colaborador, cortar ao meio). */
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
  const periodText = formatPeriod(entry.period);
  const ref = `REC-${entry.period}-${(employee?.employeeNumber || entry.employeeId).replace(/[^A-Za-z0-9-]/g, '')}`;
  const today = new Date().toISOString().slice(0, 10);
  const paidDate = entry.paidAt ?? entry.approvedAt ?? today;

  const earningItems = detail.earnings.filter((item) => item.amount > 0);
  const deductionItems = detail.deductions
    .filter((item) => item.amount > 0)
    .map((item) => {
      if (item.id === 'inss' && detail.inssEmployeeRate != null) {
        return { ...item, label: `INSS do trabalhador (${fmtRate(detail.inssEmployeeRate)})` };
      }
      if (item.id === 'irt') {
        const name = item.label.startsWith('IRPS') ? 'IRPS' : 'IRT';
        return {
          ...item,
          label:
            detail.irpsRate && detail.irpsRate > 0
              ? `${name} (${fmtRate(detail.irpsRate)})`
              : name,
        };
      }
      return item;
    });

  const rowCount = Math.max(earningItems.length, deductionItems.length, 4);
  const padRows = (count: number): string =>
    Array.from({ length: Math.max(0, rowCount - count) })
      .map(() => '<tr><td>&nbsp;</td><td class="r">&nbsp;</td></tr>')
      .join('');

  const earningRows =
    earningItems
      .map((item) => `<tr><td>${esc(item.label)}</td><td class="r">${money(item.amount)}</td></tr>`)
      .join('') + padRows(earningItems.length);

  const deductionBase =
    deductionItems.length > 0
      ? deductionItems
          .map(
            (item) =>
              `<tr><td>${esc(item.label)}</td><td class="r neg">− ${money(item.amount)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="2" class="detail">Sem descontos neste período.</td></tr>';
  const deductionRows = deductionBase + padRows(deductionItems.length || 1);

  const via = (spec: ReceiptViaSpec): string =>
    receiptViaHtml(
      ctx,
      entry,
      employee,
      ref,
      today,
      paidDate,
      periodText,
      earningRows,
      deductionRows,
      gross,
      detail.totalDeductions,
      net,
      spec
    );

  const body = `
    <div class="toolbar rc-toolbar"><p>Recibo de pagamento · ${esc(periodText)} · 2 vias (empresa + colaborador)</p><button type="button" onclick="window.print()">Imprimir / guardar em PDF</button></div>
    <article class="rc-sheet">
      ${via({ pillClass: 'empresa', pillText: '1.ª Via · Empresa', viaIndex: 1 })}
      <div class="rc-cut" aria-hidden="true"><span class="rc-scissors">✂</span><span class="rc-cutlbl">Linha de corte</span></div>
      ${via({ pillClass: 'colaborador', pillText: '2.ª Via · Colaborador', viaIndex: 2 })}
    </article>`;
  return openDoc(`Recibo de pagamento — ${entry.employee}`, body, RECEIPT_CSS);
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
