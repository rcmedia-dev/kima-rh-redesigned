import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { CURRENT_PERIOD } from '../mockData';
import { formatPeriod } from '../lib/dates';
import { buildDefaultSuggestions } from '../lib/assistant/engine';
import { canView, type ModuleId } from '../lib/permissions';
import { isSpeechSupported, VoiceRecognizer } from '../lib/voice/speech';
import { isKwsCapable, startKwsListening, type KwsSession } from '../lib/voice/kwsEngine';
import { matchWakeWordAny, playWakeChime } from '../lib/voice/wakeWord';
import { normalizeVoiceText } from '../lib/voice/normalizer';
import { VOICE_CONFIG } from '../lib/voice/session';
import { useHr } from '../store/hr';
import { useAssistant } from './AssistantContext';
import { VoiceOverlay, type GlobalHintItem } from './VoiceOverlay';
import './assistant-redesign.css';

interface AssistantDrawerProps {
  activeTab: string;
  onNavigate: (tab: string) => void;
}

interface ScreenContext {
  label: string;
  module: string;
  line: string;
  hints: string[];
}

export function AssistantDrawer({ activeTab, onNavigate }: AssistantDrawerProps) {
  const {
    employees,
    departments,
    roles,
    attendance,
    shifts,
    leaveRequests,
    events,
    circulars,
    payroll,
    activity,
    permissions,
  } = useHr();
  const { isOpen, openDrawer, closeDrawer } = useAssistant();
  const speechSupported = useMemo(() => isSpeechSupported(), []);
  const [wakeIntent, setWakeIntent] = useState<{
    autoListen: boolean;
    command: string | null;
    confidence: number;
  }>({ autoListen: false, command: null, confidence: 1 });
  const [globalWakeDenied, setGlobalWakeDenied] = useState(false);
  const [globalWakeArmed, setGlobalWakeArmed] = useState(false);
  const [globalWakeEngine, setGlobalWakeEngine] = useState<'none' | 'kws' | 'stt'>('none');
  const globalWakeRecRef = useRef<VoiceRecognizer | null>(null);
  const globalKwsRef = useRef<KwsSession | null>(null);
  const globalWakeRestartRef = useRef<number | null>(null);
  const globalWakeHandoffRef = useRef<number | null>(null);

  const stopGlobalWake = useCallback(() => {
    if (globalWakeRestartRef.current !== null) {
      window.clearTimeout(globalWakeRestartRef.current);
      globalWakeRestartRef.current = null;
    }
    if (globalWakeHandoffRef.current !== null) {
      window.clearTimeout(globalWakeHandoffRef.current);
      globalWakeHandoffRef.current = null;
    }
    globalKwsRef.current?.stop();
    globalKwsRef.current = null;
    globalWakeRecRef.current?.stop();
    globalWakeRecRef.current = null;
    setGlobalWakeArmed(false);
    setGlobalWakeEngine('none');
  }, []);

  const clearWakeIntent = useCallback(() => {
    setWakeIntent({ autoListen: false, command: null, confidence: 1 });
  }, []);

  // Monitoriza a permissão do microfone para rearmar automaticamente se o utilizador
  // autorizar o acesso nas definições do browser sem recarregar a página.
  useEffect(() => {
    if (!speechSupported || !navigator.permissions?.query) return;
    let active = true;
    let status: PermissionStatus | null = null;
    const onChange = () => {
      if (!active || !status) return;
      if (status.state === 'granted') setGlobalWakeDenied(false);
      else if (status.state === 'denied') setGlobalWakeDenied(true);
    };
    void navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((res) => {
        if (!active) return;
        status = res;
        onChange();
        res.addEventListener('change', onChange);
      })
      .catch(() => {
        /* browser sem suporte a permissions.query('microphone') */
      });
    return () => {
      active = false;
      status?.removeEventListener('change', onChange);
    };
  }, [speechSupported]);

  // Wake word global: usa primeiro o motor local Sherpa-ONNX KWS ("Ei Kima") em Worker;
  // se indisponível, faz fallback automático para Web Speech API ("Assistente Kima").
  useEffect(() => {
    if (!speechSupported && !isKwsCapable()) {
      if (import.meta.env.DEV) {
        console.warn('[KimaVoice:global] Nenhum motor de wake word suportado neste browser/WebView.');
      }
      stopGlobalWake();
      return;
    }
    if (isOpen || globalWakeDenied) {
      stopGlobalWake();
      return;
    }

    let cancelled = false;
    let armedOnce = false;
    let starting = false;
    let noMicDevice = false;

    const openFromWake = (command: string, confidence: number) => {
      if (cancelled) return;
      stopGlobalWake();
      playWakeChime();
      const clean = normalizeVoiceText(command);
      if (clean && clean.length >= 3) {
        setWakeIntent({ autoListen: false, command: clean, confidence });
      } else {
        setWakeIntent({ autoListen: true, command: null, confidence: 1 });
      }
      openDrawer();
    };

    const startSttFallback = () => {
      if (cancelled || !speechSupported || document.visibilityState === 'hidden' || globalWakeRecRef.current || globalKwsRef.current) return;
      let errorBackoffMs = 350;
      const rec = new VoiceRecognizer();
      globalWakeRecRef.current = rec;
      const handleWakeDetail = (
        candidates: string[],
        isFinal: boolean,
        confidence: number,
      ) => {
        if (import.meta.env.DEV) {
          console.info('[KimaVoice:global] transcrito:', { isFinal, candidates });
        }
        const match = matchWakeWordAny(candidates);
        if (!match.matched) return;
        if (isFinal) {
          openFromWake(match.command, confidence);
          return;
        }
        if (!match.command) {
          if (globalWakeHandoffRef.current === null) {
            globalWakeHandoffRef.current = window.setTimeout(() => {
              globalWakeHandoffRef.current = null;
              openFromWake('', 1);
            }, 220);
          }
        } else {
          if (globalWakeHandoffRef.current !== null) {
            window.clearTimeout(globalWakeHandoffRef.current);
          }
          globalWakeHandoffRef.current = window.setTimeout(() => {
            globalWakeHandoffRef.current = null;
            openFromWake(match.command, VOICE_CONFIG.autoSendConfidence);
          }, 950);
        }
      };

      const started = rec.start(
        {
          onStart: () => {
            if (cancelled || globalWakeRecRef.current !== rec) return;
            armedOnce = true;
            setGlobalWakeArmed(true);
            setGlobalWakeEngine('stt');
            if (import.meta.env.DEV) {
              console.info('[KimaVoice:global] fallback Web Speech activo (diga "assistente kima")');
            }
          },
          onInterim: () => {},
          onFinal: () => {},
          onResult: (detail) => {
            if (cancelled || globalWakeRecRef.current !== rec) return;
            handleWakeDetail(
              [detail.windowTranscript, detail.transcript, ...detail.alternatives],
              detail.isFinal,
              detail.confidence,
            );
          },
          onError: (code) => {
            if (cancelled || globalWakeRecRef.current !== rec) return;
            if (code === 'not-allowed' || code === 'service-not-allowed') {
              setGlobalWakeDenied(true);
              setGlobalWakeArmed(false);
              setGlobalWakeEngine('none');
            } else if (code === 'audio-capture' || code === 'network') {
              errorBackoffMs = 1500;
            }
          },
          onEnd: () => {
            if (cancelled || globalWakeRecRef.current !== rec) return;
            globalWakeRecRef.current = null;
            setGlobalWakeArmed(false);
            setGlobalWakeEngine('none');
            if (document.visibilityState === 'visible') {
              globalWakeRestartRef.current = window.setTimeout(() => {
                globalWakeRestartRef.current = null;
                startSttFallback();
              }, errorBackoffMs);
            }
          },
        },
        { continuous: true, maxAlternatives: 5 },
      );
      if (!started) {
        globalWakeRecRef.current = null;
        setGlobalWakeArmed(false);
        setGlobalWakeEngine('none');
        if (import.meta.env.DEV) {
          console.warn('[KimaVoice:global] SpeechRecognition.start() devolveu false; nova tentativa em 800 ms.');
        }
        if (document.visibilityState === 'visible') {
          globalWakeRestartRef.current = window.setTimeout(() => {
            globalWakeRestartRef.current = null;
            startSttFallback();
          }, 800);
        }
      }
    };

    const startGlobalWake = () => {
      if (
        cancelled ||
        starting ||
        noMicDevice ||
        document.visibilityState === 'hidden' ||
        globalKwsRef.current ||
        globalWakeRecRef.current
      ) return;
      if (!isKwsCapable()) {
        startSttFallback();
        return;
      }
      starting = true;
      let denied = false;
      let missingDevice = false;
      void startKwsListening({
        onStart: () => {
          if (cancelled) return;
          armedOnce = true;
          noMicDevice = false;
          setGlobalWakeArmed(true);
          setGlobalWakeEngine('kws');
        },
        onWake: () => {
          if (cancelled) return;
          if (import.meta.env.DEV) {
            console.info('[KimaKWS:global] “Ei Kima” detectado!');
          }
          openFromWake('', 1);
        },
        onDenied: () => {
          denied = true;
          if (import.meta.env.DEV) {
            console.warn('[KimaKWS:global] Permissão de microfone recusada.');
          }
          if (!cancelled) {
            setGlobalWakeDenied(true);
            setGlobalWakeArmed(false);
            setGlobalWakeEngine('none');
          }
        },
        onNoDevice: () => {
          missingDevice = true;
          noMicDevice = true;
          if (!cancelled) {
            setGlobalWakeArmed(false);
            setGlobalWakeEngine('none');
          }
        },
        onUnavailable: (reason) => {
          if (import.meta.env.DEV) {
            console.warn('[KimaKWS:global] KWS indisponível, a activar fallback STT:', reason);
          }
        },
      })
        .then((session) => {
          if (cancelled) {
            session?.stop();
            return;
          }
          if (session) {
            globalKwsRef.current = session;
          } else if (!denied && !missingDevice) {
            startSttFallback();
          }
        })
        .catch((err) => {
          if (import.meta.env.DEV) {
            console.warn('[KimaKWS:global] erro inesperado ao iniciar KWS:', err);
          }
          if (!cancelled && !denied && !missingDevice) {
            startSttFallback();
          }
        })
        .finally(() => {
          starting = false;
        });
    };

    // Pequeno atraso ao rearmar depois de fechar a overlay para libertar o microfone.
    globalWakeRestartRef.current = window.setTimeout(() => {
      globalWakeRestartRef.current = null;
      startGlobalWake();
    }, 220);

    // Alguns browsers exigem um gesto do utilizador antes de iniciar AudioContext/mic.
    const onUserGesture = () => {
      if (cancelled || armedOnce || starting || noMicDevice || globalKwsRef.current || globalWakeRecRef.current) return;
      startGlobalWake();
    };
    window.addEventListener('pointerdown', onUserGesture, { passive: true });
    window.addEventListener('keydown', onUserGesture, { passive: true });

    const onVisibility = () => {
      if (cancelled) return;
      if (document.visibilityState === 'visible' && !noMicDevice && !globalKwsRef.current && !globalWakeRecRef.current) {
        startGlobalWake();
      } else if (document.visibilityState === 'hidden') {
        stopGlobalWake();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Rearma automaticamente se o utilizador ligar um microfone posteriormente.
    const onDeviceChange = () => {
      if (cancelled || !noMicDevice) return;
      noMicDevice = false;
      startGlobalWake();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', onUserGesture);
      window.removeEventListener('keydown', onUserGesture);
      document.removeEventListener('visibilitychange', onVisibility);
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
      stopGlobalWake();
    };
  }, [isOpen, speechSupported, globalWakeDenied, openDrawer, stopGlobalWake]);

  const periodLabel = formatPeriod(CURRENT_PERIOD);
  const activeCount = employees.filter((e) => e.status === 'Ativo').length;
  const pendingLeaves = leaveRequests.filter((r) => r.status === 'Pendente').length;
  const periodAbsences = attendance.filter(
    (r) => r.date.startsWith(CURRENT_PERIOD) && r.status === 'Ausente'
  ).length;
  const draftPayroll = payroll.filter(
    (e) => e.period === CURRENT_PERIOD && e.status === 'Rascunho'
  ).length;
  const firstEmployeeName = (employees.find((e) => e.status === 'Ativo') ?? employees[0])?.name.split(
    /\s+/
  )[0];
  const firstDeptName = departments[0]?.name;
  const empByDeptQuestion = firstDeptName
    ? `Mostra os funcionários de ${firstDeptName}`
    : 'Mostra os funcionários ativos';
  const empWorkedQuestion = firstEmployeeName
    ? `Quantos dias ${firstEmployeeName} trabalhou este mês?`
    : 'Quantos dias cada colaborador trabalhou este mês?';

  const ctx = useMemo<ScreenContext>(() => {
    const generic = buildDefaultSuggestions({ employees, departments, permissions });

    switch (activeTab) {
      case 'dashboard':
        return {
          label: 'Visão Geral',
          module: 'Geral',
          line: `${activeCount} funcionários ativos · ${periodAbsences} falta(s) no mês · ${pendingLeaves} pedido(s) pendente(s).`,
          hints: [
            'Gera a visão geral do mês',
            'Visão geral da semana',
            'Dá-me a visão geral de hoje',
            'Qual é a saúde geral do RH?',
            'O que devo fazer primeiro hoje?',
            'Resume os principais alertas de RH desta semana',
          ],
        };
      case 'approvals':
        return {
          label: 'Aprovações',
          module: 'Geral',
          line: `${pendingLeaves} pedido(s) pendente(s) à espera de decisão.`,
          hints: [
            'Resumo de aprovações de hoje',
            'Que pedidos posso aprovar sem risco?',
            'Qual é o impacto total se eu aprovar tudo?',
            'Que lançamentos de folha aguardam aprovação?',
            'Aprovações desta semana',
            'Que pedidos pendentes têm conflito de equipa?',
          ],
        };
      case 'employees':
      case 'add-employee':
        return {
          label: 'Funcionários',
          module: 'Pessoas',
          line: `${activeCount} colaboradores ativos em ${departments.length} departamento(s).`,
          hints: [
            'Resumo dos funcionários',
            'Qual é a completude das fichas de funcionários?',
            'Quantos colaboradores são efetivos, contrato ou estágio?',
            'Quem são os funcionários mais antigos?',
            'Que BI ou passaportes estão a caducar?',
            empByDeptQuestion,
          ],
        };
      case 'roles':
        return {
          label: 'Cargos',
          module: 'Pessoas',
          line: `${roles.length} cargo(s) registado(s) na estrutura da empresa.`,
          hints: [
            'Resumo dos cargos',
            'Quantos cargos existem por nível?',
            'Que cargos têm apenas um colaborador?',
            'Que cargos têm maior variação salarial?',
            'Que cargos não têm nenhum colaborador associado?',
            'Que cargos estão sem descrição?',
          ],
        };
      case 'departments':
        return {
          label: 'Departamentos',
          module: 'Pessoas',
          line: `${departments.length} departamento(s) · ${activeCount} colaboradores ativos.`,
          hints: [
            'Resumo dos departamentos',
            'Como está o orçamento por departamento?',
            'Qual é a taxa de assiduidade por departamento?',
            'Quem são os responsáveis de cada departamento?',
            'Qual é o custo salarial mensal por departamento?',
            'Que departamentos têm pedidos de férias pendentes?',
          ],
        };
      case 'attendance':
        return {
          label: 'Frequência',
          module: 'Jornada',
          line: `Assiduidade de ${periodLabel} · ${periodAbsences} falta(s) registada(s).`,
          hints: [
            'Quem faltou mais de 3 vezes este mês?',
            empWorkedQuestion,
            'Resumo da frequência de hoje',
            'Quem tem assiduidade perfeita este mês?',
          ],
        };
      case 'shift':
        return {
          label: 'Escalas',
          module: 'Jornada',
          line: `${shifts.length} turno(s) / escala(s) configurado(s).`,
          hints: [
            'Que colaboradores estão sem escala atribuída?',
            'Quem está escalado para hoje?',
            'Resumo das escalas',
            'Que escalas estão abaixo da lotação?',
          ],
        };
      case 'leave':
        return {
          label: 'Licenças e Férias',
          module: 'Jornada',
          line: `${pendingLeaves} pedido(s) pendente(s) de decisão do RH.`,
          hints: [
            'Que pedidos de férias estão pendentes?',
            'Quem está de férias esta semana?',
            'Resumo das licenças e férias',
            'Quem tem o saldo de férias esgotado?',
          ],
        };
      case 'events-schedule':
        return {
          label: 'Eventos e Agenda',
          module: 'Jornada',
          line: `${events.length} evento(s) na agenda · ${circulars.length} comunicado(s).`,
          hints: [
            'Que eventos estão marcados para esta semana?',
            'Que comunicados ainda não tiveram confirmação de leitura?',
            'Resumo da agenda deste mês',
            'Que eventos estão por confirmar?',
          ],
        };
      case 'payroll':
        return {
          label: 'Folha de Pagamento',
          module: 'Administração',
          line: `Simulação em memória para ${periodLabel} · ${draftPayroll} lançamento(s) em rascunho.`,
          hints: [
            'Simula a folha deste mês',
            'Qual é o total de INSS (trabalhador e empresa) deste mês?',
            'Qual é o total líquido da folha?',
            'Qual é o custo da folha por departamento?',
          ],
        };
      case 'team-activity':
        return {
          label: 'Atividade da equipa',
          module: 'Equipa',
          line: `${activity.length} registo(s) de auditoria disponíveis.`,
          hints: [
            'Que ações foram feitas hoje pela equipa de RH?',
            'Quem fez alterações na folha de pagamento este mês?',
            'Resumo da atividade deste mês',
            'Quem é o utilizador mais ativo?',
          ],
        };
      case 'settings':
        return {
          label: 'Configurações',
          module: 'Sistema',
          line: 'Políticas da empresa, regras fiscais e permissões.',
          hints: [
            'Que regras fiscais (INSS/IRT) estão ativas neste momento?',
            'Qual é a tolerância de atraso e o horário padrão definidos?',
            'Quantos dias anuais de férias estão configurados na política?',
            'Que utilizadores têm acesso à Folha de Pagamento?',
            'Quais dados obrigatórios da empresa ainda estão por preencher?',
            'Que módulos estão visíveis no portal do colaborador?',
          ],
        };
      case 'assistant':
        return {
          label: 'Assistente Kima',
          module: 'Geral',
          line: 'Conversa completa em curso.',
          hints: generic,
        };
      case 'inicio':
        return {
          label: 'Início',
          module: 'Área pessoal',
          line: `${activeCount} funcionários ativos · ${pendingLeaves} pedido(s) pendente(s).`,
          hints: generic,
        };
      case 'ponto':
        return {
          label: 'Ponto',
          module: 'Área pessoal',
          line: `Assiduidade de ${periodLabel} · ${periodAbsences} falta(s) registada(s).`,
          hints: [
            'Quem faltou mais de 3 vezes este mês?',
            'Quem não registou saída hoje?',
            empWorkedQuestion,
            'Quem chegou atrasado mais de 3 vezes este mês?',
          ],
        };
      case 'escalas':
        return {
          label: 'Escalas',
          module: 'Área pessoal',
          line: `${shifts.length} turno(s) / escala(s) configurado(s).`,
          hints: [
            'Quem está escalado para hoje?',
            'Que colaboradores estão sem escala atribuída?',
            'Resumo das escalas',
            'Que escalas estão inativas?',
          ],
        };
      case 'ferias':
        return {
          label: 'Férias',
          module: 'Área pessoal',
          line: `${pendingLeaves} pedido(s) pendente(s) de decisão do RH.`,
          hints: [
            'Que pedidos de férias estão pendentes?',
            'Quem está de férias esta semana?',
            'Resumo das licenças e férias',
            'Quem tem o saldo de férias esgotado?',
          ],
        };
      case 'recibos':
        return {
          label: 'Recibos',
          module: 'Área pessoal',
          line: `Folha de ${periodLabel} · ${draftPayroll} lançamento(s) em rascunho.`,
          hints: [
            'Simula a folha deste mês',
            'Qual é o total de INSS (trabalhador e empresa) deste mês?',
            'Qual é o total de IRT apurado neste período?',
          ],
        };
      case 'perfil':
        return {
          label: 'Perfil',
          module: 'Área pessoal',
          line: 'Dados da conta e acesso rápido a toda a aplicação.',
          hints: generic,
        };
      default:
        return {
          label: 'Kima RH',
          module: 'Geral',
          line: 'Pergunte em linguagem natural sem sair deste ecrã.',
          hints: generic,
        };
    }
  }, [
    activeCount,
    activeTab,
    activity.length,
    circulars.length,
    departments,
    draftPayroll,
    empByDeptQuestion,
    empWorkedQuestion,
    employees,
    events.length,
    pendingLeaves,
    periodAbsences,
    periodLabel,
    permissions,
    roles.length,
    shifts.length,
  ]);

  const activeModuleId = useMemo<ModuleId | null>(() => {
    switch (activeTab) {
      case 'dashboard': return 'dashboard';
      case 'approvals': return 'approvals';
      case 'employees':
      case 'add-employee': return 'employees';
      case 'roles': return 'roles';
      case 'departments': return 'departments';
      case 'attendance':
      case 'ponto': return 'attendance';
      case 'shift':
      case 'escalas': return 'shifts';
      case 'leave':
      case 'ferias': return 'leave';
      case 'events-schedule': return 'events';
      case 'payroll':
      case 'recibos': return 'payroll';
      case 'settings': return 'settings';
      default: return null;
    }
  }, [activeTab]);

  // Perguntas de outros módulos permitidos para reforçar que o assistente
  // responde sobre toda a aplicação, independentemente do ecrã aberto.
  const globalHints = useMemo<GlobalHintItem[]>(() => {
    const normalize = (s: string) => s.trim().toLowerCase();
    const screenSet = new Set(ctx.hints.map(normalize));
    const candidates: Array<{ moduleId: ModuleId; module: string; text: string }> = [
      { moduleId: 'employees', module: 'Funcionários', text: 'Mostra os funcionários ativos' },
      { moduleId: 'attendance', module: 'Frequência', text: 'Quem faltou mais de 3 vezes este mês?' },
      { moduleId: 'leave', module: 'Férias', text: 'Que pedidos de férias estão pendentes?' },
      { moduleId: 'payroll', module: 'Folha', text: 'Simula a folha deste mês' },
      { moduleId: 'approvals', module: 'Aprovações', text: 'Resume tudo o que está à espera de aprovação' },
      { moduleId: 'departments', module: 'Departamentos', text: 'Qual é o departamento com mais faltas este mês?' },
      { moduleId: 'events', module: 'Agenda', text: 'Que eventos estão marcados para esta semana?' },
      { moduleId: 'settings', module: 'Configurações', text: 'Que regras fiscais (INSS/IRT) estão ativas neste momento?' },
    ];
    return candidates
      .filter(
        (item) =>
          canView(permissions, item.moduleId) &&
          item.moduleId !== activeModuleId &&
          !screenSet.has(normalize(item.text)),
      )
      .slice(0, 4)
      .map(({ text, module }) => ({ text, module }));
  }, [activeModuleId, ctx.hints, permissions]);

  const contextLabel = `${ctx.label} · ${periodLabel}`;

  const handleClose = () => {
    clearWakeIntent();
    closeDrawer();
  };

  const expandToPage = () => {
    handleClose();
    onNavigate('assistant');
  };

  const openModule = (tab: string) => {
    handleClose();
    onNavigate(tab);
  };

  // Ctrl+K / FAB abrem o Modo Voz (overlay) em vez do drawer textual;
  // a conversa por texto continua na aba Assistente Kima.
  if (isOpen) {
    return (
      <VoiceOverlay
        contextLabel={contextLabel}
        screenLabel={ctx.label}
        screenSummary={ctx.line}
        hints={ctx.hints}
        globalHints={globalHints}
        onOpenChat={expandToPage}
        onOpenModule={openModule}
        initialAutoListen={wakeIntent.autoListen}
        initialWakeCommand={wakeIntent.command}
        initialWakeConfidence={wakeIntent.confidence}
        onWakeIntentConsumed={clearWakeIntent}
        onMicPermissionGranted={() => setGlobalWakeDenied(false)}
      />
    );
  }

  return (
    <>
      {activeTab !== 'assistant' && !isOpen && (
        <button
          type="button"
          className="kima-fab"
          onClick={() => {
            clearWakeIntent();
            openDrawer();
          }}
          aria-label={
            globalWakeArmed
              ? globalWakeEngine === 'kws'
                ? 'Abrir Assistente Kima (Ctrl+K ou diga Ei Kima)'
                : 'Abrir Assistente Kima (Ctrl+K ou diga Assistente Kima)'
              : 'Abrir Assistente Kima (Ctrl+K)'
          }
          title={
            globalWakeArmed
              ? globalWakeEngine === 'kws'
                ? 'Ctrl+K ou diga “Ei Kima” (Sherpa-ONNX local)'
                : 'Ctrl+K ou diga “Assistente Kima”'
              : 'Abrir Assistente Kima (Ctrl+K)'
          }
        >
          <Sparkles className="ic" aria-hidden="true" />
          <span>Assistente Kima</span>
          {globalWakeArmed && (
            <span
              className="kima-fab-wake"
              aria-hidden="true"
              title={
                globalWakeEngine === 'kws'
                  ? 'À escuta de “Ei Kima” (local)'
                  : 'À escuta de “Assistente Kima”'
              }
            />
          )}
          <span className="kima-fab-kbd">Ctrl K</span>
        </button>
      )}

    </>
  );
}
