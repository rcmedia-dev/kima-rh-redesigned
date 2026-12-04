import { invoke } from '@tauri-apps/api/core';

/**
 * Liga o dispositivo à conta do colaborador na OneSignal.
 *
 * O `external_id` é o ID de utilizador do Appwrite (`AuthSession.userId`), o
 * mesmo que o desktop guarda em `employees.accountUserId`, para que a função
 * `push-notify` envie o push apenas a quem interessa — mesmo com a app fechada.
 */
const isTauri = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in (window as unknown as Record<string, unknown>);

export async function syncPushIdentity(userId: string | null): Promise<void> {
  if (!isTauri()) return;

  try {
    if (userId) {
      await invoke('onesignal_login', { userId });
    } else {
      await invoke('onesignal_logout');
    }
  } catch (error) {
    // Push é opcional: sem SDK configurado a app continua a funcionar.
    console.warn('[Kima RH] identificação para push indisponível.', error);
  }
}
