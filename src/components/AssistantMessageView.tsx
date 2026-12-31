import { toast } from 'sonner';
import { Download, Info, Lock, Sparkles } from 'lucide-react';
import { csvFilename, exportCsv } from '../lib/csv';
import type { AssistantBadgeTone, AssistantMessage, AssistantTableData } from '../lib/assistant/engine';

const BADGE_CLASS: Record<AssistantBadgeTone, string> = {
  danger: 'bad',
  warning: 'warn',
  info: 'info',
  success: 'ok',
  brand: 'brand',
  neutral: 'neutral',
};

/** Renderiza segmentos `**negrito**` sem usar innerHTML. */
function RichInline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, idx) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={idx}>{part.slice(2, -2)}</strong>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </>
  );
}

function AssistantTable({ table }: { table: AssistantTableData }) {
  const handleExport = () => {
    exportCsv(
      csvFilename(table.filename),
      table.rows,
      table.columns.map((col) => ({
        header: col.label,
        value: (row) => {
          const cell = row[col.key];
          if (!cell) return '';
          return cell.csv ?? cell.text;
        },
      }))
    );
    toast(`Exportadas ${table.rows.length} linha(s) em CSV.`);
  };

  return (
    <>
      <div className="dyn-box">
        <div className="dyn-head">
          <div className="min-w-0">
            <p className="dyn-title">{table.title}</p>
            <p className="dyn-sub">{table.subtitle}</p>
          </div>
          <button type="button" className="btn-line sm" onClick={handleExport}>
            <Download className="ic" aria-hidden="true" />
            Exportar CSV
          </button>
        </div>
        <div className="dyn-scroll">
          <table className="dyn-tbl" aria-label={table.title}>
            <thead>
              <tr>
                {table.columns.map((col) => (
                  <th key={col.key} scope="col" className={col.num ? 'num' : undefined}>
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {table.columns.map((col) => {
                    const cell = row[col.key];
                    if (!cell) return <td key={col.key}>—</td>;
                    const cls = [col.num ? 'num' : '', col.strong ? 'strong' : '']
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <td key={col.key} className={cls || undefined}>
                        {cell.badgeTone ? (
                          <span className={`pill ${BADGE_CLASS[cell.badgeTone]}`}>{cell.text}</span>
                        ) : (
                          <>
                            {cell.text}
                            {cell.sub && <span className="cell-sub">{cell.sub}</span>}
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {table.note && <p className="dyn-note">{table.note}</p>}
    </>
  );
}

interface AssistantMessageViewProps {
  message: AssistantMessage;
  onFollowUp: (question: string) => void;
}

export function AssistantMessageView({ message, onFollowUp }: AssistantMessageViewProps) {
  if (message.role === 'user') {
    return <div className="msg-user">{message.text}</div>;
  }

  const steps = message.steps ?? [];
  const doneSteps = message.doneSteps ?? 0;
  const result = message.result;

  return (
    <article className="msg-bot" aria-label="Resposta do Assistente Kima">
      <div className="bot-head">
        <span className="bot-ico" aria-hidden="true">
          <Sparkles className="ic" />
        </span>
        <div className="min-w-0">
          <p className="bot-name">Assistente Kima</p>
          <p className="bot-sub">
            {message.label || 'Análise'}
            {message.contextLabel ? ` · ${message.contextLabel}` : ''} · só leitura
          </p>
        </div>
      </div>

      {steps.length > 0 && (
        <ul className="steps" aria-label="Passos da análise">
          {steps.map((step, index) => {
            const cls = message.running
              ? index < doneSteps
                ? 'done'
                : index === doneSteps
                  ? 'running'
                  : ''
              : 'done';
            return (
              <li key={step} className={cls || undefined}>
                <span className="tick" aria-hidden="true">
                  ✓
                </span>
                {step}
              </li>
            );
          })}
        </ul>
      )}

      {message.running || !result ? (
        <p className="bot-text" style={{ color: 'var(--muted)' }}>
          A analisar o pedido com os dados em tempo real…
        </p>
      ) : (
        <>
          <p className="bot-text">
            <RichInline text={result.lead} />
          </p>

          <span className="src-badge">
            {result.denied ? (
              <Lock className="h-3 w-3" aria-hidden="true" />
            ) : null}
            Fonte: <b>{result.source}</b>
            {result.confidence && !result.denied ? (
              <>
                {' · Confiança: '}
                <b>{result.confidence === 'high' ? 'alta' : result.confidence === 'medium' ? 'média' : 'baixa'}</b>
              </>
            ) : null}
          </span>

          {result.denied && (
            <div className="alert-denied" role="alert">
              O Assistente respeita exatamente as permissões do seu perfil. Nenhum dado restrito foi
              acedido.
            </div>
          )}

          {result.clarify && (
            <div className="alert-clarify">
              <strong>Não consegui perceber o pedido com confiança.</strong>
              Posso ajudar com: análise de faltas/atrasos, resumo de assiduidade de um colaborador,
              pesquisa por departamento, pedidos de férias/licenças pendentes e simulação de folha.
              Reformula ou toca numa sugestão abaixo.
            </div>
          )}

          {result.metrics && result.metrics.length > 0 && (
            <div className="dyn-metrics">
              {result.metrics.map((metric) => (
                <div key={metric.label} className="dyn-metric">
                  <span>{metric.label}</span>
                  <strong>{metric.value}</strong>
                </div>
              ))}
            </div>
          )}

          {result.metricsNote && <p className="dyn-note" style={{ marginBottom: 10 }}>{result.metricsNote}</p>}

          {result.table && <AssistantTable table={result.table} />}

          {result.simulationNote && (
            <div className="sim-note">
              <Info className="h-4 w-4 shrink-0" style={{ marginTop: 1 }} aria-hidden="true" />
              <span>{result.simulationNote}</span>
            </div>
          )}

          {result.followUps.length > 0 && (
            <div className="followups">
              <span className="fu-label">A seguir</span>
              {result.followUps.map((question) => (
                <button
                  key={question}
                  type="button"
                  className="fu-chip"
                  onClick={() => onFollowUp(question)}
                >
                  {question}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </article>
  );
}
