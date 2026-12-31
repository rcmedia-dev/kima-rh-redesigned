import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Calendar,
  ClipboardCheck,
  CreditCard,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { CURRENT_PERIOD } from '../mockData';
import { formatPeriod } from '../lib/dates';
import {
  applyAutocompleteSuggestion,
  buildUsageCounts,
  getAutocompleteSuggestions,
  type AutocompleteKind,
} from '../lib/assistant/autocomplete';
import { canView } from '../lib/permissions';
import { useHr } from '../store/hr';
import { useAssistant } from './AssistantContext';
import { AssistantMessageView } from './AssistantMessageView';
import { VoiceMicButton } from './VoiceMicButton';
import { VOICE_CONFIG } from '../lib/voice/session';
import './employees-redesign.css';
import './assistant-redesign.css';

const WEEKDAYS_LONG = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];
const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 19) return 'Boa tarde';
  return 'Boa noite';
};

interface AssistantProps {
  onNavigate?: (tab: string) => void;
  userName?: string;
}

export default function Assistant({ userName }: AssistantProps) {
  const { employees, departments, roles, permissions } = useHr();
  const { messages, tasks, isBusy, sendQuery, clearConversation } = useAssistant();
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const todayLabel = getTodayLabel();
  const firstName = userName?.trim().split(/\s+/)[0];
  const contextLabel = `Assistente Kima · ${formatPeriod(CURRENT_PERIOD)}`;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const activeEmployees = useMemo(
    () => employees.filter((emp) => emp.status === 'Ativo'),
    [employees]
  );

  const sampleEmployee = activeEmployees[0] ?? employees[0];
  const sampleFirstName = sampleEmployee ? sampleEmployee.name.split(/\s+/)[0] : '';
  const sampleDept = departments[0]?.name;

  // Autocomplete (Fase 4): frequência medida nas perguntas já feitas.
  const usageCounts = useMemo(
    () =>
      buildUsageCounts(
        messages.filter((m) => m.role === 'user').map((m) => m.text),
        [
          ...employees.map((e) => e.name),
          ...departments.map((d) => d.name),
          ...roles.map((r) => r.name),
        ],
      ),
    [messages, employees, departments, roles],
  );
  const suggestions = useMemo(
    () =>
      input.trim()
        ? getAutocompleteSuggestions(input, { employees, departments, roles, permissions, usage: usageCounts })
        : [],
    [input, employees, departments, roles, permissions, usageCounts],
  );
  const acceptSuggestion = (insert: string) => {
    setInput(applyAutocompleteSuggestion(input, insert));
    inputRef.current?.focus();
  };

  const intents = useMemo(() => {
    const list: { id: string; query: string; icon: typeof Users; module: string; allowed: boolean }[] = [
      {
        id: 'att-threshold',
        query: 'Quem faltou mais de 3 vezes este mês?',
        icon: ClipboardCheck,
        module: 'Frequência',
        allowed: canView(permissions, 'attendance'),
      },
      {
        id: 'att-emp',
        query: sampleFirstName
          ? `Quantos dias ${sampleFirstName} trabalhou este mês?`
          : 'Quantos dias trabalhou este mês?',
        icon: UserRound,
        module: 'Frequência',
        allowed: canView(permissions, 'attendance'),
      },
      {
        id: 'emp-search',
        query: sampleDept
          ? `Mostra os funcionários de ${sampleDept}`
          : 'Mostra a lista de funcionários ativos',
        icon: Users,
        module: 'Funcionários',
        allowed: canView(permissions, 'employees'),
      },
      {
        id: 'leave-list',
        query: 'Que pedidos de férias estão pendentes?',
        icon: Calendar,
        module: 'Licenças e Férias',
        allowed: canView(permissions, 'leave'),
      },
      {
        id: 'payroll-sim',
        query: 'Simula a folha deste mês',
        icon: CreditCard,
        module: 'Folha de Pagamento',
        allowed: canView(permissions, 'payroll'),
      },
    ];
    return list;
  }, [permissions, sampleDept, sampleFirstName]);

  const allowedCount = intents.filter((item) => item.allowed).length;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || isBusy) return;
    setInput('');
    void sendQuery(text, contextLabel);
  };

  const ask = (question: string) => {
    if (isBusy) return;
    void sendQuery(question, contextLabel);
  };

  return (
    <div className="emp-page assistant-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="assistant-hero-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
                  <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="assistant-hero-title">
                {getGreeting()}
                {firstName ? `, ${firstName}` : ''}. Assistente Kima
              </h1>
              <p className="lead">
                Consulte a equipa, analise assiduidade, veja pedidos de férias e prepare simulações
                de folha em linguagem natural — <strong>só leitura e sem gravar nada</strong>.
              </p>
              {messages.length > 0 && (
                <div className="hero-actions">
                  <button type="button" className="btn-ghost" onClick={clearConversation}>
                    <RotateCcw className="ic" />
                    Limpar conversa
                  </button>
                </div>
              )}
            </div>

            <div className="queue" aria-label="Estado do Assistente Kima">
              <div className="queue-head">
                <span className="queue-title">Motor MicroMind · 0 MB</span>
                <span className="live">
                  <i />
                  Só leitura
                </span>
              </div>
              <div className="queue-total">
                <b>{allowedCount}/5</b>
                <span>intenções disponíveis para o seu perfil</span>
              </div>
              <div className="queue-bar" aria-hidden="true">
                <i
                  style={{
                    width: `${(allowedCount / 5) * 100}%`,
                    background: '#6ee7b7',
                  }}
                />
              </div>
              <div className="queue-foot">
                <span>
                  <i style={{ background: '#6ee7b7' }} />
                  Sem modelo externo
                </span>
                <span>
                  <i style={{ background: '#a78bfa' }} />
                  Permissões respeitadas
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Conversa + lateral */}
        <div className="row-2 start sections-rise">
          <div className="chat-col">
            <section className="card" aria-label="Conversa com o Assistente Kima">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Conversa</h2>
                  <p className="card-sub">
                    Respostas em tempo real a partir dos dados da sua empresa ({formatPeriod(CURRENT_PERIOD)}).
                  </p>
                </div>
                {messages.length > 0 && (
                  <button type="button" className="link-btn" onClick={clearConversation}>
                    Nova conversa
                  </button>
                )}
              </div>
              <div className="card-body">
                {messages.length === 0 ? (
                  <div className="chat-empty">
                    <span className="chat-empty-ico" aria-hidden="true">
                      <Sparkles className="ic" />
                    </span>
                    <h3>Nenhuma pergunta feita ainda</h3>
                    <p>
                      Escolha uma intenção no painel à direita, prima <strong>Ctrl+K</strong> para
                      abrir o painel rápido em qualquer tela, ou escreva abaixo o que precisa de
                      consultar.
                    </p>
                  </div>
                ) : (
                  <div className="chat-stream" aria-live="polite">
                    {messages.map((msg) => (
                      <AssistantMessageView key={msg.id} message={msg} onFollowUp={ask} />
                    ))}
                    <div ref={endRef} />
                  </div>
                )}
              </div>
            </section>

            {suggestions.length > 0 && (
              <div className="autocomplete-list" role="listbox" aria-label="Sugestões de preenchimento">
                {suggestions.map((suggestion) => (
                  <button
                    key={`${suggestion.kind}-${suggestion.insert}`}
                    type="button"
                    className="autocomplete-item"
                    role="option"
                    aria-selected={false}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      acceptSuggestion(suggestion.insert);
                    }}
                  >
                    <span>{suggestion.label}</span>
                    <small>
                      {({ employee: 'Funcionário', department: 'Departamento', role: 'Cargo', month: 'Mês' } as Record<AutocompleteKind, string>)[suggestion.kind]}
                    </small>
                  </button>
                ))}
              </div>
            )}
            <form className="ask-bar" onSubmit={submit}>
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Tab' && suggestions[0]) {
                    event.preventDefault();
                    acceptSuggestion(suggestions[0].insert);
                    return;
                  }
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Ex.: Quem faltou mais de 3 vezes este mês?"
                aria-label="Pergunta para o Assistente Kima"
              />
              <VoiceMicButton
                disabled={isBusy}
                onInterim={(text) => setInput(text)}
                onFinal={(text, confidence) => {
                  setInput(text);
                  if (text.trim() && confidence >= VOICE_CONFIG.autoSendConfidence) {
                    setInput('');
                    void sendQuery(text, contextLabel, { speak: true });
                  }
                }}
              />
              <button
                type="submit"
                className="btn-solid"
                disabled={isBusy || !input.trim()}
                aria-label="Analisar pedido"
              >
                <Send className="ic" aria-hidden="true" />
                Analisar pedido
              </button>
            </form>
            <p className="ask-hint">
              Cada resposta indica a fonte (módulo + período) e respeita as suas permissões.{' '}
              <strong>Ctrl+K</strong> abre a conversa rápida em qualquer ecrã.
            </p>
          </div>

          <aside className="side-col" aria-label="Intenções e centro de atividade">
            <section className="card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">O que posso responder</h2>
                  <p className="card-sub">As 5 intenções de leitura do MVP — toque para testar</p>
                </div>
              </div>
              <div className="card-body">
                <div className="intent-list">
                  {intents.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="intent-row"
                        onClick={() => ask(item.query)}
                        disabled={isBusy}
                      >
                        <span className="intent-ico" aria-hidden="true">
                          <Icon className="ic" />
                        </span>
                        <span className="intent-q">
                          {item.query}
                          {!item.allowed && (
                            <span
                              style={{
                                display: 'block',
                                fontSize: 10.5,
                                fontWeight: 500,
                                color: 'var(--rose-ink)',
                                marginTop: 2,
                              }}
                            >
                              Sem permissão ({item.module})
                            </span>
                          )}
                        </span>
                        <span className="intent-arrow" aria-hidden="true">
                          →
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="side-foot">
                  Só leitura e simulação em memória (0 MB). Quem não tem acesso a um módulo (ex.:
                  Folha) não vê esses valores na resposta.
                </p>
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Centro de Atividade</h2>
                  <p className="card-sub">Consultas do Assistente nesta sessão</p>
                </div>
              </div>
              <div className="card-body">
                {tasks.length === 0 ? (
                  <p className="card-sub">Ainda sem tarefas — faça a primeira pergunta.</p>
                ) : (
                  <div className="task-list">
                    {tasks.map((task) => (
                      <div key={task.id} className="task-row">
                        <div className="task-main">
                          <strong>{task.title}</strong>
                          <span>{task.subtitle}</span>
                        </div>
                        <span
                          className={`pill ${
                            task.tone === 'success'
                              ? 'ok'
                              : task.tone === 'warning'
                                ? 'warn'
                                : 'bad'
                          }`}
                        >
                          {task.statusLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <ShieldCheck className="ic" />
              </span>
              <div>
                <strong>Apenas leitura e simulação</strong>
                <p>
                  O Assistente Kima não aprova pedidos, não altera fichas e não processa pagamentos.
                  Todas as decisões continuam nas respetivas telas de gestão.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
