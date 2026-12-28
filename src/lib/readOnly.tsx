import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

/**
 * Contexto do ecrã atual: verdadeiro quando o utilizador só pode ver o
 * módulo (sem editar). Os botões de escrita ficam desactivados.
 */
const ReadOnlyContext = createContext(false);

export function ReadOnlyProvider({
  readOnly,
  children,
}: {
  readOnly: boolean;
  children: ReactNode;
}) {
  return <ReadOnlyContext.Provider value={readOnly}>{children}</ReadOnlyContext.Provider>;
}

export function useReadOnly(): boolean {
  return useContext(ReadOnlyContext);
}
