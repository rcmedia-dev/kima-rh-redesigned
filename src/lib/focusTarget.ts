/**
 * Guarda o registo que a próxima navegação deve abrir.
 * Uma notificação ou um botão "Corrigir" guarda aqui o id e a aba.
 * A aba consome o id ao montar e abre o diálogo desse registo.
 */
let pending: { tab: string; id: string } | null = null;

export function requestFocus(tab: string, id: string) {
  pending = { tab, id };
}

export function consumeFocus(tab: string): string | null {
  if (!pending || pending.tab !== tab) return null;
  const id = pending.id;
  pending = null;
  return id;
}
