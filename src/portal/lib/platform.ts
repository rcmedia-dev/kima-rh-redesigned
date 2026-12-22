/** Deteção simples de plataforma para funções que só existem no Android. */
export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export const ANDROID_ONLY_QR_MESSAGE =
  'A leitura do código QR só está disponível na app Android. Abra o portal num dispositivo Android para registar o ponto.';
