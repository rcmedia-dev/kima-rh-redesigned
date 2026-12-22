import { useEffect, useRef } from 'react';

interface ListShortcutsOptions {
  /** Id do campo de busca. A tecla "/" foca este campo. */
  searchId?: string;
  /** Ação do botão principal. A tecla "N" cria um novo registo. */
  onNew?: () => void;
  /** Desliga os atalhos enquanto um diálogo ou formulário estiver aberto. */
  enabled?: boolean;
}

const isTyping = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    el.isContentEditable
  );
};

/** Atalhos de teclado das listas: "/" foca a busca e "N" cria um novo registo. */
export function useListShortcuts({ searchId, onNew, enabled = true }: ListShortcutsOptions) {
  const onNewRef = useRef(onNew);
  onNewRef.current = onNew;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;

      if (event.key === '/' && searchId) {
        const field = document.getElementById(searchId);
        if (field) {
          event.preventDefault();
          field.focus();
        }
        return;
      }

      if ((event.key === 'n' || event.key === 'N') && onNewRef.current) {
        event.preventDefault();
        onNewRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, searchId]);
}

/** Texto curto para mostrar a dica do atalho nos botões. */
export const shortcutHint = (key: string) => `Atalho: ${key}`;
