import type { DownloadEvent, Update } from '@tauri-apps/plugin-updater';
import { isDesktop } from './db/client';

/**
 * Atualizações automáticas (desktop).
 *
 * O plugin oficial `tauri-plugin-updater` só está disponível dentro do Tauri
 * desktop. No browser e na app mobile a verificação é ignorada — as
 * atualizações passam pela loja.
 */

export interface UpdateInfo {
  /** Versão publicada no endpoint (ex.: `0.1.1`). */
  version: string;
  /** Versão atualmente instalada. */
  currentVersion: string;
  /** Notas de lançamento (opcionais). */
  notes: string;
  /** Data de publicação (RFC 3339), quando o servidor a indica. */
  date?: string;
}

export interface UpdateProgress {
  downloaded: number;
  total: number | null;
  /** 0–100; `null` quando o servidor não indica o tamanho total. */
  percent: number | null;
}

export class UpdateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UpdateError';
  }
}

/** Versão mínima entre verificações automáticas. */
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

const LAST_CHECK_KEY = 'kima:last-update-check';

/** Atualização encontrada e ainda não instalada. */
let pendingUpdate: Update | null = null;

/** Verdadeiro apenas na app Tauri desktop. */
export function isUpdateSupported(): boolean {
  return isDesktop();
}

/** Momento da última verificação bem-sucedida, em `ms`. */
export function lastCheckedAt(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_CHECK_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** Deve verificar automaticamente (nunca verificou ou passaram 24 h). */
export function shouldAutoCheck(): boolean {
  const last = lastCheckedAt();
  return last === null || Date.now() - last >= CHECK_INTERVAL_MS;
}

/** Versão da aplicação (Tauri) ou `null` fora do desktop. */
export async function getAppVersion(): Promise<string | null> {
  if (!isUpdateSupported()) return null;
  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    return await getVersion();
  } catch {
    return null;
  }
}

/**
 * Procura uma atualização. Devolve `null` quando a versão instalada é a mais
 * recente (ou quando não está no desktop).
 */
export async function checkForUpdate(options: { markChecked?: boolean } = {}): Promise<UpdateInfo | null> {
  if (!isUpdateSupported()) return null;

  const { check } = await import('@tauri-apps/plugin-updater');

  try {
    const update = await check();

    if (pendingUpdate && pendingUpdate !== update) {
      void pendingUpdate.close().catch(() => {});
    }
    pendingUpdate = update;

    if (options.markChecked !== false) {
      try {
        window.localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
      } catch {
        // Sem localStorage: apenas não guarda a data.
      }
    }

    if (!update) return null;

    return {
      version: update.version,
      currentVersion: update.currentVersion,
      notes: update.body ?? '',
      date: update.date,
    };
  } catch (error) {
    pendingUpdate = null;
    throw new UpdateError(describeCheckError(error));
  }
}

/**
 * Transfere e instala a atualização encontrada. No Windows o instalador NSIS
 * reinicia a aplicação no fim (por isso a promessa pode nunca resolver).
 */
export async function installUpdate(
  onProgress?: (progress: UpdateProgress) => void,
): Promise<void> {
  if (!pendingUpdate) {
    throw new UpdateError('Não há nenhuma atualização pronta a instalar. Verifique novamente.');
  }

  const update = pendingUpdate;
  let downloaded = 0;
  let total: number | null = null;

  try {
    await update.downloadAndInstall((event: DownloadEvent) => {
      if (event.event === 'Started') {
        downloaded = 0;
        total = event.data.contentLength ?? null;
        onProgress?.({ downloaded, total, percent: total ? 0 : null });
      } else if (event.event === 'Progress') {
        downloaded += event.data.chunkLength;
        onProgress?.({
          downloaded,
          total,
          percent: total ? Math.min(100, Math.round((downloaded / total) * 100)) : null,
        });
      } else {
        onProgress?.({ downloaded, total, percent: 100 });
      }
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new UpdateError(`Não foi possível instalar a atualização. ${detail}`);
  }
}

/** Reinicia a aplicação (necessário após instalar em Linux/macOS). */
export async function relaunchApp(): Promise<void> {
  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}

/** Mensagem legível para o utilizador, com o detalhe técnico no fim. */
export function updateErrorMessage(error: unknown): string {
  if (error instanceof UpdateError) return error.message;
  const detail = error instanceof Error ? error.message : String(error);
  return `Não foi possível concluir a atualização. ${detail}`;
}

function describeCheckError(error: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Sem ligação à internet. Tente novamente quando estiver online.';
  }

  const detail = error instanceof Error ? error.message : String(error);
  const normalized = detail.toLowerCase();

  if (normalized.includes('404') || normalized.includes('not found')) {
    return 'Não foi encontrado nenhum lançamento publicado. Tente novamente mais tarde.';
  }
  if (normalized.includes('signature') || normalized.includes('signature verification')) {
    return 'A assinatura da atualização não é válida. O ficheiro pode ter sido alterado.';
  }
  if (normalized.includes('dns') || normalized.includes('connect') || normalized.includes('network')) {
    return 'Não foi possível contactar o servidor de atualizações. Verifique a ligação.';
  }

  return `Não foi possível verificar atualizações. ${detail}`;
}
