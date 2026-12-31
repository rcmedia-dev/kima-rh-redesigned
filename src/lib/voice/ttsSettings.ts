/** Definições de voz do Assistente (motor, voz e velocidade), persistidas localmente. */

export type TtsEngine = 'piper' | 'native' | 'off';

export interface TtsSettings {
  engine: TtsEngine;
  voiceId: string;
  speed: number;
}

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  engine: 'piper',
  voiceId: 'faber',
  speed: 1,
};

const STORAGE_KEY = 'kima.tts.settings.v1';

const clampSpeed = (value: unknown): number => {
  const speed = typeof value === 'number' && Number.isFinite(value) ? value : 1;
  return Math.min(1.5, Math.max(0.7, speed));
};

export function loadTtsSettings(storage?: Pick<Storage, 'getItem'> | null): TtsSettings {
  try {
    const store =
      storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    const raw = store?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TTS_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<TtsSettings>;
    return {
      engine:
        parsed.engine === 'native' || parsed.engine === 'off' || parsed.engine === 'piper'
          ? parsed.engine
          : DEFAULT_TTS_SETTINGS.engine,
      voiceId: typeof parsed.voiceId === 'string' && parsed.voiceId ? parsed.voiceId : DEFAULT_TTS_SETTINGS.voiceId,
      speed: clampSpeed(parsed.speed),
    };
  } catch {
    return { ...DEFAULT_TTS_SETTINGS };
  }
}

export function saveTtsSettings(
  patch: Partial<TtsSettings>,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): TtsSettings {
  const next: TtsSettings = {
    ...loadTtsSettings(storage),
    ...patch,
    speed: patch.speed === undefined ? loadTtsSettings(storage).speed : clampSpeed(patch.speed),
  };
  try {
    const store =
      storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Armazenamento indisponível (modo privado, quotas): vale a sessão actual.
  }
  return next;
}
