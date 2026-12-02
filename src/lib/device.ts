import { newId } from './id';

const DEVICE_KEY = 'kima-rh-device-id';

/** Identificador estável deste dispositivo (para auditoria de sincronização). */
export function getDeviceId(): string {
  if (typeof window === 'undefined') return 'server';

  try {
    const existing = window.localStorage.getItem(DEVICE_KEY);
    if (existing) return existing;

    const id = newId();
    window.localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return 'unknown';
  }
}
