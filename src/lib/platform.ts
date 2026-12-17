/** Verdadeiro quando a UI está a correr dentro da app Tauri (desktop). */
export const isDesktop = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
