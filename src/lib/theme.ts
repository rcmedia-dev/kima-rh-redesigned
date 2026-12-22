const THEME_KEY = 'kima-theme-dark';

/** Preferência guardada; sem guarda, segue o sistema operativo. */
export function storedDark(): boolean {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved !== null) return saved === '1';
  } catch {
    // localStorage indisponível: cai para a preferência do sistema.
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function saveDark(dark: boolean) {
  try {
    window.localStorage.setItem(THEME_KEY, dark ? '1' : '0');
  } catch {
    // Sem persistência possível, o tema vale só nesta sessão.
  }
}
