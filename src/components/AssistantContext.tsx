import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  runAssistantQuery,
  type AssistantMessage,
  type AssistantTask,
} from '../lib/assistant/engine';
import { classifyAssistantQuery } from '../lib/assistant/rerank';
import { normalizeVoiceText } from '../lib/voice/normalizer';
import { speakPt } from '../lib/voice/speak';
import { startDesktopBridge } from '../lib/companion/bridge';
import { isCompanionRoute } from '../lib/router';
import { useHr } from '../store/hr';

interface AssistantContextValue {
  messages: AssistantMessage[];
  tasks: AssistantTask[];
  isOpen: boolean;
  isBusy: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  clearConversation: () => void;
  /** Devolve o texto principal da resposta (usado pelo companheiro no telemóvel). */
  sendQuery: (
    text: string,
    contextLabel: string,
    options?: { speak?: boolean; onSpeakEnd?: () => void },
  ) => Promise<string>;
}

const CONTEXT_KEY = Symbol.for('kima.rh.assistant.context');
type ContextStore = Record<symbol, ReturnType<typeof createContext<AssistantContextValue | null>> | undefined>;
const globalStore = globalThis as unknown as ContextStore;
const AssistantContext =
  globalStore[CONTEXT_KEY] ??
  (globalStore[CONTEXT_KEY] = createContext<AssistantContextValue | null>(null));

const makeId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function AssistantProvider({ children }: { children: ReactNode }) {
  const hr = useHr();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [tasks, setTasks] = useState<AssistantTask[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const hrRef = useRef(hr);
  hrRef.current = hr;

  const openDrawer = useCallback(() => setIsOpen(true), []);
  const closeDrawer = useCallback(() => setIsOpen(false), []);
  const toggleDrawer = useCallback(() => setIsOpen((prev) => !prev), []);

  const clearConversation = useCallback(() => {
    setMessages([]);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const sendQuery = useCallback(async (
    rawText: string,
    contextLabel: string,
    options?: { speak?: boolean; onSpeakEnd?: () => void },
  ) => {
    const text = normalizeVoiceText(rawText.trim());
    if (!text) return '';

    const snapshot = hrRef.current;
    // Cascata completa (rerank.ts): catálogo com portão de confiança,
    // regras e sinónimos, com entidades extraídas do texto original.
    const classification = classifyAssistantQuery(
      text,
      snapshot.employees,
      snapshot.departments,
      undefined,
      snapshot.roles,
      snapshot.shifts,
      snapshot.permissions,
    );
    const steps = classification.intent
      ? [
          'Intenção reconhecida',
          'Entidades extraídas',
          'Módulo autorizado consultado',
          'Valores validados',
        ]
      : ['Intenção não reconhecida'];

    const userMsg: AssistantMessage = {
      id: makeId(),
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };
    const botId = makeId();
    const botMsg: AssistantMessage = {
      id: botId,
      role: 'bot',
      text: '',
      label: classification.intent ? classification.label : 'Esclarecimento',
      contextLabel,
      steps,
      doneSteps: 0,
      running: true,
      createdAt: new Date().toISOString(),
    };

    setIsBusy(true);
    setMessages((prev) => [...prev, userMsg, botMsg]);

    for (let i = 0; i < steps.length; i += 1) {
      await sleep(160);
      setMessages((prev) =>
        prev.map((item) => (item.id === botId ? { ...item, doneSteps: i + 1 } : item))
      );
    }

    const latest = hrRef.current;
    const result = runAssistantQuery(classification, {
      employees: latest.employees,
      departments: latest.departments,
      roles: latest.roles,
      attendance: latest.attendance,
      leaveRequests: latest.leaveRequests,
      leaveBalance: latest.leaveBalance,
      payrollRules: latest.payrollRules,
      payroll: latest.payroll,
      shifts: latest.shifts,
      shiftAssignments: latest.shiftAssignments,
      events: latest.events,
      circulars: latest.circulars,
      activity: latest.activity,
      settings: latest.settings,
      permissions: latest.permissions,
    });

    setMessages((prev) =>
      prev.map((item) =>
        item.id === botId
          ? { ...item, running: false, doneSteps: steps.length, result }
          : item
      )
    );

    const task: AssistantTask = {
      id: makeId(),
      title: result.denied
        ? 'Acesso restrito'
        : classification.intent
          ? classification.label
          : 'Esclarecimento necessário',
      subtitle: `Fonte: ${result.source} · só leitura`,
      tone: result.denied ? 'danger' : result.clarify ? 'warning' : 'success',
      statusLabel: result.denied ? 'Restrito' : result.clarify ? 'Esclarecer' : 'Concluído',
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [task, ...prev].slice(0, 12));
    setIsBusy(false);
    if (options?.speak && !result.denied) {
      speakPt(result.lead, options.onSpeakEnd ? { onEnd: options.onSpeakEnd } : undefined);
    } else if (options?.onSpeakEnd) {
      options.onSpeakEnd();
    }
    return result.lead || (result.denied ? 'Acesso restrito para este pedido.' : '');
  }, []);

  // Companheiro no telemóvel (Opção A): no desktop, ouve os comandos do
  // telemóvel pareado e executa o assistente com os dados locais.
  useEffect(() => {
    if (typeof window === 'undefined' || isCompanionRoute()) return;
    if (!window.matchMedia?.('(min-width: 1024px)').matches) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    startDesktopBridge(async (text) => {
      const answer = await sendQuery(text, 'Telemóvel', { speak: true });
      return { reqId: '', ok: true, text: answer || 'Pedido recebido.' };
    })
      .then((stop) => {
        if (cancelled) stop();
        else cleanup = stop;
      })
      .catch((error: unknown) => {
        console.warn('[Companheiro] ponte indisponível.', error);
      });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [sendQuery]);

  const value = useMemo(
    () => ({
      messages,
      tasks,
      isOpen,
      isBusy,
      openDrawer,
      closeDrawer,
      toggleDrawer,
      clearConversation,
      sendQuery,
    }),
    [messages, tasks, isOpen, isBusy, openDrawer, closeDrawer, toggleDrawer, clearConversation, sendQuery]
  );

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

export function useAssistant() {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error('useAssistant deve ser usado dentro de AssistantProvider.');
  return ctx;
}
